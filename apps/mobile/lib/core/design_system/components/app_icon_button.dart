import 'package:material_ui/material_ui.dart';

import '../app_palette.dart';
import '../tokens/app_dimensions.dart';

class AppIconButton extends StatelessWidget {
  const AppIconButton({
    required this.icon,
    required this.onPressed,
    required this.tooltip,
    this.variant = AppIconButtonVariant.tonal,
    this.size = 48,
    super.key,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String tooltip;
  final AppIconButtonVariant variant;
  final double size;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final foreground = variant == AppIconButtonVariant.primary
        ? Colors.white
        : palette.textSecondary;
    final background = switch (variant) {
      AppIconButtonVariant.primary => palette.accent,
      AppIconButtonVariant.tonal => palette.surfaceElevated,
      AppIconButtonVariant.ghost => Colors.transparent,
    };

    return SizedBox.square(
      dimension: size,
      child: IconButton(
        tooltip: tooltip,
        onPressed: onPressed,
        style: IconButton.styleFrom(
          backgroundColor: background,
          foregroundColor: foreground,
          disabledBackgroundColor: background.withValues(alpha: 0.5),
          minimumSize: Size.square(size),
          padding: EdgeInsets.zero,
          shape: const RoundedRectangleBorder(borderRadius: AppRadius.medium),
        ),
        icon: Icon(icon, size: 20),
      ),
    );
  }
}

enum AppIconButtonVariant { primary, tonal, ghost }
