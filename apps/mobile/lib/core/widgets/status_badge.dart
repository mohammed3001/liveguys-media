import 'package:flutter/material.dart';

enum BadgeVariant { green, red, yellow, blue, purple, gray, live }

class StatusBadge extends StatelessWidget {
  final String label;
  final BadgeVariant variant;
  final Widget? icon;

  const StatusBadge({
    super.key,
    required this.label,
    this.variant = BadgeVariant.gray,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    final (bg, fg, border) = _colors();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color:        bg,
        borderRadius: BorderRadius.circular(999),
        border:       Border.all(color: border, width: 0.5),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (variant == BadgeVariant.live) ...[
            _PulseDot(color: fg),
            const SizedBox(width: 4),
          ] else if (icon != null) ...[
            icon!,
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              color:       fg,
              fontSize:    10,
              fontWeight:  FontWeight.w700,
              letterSpacing: 0.6,
            ),
          ),
        ],
      ),
    );
  }

  (Color, Color, Color) _colors() => switch (variant) {
    BadgeVariant.green  => (const Color(0x2622C55E), const Color(0xFF4ade80), const Color(0x4022C55E)),
    BadgeVariant.red    => (const Color(0x26EF4444), const Color(0xFFf87171), const Color(0x40EF4444)),
    BadgeVariant.yellow => (const Color(0x26F59E0B), const Color(0xFFfbbf24), const Color(0x40F59E0B)),
    BadgeVariant.blue   => (const Color(0x263B82F6), const Color(0xFF60a5fa), const Color(0x403B82F6)),
    BadgeVariant.purple => (const Color(0x26A855F7), const Color(0xFFc084fc), const Color(0x40A855F7)),
    BadgeVariant.live   => (const Color(0x33EF4444), const Color(0xFFf87171), const Color(0x4DEF4444)),
    BadgeVariant.gray   => (const Color(0x0FFFFFFF), const Color(0xFF9898b0), const Color(0x1AFFFFFF)),
  };
}

class _PulseDot extends StatefulWidget {
  final Color color;
  const _PulseDot({required this.color});

  @override
  State<_PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<_PulseDot> with SingleTickerProviderStateMixin {
  late final AnimationController _c;
  late final Animation<double> _a;

  @override
  void initState() {
    super.initState();
    _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat(reverse: true);
    _a = Tween(begin: 1.0, end: 0.3).animate(CurvedAnimation(parent: _c, curve: Curves.easeInOut));
  }

  @override
  void dispose() { _c.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => FadeTransition(
    opacity: _a,
    child: Container(
      width: 6, height: 6,
      decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle),
    ),
  );
}
