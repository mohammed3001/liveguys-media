import 'package:flutter/material.dart';

class AppColors {
  // Brand
  static const brandPurple = Color(0xFFa855f7);
  static const brandPink   = Color(0xFFec4899);
  static const brandBlue   = Color(0xFF3b82f6);
  static const brandCyan   = Color(0xFF06b6d4);

  // Backgrounds
  static const bgBase  = Color(0xFF050507);
  static const bgOne   = Color(0xFF0d0d12);
  static const bgTwo   = Color(0xFF12121a);
  static const bgThree = Color(0xFF1a1a26);

  // Glass surfaces
  static const glass100 = Color(0x0AFFFFFF); // 4%
  static const glass200 = Color(0x12FFFFFF); // 7%
  static const glass300 = Color(0x1AFFFFFF); // 10%
  static const glassBorder = Color(0x1AFFFFFF); // 10%

  // Text
  static const textPrimary   = Color(0xFFf0f0f8);
  static const textSecondary = Color(0xFF9898b0);
  static const textMuted     = Color(0xFF5a5a70);

  // Semantic
  static const success = Color(0xFF22c55e);
  static const warning = Color(0xFFf59e0b);
  static const danger  = Color(0xFFef4444);
  static const info    = Color(0xFF3b82f6);

  // Gradients
  static const LinearGradient brandGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [brandPurple, brandPink],
  );

  static const LinearGradient meshGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [bgBase, bgOne],
  );

  // Glass background helper
  static Color glassSurface(double opacity) =>
      Colors.white.withValues(alpha: opacity);
}
