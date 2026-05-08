import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/status_badge.dart';

// ─── Data model ──────────────────────────────────────────────────────────────

class _DiscoverData {
  final List<Map<String, dynamic>> liveNow;
  final List<Map<String, dynamic>> trendingPosts;
  final List<Map<String, dynamic>> featuredCreators;
  final List<Map<String, dynamic>> featuredPosts;

  const _DiscoverData({
    required this.liveNow,
    required this.trendingPosts,
    required this.featuredCreators,
    required this.featuredPosts,
  });
}

// ─── Provider ────────────────────────────────────────────────────────────────

final _discoverProvider = FutureProvider<_DiscoverData>((ref) async {
  final res = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/discover');
  final data = res.data?['data'] as Map<String, dynamic>? ?? {};

  List<Map<String, dynamic>> asList(String key) =>
      ((data[key] as List?) ?? []).cast<Map<String, dynamic>>();

  return _DiscoverData(
    liveNow:          asList('live_now'),
    trendingPosts:    asList('trending_posts'),
    featuredCreators: asList('featured_creators'),
    featuredPosts:    asList('featured_posts'),
  );
});

// ─── Screen ──────────────────────────────────────────────────────────────────

class DiscoverScreen extends ConsumerWidget {
  const DiscoverScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(_discoverProvider);

    return Scaffold(
      backgroundColor: AppColors.bgBase,
      body: state.when(
        loading: () => const Center(child: CircularProgressIndicator(color: AppColors.brandPurple)),
        error:   (_, __) => _ErrorView(onRetry: () => ref.refresh(_discoverProvider)),
        data:    (data) => _DiscoverBody(data: data),
      ),
    );
  }
}

// ─── Body ────────────────────────────────────────────────────────────────────

class _DiscoverBody extends StatelessWidget {
  const _DiscoverBody({required this.data});
  final _DiscoverData data;

  @override
  Widget build(BuildContext context) {
    return CustomScrollView(
      slivers: [
        // AppBar
        SliverAppBar(
          backgroundColor: AppColors.bgBase,
          floating: true,
          pinned:   false,
          title: const Text('Discover', style: TextStyle(fontWeight: FontWeight.bold)),
          centerTitle: false,
          actions: [
            IconButton(
              icon: const Icon(Icons.search),
              onPressed: () => context.push('/search'),
            ),
          ],
        ),

        // ── Live Now ─────────────────────────────────────────────
        if (data.liveNow.isNotEmpty) ...[
          _SectionHeader(
            title:    'Live Now',
            badge:    '${data.liveNow.length}',
            badgeColor: Colors.red,
          ),
          SliverToBoxAdapter(
            child: SizedBox(
              height: 180,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemCount: data.liveNow.length,
                itemBuilder: (context, i) => _LiveCard(row: data.liveNow[i]),
              ),
            ),
          ),
          const SliverToBoxAdapter(child: SizedBox(height: 24)),
        ],

        // ── Featured Creators ─────────────────────────────────────
        if (data.featuredCreators.isNotEmpty) ...[
          const _SectionHeader(title: 'Featured Creators'),
          SliverToBoxAdapter(
            child: SizedBox(
              height: 104,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                separatorBuilder: (_, __) => const SizedBox(width: 14),
                itemCount: data.featuredCreators.length,
                itemBuilder: (context, i) => _CreatorChip(row: data.featuredCreators[i]),
              ),
            ),
          ),
          const SliverToBoxAdapter(child: SizedBox(height: 24)),
        ],

        // ── Featured Posts ────────────────────────────────────────
        if (data.featuredPosts.isNotEmpty) ...[
          const _SectionHeader(title: 'Featured'),
          SliverToBoxAdapter(
            child: SizedBox(
              height: 220,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                separatorBuilder: (_, __) => const SizedBox(width: 10),
                itemCount: data.featuredPosts.length,
                itemBuilder: (context, i) => _PostCard(row: data.featuredPosts[i], wide: true),
              ),
            ),
          ),
          const SliverToBoxAdapter(child: SizedBox(height: 24)),
        ],

        // ── Trending Posts grid ───────────────────────────────────
        if (data.trendingPosts.isNotEmpty) ...[
          const _SectionHeader(title: 'Trending'),
          SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 2),
            sliver: SliverGrid(
              delegate: SliverChildBuilderDelegate(
                (context, i) => _PostTile(row: data.trendingPosts[i]),
                childCount: data.trendingPosts.length,
              ),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount:   3,
                mainAxisSpacing:  2,
                crossAxisSpacing: 2,
                childAspectRatio: 9 / 16,
              ),
            ),
          ),
        ],

        const SliverToBoxAdapter(child: SizedBox(height: 32)),
      ],
    );
  }
}

// ─── Section header ──────────────────────────────────────────────────────────

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, this.badge, this.badgeColor});
  final String  title;
  final String? badge;
  final Color?  badgeColor;

  @override
  Widget build(BuildContext context) {
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
        child: Row(
          children: [
            Text(
              title,
              style: const TextStyle(
                color:      Colors.white,
                fontSize:   16,
                fontWeight: FontWeight.bold,
              ),
            ),
            if (badge != null) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color:        badgeColor ?? AppColors.brandPurple,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  badge!,
                  style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// ─── Live card ───────────────────────────────────────────────────────────────

class _LiveCard extends StatelessWidget {
  const _LiveCard({required this.row});
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final thumb       = row['thumbnail_url'] as String?;
    final title       = row['title']         as String? ?? 'Live Stream';
    final viewers     = row['viewer_count']  as int?    ?? 0;
    final profile     = row['profiles']      as Map<String, dynamic>?;
    final username    = profile?['username'] as String? ?? '';
    final displayName = profile?['display_name'] as String? ?? username;
    final avatar      = profile?['avatar_url']   as String?;
    final verified    = profile?['is_verified']   as bool? ?? false;

    final streamId = row['id'] as String? ?? '';

    return GestureDetector(
      onTap: () {
        if (streamId.isNotEmpty) context.push('/stream/$streamId');
      },
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: SizedBox(
          width: 130,
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (thumb != null)
                Image.network(thumb, fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(color: AppColors.bgTwo))
              else
                Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft, end: Alignment.bottomRight,
                      colors: [AppColors.bgTwo, AppColors.bgThree],
                    ),
                  ),
                ),
              const Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter, end: Alignment.bottomCenter,
                      colors: [Colors.transparent, Colors.black87],
                      stops: [0.4, 1.0],
                    ),
                  ),
                ),
              ),
              // LIVE badge + viewer count
              Positioned(
                top: 6, left: 6,
                child: const StatusBadge(label: 'LIVE', variant: BadgeVariant.live),
              ),
              Positioned(
                top: 6, right: 6,
                child: Row(
                  children: [
                    const Icon(Icons.remove_red_eye_outlined, color: Colors.white70, size: 11),
                    const SizedBox(width: 3),
                    Text(
                      _compact(viewers),
                      style: const TextStyle(color: Colors.white70, fontSize: 11, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
              // Creator info
              Positioned(
                bottom: 8, left: 8, right: 8,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        if (avatar != null)
                          CircleAvatar(radius: 10, backgroundImage: NetworkImage(avatar))
                        else
                          const CircleAvatar(radius: 10, backgroundColor: AppColors.bgThree),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            displayName,
                            style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        if (verified)
                          const Icon(Icons.verified, color: Colors.blue, size: 11),
                      ],
                    ),
                    const SizedBox(height: 3),
                    Text(
                      title,
                      style: const TextStyle(color: Colors.white70, fontSize: 10),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ─── Creator chip ─────────────────────────────────────────────────────────────

class _CreatorChip extends StatelessWidget {
  const _CreatorChip({required this.row});
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final avatar      = row['avatar_url']    as String?;
    final username    = row['username']      as String? ?? '';
    final displayName = row['display_name']  as String? ?? username;
    final verified    = row['is_verified']   as bool?   ?? false;
    final followers   = row['follower_count'] as int?   ?? 0;

    return GestureDetector(
      onTap: () {
        if (username.isNotEmpty) context.push('/profile/$username');
      },
      child: SizedBox(
        width: 72,
        child: Column(
          children: [
            Stack(
              children: [
                Container(
                  width: 60, height: 60,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: const LinearGradient(
                      colors: [AppColors.brandPurple, Color(0xFFEC4899)],
                    ),
                  ),
                  padding: const EdgeInsets.all(2),
                  child: CircleAvatar(
                    radius: 28,
                    backgroundColor: AppColors.bgTwo,
                    backgroundImage: avatar != null ? NetworkImage(avatar) : null,
                    child: avatar == null
                        ? Text(
                            displayName.isNotEmpty ? displayName[0].toUpperCase() : '?',
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                          )
                        : null,
                  ),
                ),
                if (verified)
                  Positioned(
                    bottom: 0, right: 0,
                    child: const CircleAvatar(
                      radius: 9,
                      backgroundColor: Colors.black,
                      child: Icon(Icons.verified, color: Colors.blue, size: 14),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              displayName,
              style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
            ),
            Text(
              _compact(followers),
              style: const TextStyle(color: AppColors.textMuted, fontSize: 10),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}

// ─── Wide post card (horizontal list) ────────────────────────────────────────

class _PostCard extends StatelessWidget {
  const _PostCard({required this.row, this.wide = false});
  final Map<String, dynamic> row;
  final bool wide;

  @override
  Widget build(BuildContext context) {
    final postId      = row['id']            as String? ?? '';
    final thumb       = row['thumbnail_url'] as String?;
    final profile     = row['profiles']      as Map<String, dynamic>?;
    final username    = profile?['username'] as String? ?? '';
    final displayName = profile?['display_name'] as String? ?? username;
    final viewCount   = row['view_count']    as int?    ?? 0;

    return GestureDetector(
      onTap: () {
        if (postId.isNotEmpty) context.push('/posts/$postId/comments');
      },
      child: ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: SizedBox(
          width: wide ? 140 : 120,
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (thumb != null)
                Image.network(thumb, fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => Container(color: AppColors.bgTwo))
              else
                Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topLeft, end: Alignment.bottomRight,
                      colors: [AppColors.bgTwo, AppColors.bgThree],
                    ),
                  ),
                ),
              const Positioned.fill(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter, end: Alignment.bottomCenter,
                      colors: [Colors.transparent, Colors.black87],
                      stops: [0.5, 1.0],
                    ),
                  ),
                ),
              ),
              Positioned(
                bottom: 8, left: 8, right: 8,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      displayName,
                      style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Row(
                      children: [
                        const Icon(Icons.play_arrow, color: Colors.white70, size: 11),
                        const SizedBox(width: 2),
                        Text(
                          _compact(viewCount),
                          style: const TextStyle(color: Colors.white70, fontSize: 10),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ─── Grid post tile (trending section) ───────────────────────────────────────

class _PostTile extends StatelessWidget {
  const _PostTile({required this.row});
  final Map<String, dynamic> row;

  @override
  Widget build(BuildContext context) {
    final postId    = row['id']            as String? ?? '';
    final thumb     = row['thumbnail_url'] as String?;
    final viewCount = row['view_count']    as int?    ?? 0;

    return GestureDetector(
      onTap: () {
        if (postId.isNotEmpty) context.push('/posts/$postId/comments');
      },
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (thumb != null)
            Image.network(
              thumb,
              fit: BoxFit.cover,
              // lazy-load: no preloading; fade in when ready
              frameBuilder: (context, child, frame, wasSynchronouslyLoaded) {
                if (wasSynchronouslyLoaded) return child;
                return AnimatedOpacity(
                  opacity: frame == null ? 0 : 1,
                  duration: const Duration(milliseconds: 200),
                  child: child,
                );
              },
              errorBuilder: (_, __, ___) => Container(color: AppColors.bgTwo),
            )
          else
            Container(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft, end: Alignment.bottomRight,
                  colors: [AppColors.bgTwo, AppColors.bgThree],
                ),
              ),
            ),
          const Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter, end: Alignment.bottomCenter,
                  colors: [Colors.transparent, Colors.black54],
                  stops: [0.6, 1.0],
                ),
              ),
            ),
          ),
          Positioned(
            bottom: 4, left: 4,
            child: Row(
              children: [
                const Icon(Icons.play_arrow, color: Colors.white, size: 12),
                const SizedBox(width: 2),
                Text(
                  _compact(viewCount),
                  style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ─── Error view ───────────────────────────────────────────────────────────────

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.onRetry});
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.error_outline, color: AppColors.textMuted, size: 48),
          const SizedBox(height: 12),
          const Text('Could not load content', style: TextStyle(color: AppColors.textSecondary)),
          const SizedBox(height: 16),
          TextButton(
            onPressed: onRetry,
            child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple)),
          ),
        ],
      ),
    );
  }
}

// ─── Compact number helper ────────────────────────────────────────────────────

String _compact(int n) {
  if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1)}M';
  if (n >= 1000)    return '${(n / 1000).toStringAsFixed(1)}K';
  return n.toString();
}
