import 'package:flutter/material.dart';
import 'package:shimmer/shimmer.dart';

/// Full-screen skeleton shown while the feed is loading for the first time.
class FeedSkeleton extends StatelessWidget {
  const FeedSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    return Shimmer.fromColors(
      baseColor:     const Color(0xFF1A1A1A),
      highlightColor: const Color(0xFF2A2A2A),
      child: PageView.builder(
        scrollDirection: Axis.vertical,
        physics: const NeverScrollableScrollPhysics(),
        itemCount: 3,
        itemBuilder: (_, __) => const _SkeletonCard(),
      ),
    );
  }
}

class _SkeletonCard extends StatelessWidget {
  const _SkeletonCard();

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        // Video placeholder
        Container(color: const Color(0xFF111111)),

        // Bottom info bar
        Positioned(
          left: 0, right: 0, bottom: 0,
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.bottomCenter,
                end:   Alignment.topCenter,
                colors: [Color(0xCC000000), Colors.transparent],
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                // Avatar + name row
                Row(children: [
                  Container(width: 40, height: 40, decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0xFF2A2A2A))),
                  const SizedBox(width: 10),
                  Container(width: 120, height: 14, color: const Color(0xFF2A2A2A)),
                ]),
                const SizedBox(height: 10),
                // Caption lines
                Container(width: double.infinity, height: 12, color: const Color(0xFF2A2A2A)),
                const SizedBox(height: 6),
                Container(width: 200, height: 12, color: const Color(0xFF2A2A2A)),
              ],
            ),
          ),
        ),

        // Right-side action buttons
        Positioned(
          right: 16, bottom: 120,
          child: Column(
            children: List.generate(4, (i) => Padding(
              padding: const EdgeInsets.only(bottom: 20),
              child: Container(
                width: 44, height: 44,
                decoration: const BoxDecoration(shape: BoxShape.circle, color: Color(0xFF2A2A2A)),
              ),
            )),
          ),
        ),
      ],
    );
  }
}
