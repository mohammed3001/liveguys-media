import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/network/api_client.dart';

// ── Models ────────────────────────────────────────────────────────────────────

class DmMessage {
  final String  id;
  final String  conversationId;
  final String  senderId;
  final String  contentType;
  final String? body;
  final String? mediaUrl;
  final bool    isDeleted;
  final DateTime createdAt;

  const DmMessage({
    required this.id,
    required this.conversationId,
    required this.senderId,
    required this.contentType,
    this.body,
    this.mediaUrl,
    required this.isDeleted,
    required this.createdAt,
  });

  factory DmMessage.fromJson(Map<String, dynamic> j) => DmMessage(
    id:             j['id']             as String,
    conversationId: j['conversationId'] as String,
    senderId:       j['senderId']       as String,
    contentType:    j['contentType']    as String,
    body:           j['body']           as String?,
    mediaUrl:       j['mediaUrl']       as String?,
    isDeleted:      j['isDeleted']      as bool? ?? false,
    createdAt:      DateTime.parse(j['createdAt'] as String),
  );
}

// ── State ─────────────────────────────────────────────────────────────────────

class DmState {
  final List<DmMessage> messages;
  final bool            isLoading;
  final bool            hasMore;
  final String?         error;
  final String?         nextCursor;

  const DmState({
    this.messages   = const [],
    this.isLoading  = false,
    this.hasMore    = true,
    this.error,
    this.nextCursor,
  });

  DmState copyWith({
    List<DmMessage>? messages,
    bool? isLoading,
    bool? hasMore,
    String? error,
    String? nextCursor,
  }) => DmState(
    messages:   messages   ?? this.messages,
    isLoading:  isLoading  ?? this.isLoading,
    hasMore:    hasMore    ?? this.hasMore,
    error:      error,
    nextCursor: nextCursor ?? this.nextCursor,
  );
}

// ── Notifier ──────────────────────────────────────────────────────────────────

class DmNotifier extends StateNotifier<DmState> {
  final String conversationId;
  RealtimeChannel? _channel;

  DmNotifier(this.conversationId) : super(const DmState()) {
    loadMessages();
    _subscribeRealtime();
  }

  Future<void> loadMessages({bool loadMore = false}) async {
    if (state.isLoading) return;
    if (loadMore && !state.hasMore) return;

    state = state.copyWith(isLoading: true);

    try {
      final params = <String, String>{ 'limit': '50' };
      if (loadMore && state.nextCursor != null) {
        params['before'] = state.nextCursor!;
      }

      final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
        '/api/dm/conversations/$conversationId/messages',
        queryParameters: params,
      );

      final data    = res.data!['data'] as Map<String, dynamic>;
      final items   = (data['items'] as List).cast<Map<String, dynamic>>();
      final newMsgs = items.map(DmMessage.fromJson).toList();

      final merged = loadMore
          ? [...state.messages, ...newMsgs]
          : newMsgs;

      state = state.copyWith(
        messages:   merged,
        isLoading:  false,
        hasMore:    data['hasMore'] as bool? ?? false,
        nextCursor: data['nextCursor'] as String?,
      );

      // Mark as read
      await ApiClient.instance.dio.post<void>(
        '/api/dm/conversations/$conversationId/read',
      );
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  Future<void> sendText(String body) async {
    if (body.trim().isEmpty) return;
    await ApiClient.instance.dio.post<void>(
      '/api/dm/conversations/$conversationId/messages',
      data: { 'contentType': 'text', 'body': body.trim() },
    );
    // Real-time subscription will append the new message
  }

  Future<void> deleteMessage(String messageId) async {
    await ApiClient.instance.dio.delete<void>(
      '/api/dm/conversations/$conversationId/messages/$messageId',
    );
  }

  void _subscribeRealtime() {
    _channel = Supabase.instance.client
        .channel('dm:$conversationId')
        .onPostgresChanges(
          event:  PostgresChangeEvent.insert,
          schema: 'public',
          table:  'messages',
          filter: PostgresChangeFilter(
            type:   PostgresChangeFilterType.eq,
            column: 'conversation_id',
            value:  conversationId,
          ),
          callback: (payload) {
            final row = payload.newRecord;
            final msg = DmMessage(
              id:             row['id']             as String,
              conversationId: row['conversation_id'] as String,
              senderId:       row['sender_id']       as String,
              contentType:    row['content_type']    as String,
              body:           row['body']            as String?,
              mediaUrl:       null,
              isDeleted:      row['is_deleted']      as bool? ?? false,
              createdAt:      DateTime.parse(row['created_at'] as String),
            );
            // Prepend (messages are newest-first)
            if (!state.messages.any((m) => m.id == msg.id)) {
              state = state.copyWith(messages: [msg, ...state.messages]);
            }
          },
        )
        .subscribe();
  }

  @override
  void dispose() {
    _channel?.unsubscribe();
    super.dispose();
  }
}

// ── Provider ──────────────────────────────────────────────────────────────────

final dmProvider = StateNotifierProvider.family<DmNotifier, DmState, String>(
  (ref, conversationId) => DmNotifier(conversationId),
);
