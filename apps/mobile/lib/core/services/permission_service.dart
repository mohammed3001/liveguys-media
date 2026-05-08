import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';

class PermissionService {
  PermissionService._();
  static final PermissionService instance = PermissionService._();

  Future<bool> requestCamera() async {
    final status = await Permission.camera.request();
    return status.isGranted;
  }

  Future<bool> requestMicrophone() async {
    final status = await Permission.microphone.request();
    return status.isGranted;
  }

  Future<bool> requestStorage() async {
    // Android 13+ uses READ_MEDIA_IMAGES/VIDEO; older uses READ_EXTERNAL_STORAGE
    final photos = await Permission.photos.request();
    final videos = await Permission.videos.request();
    return photos.isGranted || videos.isGranted;
  }

  Future<bool> requestNotifications() async {
    final status = await Permission.notification.request();
    return status.isGranted;
  }

  /// Request all permissions needed for streaming.
  Future<bool> requestStreamingPermissions() async {
    final results = await [
      Permission.camera,
      Permission.microphone,
    ].request();
    return results.values.every((s) => s.isGranted);
  }

  /// Request all permissions needed for uploading media.
  Future<bool> requestUploadPermissions() async {
    final results = await [
      Permission.photos,
      Permission.videos,
    ].request();
    return results.values.any((s) => s.isGranted);
  }

  /// Shows a dialog explaining why a permission is needed and offers to
  /// open system settings so the user can grant it manually.
  Future<void> showDeniedDialog(
    BuildContext context, {
    required String permissionName,
    required String reason,
  }) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF111111),
        title: Text('$permissionName required', style: const TextStyle(color: Colors.white)),
        content: Text(reason, style: const TextStyle(color: Colors.grey)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Not now', style: TextStyle(color: Colors.grey)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Open settings', style: TextStyle(color: Color(0xFFE63946))),
          ),
        ],
      ),
    );
    if (confirmed == true) await openAppSettings();
  }
}
