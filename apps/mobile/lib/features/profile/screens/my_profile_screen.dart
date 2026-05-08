import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/glass_container.dart';
import '../../../core/widgets/status_badge.dart';

final _myProfileProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final res = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/me');
  return res.data?['data'] as Map<String, dynamic>? ?? {};
});

class MyProfileScreen extends ConsumerWidget {
  const MyProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(_myProfileProvider);

    return state.when(
      loading: () => const Scaffold(
        backgroundColor: AppColors.bgBase,
        body: Center(child: CircularProgressIndicator(color: AppColors.brandPurple)),
      ),
      error: (_, __) => Scaffold(
        backgroundColor: AppColors.bgBase,
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline, color: AppColors.textMuted, size: 48),
              const SizedBox(height: 12),
              const Text('Could not load profile', style: TextStyle(color: AppColors.textSecondary)),
              const SizedBox(height: 16),
              TextButton(
                onPressed: () => ref.refresh(_myProfileProvider),
                child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple)),
              ),
            ],
          ),
        ),
      ),
      data: (data) {
        final profile   = data['profile'] as Map<String, dynamic>?;
        final user      = data['user']    as Map<String, dynamic>?;
        final wallet    = data['wallet']  as Map<String, dynamic>?;
        final username  = profile?['username']     as String? ?? '';
        final name      = profile?['display_name'] as String? ?? 'My Profile';
        final bio       = profile?['bio']          as String? ?? '';
        final avatarUrl = profile?['avatar_url']   as String?;
        final credits   = (wallet?['balance_credits'] as num?)?.toInt() ?? 0;
        final role      = user?['role'] as String? ?? 'viewer';
        final isCreator = role == 'creator';

        return Scaffold(
          backgroundColor: AppColors.bgBase,
          appBar: AppBar(
            backgroundColor: AppColors.bgBase,
            title: Text(
              username.isNotEmpty ? '@$username' : 'Profile',
              style: const TextStyle(fontWeight: FontWeight.bold),
            ),
            actions: [
              IconButton(
                icon: const Icon(Icons.edit_outlined),
                onPressed: () => context.push('/profile/edit'),
              ),
              IconButton(
                icon: const Icon(Icons.settings_outlined),
                onPressed: () => context.push('/settings'),
              ),
            ],
          ),
          body: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Header with avatar
                Padding(
                  padding: const EdgeInsets.all(20),
                  child: Row(
                    children: [
                      // Avatar with gradient border
                      Container(
                        padding: const EdgeInsets.all(2),
                        decoration: const BoxDecoration(
                          gradient: AppColors.brandGradient,
                          shape:    BoxShape.circle,
                        ),
                        child: ClipOval(
                          child: Container(
                            width: 76, height: 76,
                            color: AppColors.bgTwo,
                            child: avatarUrl != null
                                ? Image.network(
                                    avatarUrl,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) =>
                                        const Icon(Icons.person, color: AppColors.textMuted, size: 36),
                                  )
                                : const Icon(Icons.person, color: AppColors.textMuted, size: 36),
                          ),
                        ),
                      ),
                      const SizedBox(width: 20),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              name,
                              style: const TextStyle(
                                color: AppColors.textPrimary,
                                fontSize: 20,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            if (username.isNotEmpty)
                              Text('@$username',
                                style: const TextStyle(color: AppColors.textSecondary, fontSize: 14)),
                            if (isCreator) ...[
                              const SizedBox(height: 6),
                              const StatusBadge(label: 'Creator', variant: BadgeVariant.purple),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),

                if (bio.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
                    child: Text(bio,
                      style: const TextStyle(color: AppColors.textSecondary, fontSize: 14, height: 1.5)),
                  ),

                // Quick actions grid
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: GridView.count(
                    shrinkWrap:  true,
                    physics:     const NeverScrollableScrollPhysics(),
                    crossAxisCount: 2,
                    mainAxisSpacing: 10,
                    crossAxisSpacing: 10,
                    childAspectRatio: 3,
                    children: [
                      _ActionTile(
                        icon:  Icons.account_balance_wallet_outlined,
                        label: '$credits Credits',
                        onTap: () => context.push('/payments/wallet'),
                      ),
                      _ActionTile(
                        icon:      Icons.videocam_outlined,
                        label:     'Go Live',
                        onTap:     () => context.push('/stream/create'),
                        highlight: true,
                      ),
                      _ActionTile(
                        icon:  Icons.add_circle_outline,
                        label: 'Upload',
                        onTap: () => context.push('/upload'),
                      ),
                      _ActionTile(
                        icon:  Icons.verified_user_outlined,
                        label: 'KYC / Verify',
                        onTap: () => context.push('/kyc'),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),

                // Sign out
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: AppGhostButton(
                    label: 'Sign out',
                    leadingIcon: const Icon(Icons.logout, size: 18, color: AppColors.textSecondary),
                    onTap: () async {
                      await Supabase.instance.client.auth.signOut();
                      if (context.mounted) context.go('/auth/login');
                    },
                  ),
                ),
                const SizedBox(height: 40),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _ActionTile extends StatelessWidget {
  final IconData     icon;
  final String       label;
  final VoidCallback onTap;
  final bool         highlight;

  const _ActionTile({
    required this.icon,
    required this.label,
    required this.onTap,
    this.highlight = false,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: GlassContainer(
        blur: 10,
        color: highlight
            ? AppColors.brandPurple.withValues(alpha: 0.12)
            : AppColors.glass100,
        borderColor: highlight
            ? AppColors.brandPurple.withValues(alpha: 0.4)
            : AppColors.glassBorder,
        borderRadius: 10,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          children: [
            Icon(
              icon,
              color: highlight ? AppColors.brandPurple : AppColors.textSecondary,
              size: 18,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                label,
                style: TextStyle(
                  color:      highlight ? AppColors.brandPurple : AppColors.textPrimary,
                  fontSize:   13,
                  fontWeight: FontWeight.w500,
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
