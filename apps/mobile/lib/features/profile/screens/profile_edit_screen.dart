import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/network/api_client.dart';

class ProfileEditScreen extends ConsumerStatefulWidget {
  const ProfileEditScreen({super.key});

  @override
  ConsumerState<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends ConsumerState<ProfileEditScreen> {
  final _displayNameCtrl = TextEditingController();
  final _usernameCtrl    = TextEditingController();
  final _bioCtrl         = TextEditingController();

  bool    _isLoading  = true;
  bool    _isSaving   = false;
  String? _error;
  String? _successMsg;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  @override
  void dispose() {
    _displayNameCtrl.dispose();
    _usernameCtrl.dispose();
    _bioCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    if (Supabase.instance.client.auth.currentUser == null) {
      context.go('/auth/login');
      return;
    }

    try {
      final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/profiles/me',
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      if (!mounted) return;
      _displayNameCtrl.text = data['displayName'] as String? ?? '';
      _usernameCtrl.text    = data['username']    as String? ?? '';
      _bioCtrl.text         = data['bio']         as String? ?? '';
    } catch (_) {
      // non-fatal: user may not have a profile yet
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _save() async {
    final displayName = _displayNameCtrl.text.trim();
    final username    = _usernameCtrl.text.trim().toLowerCase();
    final bio         = _bioCtrl.text.trim();

    if (displayName.isEmpty) {
      setState(() => _error = 'Display name cannot be empty');
      return;
    }
    if (username.length < 3) {
      setState(() => _error = 'Username must be at least 3 characters');
      return;
    }

    setState(() { _isSaving = true; _error = null; _successMsg = null; });

    try {
      await ApiClient.instance.dio.patch<void>(
        '/api/profiles/me',
        data: {
          'displayName': displayName,
          'username':    username,
          'bio':         bio,
        },
      );

      if (mounted) {
        setState(() => _successMsg = 'Profile updated');
        await Future<void>.delayed(const Duration(seconds: 1));
        if (mounted) context.pop();
      }
    } catch (e) {
      final data = (e as dynamic).response?.data as Map?;
      final msg  = data?['error']?['message'] as String?;
      setState(() => _error = msg ?? 'Failed to save profile');
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('Edit profile', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
        centerTitle: true,
        actions: [
          if (!_isLoading)
            TextButton(
              onPressed: _isSaving ? null : _save,
              child: _isSaving
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(color: Color(0xFFE63946), strokeWidth: 2))
                  : const Text('Save', style: TextStyle(color: Color(0xFFE63946), fontWeight: FontWeight.w600)),
            ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFE63946)))
          : SafeArea(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Avatar placeholder
                    Center(
                      child: Stack(
                        alignment: Alignment.bottomRight,
                        children: [
                          Container(
                            width: 80,
                            height: 80,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: const Color(0xFF1A1A1A),
                              border: Border.all(color: const Color(0xFF333333)),
                            ),
                            child: const Icon(Icons.person, color: Color(0xFF555555), size: 40),
                          ),
                          Container(
                            padding: const EdgeInsets.all(4),
                            decoration: const BoxDecoration(
                              shape: BoxShape.circle,
                              color: Color(0xFFE63946),
                            ),
                            child: const Icon(Icons.camera_alt, color: Colors.white, size: 14),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    const Center(
                      child: Text('Change photo', style: TextStyle(color: Color(0xFFE63946), fontSize: 13)),
                    ),
                    const SizedBox(height: 32),

                    _sectionLabel('Display name'),
                    const SizedBox(height: 6),
                    _buildField(_displayNameCtrl, 'Your name'),
                    const SizedBox(height: 16),

                    _sectionLabel('Username'),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _usernameCtrl,
                      style: const TextStyle(color: Colors.white),
                      onChanged: (v) => _usernameCtrl.value = _usernameCtrl.value.copyWith(
                        text: v.toLowerCase().replaceAll(RegExp(r'[^a-z0-9_]'), ''),
                        selection: TextSelection.collapsed(offset: v.toLowerCase().replaceAll(RegExp(r'[^a-z0-9_]'), '').length),
                      ),
                      decoration: _decoration('username').copyWith(
                        prefixText: '@',
                        prefixStyle: const TextStyle(color: Colors.grey),
                      ),
                    ),
                    const SizedBox(height: 16),

                    _sectionLabel('Bio'),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _bioCtrl,
                      maxLines: 4,
                      maxLength: 300,
                      style: const TextStyle(color: Colors.white),
                      decoration: _decoration('Tell your fans about yourself…').copyWith(
                        counterStyle: const TextStyle(color: Color(0xFF555555)),
                      ),
                    ),

                    if (_error != null) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.red.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.red.withValues(alpha: 0.3)),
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

                    if (_successMsg != null) ...[
                      const SizedBox(height: 8),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.green.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: Colors.green.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.check_circle_outline, color: Colors.green, size: 16),
                            const SizedBox(width: 8),
                            Text(_successMsg!, style: const TextStyle(color: Colors.green, fontSize: 13)),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
    );
  }

  Widget _sectionLabel(String text) =>
      Text(text, style: const TextStyle(color: Colors.grey, fontSize: 12, fontWeight: FontWeight.w500));

  Widget _buildField(TextEditingController ctrl, String hint) => TextField(
    controller: ctrl,
    style: const TextStyle(color: Colors.white),
    decoration: _decoration(hint),
  );

  InputDecoration _decoration(String hint) => InputDecoration(
    hintText: hint,
    hintStyle: const TextStyle(color: Color(0xFF555555)),
    filled: true,
    fillColor: const Color(0xFF111111),
    border:        OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF333333))),
    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE63946))),
  );
}
