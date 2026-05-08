import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/network/api_client.dart';

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

typedef _Step = String;

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  _Step _step = 'role';

  String _displayName    = '';
  String _username       = '';
  String _bio            = '';

  bool    _isLoading = false;
  String? _error;

  Future<void> _selectViewer() async {
    setState(() { _isLoading = true; _error = null; });

    try {
      final user = Supabase.instance.client.auth.currentUser;
      if (user == null) { context.go('/auth/login'); return; }

      await ApiClient.instance.dio.post<void>(
        '/api/profiles/setup',
        data: {
          'displayName': (user.email ?? '').split('@').first,
          'username':    'user_${user.id.substring(0, 8)}',
          'role':        'viewer',
        },
      );

      if (mounted) context.go('/');
    } catch (_) {
      setState(() => _error = 'Something went wrong. Please try again.');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _submitCreatorProfile() async {
    if (_displayName.trim().isEmpty) {
      setState(() => _error = 'Display name is required');
      return;
    }
    if (_username.trim().length < 3) {
      setState(() => _error = 'Username must be at least 3 characters');
      return;
    }
    if (_bio.trim().length < 10) {
      setState(() => _error = 'Bio must be at least 10 characters');
      return;
    }

    setState(() { _isLoading = true; _error = null; });

    try {
      final res = await ApiClient.instance.dio.post<Map<String, dynamic>>(
        '/api/profiles/become-creator',
        data: {
          'displayName': _displayName.trim(),
          'username':    _username.trim().toLowerCase(),
          'bio':         _bio.trim(),
        },
      );

      if ((res.statusCode ?? 0) < 300) {
        if (mounted) setState(() => _step = 'done');
      }
    } catch (e) {
      final data = (e as dynamic).response?.data as Map?;
      final msg  = data?['error']?['message'] as String?;
      setState(() => _error = msg ?? 'Failed to create profile');
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: SafeArea(
        child: switch (_step) {
          'role'    => _RoleStep(onViewer: _selectViewer, onCreator: () => setState(() { _step = 'profile'; }), isLoading: _isLoading, error: _error),
          'profile' => _ProfileStep(
              displayName: _displayName,
              username:    _username,
              bio:         _bio,
              isLoading:   _isLoading,
              error:       _error,
              onDisplayNameChanged: (v) => setState(() => _displayName = v),
              onUsernameChanged:    (v) => setState(() => _username = v.toLowerCase().replaceAll(RegExp(r'[^a-z0-9_]'), '')),
              onBioChanged:         (v) => setState(() => _bio = v),
              onSubmit:             _submitCreatorProfile,
              onBack:               () => setState(() { _step = 'role'; _error = null; }),
            ),
          _         => _DoneStep(
              onVerify:  () => context.go('/kyc'),
              onSkip:    () => context.go('/'),
            ),
        },
      ),
    );
  }
}

// ── Role selection ─────────────────────────────────────────────────────────────

class _RoleStep extends StatelessWidget {
  final VoidCallback onViewer;
  final VoidCallback onCreator;
  final bool isLoading;
  final String? error;

  const _RoleStep({
    required this.onViewer,
    required this.onCreator,
    required this.isLoading,
    this.error,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Text(
            'Welcome to liveguys',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.bold, color: Colors.white),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          const Text(
            'How do you want to use the platform?',
            style: TextStyle(color: Colors.grey, fontSize: 14),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 48),
          Row(
            children: [
              Expanded(child: _RoleCard(
                emoji: '👀',
                title: 'Watch & Interact',
                subtitle: 'Follow creators, send gifts, subscribe',
                borderColor: const Color(0xFF333333),
                onTap: isLoading ? null : onViewer,
              )),
              const SizedBox(width: 12),
              Expanded(child: _RoleCard(
                emoji: '🎥',
                title: 'Create & Earn',
                subtitle: 'Stream live, post content, get paid',
                borderColor: const Color(0xFF7F1D1D),
                onTap: isLoading ? null : onCreator,
              )),
            ],
          ),
          if (error != null) ...[
            const SizedBox(height: 16),
            Text(error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
          ],
          if (isLoading) ...[
            const SizedBox(height: 24),
            const CircularProgressIndicator(color: Color(0xFFE63946)),
          ],
        ],
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  final String emoji;
  final String title;
  final String subtitle;
  final Color borderColor;
  final VoidCallback? onTap;

  const _RoleCard({
    required this.emoji,
    required this.title,
    required this.subtitle,
    required this.borderColor,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: const Color(0xFF111111),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: borderColor),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(emoji, style: const TextStyle(fontSize: 32)),
            const SizedBox(height: 12),
            Text(title, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 14)),
            const SizedBox(height: 4),
            Text(subtitle, style: const TextStyle(color: Colors.grey, fontSize: 11)),
          ],
        ),
      ),
    );
  }
}

// ── Creator profile form ───────────────────────────────────────────────────────

class _ProfileStep extends StatelessWidget {
  final String displayName;
  final String username;
  final String bio;
  final bool isLoading;
  final String? error;
  final ValueChanged<String> onDisplayNameChanged;
  final ValueChanged<String> onUsernameChanged;
  final ValueChanged<String> onBioChanged;
  final VoidCallback onSubmit;
  final VoidCallback onBack;

  const _ProfileStep({
    required this.displayName,
    required this.username,
    required this.bio,
    required this.isLoading,
    this.error,
    required this.onDisplayNameChanged,
    required this.onUsernameChanged,
    required this.onBioChanged,
    required this.onSubmit,
    required this.onBack,
  });

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SizedBox(height: 8),
          IconButton(
            icon: const Icon(Icons.arrow_back, color: Colors.white),
            onPressed: onBack,
          ),
          const SizedBox(height: 16),
          const Text('Set up your creator profile', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Colors.white)),
          const SizedBox(height: 4),
          const Text('This is how fans will find you', style: TextStyle(color: Colors.grey, fontSize: 13)),
          const SizedBox(height: 32),
          _label('Display name'),
          const SizedBox(height: 6),
          _TextField(
            initialValue: displayName,
            hint: 'Your name',
            onChanged: onDisplayNameChanged,
          ),
          const SizedBox(height: 16),
          _label('Username'),
          const SizedBox(height: 6),
          _TextField(
            initialValue: username,
            hint: 'yourname',
            prefix: '@',
            onChanged: onUsernameChanged,
          ),
          const SizedBox(height: 16),
          _label('Bio'),
          const SizedBox(height: 6),
          _TextField(
            initialValue: bio,
            hint: 'Tell your fans about yourself…',
            maxLines: 4,
            maxLength: 300,
            onChanged: onBioChanged,
          ),
          if (error != null) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.red.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.red.withValues(alpha: 0.3)),
              ),
              child: Text(error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
            ),
          ],
          const SizedBox(height: 24),
          SizedBox(
            width: double.infinity,
            height: 52,
            child: ElevatedButton(
              onPressed: isLoading ? null : onSubmit,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE63946),
                foregroundColor: Colors.white,
                disabledBackgroundColor: const Color(0xFFE63946).withValues(alpha: 0.5),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: isLoading
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                  : const Text('Create profile', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _label(String text) =>
      Text(text, style: const TextStyle(color: Colors.grey, fontSize: 13));
}

class _TextField extends StatefulWidget {
  final String initialValue;
  final String hint;
  final String? prefix;
  final int? maxLines;
  final int? maxLength;
  final ValueChanged<String> onChanged;

  const _TextField({
    required this.initialValue,
    required this.hint,
    this.prefix,
    this.maxLines = 1,
    this.maxLength,
    required this.onChanged,
  });

  @override
  State<_TextField> createState() => _TextFieldState();
}

class _TextFieldState extends State<_TextField> {
  late final TextEditingController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = TextEditingController(text: widget.initialValue);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: _ctrl,
      maxLines: widget.maxLines,
      maxLength: widget.maxLength,
      style: const TextStyle(color: Colors.white),
      onChanged: widget.onChanged,
      decoration: InputDecoration(
        hintText: widget.hint,
        hintStyle: const TextStyle(color: Color(0xFF555555)),
        prefixText: widget.prefix,
        prefixStyle: const TextStyle(color: Colors.grey),
        filled: true,
        fillColor: const Color(0xFF111111),
        counterStyle: const TextStyle(color: Color(0xFF555555)),
        border:        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE63946))),
      ),
    );
  }
}

// ── Done step ─────────────────────────────────────────────────────────────────

class _DoneStep extends StatelessWidget {
  final VoidCallback onVerify;
  final VoidCallback onSkip;

  const _DoneStep({required this.onVerify, required this.onSkip});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Text('🎉', style: TextStyle(fontSize: 56)),
          const SizedBox(height: 24),
          const Text("You're all set!", style: TextStyle(fontSize: 26, fontWeight: FontWeight.bold, color: Colors.white)),
          const SizedBox(height: 12),
          const Text(
            'Your creator account is ready. Complete identity verification to unlock monetization.',
            style: TextStyle(color: Colors.grey, fontSize: 14, height: 1.5),
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 40),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  onPressed: onVerify,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE63946),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Verify identity', style: TextStyle(fontWeight: FontWeight.w600)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton(
                  onPressed: onSkip,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.grey,
                    side: const BorderSide(color: Color(0xFF333333)),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Do it later'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
