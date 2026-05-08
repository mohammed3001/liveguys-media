import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../services/upload_queue.dart';

class UploadScreen extends StatefulWidget {
  const UploadScreen({super.key});

  @override
  State<UploadScreen> createState() => _UploadScreenState();
}

class _UploadScreenState extends State<UploadScreen> {
  final _picker      = ImagePicker();
  final _captionCtrl = TextEditingController();

  String  _visibility = 'public';
  final   _priceCtrl  = TextEditingController();
  String? _jobId;

  @override
  void dispose() {
    _captionCtrl.dispose();
    _priceCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickAndEnqueue() async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: const Color(0xFF111111),
      builder: (_) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 8),
          ListTile(
            leading: const Icon(Icons.videocam, color: Colors.white),
            title: const Text('Record / pick video', style: TextStyle(color: Colors.white)),
            onTap:  () => Navigator.pop(context, 'video'),
          ),
          ListTile(
            leading: const Icon(Icons.image, color: Colors.white),
            title: const Text('Pick photo', style: TextStyle(color: Colors.white)),
            onTap:  () => Navigator.pop(context, 'image'),
          ),
          const SizedBox(height: 16),
        ],
      ),
    );
    if (choice == null || !mounted) return;

    final picked = choice == 'video'
        ? await _picker.pickVideo(source: ImageSource.gallery, maxDuration: const Duration(minutes: 5))
        : await _picker.pickImage(source: ImageSource.gallery);

    if (picked == null || !mounted) return;

    final mime = picked.mimeType ??
        (picked.name.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');

    UploadQueue.instance.enqueue(
      filePath: picked.path,
      mimeType: mime,
      caption:  _captionCtrl.text.trim().isEmpty ? null : _captionCtrl.text.trim(),
      postType: _visibility == 'ppv' && _priceCtrl.text.isNotEmpty ? 'ppv' : 'video',
    );

    setState(() => _jobId = UploadQueue.instance.jobs.lastOrNull?.id);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('New post', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        centerTitle: true,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: _jobId == null ? _buildForm() : _buildProgress(),
        ),
      ),
    );
  }

  // ── Form ───────────────────────────────────────────────────────────────────

  Widget _buildForm() => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      GestureDetector(
        onTap: _pickAndEnqueue,
        child: Container(
          width:  double.infinity,
          height: 200,
          decoration: BoxDecoration(
            color:        const Color(0xFF111111),
            borderRadius: BorderRadius.circular(20),
            border:       Border.all(color: const Color(0xFF333333), width: 2),
          ),
          child: const Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.add_circle_outline, color: Color(0xFFE63946), size: 52),
              SizedBox(height: 12),
              Text('Tap to choose video or photo', style: TextStyle(color: Colors.grey, fontSize: 14)),
              SizedBox(height: 4),
              Text('Max 500 MB · MP4, MOV, JPG, PNG', style: TextStyle(color: Color(0xFF555555), fontSize: 12)),
            ],
          ),
        ),
      ),
      const SizedBox(height: 20),
      _label('Caption'),
      const SizedBox(height: 6),
      TextField(
        controller: _captionCtrl,
        maxLines:   4,
        maxLength:  2200,
        style: const TextStyle(color: Colors.white),
        decoration: _inputDeco('Write a caption…'),
      ),
      const SizedBox(height: 16),
      _label('Visibility'),
      const SizedBox(height: 6),
      DropdownButtonFormField<String>(
        initialValue:  _visibility,
        dropdownColor: const Color(0xFF1A1A1A),
        style:         const TextStyle(color: Colors.white),
        decoration:    _inputDeco(''),
        items: const [
          DropdownMenuItem(value: 'public',      child: Text('Public')),
          DropdownMenuItem(value: 'subscribers', child: Text('Subscribers only')),
          DropdownMenuItem(value: 'ppv',         child: Text('Pay per view (PPV)')),
        ],
        onChanged: (v) => setState(() => _visibility = v ?? 'public'),
      ),
      if (_visibility == 'ppv') ...[
        const SizedBox(height: 16),
        _label('PPV price (USD)'),
        const SizedBox(height: 6),
        TextField(
          controller:   _priceCtrl,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          style:        const TextStyle(color: Colors.white),
          decoration:   _inputDeco('e.g. 4.99'),
        ),
      ],
    ],
  );

  // ── Progress / status ──────────────────────────────────────────────────────

  Widget _buildProgress() => ListenableBuilder(
    listenable: UploadQueue.instance,
    builder: (context, _) {
      final job = UploadQueue.instance.jobs.firstWhere(
        (j) => j.id == _jobId,
        orElse: () => throw StateError('Job not found'),
      );

      return switch (job.status) {
        UploadJobStatus.uploading   => _buildBar('Uploading…', job.progress),
        UploadJobStatus.processing  => _buildSpinner('Processing your media…'),
        UploadJobStatus.done        => _buildDone(),
        UploadJobStatus.failed      => _buildError(job.errorMessage ?? 'Upload failed'),
        UploadJobStatus.pending     => _buildSpinner('Waiting in queue…'),
      };
    },
  );

  Widget _buildBar(String label, double value) => Column(
    children: [
      const SizedBox(height: 48),
      Text(label, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w600)),
      const SizedBox(height: 24),
      ClipRRect(
        borderRadius: BorderRadius.circular(8),
        child: LinearProgressIndicator(
          value:           value,
          backgroundColor: const Color(0xFF1A1A1A),
          valueColor:      const AlwaysStoppedAnimation(Color(0xFFE63946)),
          minHeight: 8,
        ),
      ),
      const SizedBox(height: 8),
      Text('${(value * 100).toInt()}%', style: const TextStyle(color: Colors.grey, fontSize: 13)),
    ],
  );

  Widget _buildSpinner(String label) => Column(
    children: [
      const SizedBox(height: 64),
      const CircularProgressIndicator(color: Color(0xFFE63946)),
      const SizedBox(height: 24),
      Text(label, style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
    ],
  );

  Widget _buildDone() {
    Future.delayed(const Duration(seconds: 1), () {
      if (mounted) context.go('/');
    });
    return const Column(
      children: [
        SizedBox(height: 80),
        Text('✅', style: TextStyle(fontSize: 60)),
        SizedBox(height: 20),
        Text('Post published!', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
      ],
    );
  }

  Widget _buildError(String message) => Column(
    children: [
      const SizedBox(height: 48),
      const Icon(Icons.error_outline, color: Colors.red, size: 52),
      const SizedBox(height: 16),
      Text(message, style: const TextStyle(color: Colors.red, fontSize: 14), textAlign: TextAlign.center),
      const SizedBox(height: 24),
      ElevatedButton(
        onPressed: () {
          UploadQueue.instance.retry(_jobId!);
        },
        style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFE63946)),
        child: const Text('Retry', style: TextStyle(color: Colors.white)),
      ),
    ],
  );

  Widget _label(String text) => Text(
    text,
    style: const TextStyle(color: Colors.grey, fontSize: 12, fontWeight: FontWeight.w500),
  );

  InputDecoration _inputDeco(String hint) => InputDecoration(
    hintText:      hint,
    hintStyle:     const TextStyle(color: Color(0xFF555555)),
    filled:        true,
    fillColor:     const Color(0xFF111111),
    counterStyle:  const TextStyle(color: Color(0xFF555555)),
    border:        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE63946))),
  );
}
