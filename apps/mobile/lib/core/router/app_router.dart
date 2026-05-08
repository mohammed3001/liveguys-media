import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../network/api_client.dart';
import '../widgets/app_shell.dart';

import '../../features/auth/screens/login_screen.dart';
import '../../features/auth/screens/signup_screen.dart';
import '../../features/auth/screens/reset_password_screen.dart';
import '../../features/feed/screens/feed_screen.dart';
import '../../features/feed/screens/comments_screen.dart';
import '../../features/discover/screens/discover_screen.dart';
import '../../features/kyc/screens/kyc_screen.dart';
import '../../features/onboarding/screens/onboarding_screen.dart';
import '../../features/profile/screens/profile_screen.dart';
import '../../features/profile/screens/profile_edit_screen.dart';
import '../../features/profile/screens/my_profile_screen.dart';
import '../../features/settings/screens/settings_screen.dart';
import '../../features/stream/screens/go_live_screen.dart';
import '../../features/stream/screens/stream_screen.dart';
import '../../features/upload/screens/upload_screen.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/dm/screens/conversations_screen.dart';
import '../../features/dm/screens/dm_screen.dart';
import '../../features/payments/screens/wallet_screen.dart';
import '../../features/payments/screens/topup_screen.dart';
import '../../features/payments/screens/subscriptions_screen.dart';
import '../../features/payments/screens/payout_screen.dart';
import '../../features/search/screens/search_screen.dart';

part 'app_router.g.dart';

@riverpod
GoRouter appRouter(AppRouterRef ref) {
  final authNotifier = _AuthNotifier(ref);

  return GoRouter(
    initialLocation: '/',
    refreshListenable: authNotifier,
    redirect: (context, state) async {
      final session   = Supabase.instance.client.auth.currentSession;
      final isAuth    = session != null;
      final path      = state.uri.path;

      final isAuthRoute       = path.startsWith('/auth');
      final isOnboardingRoute = path == '/onboarding';

      if (!isAuth && !isAuthRoute) return '/auth/login';
      if (isAuth && isAuthRoute)  return '/';

      if (isAuth && !isAuthRoute && !isOnboardingRoute) {
        try {
          final res     = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/me');
          final body    = res.data?['data'] as Map<String, dynamic>?;
          final profile = body?['profile'] as Map<String, dynamic>?;
          final onboarded = profile != null &&
              (profile['username']     as String?)?.isNotEmpty == true &&
              (profile['display_name'] as String?)?.isNotEmpty == true;
          if (!onboarded) return '/onboarding';
        } catch (_) {
          return '/onboarding';
        }
      }
      return null;
    },
    routes: [
      // ── Auth (outside shell) ────────────────────────────────────────────
      GoRoute(path: '/auth/login',          builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/auth/signup',         builder: (_, __) => const SignupScreen()),
      GoRoute(path: '/auth/reset-password', builder: (_, __) => const ResetPasswordScreen()),

      // ── Onboarding (outside shell) ──────────────────────────────────────
      GoRoute(path: '/onboarding', builder: (_, __) => const OnboardingScreen()),

      // ── Full-screen overlay routes (push over shell) ────────────────────
      GoRoute(path: '/kyc',         builder: (_, __) => const KycScreen()),
      GoRoute(path: '/profile/edit',builder: (_, __) => const ProfileEditScreen()),
      GoRoute(path: '/settings',    builder: (_, __) => const SettingsScreen()),
      GoRoute(path: '/stream/create',builder: (_, __) => const GoLiveScreen()),
      GoRoute(
        path: '/stream/:sessionId',
        builder: (_, state) => StreamScreen(
          sessionId: state.pathParameters['sessionId']!,
          isCreator: state.uri.queryParameters['creator'] == '1',
        ),
      ),
      GoRoute(
        path: '/posts/:postId/comments',
        builder: (_, state) => CommentsScreen(postId: state.pathParameters['postId']!),
      ),
      GoRoute(
        path: '/profile/:username',
        builder: (_, state) => ProfileScreen(username: state.pathParameters['username']!),
      ),
      GoRoute(path: '/search',                 builder: (_, __) => const SearchScreen()),
      GoRoute(path: '/payments/wallet',        builder: (_, __) => const WalletScreen()),
      GoRoute(path: '/payments/topup',         builder: (_, __) => const TopUpScreen()),
      GoRoute(path: '/payments/subscriptions', builder: (_, __) => const SubscriptionsScreen()),
      GoRoute(path: '/payments/payout',        builder: (_, __) => const PayoutScreen()),
      GoRoute(
        path: '/dm/:conversationId',
        builder: (_, state) => DmScreen(
          conversationId: state.pathParameters['conversationId']!,
          otherUserName:  state.uri.queryParameters['name'] ?? 'Chat',
        ),
      ),

      // ── Main shell with bottom navigation ──────────────────────────────
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) =>
            AppShell(navigationShell: navigationShell),
        branches: [
          // Tab 0: Feed
          StatefulShellBranch(routes: [
            GoRoute(path: '/', builder: (_, __) => const FeedScreen()),
          ]),
          // Tab 1: Discover
          StatefulShellBranch(routes: [
            GoRoute(path: '/discover', builder: (_, __) => const DiscoverScreen()),
          ]),
          // Tab 2: Upload
          StatefulShellBranch(routes: [
            GoRoute(path: '/upload', builder: (_, __) => const UploadScreen()),
          ]),
          // Tab 3: Messages
          StatefulShellBranch(routes: [
            GoRoute(path: '/dm', builder: (_, __) => const ConversationsScreen()),
          ]),
          // Tab 4: My Profile
          StatefulShellBranch(routes: [
            GoRoute(path: '/me', builder: (_, __) => const MyProfileScreen()),
          ]),
        ],
      ),
    ],
  );
}

class _AuthNotifier extends ChangeNotifier {
  _AuthNotifier(Ref ref) {
    ref.listen(authSessionProvider, (_, __) => notifyListeners());
  }
}
