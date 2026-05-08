import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_client.dart';

class GoLiveScreen extends StatefulWidget {
  const GoLiveScreen({super.key});

  @override
  State<GoLiveScreen> createState() => _GoLiveScreenState();
}

class _GoLiveScreenState extends State<GoLiveScreen> {
  final _titleCtrl      = TextEditingController();
  final _thresholdCtrl  = TextEditingController();
  bool  _isPrivate      = false;
  bool  _isLoading      = false;
  String? _error;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _thresholdCtrl.dispose();
    super.dispose();
  }

  Future<void> _goLive() async {
    final title = _titleCtrl.text.trim();
    if (title.length < 3) {
      setState(() => _error = 'Title must be at least 3 characters.');
      return;
    }

    setState(() { _isLoading = true; _error = null; });

    try {
      // Step 1: create session
      final createRes = await ApiClient.instance.dio.post<Map<String, dynamic>>(
        '/api/streaming/sessions',
        data: {
          'title':                   title,
          'isPrivate':               _isPrivate,
          'privateThresholdCredits': _isPrivate
              ? int.tryParse(_thresholdCtrl.text.trim()) ?? 0
              : 0,
        },
      );
      final sessionId = createRes.data!['data']['id'] as String;

      // Step 2: start session (creates LiveKit room)
      await ApiClient.instance.dio.post<void>(
        '/api/streaming/sessions/$sessionId/start',
      );

      if (!mounted) return;
      // Navigate to stream screen as creator
      context.go('/stream/$sessionId?creator=1');
    } on Exception catch (e) {
      setState(() => _error = e.toString().replaceAll('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('Go Live',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        centerTitle: true,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Live indicator
              Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFFE63946).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: const Color(0xFFE63946).withValues(alpha: 0.4)),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.circle, color: Color(0xFFE63946), size: 10),
                      SizedBox(width: 8),
                      Text('LIVE BROADCAST',
                          style: TextStyle(
                              color: Color(0xFFE63946),
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.2)),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 32),

              _label('Stream title'),
              const SizedBox(height: 8),
              TextField(
                controller: _titleCtrl,
                maxLength:  200,
                style: const TextStyle(color: Colors.white),
                decoration: _inputDeco('e.g. Late night hangout 🎉'),
              ),
              const SizedBox(height: 20),

              // Private room toggle
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF111111),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF333333)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.lock_outline,
                        color: Color(0xFF555555), size: 20),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Private room',
                              style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  fontWeight: FontWeight.w500)),
                          SizedBox(height: 2),
                          Text('Viewers unlock access by sending gifts',
                              style: TextStyle(
                                  color: Color(0xFF555555), fontSize: 12)),
                        ],
                      ),
                    ),
                    Switch(
                      value:            _isPrivate,
                      activeThumbColor: const Color(0xFFE63946),
                      activeTrackColor: const Color(0xFFE63946).withValues(alpha: 0.4),
                      onChanged: (v) => setState(() => _isPrivate = v),
                    ),
                  ],
                ),
              ),

              if (_isPrivate) ...[
                const SizedBox(height: 16),
                _label('Gift threshold (credits)'),
                const SizedBox(height: 8),
                TextField(
                  controller:   _thresholdCtrl,
                  keyboardType: TextInputType.number,
                  style: const TextStyle(color: Colors.white),
                  decoration:   _inputDeco('e.g. 500'),
                ),
              ],

              if (_error != null) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.red.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.red.withValues(alpha: 0.3)),
                  ),
                  child: Text(_error!,
                      style: const TextStyle(color: Colors.red, fontSize: 13)),
                ),
              ],

              const SizedBox(height: 32),
              SizedBox(
                width:  double.infinity,
                height: 52,
                child: ElevatedButton.icon(
                  onPressed: _isLoading ? null : _goLive,
                  icon: _isLoading
                      ? const SizedBox(
                          width: 18, height: 18,
                          child: CircularProgressIndicator(
                              color: Colors.white, strokeWidth: 2))
                      : const Icon(Icons.videocam, color: Colors.white),
                  label: Text(
                    _isLoading ? 'Starting…' : 'Go Live Now',
                    style: const TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w700),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor:        const Color(0xFFE63946),
                    disabledBackgroundColor: const Color(0xFFE63946).withValues(alpha: 0.5),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _label(String text) => Text(text,
      style: const TextStyle(
          color: Colors.grey, fontSize: 12, fontWeight: FontWeight.w500));

  InputDecoration _inputDeco(String hint) => InputDecoration(
    hintText:      hint,
    hintStyle:     const TextStyle(color: Color(0xFF555555)),
    filled:        true,
    fillColor:     const Color(0xFF111111),
    counterStyle:  const TextStyle(color: Color(0xFF555555)),
    border:        OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF333333))),
    enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFF333333))),
    focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: Color(0xFFE63946))),
  );
}
