import 'package:material_ui/material_ui.dart';

import '../app_palette.dart';
import '../tokens/app_dimensions.dart';
import '../tokens/app_typography.dart';
import 'app_surface.dart';

class ProfileCard extends StatelessWidget {
  const ProfileCard({
    required this.name,
    required this.age,
    required this.location,
    required this.interests,
    this.image,
    this.isOnline = false,
    this.isVerified = true,
    this.onTap,
    super.key,
  });

  final String name;
  final int age;
  final String location;
  final List<String> interests;
  final ImageProvider<Object>? image;
  final bool isOnline;
  final bool isVerified;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);

    return AppSurface(
      padding: const EdgeInsets.all(AppSpacing.sm),
      onTap: onTap,
      elevated: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AspectRatio(
            aspectRatio: 1.08,
            child: ClipRRect(
              borderRadius: AppRadius.medium,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (image == null)
                    ColoredBox(
                      color: palette.surface,
                      child: Icon(
                        Icons.person_outline_rounded,
                        size: 56,
                        color: palette.accentBright,
                      ),
                    )
                  else
                    Image(image: image!, fit: BoxFit.cover),
                  if (isOnline)
                    Positioned(
                      left: AppSpacing.sm,
                      bottom: AppSpacing.sm,
                      child: _OnlineBadge(color: palette.online),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              Expanded(
                child: Text(
                  '$name, $age',
                  style: Theme.of(context).textTheme.titleMedium,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (isVerified) ...[
                const SizedBox(width: AppSpacing.xxs),
                Icon(
                  Icons.verified_rounded,
                  size: 17,
                  color: palette.accentBright,
                  semanticLabel: 'Verified profile',
                ),
              ],
            ],
          ),
          const SizedBox(height: AppSpacing.xxs),
          Row(
            children: [
              Icon(
                Icons.location_on_outlined,
                size: 15,
                color: palette.textTertiary,
              ),
              const SizedBox(width: AppSpacing.xxs),
              Expanded(
                child: Text(
                  location,
                  style: AppTypography.caption.copyWith(
                    color: palette.textSecondary,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
          if (interests.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.xs,
              runSpacing: AppSpacing.xs,
              children: interests.take(3).map((interest) {
                return AppInterestChip(label: interest);
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }
}

class AppInterestChip extends StatelessWidget {
  const AppInterestChip({required this.label, super.key});

  final String label;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return Container(
      constraints: const BoxConstraints(maxWidth: 128),
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xxs,
      ),
      decoration: BoxDecoration(
        color: palette.accent.withValues(alpha: 0.13),
        borderRadius: AppRadius.pillRadius,
      ),
      child: Text(
        label,
        style: AppTypography.caption.copyWith(color: palette.accentBright),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

class _OnlineBadge extends StatelessWidget {
  const _OnlineBadge({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppPalette.of(context).surface.withValues(alpha: 0.92),
        borderRadius: AppRadius.pillRadius,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.xs,
          vertical: AppSpacing.xxs,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
            const SizedBox(width: AppSpacing.xxs),
            Text(
              'Online',
              style: AppTypography.caption.copyWith(
                color: AppPalette.of(context).textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
