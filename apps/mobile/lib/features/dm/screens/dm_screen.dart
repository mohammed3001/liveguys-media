import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../providers/dm_provider.dart';

class DmScreen extends ConsumerStatefulWidget {
  final String conversationId;
  final String otherUserName;

  const DmScreen({
    super.key,
    required this.conversationId,
    required this.otherUserName,
  });

  @override
  ConsumerState<DmScreen> createState() => _DmScreenState();
}

class _DmScreenState extends ConsumerState<DmScreen> {
  final _ctrl       = TextEditingController();
  final _scrollCtrl = ScrollController();
  bool  _sending    = false;

  @override
  void initState() {
    super.initState();
    _scrollCtrl.addListener(_onScroll);
  }

  @override
  void dispose() {
    _ctrl.dispose();
    _scrollCtrl.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_scrollCtrl.position.pixels >= _scrollCtrl.position.maxScrollExtent - 200) {
      ref.read(dmProvider(widget.conversationId).notifier).loadMessages(loadMore: true);
    }
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    _ctrl.clear();
    try {
      await ref.read(dmProvider(widget.conversationId).notifier).sendText(text);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state  = ref.watch(dmProvider(widget.conversationId));
    final myId   = Supabase.instance.client.auth.currentUser?.id ?? '';

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(widget.otherUserName,
            style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600)),
        centerTitle: true,
      ),
      body: Column(
        children: [
          Expanded(
            child: state.isLoading && state.messages.isEmpty
                ? const Center(child: CircularProgressIndicator(color: Color(0xFFE63946)))
                : ListView.builder(
                    controller:  _scrollCtrl,
                    reverse:     true,
                    padding:     const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    itemCount:   state.messages.length + (state.hasMore ? 1 : 0),
                    itemBuilder: (context, i) {
                      if (i >= state.messages.length) {
                        return const Padding(
                          padding: EdgeInsets.all(16),
                          child:   Center(child: CircularProgressIndicator(color: Color(0xFFE63946), strokeWidth: 2)),
                        );
                      }
                      final msg  = state.messages[i];
                      final mine = msg.senderId == myId;
                      return _MessageBubble(message: msg, isMine: mine);
                    },
                  ),
          ),
          _InputBar(ctrl: _ctrl, sending: _sending, onSend: _send),
        ],
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  final DmMessage message;
  final bool      isMine;

  const _MessageBubble({ required this.message, required this.isMine });

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: isMine ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin:  const EdgeInsets.symmetric(vertical: 4),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.72),
        decoration: BoxDecoration(
          color:        isMine ? const Color(0xFFE63946) : const Color(0xFF1A1A1A),
          borderRadius: BorderRadius.only(
            topLeft:     const Radius.circular(18),
            topRight:    const Radius.circular(18),
            bottomLeft:  Radius.circular(isMine ? 18 : 4),
            bottomRight: Radius.circular(isMine ? 4  : 18),
          ),
        ),
        child: message.isDeleted
            ? Text('Message deleted',
                style: TextStyle(
                  color:     isMine ? Colors.white60 : Colors.grey,
                  fontSize:  13,
                  fontStyle: FontStyle.italic,
                ))
            : Text(
                message.body ?? '',
                style: TextStyle(
                  color:    isMine ? Colors.white : Colors.white,
                  fontSize: 14,
                ),
              ),
      ),
    );
  }
}

class _InputBar extends StatelessWidget {
  final TextEditingController ctrl;
  final bool                  sending;
  final VoidCallback          onSend;

  const _InputBar({ required this.ctrl, required this.sending, required this.onSend });

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Container(
        padding:   const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        color:     const Color(0xFF111111),
        child:     Row(
          children: [
            Expanded(
              child: TextField(
                controller: ctrl,
                style:      const TextStyle(color: Colors.white, fontSize: 14),
                maxLines:   4,
                minLines:   1,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  hintText:    'Message…',
                  hintStyle:   const TextStyle(color: Color(0xFF555555)),
                  filled:      true,
                  fillColor:   const Color(0xFF1A1A1A),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  border:        OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(24), borderSide: BorderSide.none),
                ),
                onSubmitted: (_) => onSend(),
              ),
            ),
            const SizedBox(width: 8),
            GestureDetector(
              onTap: sending ? null : onSend,
              child: Container(
                width: 44, height: 44,
                decoration: BoxDecoration(
                  color: sending ? const Color(0xFF333333) : const Color(0xFFE63946),
                  shape: BoxShape.circle,
                ),
                child: sending
                    ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                    : const Icon(Icons.send_rounded, color: Colors.white, size: 20),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
