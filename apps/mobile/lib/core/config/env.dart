// Environment configuration — values injected at build time via --dart-define
// Example: flutter run --dart-define=SUPABASE_URL=https://...
// Dev defaults use 10.0.2.2 = host machine address from Android emulator

class Env {
  static const String appEnv = String.fromEnvironment('APP_ENV', defaultValue: 'development');
  static const String supabaseUrl = String.fromEnvironment('SUPABASE_URL',
      defaultValue: 'http://10.0.2.2:54321');
  static const String supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY',
      defaultValue: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRFA0NiK7kyqd7IkQnRGFTcZe6p0OMoGS7rOPFLHhHc');
  static const String apiUrl = String.fromEnvironment('API_URL',
      defaultValue: 'http://10.0.2.2:4800');
  static const String livekitUrl = String.fromEnvironment('LIVEKIT_WS_URL');
  static const String sentryDsn = String.fromEnvironment('SENTRY_DSN_MOBILE');
  static const String diditClientId = String.fromEnvironment('DIDIT_CLIENT_ID');

  // RevenueCat — public API key (safe to include in client builds).
  // iOS key and Android key are separate in the RC dashboard.
  static const String revenueCatApiKeyIos = String.fromEnvironment('REVENUECAT_API_KEY_IOS');
  static const String revenueCatApiKeyAndroid = String.fromEnvironment('REVENUECAT_API_KEY_ANDROID');
}
