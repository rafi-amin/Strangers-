import 'package:material_ui/material_ui.dart';

import '../app_palette.dart';
import '../tokens/app_colors.dart';
import '../tokens/app_dimensions.dart';
import '../tokens/app_typography.dart';

enum AppButtonVariant { primary, secondary, ghost, danger }

enum AppButtonSize { compact, regular, large }

class AppButton extends StatelessWidget {
  const AppButton({
    required this.label,
    required this.onPressed,
    this.variant = AppButtonVariant.primary,
    this.icon,
    this.isLoading = false,
    this.fullWidth = true,
    this.size = AppButtonSize.regular,
    this.isEnabled = true,
    super.key,
  });

  final String label;
  final VoidCallback? onPressed;
  final AppButtonVariant variant;
  final IconData? icon;
  final bool isLoading;
  final bool fullWidth;
  final AppButtonSize size;
  final bool isEnabled;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final buttonPalette = _palette(palette);
    final height = switch (size) {
      AppButtonSize.compact => 44.0,
      AppButtonSize.regular => 48.0,
      AppButtonSize.large => 56.0,
    };
    final button = SizedBox(
      height: height,
      child: ElevatedButton(
        onPressed: !isEnabled || isLoading ? null : onPressed,
        style: ElevatedButton.styleFrom(
          backgroundColor: buttonPalette.background,
          foregroundColor: buttonPalette.foreground,
          disabledBackgroundColor: buttonPalette.background.withValues(
            alpha: 0.48,
          ),
          disabledForegroundColor: buttonPalette.foreground.withValues(
            alpha: 0.72,
          ),
          elevation: 0,
          shadowColor: Colors.transparent,
          side: buttonPalette.border == null
              ? null
              : BorderSide(color: buttonPalette.border!),
          shape: const RoundedRectangleBorder(
            borderRadius: AppRadius.pillRadius,
          ),
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          textStyle: AppTypography.label,
          minimumSize: Size(0, height),
        ),
        child: isLoading
            ? SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: buttonPalette.foreground,
                ),
              )
            : Row(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 19),
                    const SizedBox(width: AppSpacing.xs),
                  ],
                  Text(label),
                ],
              ),
      ),
    );

    return fullWidth ? SizedBox(width: double.infinity, child: button) : button;
  }

  _AppButtonPalette _palette(AppPalette palette) {
    switch (variant) {
      case AppButtonVariant.primary:
        return const _AppButtonPalette(
          background: AppColors.purple,
          foreground: Colors.white,
        );
      case AppButtonVariant.secondary:
        return _AppButtonPalette(
          background: palette.surfaceElevated,
          foreground: palette.accentBright,
          border: palette.accent.withValues(alpha: 0.35),
        );
      case AppButtonVariant.ghost:
        return _AppButtonPalette(
          background: Colors.transparent,
          foreground: palette.textSecondary,
        );
      case AppButtonVariant.danger:
        return const _AppButtonPalette(
          background: AppColors.error,
          foreground: Colors.white,
        );
    }
  }
}

class _AppButtonPalette {
  const _AppButtonPalette({
    required this.background,
    required this.foreground,
    this.border,
  });

  final Color background;
  final Color foreground;
  final Color? border;
}
