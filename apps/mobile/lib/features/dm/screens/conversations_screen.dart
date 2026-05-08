import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../providers/conversations_provider.dart';

class ConversationsScreen extends ConsumerWidget {
  const ConversationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(conversationsProvider);

    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: const Text('Messages',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        centerTitle: true,
      ),
      body: state.when(
        loading: () => const Center(
            child: CircularProgressIndicator(color: Color(0xFFE63946))),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, color: Colors.grey, size: 40),
              const SizedBox(height: 12),
              Text(e.toString(),
                  style: const TextStyle(color: Colors.grey, fontSize: 13),
                  textAlign: TextAlign.center),
              const SizedBox(height: 16),
              TextButton(
                onPressed: () =>
                    ref.read(conversationsProvider.notifier).load(),
                child: const Text('Retry',
                    style: TextStyle(color: Color(0xFFE63946))),
              ),
            ],
          ),
        ),
        data: (convos) => convos.isEmpty
            ? _buildEmpty()
            : RefreshIndicator(
                color: const Color(0xFFE63946),
                backgroundColor: const Color(0xFF111111),
                onRefresh: () =>
                    ref.read(conversationsProvider.notifier).load(),
                child: ListView.separated(
                  itemCount: convos.length,
                  separatorBuilder: (_, __) => const Divider(
                      height: 1, color: Color(0xFF1A1A1A)),
                  itemBuilder: (ctx, i) =>
                      _ConversationTile(convo: convos[i]),
                ),
              ),
      ),
    );
  }

  Widget _buildEmpty() => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: const Color(0xFF111111),
            shape: BoxShape.circle,
            border: Border.all(color: const Color(0xFF222222)),
          ),
          child: const Icon(Icons.chat_bubble_outline,
              color: Color(0xFF555555), size: 40),
        ),
        const SizedBox(height: 20),
        const Text('No messages yet',
            style: TextStyle(
                color: Colors.white,
                fontSize: 17,
                fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        const Text('Start a conversation from a creator profile.',
            style: TextStyle(color: Colors.grey, fontSize: 13)),
      ],
    ),
  );
}

class _ConversationTile extends StatelessWidget {
  final Conversation convo;
  const _ConversationTile({required this.convo});

  @override
  Widget build(BuildContext context) {
    final hasUnread = convo.unreadCount > 0;

    return InkWell(
      onTap: () => context.push(
          '/dm/${convo.id}?name=${Uri.encodeComponent(convo.otherDisplayName)}'),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(
          children: [
            // Avatar
            CircleAvatar(
              radius: 26,
              backgroundColor: const Color(0xFF222222),
              backgroundImage: convo.otherAvatarUrl != null
                  ? NetworkImage(convo.otherAvatarUrl!)
                  : null,
              child: convo.otherAvatarUrl == null
                  ? Text(
                      (convo.otherDisplayName.isNotEmpty
                              ? convo.otherDisplayName[0]
                              : '?')
                          .toUpperCase(),
                      style: const TextStyle(
                          color: Colors.white,
                          fontSize: 18,
                          fontWeight: FontWeight.w600),
                    )
                  : null,
            ),
            const SizedBox(width: 12),
            // Content
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          convo.otherDisplayName.isNotEmpty
                              ? convo.otherDisplayName
                              : '@${convo.otherUsername}',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 15,
                            fontWeight: hasUnread
                                ? FontWeight.w700
                                : FontWeight.w500,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (convo.lastMessageAt != null)
                        Text(
                          _formatTime(convo.lastMessageAt!),
                          style: TextStyle(
                            color: hasUnread
                                ? const Color(0xFFE63946)
                                : const Color(0xFF555555),
                            fontSize: 11,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          convo.lastMessagePreview ?? 'No messages yet',
                          style: TextStyle(
                            color: hasUnread
                                ? Colors.white70
                                : const Color(0xFF555555),
                            fontSize: 13,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (hasUnread)
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFFE63946),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            convo.unreadCount > 99
                                ? '99+'
                                : '${convo.unreadCount}',
                            style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.w700),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _formatTime(DateTime dt) {
    final now  = DateTime.now();
    final diff = now.difference(dt);
    if (diff.inDays == 0) {
      return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
    }
    if (diff.inDays < 7) {
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      return days[dt.weekday - 1];
    }
    return '${dt.day.toString().padLeft(2, '0')}/${dt.month.toString().padLeft(2, '0')}';
  }
}
