import 'package:material_ui/material_ui.dart';

import '../app_palette.dart';
import '../tokens/app_dimensions.dart';
import '../tokens/app_typography.dart';

class AppLoadingIndicator extends StatelessWidget {
  const AppLoadingIndicator({
    this.size = 28,
    this.strokeWidth = 2.5,
    this.color,
    this.label = 'Loading',
    super.key,
  });

  final double size;
  final double strokeWidth;
  final Color? color;
  final String label;

  @override
  Widget build(BuildContext context) {
    final resolvedColor = color ?? AppPalette.of(context).accentBright;
    return Semantics(
      label: label,
      liveRegion: true,
      child: SizedBox.square(
        dimension: size,
        child: CircularProgressIndicator(
          strokeWidth: strokeWidth,
          color: resolvedColor,
        ),
      ),
    );
  }
}

class AppLoadingView extends StatelessWidget {
  const AppLoadingView({this.message, super.key});

  final String? message;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const AppLoadingIndicator(size: 32),
          if (message != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(
              message!,
              style: AppTypography.bodyMedium.copyWith(
                color: palette.textSecondary,
              ),
              textAlign: TextAlign.center,
            ),
          ],
        ],
      ),
    );
  }
}
