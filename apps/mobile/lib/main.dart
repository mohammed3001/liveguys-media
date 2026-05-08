import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:sentry_flutter/sentry_flutter.dart';
import 'package:firebase_core/firebase_core.dart';

import 'core/navigation/navigation_service.dart';
import 'core/router/app_router.dart';
import 'core/config/env.dart';
import 'core/database/app_database.dart';
import 'core/services/push_service.dart';
import 'core/services/permission_service.dart';
import 'core/theme/app_theme.dart';
import 'features/upload/services/upload_queue.dart';
import 'features/payments/services/revenuecat_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Local DB must be ready before UploadQueue restores jobs
  await AppDatabase.init();

  await Firebase.initializeApp();
  await PushService.instance.initialize();
  await Supabase.initialize(
    url:     Env.supabaseUrl,
    anonKey: Env.supabaseAnonKey,
  );

  // RevenueCat — configure before any subscription check runs.
  await RevenueCatService.instance.configure();

  // Keep RC identity in sync with Supabase auth state.
  // Uses the Supabase UUID as the RC App User ID so entitlements are shared
  // across all platforms (mobile + web) for the same account.
  Supabase.instance.client.auth.onAuthStateChange.listen((event) {
    final userId = event.session?.user.id;
    if (userId != null) {
      RevenueCatService.instance.logIn(userId);
    } else {
      RevenueCatService.instance.logOut();
    }
  });

  // Restore upload jobs that were pending when the app was last killed
  UploadQueue.instance.restoreFromDisk();

  // Non-blocking: ask for notification permission after app is shown
  PermissionService.instance.requestNotifications().ignore();

  await SentryFlutter.init(
    (options) {
      options.dsn         = Env.sentryDsn;
      options.environment = Env.appEnv;
    },
    appRunner: () => runApp(const ProviderScope(child: LiveguysApp())),
  );
}

class LiveguysApp extends ConsumerWidget {
  const LiveguysApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    NavigationService.instance.setRouter(router);
    return MaterialApp.router(
      title: 'liveguys',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.dark,
      routerConfig: router,
    );
  }
}
