/// RevenueCat service for Flutter.
///
/// Initialise once in main() after Supabase is ready, passing the
/// authenticated user's Supabase UUID as the App User ID so entitlements
/// are shared across all devices for the same account.
///
/// Project ID: proj1f4299ed
library;

import 'dart:io';

import 'package:purchases_flutter/purchases_flutter.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/config/env.dart';

// ── Entitlement IDs — must match what is configured in the RC dashboard ────────

/// Main paid access entitlement. Grants access to premium content.
const String kEntitlementPremium = 'premium';

/// Creator-tier entitlement. Unlocks creator tools and monetization features.
const String kEntitlementCreator = 'creator';

// ── Offering IDs ──────────────────────────────────────────────────────────────

/// Default offering shown on the paywall.
const String kOfferingDefault = 'default';

// ── RevenueCat service ────────────────────────────────────────────────────────

class RevenueCatService {
  RevenueCatService._();
  static final RevenueCatService instance = RevenueCatService._();

  bool _configured = false;

  /// Call once from main() after Supabase.initialize().
  Future<void> configure() async {
    if (_configured) return;

    final apiKey = Platform.isIOS
        ? Env.revenueCatApiKeyIos
        : Env.revenueCatApiKeyAndroid;

    if (apiKey.isEmpty) {
      // Skip silently in dev when keys aren't set.
      return;
    }

    await Purchases.setLogLevel(LogLevel.warn);

    final config = PurchasesConfiguration(apiKey)
      ..appUserID = null; // Set after login via logIn()

    await Purchases.configure(config);
    _configured = true;
  }

  /// Call immediately after the user signs in with Supabase.
  /// Uses the Supabase UUID as the RC App User ID for cross-platform sync.
  Future<void> logIn(String supabaseUserId) async {
    if (!_configured) return;
    await Purchases.logIn(supabaseUserId);
  }

  /// Call on sign-out to reset the RC identity.
  Future<void> logOut() async {
    if (!_configured) return;
    await Purchases.logOut();
  }

  // ── Offerings ───────────────────────────────────────────────────────────────

  /// Returns the default offering, or null if unavailable.
  Future<Offering?> getOffering([String offeringId = kOfferingDefault]) async {
    if (!_configured) return null;
    try {
      final offerings = await Purchases.getOfferings();
      return offerings.getOffering(offeringId) ?? offerings.current;
    } on PlatformException {
      return null;
    }
  }

  // ── Purchase ─────────────────────────────────────────────────────────────────

  /// Initiates a purchase for the given package. Returns the updated
  /// CustomerInfo on success, or throws [PurchasesErrorCode] on failure.
  Future<CustomerInfo> purchase(Package package) async {
    final result = await Purchases.purchasePackage(package);
    return result.customerInfo;
  }

  // ── Restore ──────────────────────────────────────────────────────────────────

  Future<CustomerInfo> restorePurchases() async {
    return Purchases.restorePurchases();
  }

  // ── Entitlement checks ────────────────────────────────────────────────────────

  Future<CustomerInfo?> getCustomerInfo() async {
    if (!_configured) return null;
    try {
      return await Purchases.getCustomerInfo();
    } on PlatformException {
      return null;
    }
  }

  /// Returns true if the user has an active premium entitlement.
  Future<bool> hasPremiumAccess() async {
    final info = await getCustomerInfo();
    return _isActive(info, kEntitlementPremium);
  }

  /// Returns true if the user has an active creator entitlement.
  Future<bool> hasCreatorAccess() async {
    final info = await getCustomerInfo();
    return _isActive(info, kEntitlementCreator);
  }

  bool _isActive(CustomerInfo? info, String entitlementId) {
    if (info == null) return false;
    return info.entitlements.active.containsKey(entitlementId);
  }

  // ── Customer info stream ──────────────────────────────────────────────────────

  /// Emits CustomerInfo whenever the subscription state changes.
  Stream<CustomerInfo> get customerInfoStream =>
      Purchases.customerInfoStream;
}
