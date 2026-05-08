import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shimmer/shimmer.dart';

import '../../../core/network/api_client.dart';

final _walletProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final res = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/payments/wallet');
  return res.data?['data'] as Map<String, dynamic>? ?? {};
});

class WalletScreen extends ConsumerStatefulWidget {
  const WalletScreen({super.key});

  @override
  ConsumerState<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends ConsumerState<WalletScreen> {
  List<Map<String, dynamic>> _txItems   = [];
  String? _nextCursor;
  bool    _txLoading    = true;
  bool    _txLoadingMore = false;
  bool    _txError      = false;

  @override
  void initState() {
    super.initState();
    _loadTx();
  }

  Future<void> _loadTx({bool refresh = false}) async {
    if (refresh) setState(() { _txLoading = true; _txError = false; _nextCursor = null; });
    try {
      final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/payments/transactions');
      final body = res.data?['data'] as Map<String, dynamic>?;
      final items   = (body?['items']     as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      final cursor  = body?['nextCursor'] as String?;
      if (mounted) {
        setState(() {
          _txItems    = items;
          _nextCursor = cursor;
          _txLoading  = false;
          _txError    = false;
        });
      }
    } catch (_) {
      if (mounted) { setState(() { _txLoading = false; _txError = true; }); }
    }
  }

  Future<void> _loadMoreTx() async {
    if (_txLoadingMore || _nextCursor == null) return;
    setState(() => _txLoadingMore = true);
    try {
      final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/payments/transactions',
        queryParameters: {'cursor': _nextCursor},
      );
      final body   = res.data?['data'] as Map<String, dynamic>?;
      final more   = (body?['items']     as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      final cursor = body?['nextCursor'] as String?;
      if (mounted) {
        setState(() {
          _txItems       = [..._txItems, ...more];
          _nextCursor    = cursor;
          _txLoadingMore = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _txLoadingMore = false);
    }
  }

  Future<void> _refreshAll() async {
    ref.invalidate(_walletProvider);
    await _loadTx(refresh: true);
  }

  Future<void> _openTopUp() async {
    await context.push('/payments/topup');
    if (mounted) _refreshAll();
  }

  Future<void> _openPayout() async {
    await context.push('/payments/payout');
    if (mounted) _refreshAll();
  }

  @override
  Widget build(BuildContext context) {
    final walletAsync = ref.watch(_walletProvider);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => context.pop(),
        ),
        title: const Text('Wallet', style: TextStyle(color: Colors.white)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: _refreshAll,
          ),
        ],
      ),
      body: walletAsync.when(
        loading: () => const _WalletSkeleton(),
        error:   (_, __) => _ErrorState(message: 'Could not load wallet', onRetry: () => ref.invalidate(_walletProvider)),
        data:    (wallet) {
          final credits = wallet['balance_credits']     as num? ?? 0;
          final payable = wallet['balance_payable_usd'] as num? ?? 0;

          return RefreshIndicator(
            color: const Color(0xFFE63946),
            onRefresh: _refreshAll,
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.all(16),
                  sliver: SliverList(
                    delegate: SliverChildListDelegate([
                      // Balance cards
                      Row(
                        children: [
                          Expanded(child: _BalanceCard(label: 'Credits', value: credits.toInt().toString(), icon: Icons.stars, color: const Color(0xFFE63946))),
                          const SizedBox(width: 12),
                          Expanded(child: _BalanceCard(label: 'Earnings (USD)', value: '\$${payable.toStringAsFixed(2)}', icon: Icons.attach_money, color: const Color(0xFF10B981))),
                        ],
                      ),
                      const SizedBox(height: 20),

                      // Action buttons
                      Row(
                        children: [
                          Expanded(child: _ActionButton(label: 'Top Up', icon: Icons.add_circle_outline, onTap: _openTopUp)),
                          const SizedBox(width: 12),
                          Expanded(child: _ActionButton(label: 'Payout', icon: Icons.payments_outlined, onTap: _openPayout)),
                        ],
                      ),
                      const SizedBox(height: 28),

                      const Text('Recent transactions', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 12),
                    ]),
                  ),
                ),

                // Transactions section
                if (_txLoading)
                  SliverList(
                    delegate: SliverChildBuilderDelegate(
                      (_, __) => const _TxTileSkeleton(),
                      childCount: 5,
                    ),
                  )
                else if (_txError)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 24),
                      child: _ErrorState(
                        message: 'Could not load transactions',
                        onRetry: () => _loadTx(refresh: true),
                      ),
                    ),
                  )
                else if (_txItems.isEmpty)
                  const SliverFillRemaining(
                    hasScrollBody: false,
                    child: Padding(
                      padding: EdgeInsets.symmetric(vertical: 40),
                      child: _NoTransactions(),
                    ),
                  )
                else ...[
                  SliverPadding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    sliver: SliverList(
                      delegate: SliverChildBuilderDelegate(
                        (_, i) => _TransactionTile(tx: _txItems[i]),
                        childCount: _txItems.length,
                      ),
                    ),
                  ),
                  if (_nextCursor != null)
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
                        child: TextButton(
                          onPressed: _txLoadingMore ? null : _loadMoreTx,
                          child: _txLoadingMore
                              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Color(0xFFE63946), strokeWidth: 2))
                              : const Text('Load more', style: TextStyle(color: Color(0xFFE63946))),
                        ),
                      ),
                    )
                  else
                    const SliverToBoxAdapter(child: SizedBox(height: 32)),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _BalanceCard extends StatelessWidget {
  final String   label;
  final String   value;
  final IconData icon;
  final Color    color;
  const _BalanceCard({required this.label, required this.value, required this.icon, required this.color});

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color:        const Color(0xFF111111),
      borderRadius: BorderRadius.circular(16),
      border:       Border.all(color: const Color(0xFF222222)),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, color: color, size: 24),
        const SizedBox(height: 12),
        Text(value, style: TextStyle(color: color, fontSize: 22, fontWeight: FontWeight.bold)),
        const SizedBox(height: 4),
        Text(label, style: const TextStyle(color: Colors.grey, fontSize: 12)),
      ],
    ),
  );
}

class _ActionButton extends StatelessWidget {
  final String   label;
  final IconData icon;
  final VoidCallback onTap;
  const _ActionButton({required this.label, required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) => Material(
    color:        const Color(0xFF1A1A1A),
    borderRadius: BorderRadius.circular(12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Container(
        height: 52,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFF333333)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: const Color(0xFFE63946), size: 20),
            const SizedBox(width: 8),
            Text(label, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    ),
  );
}

class _TransactionTile extends StatelessWidget {
  final Map<String, dynamic> tx;
  const _TransactionTile({required this.tx});

  @override
  Widget build(BuildContext context) {
    final type     = tx['operation_type'] as String? ?? tx['type'] as String? ?? 'unknown';
    final amount   = tx['amount']         as num?    ?? 0;
    final currency = tx['currency']       as String? ?? 'USD';
    final status   = tx['status']         as String? ?? 'completed';
    final dateStr  = tx['created_at']     as String?;
    final isCredit = type.contains('top_up') || type.contains('earning');
    final color    = isCredit ? const Color(0xFF10B981) : Colors.white;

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
            child: Icon(_typeIcon(type), color: const Color(0xFFE63946), size: 20),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(_typeLabel(type), style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500)),
                Row(
                  children: [
                    Text(_statusLabel(status), style: TextStyle(color: _statusColor(status), fontSize: 11)),
                    if (dateStr != null) ...[
                      const Text('  ·  ', style: TextStyle(color: Color(0xFF444444), fontSize: 11)),
                      Text(_formatDate(dateStr), style: const TextStyle(color: Color(0xFF555555), fontSize: 11)),
                    ],
                  ],
                ),
              ],
            ),
          ),
          Text(
            '${isCredit ? '+' : '-'}${amount.toStringAsFixed(2)} $currency',
            style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 14),
          ),
        ],
      ),
    );
  }

  IconData _typeIcon(String t) {
    if (t.contains('top_up'))    return Icons.add_circle_outline;
    if (t.contains('gift'))      return Icons.card_giftcard;
    if (t.contains('subscribe')) return Icons.star;
    if (t.contains('payout'))    return Icons.payments_outlined;
    return Icons.swap_horiz;
  }

  String _typeLabel(String t) {
    if (t.contains('top_up'))    return 'Top up';
    if (t.contains('gift'))      return 'Gift sent';
    if (t.contains('subscribe')) return 'Subscription';
    if (t.contains('payout'))    return 'Payout';
    return t.replaceAll('_', ' ');
  }

  String _statusLabel(String s) => s[0].toUpperCase() + s.substring(1).toLowerCase();

  Color _statusColor(String s) {
    switch (s.toLowerCase()) {
      case 'completed': return const Color(0xFF10B981);
      case 'pending':   return Colors.orange;
      case 'failed':    return Colors.red;
      default:          return Colors.grey;
    }
  }

  String _formatDate(String iso) {
    try {
      final dt = DateTime.parse(iso).toLocal();
      return '${dt.day}/${dt.month}/${dt.year}';
    } catch (_) { return ''; }
  }
}

class _NoTransactions extends StatelessWidget {
  const _NoTransactions();
  @override
  Widget build(BuildContext context) => const Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(Icons.receipt_long_outlined, color: Colors.grey, size: 40),
        SizedBox(height: 12),
        Text('No transactions yet', style: TextStyle(color: Colors.grey, fontSize: 15)),
        SizedBox(height: 4),
        Text('Top up credits to get started', style: TextStyle(color: Color(0xFF444444), fontSize: 13)),
      ],
    ),
  );
}

class _ErrorState extends StatelessWidget {
  final String       message;
  final VoidCallback onRetry;
  const _ErrorState({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.error_outline, color: Colors.grey, size: 48),
        const SizedBox(height: 12),
        Text(message, style: const TextStyle(color: Colors.grey)),
        const SizedBox(height: 16),
        TextButton(onPressed: onRetry, child: const Text('Retry', style: TextStyle(color: Color(0xFFE63946)))),
      ],
    ),
  );
}

class _WalletSkeleton extends StatelessWidget {
  const _WalletSkeleton();

  @override
  Widget build(BuildContext context) => Shimmer.fromColors(
    baseColor:      const Color(0xFF1A1A1A),
    highlightColor: const Color(0xFF2A2A2A),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(child: Container(height: 90, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)))),
            const SizedBox(width: 12),
            Expanded(child: Container(height: 90, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)))),
          ]),
          const SizedBox(height: 20),
          Row(children: [
            Expanded(child: Container(height: 52, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)))),
            const SizedBox(width: 12),
            Expanded(child: Container(height: 52, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)))),
          ]),
          const SizedBox(height: 28),
          Container(width: 160, height: 16, color: Colors.white),
          const SizedBox(height: 12),
          ...List.generate(5, (_) => const _TxTileSkeleton()),
        ],
      ),
    ),
  );
}

class _TxTileSkeleton extends StatelessWidget {
  const _TxTileSkeleton();

  @override
  Widget build(BuildContext context) => Container(
    margin:  const EdgeInsets.only(bottom: 8),
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color:        const Color(0xFF111111),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Row(
      children: [
        Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.05), borderRadius: BorderRadius.circular(10))),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(width: 100, height: 12, color: Colors.white.withValues(alpha: 0.05)),
              const SizedBox(height: 6),
              Container(width: 60, height: 10, color: Colors.white.withValues(alpha: 0.05)),
            ],
          ),
        ),
        Container(width: 60, height: 14, color: Colors.white.withValues(alpha: 0.05)),
      ],
    ),
  );
}
