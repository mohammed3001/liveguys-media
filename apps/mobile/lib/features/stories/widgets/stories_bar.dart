import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/story_model.dart';
import '../providers/stories_provider.dart';
import '../screens/story_viewer_screen.dart';

class StoriesBar extends ConsumerWidget {
  const StoriesBar({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(storiesFeedProvider);

    if (state.isLoading) {
      return const SizedBox(
        height: 90,
        child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }

    if (state.creators.isEmpty) return const SizedBox.shrink();

    return SizedBox(
      height: 90,
      child: ListView.builder(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        itemCount: state.creators.length,
        itemBuilder: (context, i) {
          final cs = state.creators[i];
          return _StoryRing(
            creatorStories: cs,
            onTap: () => _openViewer(context, cs),
          );
        },
      ),
    );
  }

  void _openViewer(BuildContext context, CreatorStories cs) {
    if (cs.stories.isEmpty) return;
    Navigator.of(context).push(
      PageRouteBuilder<void>(
        opaque: false,
        pageBuilder: (_, __, ___) => StoryViewerScreen(
          creatorId: cs.creator?.userId ?? '',
          stories:   cs.stories,
        ),
      ),
    );
  }
}

class _StoryRing extends StatelessWidget {
  final CreatorStories creatorStories;
  final VoidCallback   onTap;

  const _StoryRing({required this.creatorStories, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final creator     = creatorStories.creator;
    final hasUnviewed = creatorStories.unviewedCount > 0;
    final avatarUrl   = creator?.avatarUrl;
    final label       = creator?.username ?? '';

    return GestureDetector(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(2),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: hasUnviewed
                    ? const LinearGradient(
                        colors: [Color(0xFFf09433), Color(0xFFe6683c),
                                 Color(0xFFdc2743), Color(0xFFcc2366),
                                 Color(0xFFbc1888)],
                        begin: Alignment.topLeft,
                        end:   Alignment.bottomRight,
                      )
                    : null,
                color: hasUnviewed ? null : Colors.grey.shade400,
              ),
              child: Container(
                padding: const EdgeInsets.all(2),
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.black,
                ),
                child: CircleAvatar(
                  radius: 26,
                  backgroundColor: Colors.grey.shade800,
                  backgroundImage:
                      avatarUrl != null ? NetworkImage(avatarUrl) : null,
                  child: avatarUrl == null
                      ? Text(
                          label.isNotEmpty ? label[0].toUpperCase() : '?',
                          style: const TextStyle(color: Colors.white, fontSize: 20),
                        )
                      : null,
                ),
              ),
            ),
            const SizedBox(height: 4),
            SizedBox(
              width: 64,
              child: Text(
                label,
                maxLines:  1,
                overflow:  TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 11, color: Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
