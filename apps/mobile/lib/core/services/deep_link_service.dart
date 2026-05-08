import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Handles both custom-scheme (liveguys://) and HTTPS universal links.
/// Call [init] once from main() after the router is ready.
class DeepLinkService {
  DeepLinkService._();
  static final DeepLinkService instance = DeepLinkService._();

  final _appLinks = AppLinks();

  Future<void> init(GlobalKey<NavigatorState> navigatorKey) async {
    // Handle the link that launched the app from a cold start
    final initial = await _appLinks.getInitialLink();
    if (initial != null) _route(initial, navigatorKey);

    // Handle links while the app is already running
    _appLinks.uriLinkStream.listen(
      (uri) => _route(uri, navigatorKey),
      onError: (_) {},
    );
  }

  void _route(Uri uri, GlobalKey<NavigatorState> navigatorKey) {
    final context = navigatorKey.currentContext;
    if (context == null) return;

    // liveguys://profile/alice  or  https://liveguys.app/profile/alice
    final segments = uri.pathSegments;
    if (segments.isEmpty) return;

    switch (segments[0]) {
      case 'profile':
        if (segments.length > 1) context.push('/profile/${segments[1]}');
      case 'posts':
        if (segments.length > 1) context.push('/posts/${segments[1]}');
      case 'stream':
        if (segments.length > 1) context.push('/stream/${segments[1]}');
      case 'events':
        if (segments.length > 1) context.push('/events/${segments[1]}');
      default:
        context.go('/');
    }
  }
}
