// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'auth_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

String _$authSessionHash() => r'56172c9dbf3530d54790267b061bcb9c3d5967d9';

/// Current Supabase [Session] — null when signed out.
///
/// Copied from [authSession].
@ProviderFor(authSession)
final authSessionProvider = AutoDisposeStreamProvider<Session?>.internal(
  authSession,
  name: r'authSessionProvider',
  debugGetCreateSourceHash:
      const bool.fromEnvironment('dart.vm.product') ? null : _$authSessionHash,
  dependencies: null,
  allTransitiveDependencies: null,
);

@Deprecated('Will be removed in 3.0. Use Ref instead')
// ignore: unused_element
typedef AuthSessionRef = AutoDisposeStreamProviderRef<Session?>;
String _$isAuthenticatedHash() => r'b7f259d813e4ea9d6d98a326dca3a9eb4117bad8';

/// Convenience: true when a valid session exists.
///
/// Copied from [isAuthenticated].
@ProviderFor(isAuthenticated)
final isAuthenticatedProvider = AutoDisposeProvider<bool>.internal(
  isAuthenticated,
  name: r'isAuthenticatedProvider',
  debugGetCreateSourceHash: const bool.fromEnvironment('dart.vm.product')
      ? null
      : _$isAuthenticatedHash,
  dependencies: null,
  allTransitiveDependencies: null,
);

@Deprecated('Will be removed in 3.0. Use Ref instead')
// ignore: unused_element
typedef IsAuthenticatedRef = AutoDisposeProviderRef<bool>;
String _$userProfileHash() => r'1eef5a69320778521727465f566b67b53e5c98d9';

/// The authenticated user's record from the `users` table (via API).
///
/// Copied from [userProfile].
@ProviderFor(userProfile)
final userProfileProvider = AutoDisposeFutureProvider<UserProfile?>.internal(
  userProfile,
  name: r'userProfileProvider',
  debugGetCreateSourceHash:
      const bool.fromEnvironment('dart.vm.product') ? null : _$userProfileHash,
  dependencies: null,
  allTransitiveDependencies: null,
);

@Deprecated('Will be removed in 3.0. Use Ref instead')
// ignore: unused_element
typedef UserProfileRef = AutoDisposeFutureProviderRef<UserProfile?>;
String _$creatorProfileHash() => r'6cf6eafcb3ee5930423f99cedcbd91dd25151960';

/// The authenticated user's public profile (username, bio, avatar) via API.
///
/// Copied from [creatorProfile].
@ProviderFor(creatorProfile)
final creatorProfileProvider =
    AutoDisposeFutureProvider<CreatorProfile?>.internal(
  creatorProfile,
  name: r'creatorProfileProvider',
  debugGetCreateSourceHash: const bool.fromEnvironment('dart.vm.product')
      ? null
      : _$creatorProfileHash,
  dependencies: null,
  allTransitiveDependencies: null,
);

@Deprecated('Will be removed in 3.0. Use Ref instead')
// ignore: unused_element
typedef CreatorProfileRef = AutoDisposeFutureProviderRef<CreatorProfile?>;
// ignore_for_file: type=lint
// ignore_for_file: subtype_of_sealed_class, invalid_use_of_internal_member, invalid_use_of_visible_for_testing_member, deprecated_member_use_from_same_package
