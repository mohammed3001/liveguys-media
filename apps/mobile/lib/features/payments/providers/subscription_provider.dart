/// Riverpod providers for RevenueCat subscription state.
///
/// Follows the StateNotifier pattern used throughout this codebase
/// (no code-generation required — no build_runner dependency).
library;

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:purchases_flutter/purchases_flutter.dart';

import '../services/revenuecat_service.dart';

// ── CustomerInfo stream ───────────────────────────────────────────────────────

/// Streams live CustomerInfo updates from RevenueCat.
/// Rebuild any widget that depends on subscription state by watching this.
final customerInfoStreamProvider = StreamProvider<CustomerInfo>((ref) {
  return RevenueCatService.instance.customerInfoStream;
});

// ── Entitlement snapshot ──────────────────────────────────────────────────────

/// Fetches the current CustomerInfo snapshot (one-shot, not streamed).
final customerInfoProvider = FutureProvider<CustomerInfo?>((ref) {
  return RevenueCatService.instance.getCustomerInfo();
});

/// True when the user has an active premium entitlement.
final hasPremiumProvider = FutureProvider<bool>((ref) {
  return RevenueCatService.instance.hasPremiumAccess();
});

/// True when the user has an active creator entitlement.
final hasCreatorProvider = FutureProvider<bool>((ref) {
  return RevenueCatService.instance.hasCreatorAccess();
});

// ── Offerings ─────────────────────────────────────────────────────────────────

/// Fetches the default RevenueCat offering for the paywall screen.
final defaultOfferingProvider = FutureProvider<Offering?>((ref) {
  return RevenueCatService.instance.getOffering();
});

// ── Purchase state ────────────────────────────────────────────────────────────

class PurchaseState {
  final bool          isLoading;
  final CustomerInfo? customerInfo;
  final String?       error;

  const PurchaseState({
    this.isLoading   = false,
    this.customerInfo,
    this.error,
  });

  PurchaseState copyWith({
    bool?          isLoading,
    CustomerInfo?  customerInfo,
    String?        error,
  }) =>
      PurchaseState(
        isLoading:    isLoading    ?? this.isLoading,
        customerInfo: customerInfo ?? this.customerInfo,
        error:        error,
      );

  bool get isSuccess => customerInfo != null && !isLoading;
}

class PurchaseNotifier extends StateNotifier<PurchaseState> {
  PurchaseNotifier() : super(const PurchaseState());

  Future<void> purchase(Package package) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final info = await RevenueCatService.instance.purchase(package);
      state = state.copyWith(isLoading: false, customerInfo: info);
    } on PlatformException catch (e) {
      // PurchasesErrorCode.purchaseCancelledError — user tapped "cancel"
      final isCancelled = e.code == '1';
      state = state.copyWith(
        isLoading: false,
        error: isCancelled ? null : (e.message ?? 'Purchase failed'),
      );
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  Future<void> restore() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final info = await RevenueCatService.instance.restorePurchases();
      state = state.copyWith(isLoading: false, customerInfo: info);
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  void reset() => state = const PurchaseState();
}

final purchaseProvider =
    StateNotifierProvider<PurchaseNotifier, PurchaseState>((ref) {
  return PurchaseNotifier();
});
