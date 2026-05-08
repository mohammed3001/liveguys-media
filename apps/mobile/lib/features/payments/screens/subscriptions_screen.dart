import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shimmer/shimmer.dart';

import '../../../core/network/api_client.dart';

final _subscriptionsProvider = FutureProvider<List<Map<String, dynamic>>>((ref) async {
  final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/subscriptions');
  final list = res.data?['data'] as List<dynamic>? ?? [];
  return list.cast<Map<String, dynamic>>();
});

class SubscriptionsScreen extends ConsumerWidget {
  const SubscriptionsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_subscriptionsProvider);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: () => context.pop(),
        ),
        title: const Text('My Subscriptions', style: TextStyle(color: Colors.white)),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: () => ref.invalidate(_subscriptionsProvider),
          ),
        ],
      ),
      body: async.when(
        loading: () => const _SubscriptionsSkeleton(),
        error:   (_, __) => _ErrorState(onRetry: () => ref.invalidate(_subscriptionsProvider)),
        data:    (subs) => RefreshIndicator(
          color: const Color(0xFFE63946),
          onRefresh: () async => ref.invalidate(_subscriptionsProvider),
          child: subs.isEmpty
              ? const _EmptyState()
              : ListView.builder(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  itemCount: subs.length,
                  itemBuilder: (_, i) => _SubscriptionCard(sub: subs[i], ref: ref),
                ),
        ),
      ),
    );
  }
}

class _SubscriptionCard extends StatefulWidget {
  final Map<String, dynamic> sub;
  final WidgetRef ref;
  const _SubscriptionCard({required this.sub, required this.ref});

  @override
  State<_SubscriptionCard> createState() => _SubscriptionCardState();
}

class _SubscriptionCardState extends State<_SubscriptionCard> {
  bool _cancelling = false;

  Future<void> _cancel(String creatorId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF111111),
        title:   const Text('Cancel subscription?', style: TextStyle(color: Colors.white)),
        content: const Text("You'll lose access to this creator's exclusive content.", style: TextStyle(color: Colors.grey)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Keep', style: TextStyle(color: Colors.grey))),
          TextButton(onPressed: () => Navigator.pop(context, true),  child: const Text('Cancel subscription', style: TextStyle(color: Colors.red))),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _cancelling = true);
    try {
      await ApiClient.instance.dio.delete<void>('/api/subscriptions/$creatorId');
      widget.ref.invalidate(_subscriptionsProvider);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Failed to cancel. Please try again.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final sub       = widget.sub;
    final creator   = sub['creator']     as Map<String, dynamic>? ?? {};
    final tier      = sub['tier']        as Map<String, dynamic>? ?? {};
    final creatorId = (sub['creator_id'] ?? creator['id']) as String?;
    final avatar    = creator['avatar_url']  as String?;
    final username  = creator['username']    as String? ?? 'creator';
    final display   = creator['display_name'] as String? ?? username;
    final price     = tier['price_usd']  as num? ?? sub['price_usd'] as num? ?? 0;
    final status    = sub['status']      as String? ?? 'active';
    final renewAt   = sub['renews_at']   as String?;
    final expiresAt = sub['expires_at']  as String?;

    final isActive    = status == 'active';
    final isExpired   = status == 'expired';
    final isCancelled = status == 'cancelled';

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color:        const Color(0xFF111111),
        borderRadius: BorderRadius.circular(16),
        border:       Border.all(color: const Color(0xFF222222)),
      ),
      child: Row(
        children: [
          GestureDetector(
            onTap: () => context.push('/profile/$username'),
            child: CircleAvatar(
              radius: 28,
              backgroundColor: const Color(0xFF333333),
              backgroundImage: avatar != null ? CachedNetworkImageProvider(avatar) : null,
              child: avatar == null ? const Icon(Icons.person, color: Colors.grey, size: 28) : null,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(display, style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
                Text('@$username', style: const TextStyle(color: Colors.grey, fontSize: 12)),
                const SizedBox(height: 4),
                Row(
                  children: [
                    _StatusBadge(status),
                    const SizedBox(width: 8),
                    Text('\$${price.toStringAsFixed(2)}/mo', style: const TextStyle(color: Colors.grey, fontSize: 12)),
                  ],
                ),
                if (isActive && renewAt != null)
                  Text('Renews ${_formatDate(renewAt)}', style: const TextStyle(color: Colors.grey, fontSize: 11)),
                if (isExpired && expiresAt != null)
                  Text('Expired ${_formatDate(expiresAt)}', style: const TextStyle(color: Colors.orange, fontSize: 11)),
                if (isCancelled)
                  const Text('Cancelled — access ends at billing period', style: TextStyle(color: Colors.red, fontSize: 11)),
              ],
            ),
          ),
          if (isActive && creatorId != null)
            _cancelling
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFFE63946)))
                : TextButton(
                    onPressed: () => _cancel(creatorId),
                    style: TextButton.styleFrom(foregroundColor: Colors.red),
                    child: const Text('Cancel', style: TextStyle(fontSize: 12)),
                  ),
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
      case 'active':    color = const Color(0xFF10B981); break;
      case 'cancelled': color = Colors.red;              break;
      case 'expired':   color = Colors.orange;           break;
      case 'pending':   color = Colors.yellow;           break;
      default:          color = Colors.grey;
    }
    final label = status[0].toUpperCase() + status.substring(1);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color:        color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(4),
        border:       Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(label, style: TextStyle(color: color, fontSize: 10, fontWeight: FontWeight.w600)),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    physics: const AlwaysScrollableScrollPhysics(),
    child: SizedBox(
      height: MediaQuery.of(context).size.height * 0.6,
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.star_border, color: Colors.grey, size: 56),
            const SizedBox(height: 16),
            const Text('No subscriptions yet', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            const Text(
              'Subscribe to creators to unlock exclusive content.',
              style: TextStyle(color: Colors.grey, fontSize: 13),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            OutlinedButton(
              onPressed: () => context.go('/'),
              style: OutlinedButton.styleFrom(
                side:  const BorderSide(color: Color(0xFFE63946)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              child: const Text('Browse creators', style: TextStyle(color: Color(0xFFE63946))),
            ),
          ],
        ),
      ),
    ),
  );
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
        const Text('Could not load subscriptions', style: TextStyle(color: Colors.grey)),
        const SizedBox(height: 16),
        TextButton(onPressed: onRetry, child: const Text('Retry', style: TextStyle(color: Color(0xFFE63946)))),
      ],
    ),
  );
}

class _SubscriptionsSkeleton extends StatelessWidget {
  const _SubscriptionsSkeleton();

  @override
  Widget build(BuildContext context) => Shimmer.fromColors(
    baseColor:      const Color(0xFF1A1A1A),
    highlightColor: const Color(0xFF2A2A2A),
    child: ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: 5,
      itemBuilder: (_, __) => Container(
        margin:  const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        height:  96,
        decoration: BoxDecoration(color: const Color(0xFF111111), borderRadius: BorderRadius.circular(16)),
        child: Row(
          children: [
            Container(width: 56, height: 56, decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white)),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(width: 120, height: 12, color: Colors.white),
                  const SizedBox(height: 6),
                  Container(width: 80,  height: 10, color: Colors.white),
                  const SizedBox(height: 6),
                  Container(width: 60,  height: 10, color: Colors.white),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
