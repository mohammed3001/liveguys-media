import 'package:hive_flutter/hive_flutter.dart';
import 'upload_job_entry.dart';

/// Central init — call once in main() before runApp.
class AppDatabase {
  AppDatabase._();

  static const _uploadQueueBox = 'upload_queue';
  static const _feedCacheBox   = 'feed_cache';
  static const _draftPostsBox  = 'draft_posts';

  static Future<void> init() async {
    await Hive.initFlutter();
    Hive.registerAdapter(UploadJobEntryAdapter());
    await Future.wait([
      Hive.openBox<UploadJobEntry>(_uploadQueueBox),
      Hive.openBox<Map>(_feedCacheBox),
      Hive.openBox<Map>(_draftPostsBox),
    ]);
  }

  static Box<UploadJobEntry> get uploadQueue =>
      Hive.box<UploadJobEntry>(_uploadQueueBox);

  static Box<Map> get feedCache =>
      Hive.box<Map>(_feedCacheBox);

  static Box<Map> get draftPosts =>
      Hive.box<Map>(_draftPostsBox);
}
