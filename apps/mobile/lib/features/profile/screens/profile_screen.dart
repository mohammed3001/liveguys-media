import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shimmer/shimmer.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/status_badge.dart';
import '../../auth/providers/auth_provider.dart';

final _profileProvider = FutureProvider.family<Map<String, dynamic>, String>(
  (ref, username) async {
    final res = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/$username');
    return res.data?['data'] as Map<String, dynamic>? ?? {};
  },
);

class ProfileScreen extends ConsumerWidget {
  final String username;
  const ProfileScreen({super.key, required this.username});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_profileProvider(username));

    return Scaffold(
      backgroundColor: AppColors.bgBase,
      body: async.when(
        loading: () => const _ProfileSkeleton(),
        error:   (e, _) => _ErrorState(
          message:  e.toString().contains('404') ? 'Profile not found' : 'Could not load profile',
          onRetry:  () => ref.invalidate(_profileProvider(username)),
        ),
        data: (data) {
          final profile = data['profile'] as Map<String, dynamic>? ?? {};
          final posts   = data['posts']   as List<dynamic>?         ?? [];
          return _ProfileBody(
            profile:  profile,
            posts:    posts,
            ref:      ref,
            username: username,
          );
        },
      ),
    );
  }
}

class _ProfileBody extends StatelessWidget {
  final Map<String, dynamic> profile;
  final List<dynamic>        posts;
  final WidgetRef            ref;
  final String               username;

  const _ProfileBody({
    required this.profile,
    required this.posts,
    required this.ref,
    required this.username,
  });

  @override
  Widget build(BuildContext context) {
    final displayName    = profile['display_name']    as String? ?? username;
    final bio            = profile['bio']             as String?;
    final avatar         = profile['avatar_url']      as String?;
    final cover          = profile['cover_url']       as String?;
    final isCreator      = profile['is_creator']      as bool? ?? false;
    final isVerified     = profile['is_verified']     as bool? ?? false;
    final isLive         = profile['is_live']         as bool? ?? false;
    final followerCount  = profile['follower_count']  as int? ?? 0;
    final followingCount = profile['following_count'] as int? ?? 0;
    final postCount      = profile['post_count']      as int?;
    final isFollowing    = profile['is_following']    as bool? ?? false;

    final myUsername   = ref.watch(creatorProfileProvider).valueOrNull?.username;
    final isOwnProfile = myUsername != null && myUsername == username;

    return CustomScrollView(
      slivers: [
        // Cover + app bar
        SliverAppBar(
          expandedHeight:  180,
          pinned:          true,
          backgroundColor: AppColors.bgBase,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: () => context.pop(),
          ),
          actions: [
            if (isOwnProfile)
              IconButton(
                icon: const Icon(Icons.settings_outlined, color: Colors.white),
                onPressed: () => context.push('/settings'),
              ),
          ],
          flexibleSpace: FlexibleSpaceBar(
            background: Stack(
              fit: StackFit.expand,
              children: [
                if (cover != null)
                  CachedNetworkImage(
                    imageUrl:    cover,
                    fit:         BoxFit.cover,
                    errorWidget: (_, __, ___) => Container(
                      decoration: const BoxDecoration(
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end:   Alignment.bottomRight,
                          colors: [AppColors.bgTwo, AppColors.bgThree],
                        ),
                      ),
                    ),
                    placeholder: (_, __) => Container(color: AppColors.bgTwo),
                  )
                else
                  Container(
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin:  Alignment.topLeft,
                        end:    Alignment.bottomRight,
                        colors: [Color(0xFF1a0a2e), Color(0xFF2d1b4e)],
                      ),
                    ),
                  ),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin:  Alignment.topCenter,
                      end:    Alignment.bottomCenter,
                      colors: [Colors.transparent, AppColors.bgBase],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),

        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Avatar + action button
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(2),
                      decoration: const BoxDecoration(
                        gradient: AppColors.brandGradient,
                        shape:    BoxShape.circle,
                      ),
                      child: CircleAvatar(
                        radius:          42,
                        backgroundColor: AppColors.bgTwo,
                        backgroundImage: avatar != null ? CachedNetworkImageProvider(avatar) : null,
                        child: avatar == null
                            ? const Icon(Icons.person, color: AppColors.textMuted, size: 38)
                            : null,
                      ),
                    ),
                    const Spacer(),
                    if (isOwnProfile)
                      OutlinedButton(
                        onPressed: () => context.push('/profile/edit'),
                        style: OutlinedButton.styleFrom(
                          side:    const BorderSide(color: AppColors.glassBorder),
                          shape:   RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                        ),
                        child: const Text('Edit profile',
                          style: TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w600)),
                      )
                    else
                      _FollowButton(username: username, initialFollowing: isFollowing),
                  ],
                ),
                const SizedBox(height: 12),

                // Name + badges
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        displayName,
                        style: const TextStyle(
                          color:      AppColors.textPrimary,
                          fontSize:   20,
                          fontWeight: FontWeight.bold,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    if (isVerified) ...[
                      const SizedBox(width: 6),
                      const Icon(Icons.verified, color: Color(0xFF60A5FA), size: 18),
                    ],
                    if (isCreator) ...[
                      const SizedBox(width: 8),
                      const StatusBadge(label: 'Creator', variant: BadgeVariant.purple),
                    ],
                    if (isLive) ...[
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color:        const Color(0x26EF4444),
                          borderRadius: BorderRadius.circular(12),
                          border:       Border.all(color: const Color(0x4DEF4444)),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.radio_button_checked, color: Color(0xFFF87171), size: 10),
                            SizedBox(width: 4),
                            Text('LIVE', style: TextStyle(color: Color(0xFFF87171), fontSize: 10, fontWeight: FontWeight.bold)),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
                Text('@$username',
                  style: const TextStyle(color: AppColors.textSecondary, fontSize: 14)),

                if (bio != null && bio.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(bio,
                    style: const TextStyle(color: AppColors.textSecondary, fontSize: 14, height: 1.4)),
                ],

                const SizedBox(height: 16),

                // Stats row
                Row(
                  children: [
                    _StatColumn(label: 'Followers', value: _compact(followerCount)),
                    const SizedBox(width: 28),
                    _StatColumn(label: 'Following', value: _compact(followingCount)),
                    const SizedBox(width: 28),
                    _StatColumn(label: 'Posts',     value: _compact(postCount ?? posts.length)),
                  ],
                ),

                // Subscribe button
                if (isCreator && !isOwnProfile) ...[
                  const SizedBox(height: 16),
                  AppPrimaryButton(
                    label: 'Subscribe',
                    leadingIcon: const Icon(Icons.star, color: Colors.white, size: 18),
                    onTap: () => context.push('/payments/subscriptions'),
                    height: 44,
                  ),
                ],

                const SizedBox(height: 20),
                const Text('Posts',
                  style: TextStyle(color: AppColors.textPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 10),
              ],
            ),
          ),
        ),

        // Posts grid
        posts.isEmpty
            ? const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.grid_off_outlined, color: AppColors.textMuted, size: 40),
                      SizedBox(height: 8),
                      Text('No posts yet',
                        style: TextStyle(color: AppColors.textSecondary)),
                    ],
                  ),
                ),
              )
            : SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                sliver: SliverGrid(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => _PostThumb(post: posts[i] as Map<String, dynamic>),
                    childCount: posts.length,
                  ),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount:   3,
                    mainAxisSpacing:  2,
                    crossAxisSpacing: 2,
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

class _PostThumb extends StatelessWidget {
  final Map<String, dynamic> post;
  const _PostThumb({required this.post});

  @override
  Widget build(BuildContext context) {
    final thumb  = post['thumbnail_url'] as String?;
    final postId = post['id']            as String?;
    final type   = post['type']          as String? ?? 'image';

    return GestureDetector(
      onTap: postId != null ? () => context.push('/posts/$postId') : null,
      child: Stack(
        fit: StackFit.expand,
        children: [
          thumb != null
              ? CachedNetworkImage(
                  imageUrl:    thumb,
                  fit:         BoxFit.cover,
                  errorWidget: (_, __, ___) => Container(color: AppColors.bgTwo),
                  placeholder: (_, __) => Container(color: AppColors.bgTwo),
                )
              : Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      colors: [AppColors.bgTwo, AppColors.bgThree],
                    ),
                  ),
                ),
          if (type == 'video')
            const Positioned(
              bottom: 6, right: 6,
              child: Icon(Icons.play_circle_outline, color: Colors.white70, size: 18),
            ),
        ],
      ),
    );
  }
}

class _FollowButton extends StatefulWidget {
  final String username;
  final bool   initialFollowing;
  const _FollowButton({required this.username, required this.initialFollowing});

  @override
  State<_FollowButton> createState() => _FollowButtonState();
}

class _FollowButtonState extends State<_FollowButton> {
  late bool _following;
  bool      _loading = false;

  @override
  void initState() {
    super.initState();
    _following = widget.initialFollowing;
  }

  Future<void> _toggle() async {
    if (_loading) return;
    setState(() => _loading = true);
    try {
      if (_following) {
        await ApiClient.instance.dio.delete<void>('/api/social/follow/${widget.username}');
      } else {
        await ApiClient.instance.dio.post<void>('/api/social/follow/${widget.username}');
      }
      if (mounted) setState(() => _following = !_following);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Action failed. Please try again.')),
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const SizedBox(
        width: 44, height: 44,
        child: Center(child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.brandPurple)),
      );
    }
    return _following
        ? OutlinedButton(
            onPressed: _toggle,
            style: OutlinedButton.styleFrom(
              side:    const BorderSide(color: AppColors.glassBorder),
              shape:   RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            ),
            child: const Text('Following',
              style: TextStyle(color: AppColors.textPrimary, fontWeight: FontWeight.w600)),
          )
        : AppPrimaryButton(
            label:  'Follow',
            onTap:  _toggle,
            height: 40,
          );
  }
}

class _StatColumn extends StatelessWidget {
  final String label;
  final String value;
  const _StatColumn({required this.label, required this.value});

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(value,
        style: const TextStyle(color: AppColors.textPrimary, fontSize: 18, fontWeight: FontWeight.bold)),
      Text(label,
        style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
    ],
  );
}

// Skeleton

class _ProfileSkeleton extends StatelessWidget {
  const _ProfileSkeleton();

  @override
  Widget build(BuildContext context) => Shimmer.fromColors(
    baseColor:      AppColors.bgTwo,
    highlightColor: AppColors.bgThree,
    child: CustomScrollView(
      slivers: [
        SliverAppBar(
          expandedHeight:  180,
          pinned:          true,
          backgroundColor: AppColors.bgBase,
          flexibleSpace:   FlexibleSpaceBar(
            background: Container(color: AppColors.bgTwo),
          ),
          leading: const SizedBox.shrink(),
        ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Container(width: 88, height: 88,
                      decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white)),
                    const Spacer(),
                    Container(width: 90, height: 36,
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10))),
                  ],
                ),
                const SizedBox(height: 14),
                Container(width: 140, height: 16, color: Colors.white),
                const SizedBox(height: 6),
                Container(width: 80,  height: 12, color: Colors.white),
                const SizedBox(height: 12),
                Container(width: double.infinity, height: 12, color: Colors.white),
                const SizedBox(height: 4),
                Container(width: 200, height: 12, color: Colors.white),
                const SizedBox(height: 20),
                Row(children: [
                  Container(width: 60, height: 36, color: Colors.white),
                  const SizedBox(width: 28),
                  Container(width: 60, height: 36, color: Colors.white),
                  const SizedBox(width: 28),
                  Container(width: 60, height: 36, color: Colors.white),
                ]),
              ],
            ),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          sliver: SliverGrid(
            delegate: SliverChildBuilderDelegate(
              (_, __) => Container(color: Colors.white),
              childCount: 9,
            ),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3, mainAxisSpacing: 2, crossAxisSpacing: 2,
            ),
          ),
        ),
      ],
    ),
  );
}

class _ErrorState extends StatelessWidget {
  final String       message;
  final VoidCallback onRetry;
  const _ErrorState({required this.message, required this.onRetry});

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: AppColors.bgBase,
    appBar: AppBar(
      backgroundColor: AppColors.bgBase,
      leading: IconButton(
        icon:      const Icon(Icons.arrow_back),
        onPressed: () => context.pop(),
      ),
    ),
    body: Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.person_off_outlined, color: AppColors.textMuted, size: 56),
          const SizedBox(height: 16),
          Text(message, style: const TextStyle(color: AppColors.textSecondary, fontSize: 16)),
          const SizedBox(height: 16),
          TextButton(
            onPressed: onRetry,
            child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple)),
          ),
        ],
      ),
    ),
  );
}
