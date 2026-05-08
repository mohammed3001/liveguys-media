import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shimmer/shimmer.dart';

import '../../../core/network/api_client.dart';

const double _kMinPayout = 20.0;

const _kGateways = [
  _Gateway(code: 'stripe',  label: 'Stripe',  icon: Icons.credit_card),
  _Gateway(code: 'paypal',  label: 'PayPal',  icon: Icons.account_balance_wallet_outlined),
  _Gateway(code: 'crypto',  label: 'Crypto',  icon: Icons.currency_bitcoin),
];

class _Gateway {
  final String   code;
  final String   label;
  final IconData icon;
  const _Gateway({required this.code, required this.label, required this.icon});
}

final _payoutDataProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final results = await Future.wait([
    ApiClient.instance.dio.get<Map<String, dynamic>>('/api/payments/wallet'),
    ApiClient.instance.dio.get<Map<String, dynamic>>('/api/payouts'),
  ]);
  final wallet  = results[0].data?['data'] as Map<String, dynamic>? ?? {};
  final payouts = results[1].data?['data'] as List<dynamic>? ?? [];
  return {'wallet': wallet, 'payouts': payouts};
});

class PayoutScreen extends ConsumerStatefulWidget {
  const PayoutScreen({super.key});

  @override
  ConsumerState<PayoutScreen> createState() => _PayoutScreenState();
}

class _PayoutScreenState extends ConsumerState<PayoutScreen> {
  final _amountCtrl = TextEditingController();
  String  _gateway   = 'stripe';
  bool    _requesting = false;
  String? _error;

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  Future<void> _request(double available) async {
    if (_requesting) return;

    final raw    = _amountCtrl.text.trim();
    final amount = double.tryParse(raw);

    if (raw.isEmpty || amount == null || amount <= 0) {
      setState(() => _error = 'Enter a valid amount');
      return;
    }
    if (amount < _kMinPayout) {
      setState(() => _error = 'Minimum payout is \$${_kMinPayout.toStringAsFixed(2)}');
      return;
    }
    if (amount > available) {
      setState(() => _error = 'Amount exceeds available balance (\$${available.toStringAsFixed(2)})');
      return;
    }

    setState(() { _requesting = true; _error = null; });
    try {
      await ApiClient.instance.dio.post<void>(
        '/api/payouts',
        data: {'amountUsd': amount, 'gatewayCode': _gateway, 'currency': 'USD'},
      );
      _amountCtrl.clear();
      ref.invalidate(_payoutDataProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Payout requested — processing in 1–3 business days.'),
            backgroundColor: Color(0xFF10B981),
          ),
        );
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Request failed. Please try again.');
    } finally {
      if (mounted) setState(() => _requesting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(_payoutDataProvider);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => context.pop(),
        ),
        title: const Text('Earnings & Payouts', style: TextStyle(color: Colors.white)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: () => ref.invalidate(_payoutDataProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const _PayoutSkeleton(),
        error:   (_, __) => _ErrorState(onRetry: () => ref.invalidate(_payoutDataProvider)),
        data: (data) {
          final wallet    = data['wallet'] as Map<String, dynamic>;
          final payouts   = data['payouts'] as List<dynamic>;
          final available = (wallet['balance_payable_usd'] as num? ?? 0).toDouble();

          return SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Balance card
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF1A0A0A), Color(0xFF2A1010)],
                      begin: Alignment.topLeft, end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFFE63946).withValues(alpha: 0.3)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Available to withdraw', style: TextStyle(color: Colors.grey, fontSize: 13)),
                      const SizedBox(height: 8),
                      Text('\$${available.toStringAsFixed(2)}', style: const TextStyle(color: Colors.white, fontSize: 32, fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      const Text('USD · Minimum payout: \$20.00', style: TextStyle(color: Colors.grey, fontSize: 11)),
                    ],
                  ),
                ),

                const SizedBox(height: 24),

                // Request payout form
                const Text('Request payout', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 12),

                TextField(
                  controller: _amountCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  style: const TextStyle(color: Colors.white),
                  onChanged: (_) => setState(() => _error = null),
                  decoration: _inputDecoration('Amount (USD)').copyWith(
                    prefixText: '\$ ',
                    prefixStyle: const TextStyle(color: Colors.grey),
                    helperText: 'Minimum \$${_kMinPayout.toStringAsFixed(2)}',
                    helperStyle: const TextStyle(color: Color(0xFF444444), fontSize: 11),
                  ),
                ),
                const SizedBox(height: 10),

                // Gateway selector
                const Text('Payout method', style: TextStyle(color: Colors.grey, fontSize: 12)),
                const SizedBox(height: 8),
                Row(
                  children: _kGateways.map((g) {
                    final selected = g.code == _gateway;
                    return Expanded(
                      child: GestureDetector(
                        onTap: _requesting ? null : () => setState(() => _gateway = g.code),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 150),
                          margin: const EdgeInsets.only(right: 8),
                          padding: const EdgeInsets.symmetric(vertical: 12),
                          decoration: BoxDecoration(
                            color:        selected ? const Color(0xFFE63946).withValues(alpha: 0.12) : const Color(0xFF111111),
                            borderRadius: BorderRadius.circular(10),
                            border:       Border.all(
                              color: selected ? const Color(0xFFE63946) : const Color(0xFF333333),
                              width: selected ? 1.5 : 1,
                            ),
                          ),
                          child: Column(
                            children: [
                              Icon(g.icon, color: selected ? const Color(0xFFE63946) : Colors.grey, size: 20),
                              const SizedBox(height: 4),
                              Text(g.label, style: TextStyle(color: selected ? Colors.white : Colors.grey, fontSize: 11, fontWeight: FontWeight.w500)),
                            ],
                          ),
                        ),
                      ),
                    );
                  }).toList(),
                ),

                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color:        Colors.red.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                      border:       Border.all(color: Colors.red.withValues(alpha: 0.3)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.error_outline, color: Colors.red, size: 16),
                        const SizedBox(width: 8),
                        Expanded(child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13))),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  height: 52,
                  child: ElevatedButton(
                    onPressed: _requesting ? null : () => _request(available),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFE63946),
                      foregroundColor: Colors.white,
                      disabledBackgroundColor: const Color(0xFFE63946).withValues(alpha: 0.5),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: _requesting
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                        : const Text('Request payout', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                  ),
                ),

                if (payouts.isNotEmpty) ...[
                  const SizedBox(height: 28),
                  const Text('Payout history', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 12),
                  ...payouts.map((p) => _PayoutTile(payout: p as Map<String, dynamic>)),
                ] else ...[
                  const SizedBox(height: 28),
                  const Center(
                    child: Column(
                      children: [
                        Icon(Icons.payments_outlined, color: Color(0xFF333333), size: 36),
                        SizedBox(height: 8),
                        Text('No payouts yet', style: TextStyle(color: Color(0xFF444444), fontSize: 13)),
                      ],
                    ),
                  ),
                ],

                const SizedBox(height: 40),
              ],
            ),
          );
        },
      ),
    );
  }

  InputDecoration _inputDecoration(String label) => InputDecoration(
    labelText:     label,
    labelStyle:    const TextStyle(color: Colors.grey),
    filled:        true,
    fillColor:     const Color(0xFF111111),
    border:        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE63946))),
    errorBorder:   OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Colors.red)),
  );
}

class _PayoutTile extends StatelessWidget {
  final Map<String, dynamic> payout;
  const _PayoutTile({required this.payout});

  @override
  Widget build(BuildContext context) {
    final amount  = payout['amount_usd']   as num?    ?? 0;
    final status  = payout['status']       as String? ?? 'pending';
    final gateway = payout['gateway_code'] as String? ?? '-';
    final date    = payout['created_at']   as String?;

    return Container(
      margin:  const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color:        const Color(0xFF111111),
        borderRadius: BorderRadius.circular(12),
        border:       Border.all(color: const Color(0xFF1E1E1E)),
      ),
      child: Row(
        children: [
          Container(
            width: 40, height: 40,
            decoration: BoxDecoration(color: const Color(0xFF1A1A1A), borderRadius: BorderRadius.circular(10)),
            child: const Icon(Icons.payments_outlined, color: Color(0xFF10B981), size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('\$${amount.toStringAsFixed(2)} USD via ${gateway.toUpperCase()}', style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500)),
                if (date != null)
                  Text(_formatDate(date), style: const TextStyle(color: Colors.grey, fontSize: 11)),
              ],
            ),
          ),
          _StatusBadge(status),
        ],
      ),
    );
  }

  String _formatDate(String iso) {
    try {
      final dt = DateTime.parse(iso);
      return '${dt.day}/${dt.month}/${dt.year}';
    } catch (_) { return iso; }
  }
}

class _StatusBadge extends StatelessWidget {
  final String status;
  const _StatusBadge(this.status);

  @override
  Widget build(BuildContext context) {
    final Color color;
    switch (status.toLowerCase()) {
      case 'completed': color = const Color(0xFF10B981); break;
      case 'pending':   color = Colors.orange;           break;
      case 'failed':    color = Colors.red;              break;
      default:          color = Colors.grey;
    }
    final label = status[0].toUpperCase() + status.substring(1);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color:        color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border:       Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(label, style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.w600)),
    );
  }
}

class _ErrorState extends StatelessWidget {
  final VoidCallback onRetry;
  const _ErrorState({required this.onRetry});

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.error_outline, color: Colors.grey, size: 48),
        const SizedBox(height: 12),
        const Text('Could not load payout data', style: TextStyle(color: Colors.grey)),
        const SizedBox(height: 16),
        TextButton(onPressed: onRetry, child: const Text('Retry', style: TextStyle(color: Color(0xFFE63946)))),
      ],
    ),
  );
}

class _PayoutSkeleton extends StatelessWidget {
  const _PayoutSkeleton();

  @override
  Widget build(BuildContext context) => Shimmer.fromColors(
    baseColor:      const Color(0xFF1A1A1A),
    highlightColor: const Color(0xFF2A2A2A),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(height: 100, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16))),
          const SizedBox(height: 24),
          Container(width: 120, height: 16, color: Colors.white),
          const SizedBox(height: 12),
          Container(height: 56, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12))),
          const SizedBox(height: 10),
          Row(children: List.generate(3, (_) => Expanded(child: Container(margin: const EdgeInsets.only(right: 8), height: 64, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)))))),
          const SizedBox(height: 16),
          Container(height: 52, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12))),
        ],
      ),
    ),
  );
}
