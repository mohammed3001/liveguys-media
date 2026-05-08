import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme/app_colors.dart';

class AppPrimaryButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  final bool loading;
  final Widget? leadingIcon;
  final double height;

  const AppPrimaryButton({
    super.key,
    required this.label,
    this.onTap,
    this.loading = false,
    this.leadingIcon,
    this.height = 52,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: (onTap != null && !loading) ? () {
        HapticFeedback.lightImpact();
        onTap!();
      } : null,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        height: height,
        decoration: BoxDecoration(
          gradient: onTap != null && !loading
              ? AppColors.brandGradient
              : const LinearGradient(colors: [Color(0xFF4a2570), Color(0xFF7a1f4a)]),
          borderRadius: BorderRadius.circular(12),
          boxShadow: onTap != null && !loading ? [
            BoxShadow(
              color:   AppColors.brandPurple.withValues(alpha: 0.3),
              blurRadius: 20,
              offset: const Offset(0, 6),
            ),
          ] : null,
        ),
        child: Center(
          child: loading
              ? const SizedBox(
                  width: 22, height: 22,
                  child: CircularProgressIndicator(
                    color: Colors.white, strokeWidth: 2,
                  ),
                )
              : Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (leadingIcon != null) ...[
                      leadingIcon!,
                      const SizedBox(width: 8),
                    ],
                    Text(
                      label,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.2,
                      ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

class AppGhostButton extends StatelessWidget {
  final String label;
  final VoidCallback? onTap;
  final Widget? leadingIcon;
  final double height;

  const AppGhostButton({
    super.key,
    required this.label,
    this.onTap,
    this.leadingIcon,
    this.height = 52,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap != null ? () {
        HapticFeedback.selectionClick();
        onTap!();
      } : null,
      child: Container(
        height: height,
        decoration: BoxDecoration(
          color:        AppColors.glass200,
          borderRadius: BorderRadius.circular(12),
          border:       Border.all(color: AppColors.glassBorder),
        ),
        child: Center(
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (leadingIcon != null) ...[
                leadingIcon!,
                const SizedBox(width: 8),
              ],
              Text(
                label,
                style: const TextStyle(
                  color:      AppColors.textSecondary,
                  fontSize:   15,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
