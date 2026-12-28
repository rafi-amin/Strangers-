import 'package:material_ui/material_ui.dart';

import '../app_palette.dart';
import '../tokens/app_dimensions.dart';

/// A themed surface with consistent border, radius, and optional tap feedback.
class AppSurface extends StatelessWidget {
  const AppSurface({
    required this.child,
    this.padding = const EdgeInsets.all(AppSpacing.md),
    this.onTap,
    this.elevated = false,
    this.radius = AppRadius.large,
    this.border = true,
    super.key,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final bool elevated;
  final BorderRadius radius;
  final bool border;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final shape = RoundedRectangleBorder(
      borderRadius: radius,
      side: border ? BorderSide(color: palette.border) : BorderSide.none,
    );

    return Material(
      color: elevated ? palette.surfaceElevated : palette.surface,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        borderRadius: radius,
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

class AppSectionHeader extends StatelessWidget {
  const AppSectionHeader({
    required this.title,
    this.subtitle,
    this.action,
    super.key,
  });

  final String title;
  final String? subtitle;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(context).textTheme.titleLarge),
              if (subtitle != null) ...[
                const SizedBox(height: AppSpacing.xxs),
                Text(
                  subtitle!,
                  style: Theme.of(
                    context,
                  ).textTheme.bodySmall?.copyWith(color: palette.textSecondary),
                ),
              ],
            ],
          ),
        ),
        if (action != null) ...[const SizedBox(width: AppSpacing.sm), action!],
      ],
    );
  }
}

class AppAvatar extends StatelessWidget {
  const AppAvatar({
    this.image,
    this.name,
    this.radius = 24,
    this.isOnline = false,
    super.key,
  });

  final ImageProvider<Object>? image;
  final String? name;
  final double radius;
  final bool isOnline;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final initials = name == null || name!.trim().isEmpty
        ? null
        : name!
              .trim()
              .split(RegExp(r'\s+'))
              .take(2)
              .map((part) => part.substring(0, 1).toUpperCase())
              .join();

    return SizedBox.square(
      dimension: radius * 2 + (isOnline ? 4 : 0),
      child: Stack(
        alignment: Alignment.center,
        children: [
          CircleAvatar(
            radius: radius,
            backgroundColor: palette.accent.withValues(alpha: 0.16),
            backgroundImage: image,
            child: image != null
                ? null
                : initials == null
                ? Icon(
                    Icons.person_outline_rounded,
                    color: palette.accentBright,
                    size: radius,
                  )
                : Text(
                    initials,
                    style: TextStyle(
                      color: palette.accentBright,
                      fontSize: radius * 0.72,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
          ),
          if (isOnline)
            Positioned(
              right: 1,
              bottom: 1,
              child: Container(
                width: 12,
                height: 12,
                decoration: BoxDecoration(
                  color: palette.online,
                  shape: BoxShape.circle,
                  border: Border.all(color: palette.surface, width: 2),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
