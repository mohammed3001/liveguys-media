import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';

class Conversation {
  final String  id;
  final String  otherUserId;
  final String  otherUsername;
  final String  otherDisplayName;
  final String? otherAvatarUrl;
  final String? lastMessagePreview;
  final DateTime? lastMessageAt;
  final int  unreadCount;
  final bool isMuted;

  const Conversation({
    required this.id,
    required this.otherUserId,
    required this.otherUsername,
    required this.otherDisplayName,
    this.otherAvatarUrl,
    this.lastMessagePreview,
    this.lastMessageAt,
    required this.unreadCount,
    required this.isMuted,
  });

  factory Conversation.fromJson(Map<String, dynamic> j) {
    final other = j['otherParticipant'] as Map<String, dynamic>? ?? {};
    final rawAt = j['lastMessageAt'] as String?;
    return Conversation(
      id:                  j['id']                 as String,
      otherUserId:         other['id']             as String? ?? '',
      otherUsername:       other['username']       as String? ?? '',
      otherDisplayName:    other['displayName']    as String? ?? '',
      otherAvatarUrl:      other['avatarUrl']      as String?,
      lastMessagePreview:  j['lastMessagePreview'] as String?,
      lastMessageAt:       rawAt != null ? DateTime.tryParse(rawAt) : null,
      unreadCount:         j['unreadCount']        as int?  ?? 0,
      isMuted:             j['isMuted']            as bool? ?? false,
    );
  }
}

class ConversationsNotifier
    extends StateNotifier<AsyncValue<List<Conversation>>> {
  ConversationsNotifier() : super(const AsyncValue.loading()) {
    load();
  }

  Future<void> load() async {
    try {
      final res   = await ApiClient.instance.dio
          .get<Map<String, dynamic>>('/api/dm');
      final items = (res.data!['data'] as List)
          .cast<Map<String, dynamic>>();
      state = AsyncValue.data(items.map(Conversation.fromJson).toList());
    } catch (e, st) {
      state = AsyncValue.error(e, st);
    }
  }

  /// Find-or-create a conversation with [userId], returns conversation id.
  Future<String> startWith(String userId) async {
    final res = await ApiClient.instance.dio.post<Map<String, dynamic>>(
      '/api/dm/conversations',
      data: {'userId': userId},
    );
    final convId = res.data!['data']['id'] as String;
    await load();
    return convId;
  }
}

final conversationsProvider = StateNotifierProvider<
    ConversationsNotifier, AsyncValue<List<Conversation>>>(
  (_) => ConversationsNotifier(),
);
