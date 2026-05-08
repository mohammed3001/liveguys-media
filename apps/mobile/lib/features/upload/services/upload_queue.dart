import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import '../../../core/database/app_database.dart';
import '../../../core/database/upload_job_entry.dart';
import '../../../core/network/api_client.dart';

enum UploadJobStatus { pending, uploading, processing, done, failed }

class UploadJob {
  final String id;
  final String filePath;
  final String mimeType;
  final String? caption;
  final String? postType;

  UploadJobStatus status;
  int     retryCount;
  double  progress;    // 0.0 – 1.0
  String? errorMessage;
  String? assetId;
  String? uploadId;

  static const int maxRetries = 3;

  UploadJob({
    required this.id,
    required this.filePath,
    required this.mimeType,
    this.caption,
    this.postType,
    this.status      = UploadJobStatus.pending,
    this.retryCount  = 0,
    this.progress    = 0,
    this.errorMessage,
    this.assetId,
    this.uploadId,
  });

  factory UploadJob.fromEntry(UploadJobEntry e) => UploadJob(
    id:           e.id,
    filePath:     e.filePath,
    mimeType:     e.mimeType,
    caption:      e.caption,
    postType:     e.postType,
    status:       _parseStatus(e.status),
    retryCount:   e.retryCount,
    errorMessage: e.errorMessage,
    assetId:      e.assetId,
    uploadId:     e.uploadId,
  );

  static UploadJobStatus _parseStatus(String s) => switch (s) {
    'uploading'   => UploadJobStatus.uploading,
    'processing'  => UploadJobStatus.processing,
    'done'        => UploadJobStatus.done,
    'failed'      => UploadJobStatus.failed,
    _             => UploadJobStatus.pending,
  };
}

/// Persistent, singleton upload queue.
/// Survives app restart — jobs are stored in Hive and resumed on next launch.
class UploadQueue extends ChangeNotifier {
  UploadQueue._();
  static final UploadQueue instance = UploadQueue._();

  final _jobs = <String, UploadJob>{};
  bool _processing = false;

  List<UploadJob> get jobs =>
      _jobs.values.toList()..sort((a, b) => a.id.compareTo(b.id));

  /// Call once on startup to restore persisted jobs.
  void restoreFromDisk() {
    final box = AppDatabase.uploadQueue;
    for (final entry in box.values) {
      if (entry.status == 'done') continue;
      _jobs[entry.id] = UploadJob.fromEntry(entry);
    }
    // Reset any jobs that were mid-upload when the app was killed
    for (final job in _jobs.values) {
      if (job.status == UploadJobStatus.uploading ||
          job.status == UploadJobStatus.pending) {
        job.status = UploadJobStatus.pending;
      }
    }
    notifyListeners();
    _processNext();
  }

  void enqueue({
    required String filePath,
    required String mimeType,
    String? caption,
    String? postType,
  }) {
    final id  = const Uuid().v4();
    final job = UploadJob(
      id: id, filePath: filePath, mimeType: mimeType,
      caption: caption, postType: postType,
    );
    _jobs[id] = job;
    _persist(job);
    notifyListeners();
    _processNext();
  }

  void retry(String jobId) {
    final job = _jobs[jobId];
    if (job == null || job.status != UploadJobStatus.failed) return;
    job.status       = UploadJobStatus.pending;
    job.retryCount   = 0;
    job.errorMessage = null;
    _persist(job);
    notifyListeners();
    _processNext();
  }

  void _processNext() {
    if (_processing) return;
    final next = _jobs.values
        .where((j) => j.status == UploadJobStatus.pending)
        .firstOrNull;
    if (next == null) return;
    _processing = true;
    _execute(next).whenComplete(() {
      _processing = false;
      _processNext();
    });
  }

  Future<void> _execute(UploadJob job) async {
    if (job.retryCount >= UploadJob.maxRetries) {
      _fail(job, 'Max retries exceeded');
      return;
    }

    job.status   = UploadJobStatus.uploading;
    job.progress = 0;
    _persist(job);
    notifyListeners();

    try {
      // ── Step 1: init upload ──────────────────────────────────────────────
      final initRes = await ApiClient.instance.dio.post<Map<String, dynamic>>(
        '/api/uploads/init',
        data: {
          'mimeType': job.mimeType,
          'fileSize': await File(job.filePath).length(),
        },
      );
      final uploadId = initRes.data!['data']['uploadId'] as String;
      final putUrl   = initRes.data!['data']['uploadUrl'] as String;
      job.uploadId   = uploadId;
      _persist(job);

      // ── Step 2: PUT to presigned URL — no auth header ────────────────────
      final rawDio = Dio();
      await rawDio.put<void>(
        putUrl,
        data:    File(job.filePath).openRead(),
        options: Options(
          headers: { 'Content-Type': job.mimeType },
          sendTimeout: const Duration(minutes: 10),
        ),
        onSendProgress: (sent, total) {
          if (total > 0) {
            job.progress = sent / total * 0.9;
            notifyListeners();
          }
        },
      );

      // ── Step 3: complete ─────────────────────────────────────────────────
      final completeRes = await ApiClient.instance.dio.post<Map<String, dynamic>>(
        '/api/uploads/complete',
        data: { 'uploadId': uploadId },
      );
      final assetId = completeRes.data!['data']['assetId'] as String;
      job.assetId   = assetId;

      // ── Step 4: poll until asset is ready (max 60 s) ─────────────────────
      job.status   = UploadJobStatus.processing;
      job.progress = 0.95;
      _persist(job);
      notifyListeners();
      await _pollReady(assetId);

      // ── Step 5: publish post ─────────────────────────────────────────────
      await ApiClient.instance.dio.post<void>(
        '/api/posts',
        data: {
          'mediaAssetId': assetId,
          'type':         job.postType ?? 'video',
          'caption':      job.caption ?? '',
          'visibility':   'public',
        },
      );

      job.status   = UploadJobStatus.done;
      job.progress = 1.0;
      _persist(job);
      notifyListeners();
    } on DioException catch (e) {
      job.retryCount++;
      if (job.retryCount >= UploadJob.maxRetries) {
        _fail(job, e.message ?? 'Network error');
      } else {
        job.status = UploadJobStatus.pending;
        _persist(job);
        notifyListeners();
      }
    } catch (e) {
      _fail(job, e.toString());
    }
  }

  Future<void> _pollReady(String assetId) async {
    for (var i = 0; i < 30; i++) {
      await Future<void>.delayed(const Duration(seconds: 2));
      try {
        final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
          '/api/uploads/$assetId/status',
        );
        final status = res.data!['data']['status'] as String?;
        if (status == 'ready') return;
        if (status == 'failed') throw Exception('Processing failed');
      } catch (_) {
        // transient polling error — keep retrying
      }
    }
    throw Exception('Processing timed out');
  }

  void _fail(UploadJob job, String message) {
    job.status       = UploadJobStatus.failed;
    job.errorMessage = message;
    _persist(job);
    notifyListeners();
  }

  void _persist(UploadJob job) {
    final box   = AppDatabase.uploadQueue;
    final entry = box.get(job.id) ?? UploadJobEntry(
      id: job.id, filePath: job.filePath, mimeType: job.mimeType,
      createdAt: DateTime.now().millisecondsSinceEpoch,
    );
    entry.status       = job.status.name;
    entry.retryCount   = job.retryCount;
    entry.uploadId     = job.uploadId;
    entry.assetId      = job.assetId;
    entry.errorMessage = job.errorMessage;
    entry.caption      = job.caption;
    entry.postType     = job.postType;
    box.put(job.id, entry);
  }
}
