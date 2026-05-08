import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../feed/models/post_model.dart';
import '../../../core/network/api_client.dart';

// Feed state
class FeedState {
  final List<Post> posts;
  final bool       isLoading;
  final bool       hasMore;
  final String?    nextCursor;
  final String?    error;

  const FeedState({
    this.posts     = const [],
    this.isLoading = false,
    this.hasMore   = true,
    this.nextCursor,
    this.error,
  });

  FeedState copyWith({
    List<Post>? posts,
    bool? isLoading,
    bool? hasMore,
    String? nextCursor,
    String? error,
  }) => FeedState(
    posts:      posts      ?? this.posts,
    isLoading:  isLoading  ?? this.isLoading,
    hasMore:    hasMore    ?? this.hasMore,
    nextCursor: nextCursor ?? this.nextCursor,
    error:      error,
  );
}

class FeedNotifier extends StateNotifier<FeedState> {
  FeedNotifier() : super(const FeedState());

  Future<void> loadFeed({ bool refresh = false }) async {
    if (state.isLoading) return;
    if (!refresh && !state.hasMore) return;

    state = state.copyWith(isLoading: true, error: null);
    if (refresh) state = state.copyWith(posts: [], nextCursor: null, hasMore: true);

    final cursor = refresh ? null : state.nextCursor;
    final result = await ApiClient.instance.dio.safeGet<Map<String, dynamic>>(
      '/api/posts/feed',
      queryParameters: {
        'limit': 10,
        if (cursor != null) 'cursor': cursor,
      },
    );

    if (result.error != null) {
      state = state.copyWith(isLoading: false, error: result.error!.message);
      return;
    }

    final data    = result.data;
    final raw     = (data?['items']     as List?)?.cast<Map<String, dynamic>>() ?? [];
    final cursor2 = data?['nextCursor'] as String?;

    final newPosts = raw.map(Post.fromMap).toList();
    state = state.copyWith(
      posts:      refresh ? newPosts : [...state.posts, ...newPosts],
      isLoading:  false,
      hasMore:    cursor2 != null,
      nextCursor: cursor2,
    );
  }

  Future<void> toggleLike(String postId) async {
    final idx = state.posts.indexWhere((p) => p.id == postId);
    if (idx < 0) return;

    final post     = state.posts[idx];
    final newLiked = !post.isLiked;

    // Optimistic update
    final updated = List<Post>.from(state.posts);
    updated[idx] = post.copyWith(
      isLiked:   newLiked,
      likeCount: post.likeCount + (newLiked ? 1 : -1),
    );
    state = state.copyWith(posts: updated);

    final result = await ApiClient.instance.dio.safePost<Map<String, dynamic>>(
      '/api/interactions/like/$postId',
    );
    if (result.error != null) {
      // Revert on failure
      updated[idx] = post;
      state = state.copyWith(posts: updated);
    } else {
      // Sync with server-confirmed count
      final serverCount = result.data?['like_count'] as int?;
      updated[idx] = post.copyWith(
        isLiked:   newLiked,
        likeCount: serverCount ?? updated[idx].likeCount,
      );
      state = state.copyWith(posts: updated);
    }
  }

  Future<void> toggleSave(String postId) async {
    final idx = state.posts.indexWhere((p) => p.id == postId);
    if (idx < 0) return;

    final post     = state.posts[idx];
    final newSaved = !post.isSaved;

    final updated = List<Post>.from(state.posts);
    updated[idx] = post.copyWith(
      isSaved:   newSaved,
      saveCount: post.saveCount + (newSaved ? 1 : -1),
    );
    state = state.copyWith(posts: updated);

    final result = await ApiClient.instance.dio.safePost<Map<String, dynamic>>(
      '/api/interactions/save/$postId',
    );
    if (result.error != null) {
      updated[idx] = post;
      state = state.copyWith(posts: updated);
    } else {
      final serverCount = result.data?['save_count'] as int?;
      updated[idx] = post.copyWith(
        isSaved:   newSaved,
        saveCount: serverCount ?? updated[idx].saveCount,
      );
      state = state.copyWith(posts: updated);
    }
  }

  void incrementCommentCount(String postId) {
    final idx = state.posts.indexWhere((p) => p.id == postId);
    if (idx < 0) return;
    final updated = List<Post>.from(state.posts);
    updated[idx] = state.posts[idx].copyWith(
      commentCount: state.posts[idx].commentCount + 1,
    );
    state = state.copyWith(posts: updated);
  }

  Future<void> recordShare(String postId) async {
    await ApiClient.instance.dio.safePost<void>(
      '/api/interactions/share/$postId',
      data: {'platform': 'native'},
    );
    // fire-and-forget — share count errors are non-fatal
  }
}

final feedProvider = StateNotifierProvider<FeedNotifier, FeedState>((ref) {
  return FeedNotifier()..loadFeed();
});
