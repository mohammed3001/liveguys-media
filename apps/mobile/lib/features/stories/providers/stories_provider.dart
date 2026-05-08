import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/story_model.dart';
import '../../../core/network/api_client.dart';

// ── Feed state ────────────────────────────────────────────────────────────────

class StoriesFeedState {
  final List<CreatorStories> creators;
  final bool                 isLoading;
  final String?              error;

  const StoriesFeedState({
    this.creators  = const [],
    this.isLoading = false,
    this.error,
  });

  StoriesFeedState copyWith({
    List<CreatorStories>? creators,
    bool? isLoading,
    String? error,
  }) => StoriesFeedState(
    creators:  creators  ?? this.creators,
    isLoading: isLoading ?? this.isLoading,
    error:     error,
  );
}

// ── Viewer state ──────────────────────────────────────────────────────────────

class StoryViewerState {
  final String         creatorId;
  final List<Story>    stories;
  final int            currentIndex;
  final bool           isClosed;

  const StoryViewerState({
    required this.creatorId,
    required this.stories,
    this.currentIndex = 0,
    this.isClosed     = false,
  });

  StoryViewerState copyWith({
    int? currentIndex,
    bool? isClosed,
    List<Story>? stories,
  }) => StoryViewerState(
    creatorId:    creatorId,
    stories:      stories      ?? this.stories,
    currentIndex: currentIndex ?? this.currentIndex,
    isClosed:     isClosed     ?? this.isClosed,
  );
}

// ── Feed notifier ─────────────────────────────────────────────────────────────

class StoriesFeedNotifier extends StateNotifier<StoriesFeedState> {
  StoriesFeedNotifier() : super(const StoriesFeedState());

  Future<void> load() async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final res  = await ApiClient.instance.dio.safeGet<Map<String, dynamic>>('/api/stories/feed');
      final data = (res.data?['data'] as Map<String, dynamic>?)?['creators'] as List<dynamic>? ?? [];
      final creators = data
          .map((e) => CreatorStories.fromMap(e as Map<String, dynamic>))
          .toList();
      state = state.copyWith(creators: creators, isLoading: false);
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
    }
  }

  void markViewed(String creatorId, String storyId) {
    final updated = state.creators.map((cs) {
      if (cs.creator?.userId != creatorId) return cs;
      final stories = cs.stories.map((s) {
        if (s.id != storyId) return s;
        return s.copyWith(isViewed: true);
      }).toList();
      final unviewed = stories.where((s) => !s.isViewed).length;
      return CreatorStories(
        creator:      cs.creator,
        stories:      stories,
        unviewedCount: unviewed,
      );
    }).toList();
    state = state.copyWith(creators: updated);
  }
}

// ── Viewer notifier ───────────────────────────────────────────────────────────

class StoryViewerNotifier extends StateNotifier<StoryViewerState> {
  final Ref _ref;

  StoryViewerNotifier(this._ref, StoryViewerState initial) : super(initial) {
    _recordView();
  }

  Future<void> _recordView() async {
    final story = state.stories[state.currentIndex];
    try {
      await ApiClient.instance.dio.safePost<void>('/api/stories/${story.id}/view', data: {});
      _ref.read(storiesFeedProvider.notifier).markViewed(state.creatorId, story.id);
    } catch (_) {
      // view recording is best-effort
    }
  }

  void next() {
    if (state.currentIndex >= state.stories.length - 1) {
      state = state.copyWith(isClosed: true);
      return;
    }
    state = state.copyWith(currentIndex: state.currentIndex + 1);
    _recordView();
  }

  void prev() {
    if (state.currentIndex <= 0) return;
    state = state.copyWith(currentIndex: state.currentIndex - 1);
    _recordView();
  }

  void close() => state = state.copyWith(isClosed: true);
}

// ── Providers ─────────────────────────────────────────────────────────────────

final storiesFeedProvider =
    StateNotifierProvider<StoriesFeedNotifier, StoriesFeedState>(
      (_) => StoriesFeedNotifier(),
    );

final storyViewerProvider = StateNotifierProvider.family<
    StoryViewerNotifier,
    StoryViewerState,
    StoryViewerState>(
  (ref, initial) => StoryViewerNotifier(ref, initial),
);
