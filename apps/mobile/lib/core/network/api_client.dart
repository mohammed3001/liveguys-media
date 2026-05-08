import 'package:dio/dio.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../config/env.dart';

/// Singleton Dio instance with:
///  - Automatic Bearer token injection from Supabase session
///  - 401 → token refresh → retry once
///  - Consistent error envelope unwrapping
///  - Sane timeouts
class ApiClient {
  ApiClient._();
  static final ApiClient instance = ApiClient._();

  late final Dio _dio = _buildDio();

  Dio get dio => _dio;

  Dio _buildDio() {
    final dio = Dio(BaseOptions(
      baseUrl:        Env.apiUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 30),
      sendTimeout:    const Duration(minutes: 10), // large for uploads
      contentType:    'application/json',
    ));

    dio.interceptors.addAll([
      _TokenInterceptor(dio),
      _ErrorInterceptor(),
      LogInterceptor(requestBody: false, responseBody: false),
    ]);

    return dio;
  }
}

/// Injects Authorization header and retries once after a 401 with a fresh token.
class _TokenInterceptor extends Interceptor {
  _TokenInterceptor(this._dio);
  final Dio _dio;

  @override
  void onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) {
    final session = Supabase.instance.client.auth.currentSession;
    if (session != null) {
      options.headers['Authorization'] = 'Bearer ${session.accessToken}';
    }
    handler.next(options);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) async {
    if (err.response?.statusCode == 401) {
      // Attempt silent token refresh
      try {
        final refreshed = await Supabase.instance.client.auth.refreshSession();
        final newToken  = refreshed.session?.accessToken;
        if (newToken != null) {
          final opts = err.requestOptions;
          opts.headers['Authorization'] = 'Bearer $newToken';
          final retry = await _dio.fetch<dynamic>(opts);
          return handler.resolve(retry);
        }
      } catch (_) {
        // Refresh failed — sign out and surface the 401
        await Supabase.instance.client.auth.signOut();
      }
    }
    handler.next(err);
  }
}

/// Normalises server error envelopes into human-readable messages.
class _ErrorInterceptor extends Interceptor {
  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final data = err.response?.data;
    if (data is Map) {
      final errMap = data['error'];
      if (errMap is Map) {
        final message = errMap['message'] as String? ?? 'An error occurred';
        final code    = errMap['code']    as String? ?? 'UNKNOWN';
        handler.next(DioException(
          requestOptions: err.requestOptions,
          response:       err.response,
          type:           err.type,
          error:          ApiError(code: code, message: message),
        ));
        return;
      }
    }
    handler.next(err);
  }
}

class ApiError {
  const ApiError({required this.code, required this.message});
  final String code;
  final String message;

  @override
  String toString() => '[$code] $message';
}

/// Typed wrapper for API calls. Returns [ApiResult] — no try/catch needed at
/// call sites. Errors are surfaced as [ApiResult.failure].
typedef ApiResult<T> = ({T? data, ApiError? error});

extension DioApiX on Dio {
  Future<ApiResult<T>> safeGet<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    T Function(dynamic json)? mapper,
  }) async {
    try {
      final res = await get<dynamic>(path, queryParameters: queryParameters);
      final data = res.data?['data'];
      return (data: mapper != null ? mapper(data) : data as T?, error: null);
    } on DioException catch (e) {
      return (data: null, error: e.error is ApiError ? e.error as ApiError : ApiError(code: 'NETWORK', message: e.message ?? 'Network error'));
    }
  }

  Future<ApiResult<T>> safePost<T>(
    String path, {
    dynamic data,
    T Function(dynamic json)? mapper,
  }) async {
    try {
      final res = await post<dynamic>(path, data: data);
      final body = res.data?['data'];
      return (data: mapper != null ? mapper(body) : body as T?, error: null);
    } on DioException catch (e) {
      return (data: null, error: e.error is ApiError ? e.error as ApiError : ApiError(code: 'NETWORK', message: e.message ?? 'Network error'));
    }
  }
}
