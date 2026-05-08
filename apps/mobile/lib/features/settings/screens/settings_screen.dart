import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../features/auth/providers/auth_provider.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  bool _loggingOut = false;

  Future<void> _logout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF111111),
        title:   const Text('Sign out?', style: TextStyle(color: Colors.white)),
        content: const Text('You will need to sign in again to access your account.', style: TextStyle(color: Colors.grey)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel', style: TextStyle(color: Colors.grey)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign out', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _loggingOut = true);
    try {
      await Supabase.instance.client.auth.signOut();
      if (mounted) context.go('/auth/login');
    } catch (_) {
      if (mounted) {
        setState(() => _loggingOut = false);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Sign out failed. Please try again.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    // Determine creator status to conditionally show payout row
    final profileAsync = ref.watch(userProfileProvider);
    final isCreator    = profileAsync.valueOrNull?.isCreator ?? false;

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: _loggingOut ? null : () => context.pop(),
        ),
        title: const Text('Settings', style: TextStyle(color: Colors.white)),
      ),
      body: AbsorbPointer(
        absorbing: _loggingOut,
        child: Opacity(
          opacity: _loggingOut ? 0.5 : 1.0,
          child: ListView(
            children: [
              _SectionHeader('Account'),
              _SettingsTile(
                icon:  Icons.edit_outlined,
                label: 'Edit profile',
                onTap: () => context.push('/profile/edit'),
              ),
              _SettingsTile(
                icon:  Icons.lock_outline,
                label: 'Change password',
                onTap: () => context.push('/auth/reset-password'),
              ),
              const Divider(color: Color(0xFF1A1A1A), height: 1),

              _SectionHeader('Payments'),
              _SettingsTile(
                icon:  Icons.account_balance_wallet_outlined,
                label: 'Wallet & top up',
                onTap: () => context.push('/payments/wallet'),
              ),
              _SettingsTile(
                icon:  Icons.star_border,
                label: 'My subscriptions',
                onTap: () => context.push('/payments/subscriptions'),
              ),
              if (isCreator)
                _SettingsTile(
                  icon:     Icons.payments_outlined,
                  label:    'Earnings & payouts',
                  subtitle: 'Creator',
                  onTap:    () => context.push('/payments/payout'),
                ),
              const Divider(color: Color(0xFF1A1A1A), height: 1),

              _SectionHeader('Support'),
              _SettingsTile(
                icon:  Icons.help_outline,
                label: 'Help center',
                onTap: () {},
              ),
              _SettingsTile(
                icon:  Icons.privacy_tip_outlined,
                label: 'Privacy policy',
                onTap: () {},
              ),
              const Divider(color: Color(0xFF1A1A1A), height: 1),

              const SizedBox(height: 16),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: SizedBox(
                  width: double.infinity,
                  height: 52,
                  child: OutlinedButton(
                    onPressed: _loggingOut ? null : _logout,
                    style: OutlinedButton.styleFrom(
                      side:  BorderSide(color: _loggingOut ? Colors.red.withValues(alpha: 0.4) : Colors.red),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: _loggingOut
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.red, strokeWidth: 2))
                        : const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.logout, color: Colors.red, size: 20),
                              SizedBox(width: 8),
                              Text('Sign out', style: TextStyle(color: Colors.red, fontSize: 16)),
                            ],
                          ),
                  ),
                ),
              ),
              const SizedBox(height: 40),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final String title;
  const _SectionHeader(this.title);

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 20, 16, 4),
    child: Text(
      title,
      style: const TextStyle(color: Colors.grey, fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 0.8),
    ),
  );
}

class _SettingsTile extends StatelessWidget {
  final IconData     icon;
  final String       label;
  final String?      subtitle;
  final VoidCallback onTap;
  const _SettingsTile({required this.icon, required this.label, required this.onTap, this.subtitle});

  @override
  Widget build(BuildContext context) => ListTile(
    leading:  Icon(icon, color: Colors.white, size: 22),
    title:    Text(label, style: const TextStyle(color: Colors.white, fontSize: 15)),
    subtitle: subtitle != null ? Text(subtitle!, style: const TextStyle(color: Colors.grey, fontSize: 12)) : null,
    trailing: const Icon(Icons.chevron_right, color: Colors.grey),
    tileColor: Colors.transparent,
    onTap:    onTap,
  );
}
