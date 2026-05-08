import 'package:flutter/material.dart';

import 'package:didit_sdk/sdk_flutter.dart';

import '../../../core/network/api_client.dart';

class KycScreen extends StatefulWidget {
  const KycScreen({super.key});

  @override
  State<KycScreen> createState() => _KycScreenState();
}

class _KycScreenState extends State<KycScreen> {
  bool _isLoading     = true;
  bool _isStarting    = false;
  String? _statusMsg;

  String _kycStatus        = 'none';
  String _operationalState = 'active';
  Map<String, dynamic>? _eligibility;

  static const _kycMessages = <String, _KycMsg>{
    'none':          _KycMsg('Identity verification required',   'Verify your identity to unlock monetization, payouts, and adult content.',       Colors.grey),
    'pending':       _KycMsg('Verification submitted',           'Documents submitted. We\'ll notify you when the review is complete.',            Color(0xFFCA8A04)),
    'processing':    _KycMsg('Under review',                     'Our system is processing your documents. This usually takes a few minutes.',      Color(0xFF2563EB)),
    'manual_review': _KycMsg('Manual review in progress',        'A human reviewer is checking your documents. This may take up to 24 hours.',     Color(0xFFEA580C)),
    'approved':      _KycMsg('Identity verified ✓',              'Your account is fully verified. All creator features are unlocked.',             Color(0xFF16A34A)),
    'rejected':      _KycMsg('Verification rejected',            'Your submission was rejected. Please re-submit with a valid document.',           Color(0xFFDC2626)),
    'expired':       _KycMsg('Verification expired',             'Your verification has expired. Please re-submit your documents.',                Colors.grey),
  };

  @override
  void initState() {
    super.initState();
    _loadStatus();
  }

  Future<void> _loadStatus() async {
    try {
      final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/profiles/me');
      final body = res.data?['data'] as Map<String, dynamic>?;
      if (!mounted || body == null) return;
      final user = body['user'] as Map<String, dynamic>? ?? {};
      final elig = body['eligibility'] as Map<String, dynamic>?;
      setState(() {
        _kycStatus        = user['kyc_status']        as String? ?? 'none';
        _operationalState = user['operational_state'] as String? ?? 'active';
        _eligibility      = elig;
        _isLoading        = false;
      });
    } catch (_) {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _startKyc() async {
    setState(() { _isStarting = true; _statusMsg = null; });

    try {
      final response = await ApiClient.instance.dio.post<Map<String, dynamic>>('/api/kyc/start');
      final sessionToken = response.data?['data']?['sessionToken'] as String?;
      if (sessionToken == null) {
        setState(() => _statusMsg = 'Failed to start verification. Please try again.');
        return;
      }

      if (!mounted) return;

      final result = await DiditSdk.startVerification(sessionToken);

      switch (result) {
        case VerificationCompleted():
          setState(() => _kycStatus = 'pending');
          await _loadStatus();
        case VerificationCancelled():
          setState(() => _statusMsg = 'Verification cancelled.');
        case VerificationFailed(:final error):
          setState(() => _statusMsg = 'Verification error: ${error.message}');
      }
    } catch (e) {
      setState(() => _statusMsg = 'Something went wrong. Please try again.');
    } finally {
      if (mounted) setState(() => _isStarting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final msg       = _kycMessages[_kycStatus] ?? _kycMessages['none']!;
    final canSubmit = ['none', 'rejected', 'expired'].contains(_kycStatus);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        title: const Text('Identity Verification', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
        iconTheme: const IconThemeData(color: Colors.white),
        centerTitle: true,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFE63946)))
          : SafeArea(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Status card
                    _StatusCard(msg: msg, kycStatus: _kycStatus),
                    const SizedBox(height: 16),

                    // Eligibility tiles
                    _EligibilityTiles(
                      operationalState: _operationalState,
                      eligibility: _eligibility,
                    ),

                    // CTA
                    if (canSubmit) ...[
                      const SizedBox(height: 16),
                      _StartKycCard(
                        isLoading:  _isStarting,
                        statusMsg:  _statusMsg,
                        onStart:    _startKyc,
                      ),
                    ],

                    if (_statusMsg != null && !canSubmit) ...[
                      const SizedBox(height: 12),
                      Text(_statusMsg!, style: const TextStyle(color: Colors.grey, fontSize: 13)),
                    ],
                  ],
                ),
              ),
            ),
    );
  }
}

// ── Status card ───────────────────────────────────────────────────────────────

class _KycMsg {
  final String title;
  final String body;
  final Color color;
  const _KycMsg(this.title, this.body, this.color);
}

class _StatusCard extends StatelessWidget {
  final _KycMsg msg;
  final String kycStatus;
  const _StatusCard({required this.msg, required this.kycStatus});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF111111),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF222222)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(msg.title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: msg.color)),
          const SizedBox(height: 8),
          Text(msg.body, style: const TextStyle(color: Colors.grey, fontSize: 13, height: 1.5)),
        ],
      ),
    );
  }
}

// ── Eligibility tiles ─────────────────────────────────────────────────────────

class _EligibilityTiles extends StatelessWidget {
  final String operationalState;
  final Map<String, dynamic>? eligibility;

  const _EligibilityTiles({required this.operationalState, this.eligibility});

  static const _tiles = [
    _Tile('can_monetize',      'Monetization', '💰', 'Subscriptions, PPV, tips'),
    _Tile('can_stream',        'Go Live',       '📡', 'Start a live stream'),
    _Tile('can_payout',        'Payouts',       '💸', 'Withdraw your earnings'),
    _Tile('can_adult_content', 'Adult Content', '🔞', 'Content for 18+ audience'),
  ];

  static const _stateBadges = <String, _BadgeStyle>{
    'active':      _BadgeStyle('Active',      Color(0xFF14532D), Color(0xFF4ADE80)),
    'frozen':      _BadgeStyle('Frozen',      Color(0xFF1E3A5F), Color(0xFF60A5FA)),
    'restricted':  _BadgeStyle('Restricted',  Color(0xFF713F12), Color(0xFFFBBF24)),
    'pending_kyc': _BadgeStyle('Pending KYC', Color(0xFF7C2D12), Color(0xFFFB923C)),
    'suspended':   _BadgeStyle('Suspended',   Color(0xFF7F1D1D), Color(0xFFF87171)),
  };

  @override
  Widget build(BuildContext context) {
    final badge = _stateBadges[operationalState] ?? _stateBadges['active']!;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF111111),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF222222)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Account eligibility', style: TextStyle(color: Colors.grey, fontSize: 12, fontWeight: FontWeight.w500)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: badge.bg,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(badge.label, style: TextStyle(color: badge.fg, fontSize: 11, fontWeight: FontWeight.w500)),
              ),
            ],
          ),
          const SizedBox(height: 12),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 8,
            mainAxisSpacing: 8,
            childAspectRatio: 2.0,
            children: _tiles.map((tile) {
              final enabled = eligibility?[tile.key] == true;
              return _TileCard(tile: tile, enabled: enabled);
            }).toList(),
          ),
        ],
      ),
    );
  }
}

class _Tile {
  final String key;
  final String label;
  final String emoji;
  final String desc;
  const _Tile(this.key, this.label, this.emoji, this.desc);
}

class _BadgeStyle {
  final String label;
  final Color bg;
  final Color fg;
  const _BadgeStyle(this.label, this.bg, this.fg);
}

class _TileCard extends StatelessWidget {
  final _Tile tile;
  final bool enabled;
  const _TileCard({required this.tile, required this.enabled});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: enabled ? const Color(0xFF052E16).withValues(alpha: 0.8) : const Color(0xFF1A1A1A),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: enabled ? const Color(0xFF166534).withValues(alpha: 0.6) : const Color(0xFF2A2A2A),
        ),
      ),
      child: Row(
        children: [
          Text(tile.emoji, style: const TextStyle(fontSize: 18)),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  tile.label,
                  style: TextStyle(
                    color: enabled ? Colors.white : const Color(0xFF555555),
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                  ),
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          if (enabled)
            const Icon(Icons.check_circle, color: Color(0xFF4ADE80), size: 14),
        ],
      ),
    );
  }
}

// ── Start KYC CTA ─────────────────────────────────────────────────────────────

class _StartKycCard extends StatelessWidget {
  final bool isLoading;
  final String? statusMsg;
  final VoidCallback onStart;

  const _StartKycCard({required this.isLoading, this.statusMsg, required this.onStart});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF111111),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF222222)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Start verification', style: TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          _infoRow(Icons.badge_outlined,   'Government-issued ID (passport or national ID)'),
          const SizedBox(height: 8),
          _infoRow(Icons.face_outlined,    'Selfie matching your ID photo'),
          const SizedBox(height: 8),
          _infoRow(Icons.remove_red_eye_outlined, 'Liveness check (blink or turn head)'),
          const SizedBox(height: 16),
          if (statusMsg != null) ...[
            Text(statusMsg!, style: const TextStyle(color: Colors.grey, fontSize: 12)),
            const SizedBox(height: 12),
          ],
          SizedBox(
            width: double.infinity,
            height: 48,
            child: ElevatedButton(
              onPressed: isLoading ? null : onStart,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE63946),
                foregroundColor: Colors.white,
                disabledBackgroundColor: const Color(0xFFE63946).withValues(alpha: 0.5),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: isLoading
                  ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                  : const Text('Start identity verification', style: TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
          const SizedBox(height: 10),
          const Text(
            'Your data is encrypted and processed securely by Didit.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF444444), fontSize: 11),
          ),
        ],
      ),
    );
  }

  Widget _infoRow(IconData icon, String text) => Row(
    children: [
      Icon(icon, color: const Color(0xFF555555), size: 16),
      const SizedBox(width: 8),
      Expanded(child: Text(text, style: const TextStyle(color: Colors.grey, fontSize: 13))),
    ],
  );
}
