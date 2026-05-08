import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/story_model.dart';
import '../providers/stories_provider.dart';

class StoryViewerScreen extends ConsumerStatefulWidget {
  final String       creatorId;
  final List<Story>  stories;
  final int          initialIndex;

  const StoryViewerScreen({
    super.key,
    required this.creatorId,
    required this.stories,
    this.initialIndex = 0,
  });

  @override
  ConsumerState<StoryViewerScreen> createState() => _StoryViewerScreenState();
}

class _StoryViewerScreenState extends ConsumerState<StoryViewerScreen>
    with SingleTickerProviderStateMixin {
  late final StoryViewerState _initialState;
  late final AnimationController _progress;
  Timer? _timer;

  static const _storyDuration = Duration(seconds: 5);

  @override
  void initState() {
    super.initState();
    _initialState = StoryViewerState(
      creatorId:    widget.creatorId,
      stories:      widget.stories,
      currentIndex: widget.initialIndex,
    );
    _progress = AnimationController(vsync: this, duration: _storyDuration)
      ..addStatusListener(_onProgressEnd);
    _startTimer();
  }

  void _startTimer() {
    _timer?.cancel();
    _progress.forward(from: 0);
  }

  void _onProgressEnd(AnimationStatus status) {
    if (status == AnimationStatus.completed) {
      ref.read(storyViewerProvider(_initialState).notifier).next();
    }
  }

  @override
  void didUpdateWidget(StoryViewerScreen old) {
    super.didUpdateWidget(old);
    _startTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _progress.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(storyViewerProvider(_initialState));

    if (state.isClosed) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) Navigator.of(context).pop();
      });
    }

    ref.listen(storyViewerProvider(_initialState), (prev, next) {
      if (prev?.currentIndex != next.currentIndex) _startTimer();
    });

    final story = state.stories[state.currentIndex];

    return Scaffold(
      backgroundColor: Colors.black,
      body: GestureDetector(
        onTapDown: (details) {
          final halfWidth = MediaQuery.of(context).size.width / 2;
          if (details.globalPosition.dx < halfWidth) {
            ref.read(storyViewerProvider(_initialState).notifier).prev();
          } else {
            ref.read(storyViewerProvider(_initialState).notifier).next();
          }
        },
        onVerticalDragEnd: (details) {
          if (details.primaryVelocity != null && details.primaryVelocity! > 200) {
            ref.read(storyViewerProvider(_initialState).notifier).close();
          }
        },
        child: Stack(
          children: [
            // ── Media ────────────────────────────────────────────────────
            Positioned.fill(
              child: story.mediaType == 'image'
                  ? Image.network(story.mediaUrl, fit: BoxFit.cover)
                  : Container(
                      color: Colors.black,
                      child: Center(
                        child: Icon(Icons.play_circle_outline,
                            color: Colors.white, size: 64),
                      ),
                    ),
            ),

            // ── Progress bars ────────────────────────────────────────────
            Positioned(
              top: MediaQuery.of(context).padding.top + 8,
              left: 8,
              right: 8,
              child: Row(
                children: List.generate(state.stories.length, (i) {
                  double value;
                  if (i < state.currentIndex) {
                    value = 1.0;
                  } else if (i == state.currentIndex) {
                    value = _progress.value;
                  } else {
                    value = 0.0;
                  }
                  return Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 2),
                      child: AnimatedBuilder(
                        animation: _progress,
                        builder: (_, __) => LinearProgressIndicator(
                          value: i == state.currentIndex ? _progress.value : value,
                          backgroundColor: Colors.white38,
                          valueColor: const AlwaysStoppedAnimation(Colors.white),
                          minHeight: 2,
                        ),
                      ),
                    ),
                  );
                }),
              ),
            ),

            // ── Caption ──────────────────────────────────────────────────
            if (story.caption != null && story.caption!.isNotEmpty)
              Positioned(
                bottom: 48,
                left: 16,
                right: 16,
                child: Text(
                  story.caption!,
                  style: const TextStyle(
                    color:      Colors.white,
                    fontSize:   16,
                    fontWeight: FontWeight.w500,
                    shadows:    [Shadow(blurRadius: 4)],
                  ),
                ),
              ),

            // ── Close button ─────────────────────────────────────────────
            Positioned(
              top: MediaQuery.of(context).padding.top + 20,
              right: 12,
              child: GestureDetector(
                onTap: () =>
                    ref.read(storyViewerProvider(_initialState).notifier).close(),
                child: const Icon(Icons.close, color: Colors.white, size: 28),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
