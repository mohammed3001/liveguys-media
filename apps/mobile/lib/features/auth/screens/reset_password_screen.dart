import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/app_button.dart';
import '../../../core/widgets/gradient_bg.dart';

class ResetPasswordScreen extends StatefulWidget {
  const ResetPasswordScreen({super.key});

  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _emailCtrl = TextEditingController();
  bool    _isLoading = false;
  bool    _sent      = false;
  String? _error;

  static final _emailRegex = RegExp(r'^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$');

  @override
  void dispose() {
    _emailCtrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_isLoading) return;

    final email = _emailCtrl.text.trim();
    if (email.isEmpty) {
      setState(() => _error = 'Enter your email address');
      return;
    }
    if (!_emailRegex.hasMatch(email)) {
      setState(() => _error = 'Enter a valid email address');
      return;
    }

    setState(() { _isLoading = true; _error = null; });
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(email);
      if (mounted) setState(() { _sent = true; _isLoading = false; });
    } on AuthException catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _error = e.statusCode == '429'
              ? 'Too many requests. Please wait a few minutes and try again.'
              : e.message;
        });
      }
    } catch (_) {
      if (mounted) setState(() { _error = 'Something went wrong. Try again.'; _isLoading = false; });
    }
  }

  Future<void> _resend() async {
    setState(() { _sent = false; _error = null; });
    await _send();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgBase,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: AppColors.textPrimary),
          onPressed: _isLoading ? null : () => context.canPop() ? context.pop() : context.go('/auth/login'),
        ),
        title: const Text('Reset password'),
      ),
      body: GradientBackground(
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: _sent
                ? _SuccessState(email: _emailCtrl.text.trim(), onResend: _resend, onBack: () => context.go('/auth/login'))
                : _Form(emailCtrl: _emailCtrl, isLoading: _isLoading, error: _error, onSend: _send),
          ),
        ),
      ),
    );
  }
}

class _Form extends StatelessWidget {
  final TextEditingController emailCtrl;
  final bool    isLoading;
  final String? error;
  final VoidCallback onSend;

  const _Form({required this.emailCtrl, required this.isLoading, required this.error, required this.onSend});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 16),
        const Text(
          'Forgot your password?',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
        ),
        const SizedBox(height: 8),
        const Text(
          "Enter your email and we'll send you a reset link.",
          style: TextStyle(color: AppColors.textSecondary, fontSize: 14),
        ),
        const SizedBox(height: 32),
        TextField(
          controller:   emailCtrl,
          keyboardType: TextInputType.emailAddress,
          autocorrect:  false,
          enabled:      !isLoading,
          style: const TextStyle(color: AppColors.textPrimary),
          decoration: const InputDecoration(
            labelText:  'Email',
            prefixIcon: Icon(Icons.email_outlined, color: AppColors.textMuted, size: 20),
          ),
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color:        AppColors.danger.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(8),
              border:       Border.all(color: AppColors.danger.withValues(alpha: 0.3)),
            ),
            child: Row(
              children: [
                const Icon(Icons.error_outline, color: AppColors.danger, size: 16),
                const SizedBox(width: 8),
                Expanded(child: Text(error!, style: const TextStyle(color: AppColors.danger, fontSize: 13))),
              ],
            ),
          ),
        ],
        const SizedBox(height: 24),
        AppPrimaryButton(
          label:   'Send reset link',
          onTap:   isLoading ? null : onSend,
          loading: isLoading,
        ),
      ],
    );
  }
}

class _SuccessState extends StatelessWidget {
  final String       email;
  final VoidCallback onResend;
  final VoidCallback onBack;

  const _SuccessState({required this.email, required this.onResend, required this.onBack});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        ShaderMask(
          shaderCallback: (b) => AppColors.brandGradient.createShader(b),
          child: const Icon(Icons.mark_email_read_outlined, color: Colors.white, size: 64),
        ),
        const SizedBox(height: 24),
        const Text(
          'Check your email',
          style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 12),
        Text(
          'We sent a password reset link to\n$email',
          style: const TextStyle(color: AppColors.textSecondary, fontSize: 14),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 8),
        const Text(
          "Didn't receive it? Check your spam folder.",
          style: TextStyle(color: AppColors.textMuted, fontSize: 12),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 40),
        AppPrimaryButton(label: 'Back to sign in', onTap: onBack),
        const SizedBox(height: 16),
        TextButton(
          onPressed: onResend,
          child: const Text('Resend email', style: TextStyle(color: AppColors.brandPurple, fontSize: 14)),
        ),
      ],
    );
  }
}
