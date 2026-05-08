import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'app_colors.dart';

class AppTheme {
  static ThemeData get dark => ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    scaffoldBackgroundColor: AppColors.bgBase,
    colorScheme: const ColorScheme.dark(
      primary:   AppColors.brandPurple,
      secondary: AppColors.brandPink,
      surface:   AppColors.bgOne,
      onPrimary: Colors.white,
      onSurface: AppColors.textPrimary,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor:  Colors.transparent,
      elevation:        0,
      scrolledUnderElevation: 0,
      systemOverlayStyle: SystemUiOverlayStyle(
        statusBarColor:           Colors.transparent,
        statusBarIconBrightness:  Brightness.light,
        statusBarBrightness:      Brightness.dark,
      ),
      titleTextStyle: TextStyle(
        color:      AppColors.textPrimary,
        fontSize:   17,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.3,
      ),
      iconTheme: IconThemeData(color: AppColors.textSecondary),
    ),
    textTheme: const TextTheme(
      displayLarge:   TextStyle(color: AppColors.textPrimary,   fontWeight: FontWeight.w800),
      headlineMedium: TextStyle(color: AppColors.textPrimary,   fontWeight: FontWeight.w700),
      titleLarge:     TextStyle(color: AppColors.textPrimary,   fontWeight: FontWeight.w600, fontSize: 18),
      titleMedium:    TextStyle(color: AppColors.textPrimary,   fontWeight: FontWeight.w600, fontSize: 16),
      bodyLarge:      TextStyle(color: AppColors.textPrimary,   fontSize: 15),
      bodyMedium:     TextStyle(color: AppColors.textSecondary, fontSize: 14),
      bodySmall:      TextStyle(color: AppColors.textMuted,     fontSize: 12),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled:      true,
      fillColor:   AppColors.glass100,
      border:      OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide:   const BorderSide(color: AppColors.glassBorder),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide:   const BorderSide(color: AppColors.glassBorder),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide:   const BorderSide(color: AppColors.brandPurple, width: 1.5),
      ),
      hintStyle:   const TextStyle(color: AppColors.textMuted),
      labelStyle:  const TextStyle(color: AppColors.textMuted),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor:  AppColors.brandPurple,
        foregroundColor:  Colors.white,
        elevation:        0,
        minimumSize:      const Size(double.infinity, 50),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.textSecondary,
        side:            const BorderSide(color: AppColors.glassBorder),
        minimumSize:     const Size(double.infinity, 50),
        shape:           RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle:       const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
      ),
    ),
    dividerTheme: const DividerThemeData(
      color: AppColors.glassBorder,
      thickness: 0.5,
    ),
    bottomNavigationBarTheme: const BottomNavigationBarThemeData(
      backgroundColor: Colors.transparent,
    ),
  );
}
