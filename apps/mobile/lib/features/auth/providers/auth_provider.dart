import 'dart:async';

import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/network/api_client.dart';

part 'auth_provider.g.dart';

/// Current Supabase [Session] — null when signed out.
@riverpod
Stream<Session?> authSession(AuthSessionRef ref) {
  return Supabase.instance.client.auth.onAuthStateChange
      .map((event) => event.session);
}

/// Convenience: true when a valid session exists.
@riverpod
bool isAuthenticated(IsAuthenticatedRef ref) {
  return ref.watch(authSessionProvider).valueOrNull != null;
}

/// The authenticated user's record from the `users` table (via API).
@riverpod
Future<UserProfile?> userProfile(UserProfileRef ref) async {
  final session = await ref.watch(authSessionProvider.future);
  if (session == null) return null;

  final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/me');
  final body = res.data?['data'] as Map<String, dynamic>?;
  final user = body?['user']    as Map<String, dynamic>?;
  if (user == null) return null;
  return UserProfile.fromMap({'id': session.user.id, ...user});
}

/// The authenticated user's public profile (username, bio, avatar) via API.
@riverpod
Future<CreatorProfile?> creatorProfile(CreatorProfileRef ref) async {
  final session = await ref.watch(authSessionProvider.future);
  if (session == null) return null;

  final res     = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/me');
  final body    = res.data?['data']    as Map<String, dynamic>?;
  final profile = body?['profile'] as Map<String, dynamic>?;
  return profile != null ? CreatorProfile.fromMap(profile) : null;
}

class UserProfile {
  final String id;
  final String role;
  final String kycStatus;
  final String operationalState;
  final String? countryCode;

  const UserProfile({
    required this.id,
    required this.role,
    required this.kycStatus,
    required this.operationalState,
    this.countryCode,
  });

  factory UserProfile.fromMap(Map<String, dynamic> map) => UserProfile(
        id:               map['id'] as String,
        role:             map['role'] as String? ?? 'viewer',
        kycStatus:        map['kyc_status'] as String? ?? 'none',
        operationalState: map['operational_state'] as String? ?? 'active',
        countryCode:      map['country_code'] as String?,
      );

  bool get isCreator      => role == 'creator' || role == 'admin';
  bool get kycApproved    => kycStatus == 'approved';
  bool get isActive       => operationalState == 'active';
  bool get needsOnboarding => false; // evaluated via creatorProfile nullness
}

class CreatorProfile {
  final String username;
  final String displayName;
  final String? bio;
  final String? avatarUrl;
  final bool isCreator;
  final Map<String, bool> onboardingProgress;

  const CreatorProfile({
    required this.username,
    required this.displayName,
    this.bio,
    this.avatarUrl,
    required this.isCreator,
    required this.onboardingProgress,
  });

  factory CreatorProfile.fromMap(Map<String, dynamic> map) {
    final raw = map['onboarding_progress'];
    final progress = <String, bool>{};
    if (raw is Map) {
      raw.forEach((k, v) {
        if (v is bool) progress[k as String] = v;
      });
    }
    return CreatorProfile(
      username:           map['username'] as String? ?? '',
      displayName:        map['display_name'] as String? ?? '',
      bio:                map['bio'] as String?,
      avatarUrl:          map['avatar_url'] as String?,
      isCreator:          map['is_creator'] as bool? ?? false,
      onboardingProgress: progress,
    );
  }
}
