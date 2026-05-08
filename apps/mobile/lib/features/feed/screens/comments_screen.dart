import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shimmer/shimmer.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../providers/feed_provider.dart';

class CommentsScreen extends ConsumerStatefulWidget {
  final String postId;
  const CommentsScreen({super.key, required this.postId});

  @override
  ConsumerState<CommentsScreen> createState() => _CommentsScreenState();
}

class _CommentsScreenState extends ConsumerState<CommentsScreen> {
  final _ctrl       = TextEditingController();
  final _scrollCtrl = ScrollController();

  List<Map<String, dynamic>> _items         = [];
  String?                    _nextCursor;
  bool                       _isLoading     = true;
  bool                       _isLoadingMore = false;
  bool                       _hasError      = false;
  bool                       _sending       = false;
  int                        _charCount     = 0;

  static const int _maxChars = 1000;

  @override
  void initState() {
    super.initState();
    _ctrl.addListener(_onTextChanged);
    _load();
  }

  void _onTextChanged() {
    if (mounted) setState(() => _charCount = _ctrl.text.length);
  }

  Future<void> _load({bool refresh = false}) async {
    if (refresh) {
      setState(() { _isLoading = true; _hasError = false; _nextCursor = null; });
    }
    try {
      final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>('/api/posts/${widget.postId}/comments');
      final body = res.data?['data'] as Map<String, dynamic>?;
      final items  = (body?['items']     as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      final cursor = body?['nextCursor'] as String?;
      if (mounted) {
        setState(() {
          _items      = items;
          _nextCursor = cursor;
          _isLoading  = false;
          _hasError   = false;
        });
      }
    } catch (_) {
      if (mounted) { setState(() { _isLoading = false; _hasError = true; }); }
    }
  }

  Future<void> _loadMore() async {
    if (_isLoadingMore || _nextCursor == null) return;
    setState(() => _isLoadingMore = true);
    try {
      final res  = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/posts/${widget.postId}/comments',
        queryParameters: {'cursor': _nextCursor},
      );
      final body   = res.data?['data'] as Map<String, dynamic>?;
      final more   = (body?['items']     as List<dynamic>? ?? []).cast<Map<String, dynamic>>();
      final cursor = body?['nextCursor'] as String?;
      if (mounted) {
        setState(() {
          _items         = [..._items, ...more];
          _nextCursor    = cursor;
          _isLoadingMore = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _isLoadingMore = false);
    }
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty || text.length > _maxChars || _sending) return;
    setState(() => _sending = true);

    final tempId    = '_opt_${DateTime.now().millisecondsSinceEpoch}';
    final optimistic = <String, dynamic>{
      '_tempId':     tempId,
      '_optimistic': true,
      'body':        text,
      'created_at':  DateTime.now().toIso8601String(),
      'profile':     <String, dynamic>{'username': '…', 'display_name': 'You', 'avatar_url': null},
    };
    setState(() {
      _items = [optimistic, ..._items];
      _ctrl.clear();
      _charCount = 0;
    });

    if (_scrollCtrl.hasClients) {
      _scrollCtrl.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
    }

    try {
      await ApiClient.instance.dio.post<void>(
        '/api/posts/${widget.postId}/comments',
        data: {'body': text},
      );
      ref.read(feedProvider.notifier).incrementCommentCount(widget.postId);
      await _load(refresh: true);
    } catch (_) {
      if (mounted) {
        setState(() => _items = _items.where((c) => c['_tempId'] != tempId).toList());
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: const Text('Failed to post comment. Tap to retry.'),
            backgroundColor: AppColors.danger,
            action: SnackBarAction(
              label: 'Retry',
              textColor: Colors.white,
              onPressed: () {
                _ctrl.text = text;
                setState(() => _charCount = text.length);
              },
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  void dispose() {
    _ctrl.removeListener(_onTextChanged);
    _ctrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgOne,
      appBar: AppBar(
        backgroundColor: AppColors.bgOne,
        leading: IconButton(
          icon: const Icon(Icons.close, color: AppColors.textPrimary),
          onPressed: () => context.pop(),
        ),
        title: const Text('Comments'),
        centerTitle: true,
      ),
      body: Column(
        children: [
          Expanded(child: _buildBody()),
          _CommentInput(
            ctrl:      _ctrl,
            sending:   _sending,
            charCount: _charCount,
            maxChars:  _maxChars,
            onSend:    _send,
          ),
        ],
      ),
    );
  }

  Widget _buildBody() {
    if (_isLoading) return const _CommentsSkeleton();
    if (_hasError)  return _CommentsError(onRetry: _load);
    if (_items.isEmpty) return const _EmptyState();

    return ListView.builder(
      controller:  _scrollCtrl,
      physics:     const AlwaysScrollableScrollPhysics(),
      padding:     const EdgeInsets.symmetric(vertical: 8),
      itemCount:   _items.length + (_nextCursor != null ? 1 : 0),
      itemBuilder: (_, i) {
        if (i == _items.length) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Center(
              child: _isLoadingMore
                  ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: AppColors.brandPurple, strokeWidth: 2))
                  : TextButton(
                      onPressed: _loadMore,
                      child: const Text('Load more comments', style: TextStyle(color: AppColors.brandPurple)),
                    ),
            ),
          );
        }
        return _CommentTile(comment: _items[i]);
      },
    );
  }
}

class _CommentTile extends StatelessWidget {
  final Map<String, dynamic> comment;
  const _CommentTile({required this.comment});

  @override
  Widget build(BuildContext context) {
    final profile      = comment['profile']    as Map<String, dynamic>? ?? {};
    final avatar       = profile['avatar_url'] as String?;
    final username     = profile['username']   as String? ?? 'user';
    final body         = comment['body']       as String? ?? '';
    final isPinned     = comment['is_pinned']  as bool? ?? false;
    final isOptimistic = comment['_optimistic'] as bool? ?? false;
    final dateStr      = comment['created_at'] as String?;

    return Opacity(
      opacity: isOptimistic ? 0.6 : 1.0,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CircleAvatar(
              radius: 16,
              backgroundColor: AppColors.bgThree,
              backgroundImage: avatar != null ? CachedNetworkImageProvider(avatar) : null,
              child: avatar == null ? const Icon(Icons.person, color: AppColors.textMuted, size: 18) : null,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text('@$username',
                        style: const TextStyle(color: AppColors.brandPurple, fontSize: 12, fontWeight: FontWeight.w600)),
                      if (isPinned) ...[
                        const SizedBox(width: 6),
                        const Icon(Icons.push_pin, color: AppColors.textMuted, size: 12),
                      ],
                      if (isOptimistic) ...[
                        const SizedBox(width: 6),
                        const SizedBox(width: 10, height: 10,
                          child: CircularProgressIndicator(strokeWidth: 1.5, color: AppColors.textMuted)),
                      ],
                      const Spacer(),
                      if (dateStr != null)
                        Text(_timeAgo(dateStr),
                          style: const TextStyle(color: AppColors.textMuted, fontSize: 11)),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(body, style: const TextStyle(color: AppColors.textPrimary, fontSize: 14, height: 1.4)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _timeAgo(String iso) {
    try {
      final dt   = DateTime.parse(iso);
      final diff = DateTime.now().difference(dt);
      if (diff.inSeconds < 60)  return '${diff.inSeconds}s';
      if (diff.inMinutes < 60)  return '${diff.inMinutes}m';
      if (diff.inHours   < 24)  return '${diff.inHours}h';
      if (diff.inDays    < 7)   return '${diff.inDays}d';
      return '${dt.day}/${dt.month}/${dt.year}';
    } catch (_) { return ''; }
  }
}

class _CommentInput extends StatelessWidget {
  final TextEditingController ctrl;
  final bool         sending;
  final int          charCount;
  final int          maxChars;
  final VoidCallback onSend;
  const _CommentInput({
    required this.ctrl,
    required this.sending,
    required this.charCount,
    required this.maxChars,
    required this.onSend,
  });

  @override
  Widget build(BuildContext context) {
    final overLimit    = charCount > maxChars;
    final nearLimit    = charCount > (maxChars * 0.8).round();
    final counterColor = overLimit ? AppColors.danger : (nearLimit ? AppColors.warning : AppColors.textMuted);

    return Container(
      padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.of(context).viewInsets.bottom + 12),
      decoration: const BoxDecoration(
        color:  AppColors.bgOne,
        border: Border(top: BorderSide(color: AppColors.glassBorder, width: 0.5)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller:      ctrl,
                  style:           const TextStyle(color: AppColors.textPrimary, fontSize: 14),
                  maxLines:        4,
                  minLines:        1,
                  textInputAction: TextInputAction.send,
                  onSubmitted:     (_) => onSend(),
                  decoration: InputDecoration(
                    hintText:  'Add a comment…',
                    hintStyle: const TextStyle(color: AppColors.textMuted),
                    filled:    true,
                    fillColor: AppColors.bgTwo,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    border:        OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(24),
                      borderSide: BorderSide(color: overLimit ? AppColors.danger : AppColors.brandPurple),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 40, height: 40,
                child: sending
                    ? const CircularProgressIndicator(color: AppColors.brandPurple, strokeWidth: 2)
                    : IconButton(
                        icon:      Icon(Icons.send, color: overLimit ? AppColors.textMuted : AppColors.brandPurple),
                        onPressed: overLimit ? null : onSend,
                        padding:   EdgeInsets.zero,
                      ),
              ),
            ],
          ),
          if (nearLimit || overLimit) ...[
            const SizedBox(height: 4),
            Text('$charCount / $maxChars', style: TextStyle(color: counterColor, fontSize: 11)),
          ],
        ],
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();

  @override
  Widget build(BuildContext context) => const Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Icon(Icons.chat_bubble_outline, color: AppColors.textMuted, size: 48),
        SizedBox(height: 12),
        Text('No comments yet', style: TextStyle(color: AppColors.textSecondary, fontSize: 16)),
        SizedBox(height: 4),
        Text('Be the first to comment', style: TextStyle(color: AppColors.textMuted, fontSize: 13)),
      ],
    ),
  );
}

class _CommentsError extends StatelessWidget {
  final VoidCallback onRetry;
  const _CommentsError({required this.onRetry});

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.error_outline, color: AppColors.textMuted, size: 48),
        const SizedBox(height: 12),
        const Text('Could not load comments', style: TextStyle(color: AppColors.textSecondary, fontSize: 15)),
        const SizedBox(height: 16),
        TextButton(onPressed: onRetry, child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple))),
      ],
    ),
  );
}

class _CommentsSkeleton extends StatelessWidget {
  const _CommentsSkeleton();

  @override
  Widget build(BuildContext context) => Shimmer.fromColors(
    baseColor:      AppColors.bgTwo,
    highlightColor: AppColors.bgThree,
    child: ListView.builder(
      itemCount: 8,
      padding: const EdgeInsets.symmetric(vertical: 8),
      itemBuilder: (_, __) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(width: 32, height: 32, decoration: const BoxDecoration(shape: BoxShape.circle, color: Colors.white)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(width: 80, height: 10, color: Colors.white),
                  const SizedBox(height: 6),
                  Container(width: double.infinity, height: 10, color: Colors.white),
                  const SizedBox(height: 4),
                  Container(width: 160, height: 10, color: Colors.white),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
