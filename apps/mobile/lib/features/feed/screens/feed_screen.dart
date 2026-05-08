import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/glass_container.dart';
import '../models/post_model.dart';
import '../providers/feed_provider.dart';
import '../widgets/feed_skeleton.dart';
import '../../stories/providers/stories_provider.dart';
import '../../stories/widgets/stories_bar.dart';

class FeedScreen extends ConsumerStatefulWidget {
  const FeedScreen({super.key});

  @override
  ConsumerState<FeedScreen> createState() => _FeedScreenState();
}

class _FeedScreenState extends ConsumerState<FeedScreen> {
  final _pageController = PageController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(storiesFeedProvider.notifier).load();
    });
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(feedProvider);

    if (state.isLoading && state.posts.isEmpty) {
      return const Scaffold(
        backgroundColor: AppColors.bgBase,
        body: FeedSkeleton(),
      );
    }

    if (state.error != null && state.posts.isEmpty) {
      return Scaffold(
        backgroundColor: AppColors.bgBase,
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline, color: AppColors.textSecondary, size: 48),
              const SizedBox(height: 12),
              Text(state.error!, style: const TextStyle(color: AppColors.textSecondary)),
              const SizedBox(height: 16),
              TextButton(
                onPressed: () => ref.read(feedProvider.notifier).loadFeed(refresh: true),
                child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple)),
              ),
            ],
          ),
        ),
      );
    }

    if (state.posts.isEmpty) {
      return Scaffold(
        backgroundColor: AppColors.bgBase,
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const Text('🎬', style: TextStyle(fontSize: 56)),
                const SizedBox(height: 16),
                const Text(
                  'No posts yet',
                  style: TextStyle(color: AppColors.textPrimary, fontSize: 22, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Discover creators and follow them to fill your feed',
                  style: TextStyle(color: AppColors.textSecondary, fontSize: 13),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 32),
                _FeedActionButton(
                  icon: Icons.explore,
                  label: 'Discover creators',
                  onTap: () => context.go('/discover'),
                ),
                const SizedBox(height: 12),
                _FeedActionButton(
                  icon: Icons.add_circle_outline,
                  label: 'Upload first post',
                  onTap: () => context.push('/upload'),
                ),
                const SizedBox(height: 12),
                _FeedActionButton(
                  icon: Icons.videocam_outlined,
                  label: 'Go Live now',
                  onTap: () => context.push('/stream/create'),
                  highlight: true,
                ),
                const SizedBox(height: 12),
                TextButton.icon(
                  onPressed: () => ref.read(feedProvider.notifier).loadFeed(refresh: true),
                  icon: const Icon(Icons.refresh, size: 18),
                  label: const Text('Refresh'),
                  style: TextButton.styleFrom(foregroundColor: AppColors.textSecondary),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      extendBodyBehindAppBar: true,
      backgroundColor: AppColors.bgBase,
      body: Stack(
        children: [
          RefreshIndicator(
            color: AppColors.brandPurple,
            onRefresh: () => ref.read(feedProvider.notifier).loadFeed(refresh: true),
            child: PageView.builder(
              controller:      _pageController,
              scrollDirection: Axis.vertical,
              itemCount:       state.posts.length + (state.hasMore ? 1 : 0),
              onPageChanged:   (index) {
                if (index >= state.posts.length - 3 && state.hasMore && !state.isLoading) {
                  ref.read(feedProvider.notifier).loadFeed();
                }
              },
              itemBuilder: (context, index) {
                if (index >= state.posts.length) {
                  return const Center(child: CircularProgressIndicator(color: AppColors.brandPurple));
                }
                return _PostPage(post: state.posts[index], index: index);
              },
            ),
          ),
          // Stories bar pinned at top
          Positioned(
            top:   MediaQuery.of(context).padding.top,
            left:  0,
            right: 0,
            child: const StoriesBar(),
          ),
        ],
      ),
    );
  }
}

class _PostPage extends ConsumerWidget {
  final Post post;
  final int  index;

  const _PostPage({required this.post, required this.index});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final thumb = post.thumbnailUrl ?? post.hlsUrl;

    return Stack(
      fit: StackFit.expand,
      children: [
        // Background thumbnail
        if (thumb != null)
          Image.network(
            thumb,
            fit:          BoxFit.cover,
            errorBuilder: (_, __, ___) => Container(color: AppColors.bgTwo),
          )
        else
          Container(color: AppColors.bgTwo),

        // Gradient overlay — bottom-heavy for readability
        const DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin:  Alignment.topCenter,
              end:    Alignment.bottomCenter,
              colors: [Colors.transparent, Colors.transparent, Colors.black87],
              stops:  [0, 0.5, 1],
            ),
          ),
        ),

        // Play indicator for videos
        if (post.type == 'video')
          Center(
            child: GlassContainer(
              blur: 10,
              color: AppColors.glass200,
              borderRadius: 32,
              padding: const EdgeInsets.all(14),
              child: const Icon(Icons.play_arrow, color: Colors.white, size: 36),
            ),
          ),

        // Bottom info + interactions
        Positioned(
          bottom: 0, left: 0, right: 0,
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 72, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      _Avatar(url: post.profile?.avatarUrl, size: 36),
                      const SizedBox(width: 10),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(
                                post.profile?.displayName ?? 'Unknown',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.bold,
                                  fontSize: 14,
                                ),
                              ),
                              if (post.profile?.isVerified == true) ...[
                                const SizedBox(width: 4),
                                const Icon(Icons.verified, color: Color(0xFF60A5FA), size: 14),
                              ],
                            ],
                          ),
                          Text(
                            '@${post.profile?.username ?? '?'}',
                            style: const TextStyle(color: AppColors.textSecondary, fontSize: 12),
                          ),
                        ],
                      ),
                      const SizedBox(width: 12),
                      GestureDetector(
                        onTap: () {
                          final username = post.profile?.username;
                          if (username != null) context.push('/profile/$username');
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                          decoration: BoxDecoration(
                            color:  AppColors.glass200,
                            border: Border.all(color: AppColors.glassBorder),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: const Text(
                            'Follow',
                            style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (post.caption != null && post.caption!.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(
                      post.caption!,
                      style: const TextStyle(color: Colors.white, fontSize: 13),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),

        // Right-side interaction column
        Positioned(
          right: 12, bottom: 80,
          child: SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                _InteractionButton(
                  icon:  post.isLiked ? Icons.favorite : Icons.favorite_border,
                  color: post.isLiked ? AppColors.brandPurple : Colors.white,
                  label: _compact(post.likeCount),
                  onTap: () => ref.read(feedProvider.notifier).toggleLike(post.id),
                ),
                const SizedBox(height: 20),
                _InteractionButton(
                  icon:  Icons.chat_bubble_outline,
                  color: Colors.white,
                  label: _compact(post.commentCount),
                  onTap: () => context.push('/posts/${post.id}/comments'),
                ),
                const SizedBox(height: 20),
                _InteractionButton(
                  icon:  post.isSaved ? Icons.bookmark : Icons.bookmark_border,
                  color: post.isSaved ? AppColors.brandPink : Colors.white,
                  label: _compact(post.saveCount),
                  onTap: () => ref.read(feedProvider.notifier).toggleSave(post.id),
                ),
                const SizedBox(height: 20),
                _InteractionButton(
                  icon:  Icons.share_outlined,
                  color: Colors.white,
                  label: _compact(post.shareCount),
                  onTap: () => ref.read(feedProvider.notifier).recordShare(post.id),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  String _compact(int n) {
    if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1)}M';
    if (n >= 1000)    return '${(n / 1000).toStringAsFixed(1)}K';
    return n.toString();
  }
}

class _InteractionButton extends StatelessWidget {
  final IconData     icon;
  final Color        color;
  final String       label;
  final VoidCallback onTap;

  const _InteractionButton({
    required this.icon,
    required this.color,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Column(
          children: [
            Icon(icon, color: color, size: 30),
            const SizedBox(height: 3),
            Text(label, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    );
  }
}

class _FeedActionButton extends StatelessWidget {
  final IconData     icon;
  final String       label;
  final VoidCallback onTap;
  final bool         highlight;

  const _FeedActionButton({
    required this.icon,
    required this.label,
    required this.onTap,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      child: OutlinedButton.icon(
        onPressed: onTap,
        icon:  Icon(icon, size: 18),
        label: Text(label),
        style: OutlinedButton.styleFrom(
          foregroundColor: highlight ? AppColors.brandPurple : AppColors.textPrimary,
          side: BorderSide(
            color: highlight ? AppColors.brandPurple : AppColors.glassBorder,
          ),
          padding: const EdgeInsets.symmetric(vertical: 14),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
    );
  }
}

class _Avatar extends StatelessWidget {
  final String? url;
  final double  size;

  const _Avatar({this.url, required this.size});

  @override
  Widget build(BuildContext context) {
    return ClipOval(
      child: Container(
        width: size, height: size,
        color: AppColors.bgThree,
        child: url != null
            ? Image.network(url!, fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => const Icon(Icons.person, color: AppColors.textMuted))
            : const Icon(Icons.person, color: AppColors.textMuted),
      ),
    );
  }
}
