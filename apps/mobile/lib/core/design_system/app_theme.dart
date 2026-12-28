import 'package:material_ui/material_ui.dart';

import 'app_palette.dart';
import 'tokens/app_colors.dart';
import 'tokens/app_dimensions.dart';
import 'tokens/app_typography.dart';

abstract final class AppTheme {
  static ThemeData get light => _theme(Brightness.light);
  static ThemeData get dark => _theme(Brightness.dark);

  static ThemeData _theme(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final palette = isDark ? AppPalette.dark : AppPalette.light;

    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: palette.accent,
      onPrimary: Colors.white,
      secondary: palette.accentSoft,
      onSecondary: palette.textPrimary,
      error: palette.error,
      onError: Colors.white,
      surface: palette.surface,
      onSurface: palette.textPrimary,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: AppTypography.fontFamily,
      scaffoldBackgroundColor: palette.canvas,
      canvasColor: palette.canvas,
      colorScheme: colorScheme,
      dividerColor: palette.border,
      extensions: <ThemeExtension<dynamic>>[palette],
      textTheme: TextTheme(
        displayLarge: AppTypography.display.copyWith(
          color: palette.textPrimary,
        ),
        headlineLarge: AppTypography.headline.copyWith(
          color: palette.textPrimary,
        ),
        headlineSmall: AppTypography.title.copyWith(color: palette.textPrimary),
        titleLarge: AppTypography.title.copyWith(color: palette.textPrimary),
        titleMedium: AppTypography.titleSmall.copyWith(
          color: palette.textPrimary,
        ),
        bodyLarge: AppTypography.body.copyWith(color: palette.textPrimary),
        bodyMedium: AppTypography.bodyMedium.copyWith(
          color: palette.textPrimary,
        ),
        labelLarge: AppTypography.label.copyWith(color: palette.textPrimary),
        bodySmall: AppTypography.bodySmall.copyWith(
          color: palette.textSecondary,
        ),
        labelSmall: AppTypography.caption.copyWith(
          color: palette.textSecondary,
        ),
      ),
      iconTheme: IconThemeData(color: palette.textSecondary),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: palette.surfaceElevated,
        hintStyle: AppTypography.bodyMedium.copyWith(
          color: palette.textTertiary,
        ),
        labelStyle: AppTypography.label.copyWith(color: palette.textSecondary),
        border: OutlineInputBorder(
          borderRadius: AppRadius.medium,
          borderSide: BorderSide(color: palette.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: AppRadius.medium,
          borderSide: BorderSide(color: palette.border),
        ),
        focusedBorder: const OutlineInputBorder(
          borderRadius: AppRadius.medium,
          borderSide: BorderSide(color: AppColors.purpleBright, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: AppRadius.medium,
          borderSide: BorderSide(color: palette.error),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: AppRadius.medium,
          borderSide: BorderSide(color: palette.error, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.md,
          vertical: AppSpacing.md,
        ),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: palette.canvas,
        foregroundColor: palette.textPrimary,
        surfaceTintColor: Colors.transparent,
        titleTextStyle: AppTypography.title.copyWith(
          color: palette.textPrimary,
        ),
        iconTheme: IconThemeData(color: palette.textSecondary),
      ),
      cardTheme: CardThemeData(
        color: palette.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.large,
          side: BorderSide(color: palette.border),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: palette.surfaceElevated,
        selectedColor: palette.accent.withValues(alpha: 0.16),
        disabledColor: palette.surfaceElevated,
        side: BorderSide(color: palette.border),
        labelStyle: AppTypography.caption.copyWith(
          color: palette.textSecondary,
        ),
        secondaryLabelStyle: AppTypography.caption.copyWith(
          color: palette.accentBright,
        ),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xxs),
        shape: const StadiumBorder(),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 72,
        backgroundColor: palette.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: palette.accent.withValues(alpha: 0.16),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            color: states.contains(WidgetState.selected)
                ? palette.accentBright
                : palette.textSecondary,
          ),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => AppTypography.caption.copyWith(
            color: states.contains(WidgetState.selected)
                ? palette.accentBright
                : palette.textSecondary,
          ),
        ),
      ),
      navigationRailTheme: NavigationRailThemeData(
        backgroundColor: palette.surface,
        indicatorColor: palette.accent.withValues(alpha: 0.16),
        selectedIconTheme: IconThemeData(color: palette.accentBright),
        unselectedIconTheme: IconThemeData(color: palette.textSecondary),
        selectedLabelTextStyle: AppTypography.caption.copyWith(
          color: palette.accentBright,
        ),
        unselectedLabelTextStyle: AppTypography.caption.copyWith(
          color: palette.textSecondary,
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          foregroundColor: Colors.white,
          backgroundColor: AppColors.purple,
          elevation: 0,
          shape: const StadiumBorder(),
          textStyle: AppTypography.label,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: palette.accentBright,
          textStyle: AppTypography.label,
        ),
      ),
    );
  }
}
