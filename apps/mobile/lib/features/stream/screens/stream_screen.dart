import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../../core/network/api_client.dart';
import '../models/stream_models.dart';

// ── Connection state machine ───────────────────────────────────────────────────

enum _ConnStatus { connecting, connected, disconnected, error }

// ── Screen ─────────────────────────────────────────────────────────────────────

class StreamScreen extends StatefulWidget {
  final String sessionId;
  final bool   isCreator;

  const StreamScreen({
    super.key,
    required this.sessionId,
    required this.isCreator,
  });

  @override
  State<StreamScreen> createState() => _StreamScreenState();
}

class _StreamScreenState extends State<StreamScreen> {
  // ── LiveKit ──────────────────────────────────────────────────────────────────
  final _room = Room(
    roomOptions: const RoomOptions(
      defaultVideoPublishOptions: VideoPublishOptions(videoCodec: 'h264'),
      defaultAudioPublishOptions: AudioPublishOptions(),
    ),
  );
  late final EventsListener<RoomEvent> _listener;

  _ConnStatus      _status     = _ConnStatus.connecting;
  VideoTrack?      _remoteVideo;   // viewer: creator's track
  LocalVideoTrack? _localVideo;    // creator: own camera
  bool _isMicMuted   = false;
  bool _isCameraOff  = false;
  bool _frontCamera  = true;

  // ── Session ──────────────────────────────────────────────────────────────────
  LiveSession? _session;

  // ── Chat ─────────────────────────────────────────────────────────────────────
  final List<StreamChatMessage> _chat = [];
  final _chatCtrl   = TextEditingController();
  final _chatScroll = ScrollController();
  Timer? _chatTimer;
  bool  _showChat   = true;

  // ── Gifts ────────────────────────────────────────────────────────────────────
  List<GiftCatalogItem> _catalog  = [];
  final List<_FloatingGift> _giftAnims = [];

  // ── Private room ─────────────────────────────────────────────────────────────
  bool   _hasPrivateAccess = false;
  bool   _privateLoading   = false;

  // ── Viewers ──────────────────────────────────────────────────────────────────
  int _viewerCount = 0;

  String? _error;

  // ── Lifecycle ─────────────────────────────────────────────────────────────────

  @override
  void initState() {
    super.initState();
    _listener = _room.createListener();
    _setupRoomListeners();
    _initStream();
  }

  @override
  void dispose() {
    _chatTimer?.cancel();
    _chatCtrl.dispose();
    _chatScroll.dispose();
    _listener.dispose();
    _room.disconnect();
    _room.dispose();
    super.dispose();
  }

  // ── Room event wiring ─────────────────────────────────────────────────────────

  void _setupRoomListeners() {
    _listener
      ..on<RoomConnectedEvent>((_) {
        if (!mounted) return;
        setState(() => _status = _ConnStatus.connected);
        _startChatPolling();
      })
      ..on<RoomDisconnectedEvent>((_) {
        if (!mounted) return;
        setState(() => _status = _ConnStatus.disconnected);
      })
      ..on<TrackSubscribedEvent>((e) {
        if (!mounted) return;
        if (e.track is VideoTrack) {
          setState(() => _remoteVideo = e.track as VideoTrack);
        }
      })
      ..on<TrackUnsubscribedEvent>((e) {
        if (!mounted) return;
        if (e.track is VideoTrack) {
          setState(() => _remoteVideo = null);
        }
      })
      ..on<ParticipantConnectedEvent>((_) {
        if (!mounted) return;
        setState(() => _viewerCount++);
      })
      ..on<ParticipantDisconnectedEvent>((_) {
        if (!mounted) return;
        setState(() => _viewerCount = (_viewerCount - 1).clamp(0, 99999));
      });
  }

  // ── Init: fetch token → connect ───────────────────────────────────────────────

  Future<void> _initStream() async {
    try {
      // Load session metadata
      final sessionRes = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/streaming/sessions/${widget.sessionId}',
      );
      final sessionData = sessionRes.data!['data'] as Map<String, dynamic>;
      if (mounted) setState(() => _session = LiveSession.fromJson(sessionData));

      // Fetch LiveKit token
      final tokenPath = widget.isCreator
          ? '/api/streaming/sessions/${widget.sessionId}/token/creator'
          : '/api/streaming/sessions/${widget.sessionId}/token/viewer';

      final tokenRes = await ApiClient.instance.dio
          .get<Map<String, dynamic>>(tokenPath);
      final token  = tokenRes.data!['data']['token'] as String;
      final wsUrl  = tokenRes.data!['data']['url']   as String;

      // Connect to LiveKit room
      await _room.connect(wsUrl, token);

      // Creator: publish camera + mic
      if (widget.isCreator) await _publishCreatorTracks();

      // Load gift catalog (viewer only)
      if (!widget.isCreator) await _loadGiftCatalog();

      if (mounted) {
        setState(() {
          _status      = _ConnStatus.connected;
          _viewerCount = _session?.viewerCount ?? 0;
        });
        _startChatPolling();
      }
    } catch (e) {
      if (mounted) setState(() { _status = _ConnStatus.error; _error = e.toString(); });
    }
  }

  Future<void> _publishCreatorTracks() async {
    try {
      _localVideo = await LocalVideoTrack.createCameraTrack(
        const CameraCaptureOptions(cameraPosition: CameraPosition.front),
      );
      await _room.localParticipant?.publishVideoTrack(_localVideo!);
      await _room.localParticipant?.setMicrophoneEnabled(true);
    } catch (_) {
      // Camera/mic permission denied — stream continues audio-only
    }
  }

  // ── Chat polling ──────────────────────────────────────────────────────────────

  void _startChatPolling() {
    _chatTimer = Timer.periodic(const Duration(seconds: 4), (_) => _fetchChat());
    _fetchChat();
  }

  Future<void> _fetchChat() async {
    try {
      final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/streaming/sessions/${widget.sessionId}/chat',
        queryParameters: {'limit': 30},
      );
      final items = (res.data!['data'] as List).cast<Map<String, dynamic>>();
      final msgs  = items.map(StreamChatMessage.fromJson).toList().reversed.toList();
      if (!mounted) return;
      setState(() => _chat
        ..clear()
        ..addAll(msgs));
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_chatScroll.hasClients) {
          _chatScroll.jumpTo(_chatScroll.position.maxScrollExtent);
        }
      });
    } catch (_) {}
  }

  Future<void> _sendChat() async {
    final text = _chatCtrl.text.trim();
    if (text.isEmpty) return;
    _chatCtrl.clear();
    try {
      await ApiClient.instance.dio.post<void>(
        '/api/streaming/sessions/${widget.sessionId}/chat',
        data: {'message': text},
      );
      await _fetchChat();
    } catch (_) {}
  }

  // ── Gift catalog + send ───────────────────────────────────────────────────────

  Future<void> _loadGiftCatalog() async {
    try {
      final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/streaming/gifts/catalog',
      );
      final items = (res.data!['data'] as List).cast<Map<String, dynamic>>();
      if (mounted) setState(() => _catalog = items.map(GiftCatalogItem.fromJson).toList());
    } catch (_) {}
  }

  Future<void> _sendGift(GiftCatalogItem gift) async {
    try {
      await ApiClient.instance.dio.post<void>(
        '/api/streaming/sessions/${widget.sessionId}/gifts',
        data: {
          'giftId':    gift.id,
          'creatorId': _session?.creatorId ?? '',
        },
      );
      _showGiftAnimation(gift.name);
    } on Exception catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceAll('Exception: ', '')),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  void _showGiftAnimation(String giftName) {
    final anim = _FloatingGift(name: giftName, id: DateTime.now().millisecondsSinceEpoch);
    setState(() => _giftAnims.add(anim));
    Future.delayed(const Duration(seconds: 3), () {
      if (mounted) setState(() => _giftAnims.removeWhere((g) => g.id == anim.id));
    });
  }

  // ── Creator controls ──────────────────────────────────────────────────────────

  Future<void> _toggleMic() async {
    _isMicMuted = !_isMicMuted;
    await _room.localParticipant?.setMicrophoneEnabled(!_isMicMuted);
    if (mounted) setState(() {});
  }

  Future<void> _toggleCamera() async {
    _isCameraOff = !_isCameraOff;
    await _room.localParticipant?.setCameraEnabled(!_isCameraOff);
    if (mounted) setState(() {});
  }

  Future<void> _flipCamera() async {
    _frontCamera = !_frontCamera;
    await _localVideo?.setCameraPosition(
      _frontCamera ? CameraPosition.front : CameraPosition.back,
    );
    if (mounted) setState(() {});
  }

  Future<void> _endStream() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF1A1A1A),
        title: const Text('End stream?',
            style: TextStyle(color: Colors.white)),
        content: const Text('This will end the stream for all viewers.',
            style: TextStyle(color: Colors.grey)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel',
                style: TextStyle(color: Colors.grey)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('End',
                style: TextStyle(color: Color(0xFFE63946))),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;
    try {
      await ApiClient.instance.dio.post<void>(
        '/api/streaming/sessions/${widget.sessionId}/end',
      );
    } catch (_) {}
    if (mounted) context.go('/');
  }

  Future<void> _kickViewer(String userId) async {
    await ApiClient.instance.dio.post<void>(
      '/api/streaming/sessions/${widget.sessionId}/kick',
      data: {'userId': userId, 'reason': 'Removed by creator'},
    );
  }

  // ── Private room unlock ───────────────────────────────────────────────────────

  Future<void> _unlockPrivateRoom() async {
    setState(() => _privateLoading = true);
    try {
      final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/streaming/sessions/${widget.sessionId}/token/private',
      );
      final token = res.data!['data']['token'] as String;
      final url   = res.data!['data']['url']   as String;
      // Reconnect to private room
      await _room.disconnect();
      await _room.connect(url, token);
      if (mounted) setState(() => _hasPrivateAccess = true);
    } on Exception catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(e.toString().replaceAll('Exception: ', '')),
        backgroundColor: const Color(0xFF1A1A1A),
      ));
    } finally {
      if (mounted) setState(() => _privateLoading = false);
    }
  }

  // ── Build ─────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    if (_status == _ConnStatus.connecting) return _buildConnecting();
    if (_status == _ConnStatus.error)      return _buildError();
    if (_status == _ConnStatus.disconnected) return _buildEnded();

    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // ── Video layer ───────────────────────────────────────────────────
          _buildVideo(),

          // ── Top bar ───────────────────────────────────────────────────────
          Positioned(
            top: 0, left: 0, right: 0,
            child: _buildTopBar(),
          ),

          // ── Gift animations ───────────────────────────────────────────────
          ..._giftAnims.map(_buildGiftAnim),

          // ── Private room banner ───────────────────────────────────────────
          if (_session?.isPrivate == true && !_hasPrivateAccess && !widget.isCreator)
            Positioned(
              top: 100, left: 24, right: 24,
              child: _buildPrivateBanner(),
            ),

          // ── Viewer count (viewer) ─────────────────────────────────────────
          if (!widget.isCreator)
            Positioned(
              right: 16, top: 100,
              child: _buildViewerGiftButtons(),
            ),

          // ── Creator controls ──────────────────────────────────────────────
          if (widget.isCreator)
            Positioned(
              right: 16, top: 100,
              child: _buildCreatorControls(),
            ),

          // ── Chat overlay ──────────────────────────────────────────────────
          Positioned(
            left: 0, right: 0, bottom: 0,
            child: _buildChatOverlay(),
          ),
        ],
      ),
    );
  }

  // ── Video widget ──────────────────────────────────────────────────────────────

  Widget _buildVideo() {
    if (widget.isCreator) {
      if (_localVideo != null && !_isCameraOff) {
        return VideoTrackRenderer(_localVideo!);
      }
    } else {
      if (_remoteVideo != null) {
        return VideoTrackRenderer(_remoteVideo!);
      }
    }
    return Container(
      color: Colors.black,
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              widget.isCreator && _isCameraOff
                  ? Icons.videocam_off_outlined
                  : Icons.videocam_outlined,
              color: const Color(0xFF333333),
              size: 64,
            ),
            const SizedBox(height: 12),
            Text(
              widget.isCreator
                  ? (_isCameraOff ? 'Camera off' : 'Starting camera…')
                  : 'Waiting for stream…',
              style: const TextStyle(color: Color(0xFF555555), fontSize: 14),
            ),
          ],
        ),
      ),
    );
  }

  // ── Top bar ───────────────────────────────────────────────────────────────────

  Widget _buildTopBar() => SafeArea(
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          // Live badge
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: const Color(0xFFE63946),
              borderRadius: BorderRadius.circular(6),
            ),
            child: const Text('LIVE',
                style: TextStyle(
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 1)),
          ),
          const SizedBox(width: 8),
          // Title
          Expanded(
            child: Text(
              _session?.title ?? '',
              style: const TextStyle(
                  color: Colors.white,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  shadows: [Shadow(blurRadius: 8, color: Colors.black)]),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          const SizedBox(width: 8),
          // Viewer count
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(
              color: Colors.black54,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.remove_red_eye_outlined,
                    color: Colors.white70, size: 14),
                const SizedBox(width: 4),
                Text('$_viewerCount',
                    style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w600)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          // Close / end button
          GestureDetector(
            onTap: widget.isCreator ? _endStream : () => context.go('/'),
            child: Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: Colors.black54,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Icon(
                widget.isCreator ? Icons.stop_circle_outlined : Icons.close,
                color: widget.isCreator
                    ? const Color(0xFFE63946)
                    : Colors.white,
                size: 20,
              ),
            ),
          ),
        ],
      ),
    ),
  );

  // ── Creator controls panel ────────────────────────────────────────────────────

  Widget _buildCreatorControls() => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      _controlBtn(
        icon:    _isMicMuted ? Icons.mic_off : Icons.mic,
        label:   _isMicMuted ? 'Unmute' : 'Mute',
        color:   _isMicMuted ? const Color(0xFFE63946) : Colors.white,
        onTap:   _toggleMic,
      ),
      const SizedBox(height: 12),
      _controlBtn(
        icon:    _isCameraOff ? Icons.videocam_off : Icons.videocam,
        label:   _isCameraOff ? 'Cam off' : 'Cam on',
        color:   _isCameraOff ? const Color(0xFFE63946) : Colors.white,
        onTap:   _toggleCamera,
      ),
      const SizedBox(height: 12),
      _controlBtn(
        icon:  Icons.flip_camera_ios_outlined,
        label: 'Flip',
        color: Colors.white,
        onTap: _flipCamera,
      ),
      const SizedBox(height: 12),
      _controlBtn(
        icon:  Icons.people_outline,
        label: 'Viewers',
        color: Colors.white,
        onTap: _showViewerList,
      ),
    ],
  );

  Widget _controlBtn({
    required IconData icon,
    required String   label,
    required Color    color,
    required VoidCallback onTap,
  }) =>
      GestureDetector(
        onTap: onTap,
        child: Container(
          width: 52, height: 52,
          decoration: BoxDecoration(
            color: Colors.black54,
            shape: BoxShape.circle,
            border: Border.all(color: Colors.white12),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, color: color, size: 20),
              const SizedBox(height: 2),
              Text(label,
                  style: TextStyle(
                      color: color, fontSize: 8, fontWeight: FontWeight.w500)),
            ],
          ),
        ),
      );

  // ── Viewer gift buttons ───────────────────────────────────────────────────────

  Widget _buildViewerGiftButtons() => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      _controlBtn(
        icon:  Icons.card_giftcard_outlined,
        label: 'Gift',
        color: const Color(0xFFE63946),
        onTap: _showGiftSheet,
      ),
      if (_showChat) ...[
        const SizedBox(height: 12),
        _controlBtn(
          icon:  Icons.chat_bubble_outline,
          label: 'Chat',
          color: Colors.white,
          onTap: () => setState(() => _showChat = !_showChat),
        ),
      ],
    ],
  );

  // ── Private room banner ───────────────────────────────────────────────────────

  Widget _buildPrivateBanner() {
    final threshold   = _session?.privateThresholdCredits ?? 0;
    final contributed = _session?.totalGiftsCredits ?? 0;
    final progress    = threshold > 0
        ? (contributed / threshold).clamp(0.0, 1.0)
        : 0.0;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.8),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE63946).withValues(alpha: 0.4)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.lock_outline, color: Color(0xFFE63946), size: 16),
              SizedBox(width: 6),
              Text('Private Room',
                  style: TextStyle(
                      color: Color(0xFFE63946),
                      fontSize: 13,
                      fontWeight: FontWeight.w700)),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            'Unlock by sending gifts — $contributed / $threshold credits',
            style: const TextStyle(color: Colors.white70, fontSize: 11),
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value:           progress,
              backgroundColor: const Color(0xFF333333),
              valueColor:
                  const AlwaysStoppedAnimation(Color(0xFFE63946)),
              minHeight: 6,
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _privateLoading ? null : _unlockPrivateRoom,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE63946),
                padding: const EdgeInsets.symmetric(vertical: 10),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10)),
              ),
              child: _privateLoading
                  ? const SizedBox(
                      width: 16, height: 16,
                      child: CircularProgressIndicator(
                          color: Colors.white, strokeWidth: 2))
                  : const Text('Unlock Private Room',
                      style: TextStyle(
                          color: Colors.white,
                          fontSize: 13,
                          fontWeight: FontWeight.w600)),
            ),
          ),
        ],
      ),
    );
  }

  // ── Chat overlay ──────────────────────────────────────────────────────────────

  Widget _buildChatOverlay() => SafeArea(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Message list (last 8 messages)
        if (_showChat && _chat.isNotEmpty)
          SizedBox(
            height: 180,
            child: ListView.builder(
              controller: _chatScroll,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              itemCount: _chat.length > 8 ? 8 : _chat.length,
              itemBuilder: (_, i) {
                final offset = _chat.length > 8 ? _chat.length - 8 : 0;
                final msg    = _chat[offset + i];
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: RichText(
                    text: TextSpan(children: [
                      TextSpan(
                        text: '${msg.username} ',
                        style: const TextStyle(
                            color: Color(0xFFE63946),
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            shadows: [Shadow(blurRadius: 4, color: Colors.black)]),
                      ),
                      TextSpan(
                        text: msg.message,
                        style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            shadows: [Shadow(blurRadius: 4, color: Colors.black)]),
                      ),
                    ]),
                  ),
                );
              },
            ),
          ),

        // Input bar
        Container(
          color: Colors.black.withValues(alpha: 0.7),
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _chatCtrl,
                  style: const TextStyle(color: Colors.white, fontSize: 13),
                  decoration: InputDecoration(
                    hintText:      'Say something…',
                    hintStyle:     const TextStyle(color: Color(0xFF555555), fontSize: 13),
                    filled:        true,
                    fillColor:     const Color(0xFF1A1A1A),
                    contentPadding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 8),
                    border:        OutlineInputBorder(
                        borderRadius: BorderRadius.circular(20),
                        borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(20),
                        borderSide: BorderSide.none),
                    focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(20),
                        borderSide: BorderSide.none),
                  ),
                  onSubmitted: (_) => _sendChat(),
                ),
              ),
              const SizedBox(width: 8),
              GestureDetector(
                onTap: _sendChat,
                child: Container(
                  width: 36, height: 36,
                  decoration: const BoxDecoration(
                    color: Color(0xFFE63946),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.send_rounded,
                      color: Colors.white, size: 16),
                ),
              ),
            ],
          ),
        ),
      ],
    ),
  );

  // ── Gift bottom sheet ─────────────────────────────────────────────────────────

  void _showGiftSheet() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF111111),
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => _catalog.isEmpty
          ? const SizedBox(
              height: 160,
              child: Center(
                  child: CircularProgressIndicator(color: Color(0xFFE63946))))
          : Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Send a Gift',
                      style: TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w700)),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: _catalog.map((gift) => GestureDetector(
                      onTap: () {
                        Navigator.pop(context);
                        _sendGift(gift);
                      },
                      child: Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: const Color(0xFF1A1A1A),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF333333)),
                        ),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            gift.iconUrl != null
                                ? Image.network(gift.iconUrl!,
                                    width: 40, height: 40,
                                    errorBuilder: (_, __, ___) =>
                                        const Icon(Icons.card_giftcard,
                                            color: Color(0xFFE63946), size: 40))
                                : const Icon(Icons.card_giftcard,
                                    color: Color(0xFFE63946), size: 40),
                            const SizedBox(height: 6),
                            Text(gift.name,
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600)),
                            const SizedBox(height: 2),
                            Text('${gift.creditsCost}cr',
                                style: const TextStyle(
                                    color: Color(0xFFE63946),
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    )).toList(),
                  ),
                  const SizedBox(height: 8),
                ],
              ),
            ),
    );
  }

  // ── Viewer list sheet (creator) ───────────────────────────────────────────────

  void _showViewerList() {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF111111),
      shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Viewers ($_viewerCount)',
                style: const TextStyle(
                    color: Colors.white,
                    fontSize: 16,
                    fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            ListView.builder(
              shrinkWrap: true,
              itemCount:  _room.remoteParticipants.length,
              itemBuilder: (_, i) {
                final p = _room.remoteParticipants.values.elementAt(i);
                return ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    p.identity,
                    style: const TextStyle(color: Colors.white, fontSize: 13),
                  ),
                  trailing: TextButton(
                    onPressed: () {
                      Navigator.pop(ctx);
                      _kickViewer(p.identity);
                    },
                    child: const Text('Kick',
                        style: TextStyle(color: Color(0xFFE63946))),
                  ),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  // ── Floating gift animation ───────────────────────────────────────────────────

  Widget _buildGiftAnim(_FloatingGift gift) => Positioned(
    right: 20,
    bottom: 200 + (gift.id % 100).toDouble(),
    child: TweenAnimationBuilder<double>(
      tween:    Tween(begin: 0, end: 1),
      duration: const Duration(seconds: 3),
      builder: (_, t, child) => Opacity(
        opacity: t < 0.8 ? 1.0 : (1.0 - t) / 0.2,
        child:   Transform.translate(
          offset: Offset(0, -80 * t),
          child:  child,
        ),
      ),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: const Color(0xFFE63946).withValues(alpha: 0.9),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.card_giftcard, color: Colors.white, size: 16),
            const SizedBox(width: 4),
            Text(gift.name,
                style: const TextStyle(
                    color: Colors.white,
                    fontSize: 12,
                    fontWeight: FontWeight.w700)),
          ],
        ),
      ),
    ),
  );

  // ── Status screens ────────────────────────────────────────────────────────────

  Widget _buildConnecting() => Scaffold(
    backgroundColor: Colors.black,
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const CircularProgressIndicator(color: Color(0xFFE63946)),
          const SizedBox(height: 24),
          Text(
            widget.isCreator ? 'Starting your stream…' : 'Joining stream…',
            style: const TextStyle(color: Colors.white, fontSize: 16),
          ),
        ],
      ),
    ),
  );

  Widget _buildError() => Scaffold(
    backgroundColor: Colors.black,
    body: Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline, color: Colors.red, size: 52),
            const SizedBox(height: 16),
            Text(
              _error ?? 'Failed to connect',
              style: const TextStyle(color: Colors.grey, fontSize: 14),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            ElevatedButton(
              onPressed: () => context.go('/'),
              style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFE63946)),
              child: const Text('Go back',
                  style: TextStyle(color: Colors.white)),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _buildEnded() => Scaffold(
    backgroundColor: Colors.black,
    body: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('🎬',
              style: TextStyle(fontSize: 60)),
          const SizedBox(height: 20),
          const Text('Stream ended',
              style: TextStyle(
                  color: Colors.white,
                  fontSize: 20,
                  fontWeight: FontWeight.bold)),
          const SizedBox(height: 24),
          ElevatedButton(
            onPressed: () => context.go('/'),
            style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFFE63946)),
            child: const Text('Back to Feed',
                style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    ),
  );
}

// ── Internal data class ────────────────────────────────────────────────────────

class _FloatingGift {
  final String name;
  final int    id;
  const _FloatingGift({required this.name, required this.id});
}
