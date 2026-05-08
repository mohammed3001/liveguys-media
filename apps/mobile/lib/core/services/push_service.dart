import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import '../navigation/navigation_service.dart';
import '../network/api_client.dart';

/// Background message handler — must be a top-level function.
@pragma('vm:entry-point')
Future<void> _firebaseBackgroundHandler(RemoteMessage message) async {
  // Firebase is already initialized by the time this runs.
  // For heavy work (DB writes, etc.) initialize your services here.
  debugPrint('[PushService] Background message: ${message.messageId}');
}

class PushService {
  PushService._();
  static final PushService instance = PushService._();

  final FirebaseMessaging _fcm = FirebaseMessaging.instance;
  bool _initialized = false;

  /// Call once from main() after Firebase.initializeApp().
  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;

    // Register the background handler before any other setup.
    FirebaseMessaging.onBackgroundMessage(_firebaseBackgroundHandler);

    // Request permission (iOS prompts; Android 13+ requires this too).
    final settings = await _fcm.requestPermission(
      alert:       true,
      badge:       true,
      sound:       true,
      provisional: false,
    );

    if (settings.authorizationStatus == AuthorizationStatus.denied) {
      debugPrint('[PushService] Permission denied');
      return;
    }

    // Register FCM token with the backend.
    await _registerToken();

    // Handle token refresh.
    _fcm.onTokenRefresh.listen(_sendTokenToServer);

    // Foreground messages: show in-app banner or update state.
    FirebaseMessaging.onMessage.listen(_onForegroundMessage);

    // Background → app opened via notification tap.
    FirebaseMessaging.onMessageOpenedApp.listen(_onNotificationTap);

    // App launched from a terminated state by tapping a notification.
    final initial = await _fcm.getInitialMessage();
    if (initial != null) _onNotificationTap(initial);
  }

  Future<void> _registerToken() async {
    try {
      final token    = await _fcm.getToken();
      final apnsToken = await _fcm.getAPNSToken(); // iOS only — null on Android
      final effective = token ?? apnsToken;
      if (effective != null) await _sendTokenToServer(effective);
    } catch (e) {
      debugPrint('[PushService] Token registration failed: $e');
    }
  }

  Future<void> _sendTokenToServer(String token) async {
    final platform = defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
    await ApiClient.instance.dio.safePost<void>(
      '/api/notifications/tokens',
      data: {'token': token, 'platform': platform},
    );
    debugPrint('[PushService] Token registered ($platform)');
  }

  void _onForegroundMessage(RemoteMessage message) {
    debugPrint('[PushService] Foreground: ${message.notification?.title}');
    // Foreground handling is intentionally left to the UI layer.
    // Screens subscribe to FirebaseMessaging.onMessage directly when they
    // need to react (e.g. chat screen increments unread badge via Riverpod).
  }

  void _onNotificationTap(RemoteMessage message) {
    final data = message.data;
    final type = data['type'] as String?;
    switch (type) {
      case 'new_message':
        final convId = data['conversationId'] as String?;
        if (convId != null) NavigationService.instance.go('/dm/$convId');
      case 'stream_live':
        final sessionId = data['sessionId'] as String?;
        if (sessionId != null) NavigationService.instance.go('/stream/$sessionId');
      case 'new_subscriber':
      case 'new_gift':
      case 'new_tip':
        NavigationService.instance.go('/');
      default:
        NavigationService.instance.go('/');
    }
  }
}
