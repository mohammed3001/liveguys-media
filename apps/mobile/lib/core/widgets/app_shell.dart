import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../theme/app_colors.dart';

class AppShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;

  const AppShell({super.key, required this.navigationShell});

  static const _tabs = [
    _TabDef(icon: Icons.home_outlined,       activeIcon: Icons.home,            label: 'Home',    path: '/'),
    _TabDef(icon: Icons.explore_outlined,    activeIcon: Icons.explore,         label: 'Discover',path: '/discover'),
    _TabDef(icon: Icons.add_box_outlined,    activeIcon: Icons.add_box,         label: 'Upload',  path: '/upload'),
    _TabDef(icon: Icons.chat_bubble_outline, activeIcon: Icons.chat_bubble,     label: 'Messages',path: '/dm'),
    _TabDef(icon: Icons.person_outline,      activeIcon: Icons.person,          label: 'Profile', path: '/me'),
  ];

  @override
  Widget build(BuildContext context) {
    final idx = navigationShell.currentIndex;
    return Scaffold(
      backgroundColor: Colors.transparent,
      extendBody: true,
      body: navigationShell,
      bottomNavigationBar: _GlassNavBar(
        currentIndex: idx,
        onTap: (i) => navigationShell.goBranch(
          i,
          initialLocation: i == navigationShell.currentIndex,
        ),
      ),
    );
  }
}

class _GlassNavBar extends StatelessWidget {
  final int currentIndex;
  final ValueChanged<int> onTap;

  const _GlassNavBar({required this.currentIndex, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final bottomPad = MediaQuery.of(context).padding.bottom;
    return ClipRect(
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 24, sigmaY: 24),
        child: Container(
          decoration: const BoxDecoration(
            color: Color(0x99050507),
            border: Border(
              top: BorderSide(color: AppColors.glassBorder, width: 0.5),
            ),
          ),
          padding: EdgeInsets.only(bottom: bottomPad),
          child: SizedBox(
            height: 60,
            child: Row(
              children: List.generate(AppShell._tabs.length, (i) {
                final tab      = AppShell._tabs[i];
                final isActive = currentIndex == i;
                final isUpload = i == 2;

                return Expanded(
                  child: GestureDetector(
                    onTap: () => onTap(i),
                    behavior: HitTestBehavior.opaque,
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          if (isUpload)
                            Container(
                              width: 40,
                              height: 32,
                              decoration: BoxDecoration(
                                gradient: AppColors.brandGradient,
                                borderRadius: BorderRadius.circular(10),
                                boxShadow: [
                                  BoxShadow(
                                    color: AppColors.brandPurple.withValues(alpha: 0.4),
                                    blurRadius: 12,
                                    offset: const Offset(0, 4),
                                  ),
                                ],
                              ),
                              child: const Icon(Icons.add, color: Colors.white, size: 20),
                            )
                          else ...[
                            Icon(
                              isActive ? tab.activeIcon : tab.icon,
                              color: isActive
                                  ? AppColors.brandPurple
                                  : AppColors.textMuted,
                              size: 24,
                            ),
                            const SizedBox(height: 2),
                            Text(
                              tab.label,
                              style: TextStyle(
                                color: isActive
                                    ? AppColors.brandPurple
                                    : AppColors.textMuted,
                                fontSize: 10,
                                fontWeight: isActive
                                    ? FontWeight.w600
                                    : FontWeight.normal,
                              ),
                            ),
                            if (isActive) ...[
                              const SizedBox(height: 2),
                              Container(
                                width: 16,
                                height: 2,
                                decoration: BoxDecoration(
                                  gradient: AppColors.brandGradient,
                                  borderRadius: BorderRadius.circular(1),
                                ),
                              ),
                            ],
                          ],
                        ],
                      ),
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }
}

class _TabDef {
  final IconData icon;
  final IconData activeIcon;
  final String   label;
  final String   path;
  const _TabDef({required this.icon, required this.activeIcon, required this.label, required this.path});
}
