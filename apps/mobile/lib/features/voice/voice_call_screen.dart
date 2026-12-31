import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design_system/app_palette.dart';
import '../../core/design_system/tokens/app_dimensions.dart';
import 'voice_call_controller.dart';

class VoiceCallScreen extends ConsumerWidget {
  const VoiceCallScreen({super.key, required this.matchId});
  final String matchId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(voiceCallControllerProvider(matchId));
    final controller = ref.read(voiceCallControllerProvider(matchId).notifier);
    final palette = AppPalette.of(context);
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          tooltip: 'Back',
          onPressed: () async {
            if (_isLive(state.status) ||
                state.status == VoiceCallStatus.ringing) {
              await controller.endCall();
            }
            if (context.mounted) context.pop();
          },
          icon: const Icon(Icons.arrow_back_rounded),
        ),
        title: const Text('Voice call'),
        actions: [
          if (state.callId != null)
            PopupMenuButton<String>(
              tooltip: 'Call actions',
              onSelected: (value) =>
                  _action(context, controller, state.callId!, value),
              itemBuilder: (context) => const [
                PopupMenuItem(value: 'report', child: Text('Report user')),
                PopupMenuItem(value: 'block', child: Text('Block user')),
              ],
            ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                children: [
                  const Spacer(),
                  Container(
                    width: 112,
                    height: 112,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: palette.accent.withValues(alpha: .16),
                      border: Border.all(
                        color: palette.accent.withValues(alpha: .36),
                      ),
                    ),
                    child: Icon(
                      Icons.person_rounded,
                      size: 58,
                      color: palette.accentBright,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Text(
                    'Your match',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    _statusText(state),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                      color: palette.textSecondary,
                    ),
                  ),
                  if (_isLive(state.status)) ...[
                    const SizedBox(height: AppSpacing.md),
                    Text(
                      _formatDuration(state.durationSeconds),
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: palette.accentBright,
                      ),
                    ),
                  ],
                  if (state.error != null) ...[
                    const SizedBox(height: AppSpacing.md),
                    Text(
                      state.error!,
                      textAlign: TextAlign.center,
                      style: TextStyle(color: palette.error),
                    ),
                  ],
                  const Spacer(),
                  _controls(context, state, controller),
                  const SizedBox(height: AppSpacing.xl),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _controls(
    BuildContext context,
    VoiceCallState state,
    VoiceCallController controller,
  ) {
    switch (state.status) {
      case VoiceCallStatus.idle:
      case VoiceCallStatus.ended:
      case VoiceCallStatus.rejected:
      case VoiceCallStatus.failed:
        if (state.status == VoiceCallStatus.ended ||
            state.status == VoiceCallStatus.rejected) {
          return FilledButton.icon(
            onPressed: () => context.pop(),
            icon: const Icon(Icons.close_rounded),
            label: const Text('Close'),
          );
        }
        return FilledButton.icon(
          onPressed: controller.requestCall,
          icon: const Icon(Icons.call_rounded),
          label: const Text('Start voice call'),
        );
      case VoiceCallStatus.requestingPermission:
      case VoiceCallStatus.connecting:
      case VoiceCallStatus.reconnecting:
        return const Padding(
          padding: EdgeInsets.all(AppSpacing.md),
          child: CircularProgressIndicator(),
        );
      case VoiceCallStatus.incoming:
        return Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _RoundCallButton(
              tooltip: 'Reject call',
              icon: Icons.call_end_rounded,
              color: AppPalette.of(context).error,
              onPressed: controller.rejectCall,
            ),
            const SizedBox(width: AppSpacing.xl),
            _RoundCallButton(
              tooltip: 'Accept call',
              icon: Icons.call_rounded,
              color: AppPalette.of(context).success,
              onPressed: controller.acceptCall,
            ),
          ],
        );
      case VoiceCallStatus.ringing:
        return _RoundCallButton(
          tooltip: 'Cancel call',
          icon: Icons.call_end_rounded,
          color: AppPalette.of(context).error,
          onPressed: controller.endCall,
        );
      case VoiceCallStatus.connected:
        return Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            _RoundCallButton(
              tooltip: state.muted ? 'Unmute microphone' : 'Mute microphone',
              icon: state.muted ? Icons.mic_off_rounded : Icons.mic_rounded,
              selected: state.muted,
              onPressed: controller.toggleMute,
            ),
            const SizedBox(width: AppSpacing.lg),
            _RoundCallButton(
              tooltip: state.speaker ? 'Use earpiece' : 'Use speaker',
              icon: state.speaker
                  ? Icons.volume_up_rounded
                  : Icons.hearing_rounded,
              selected: state.speaker,
              onPressed: controller.toggleSpeaker,
            ),
            const SizedBox(width: AppSpacing.lg),
            _RoundCallButton(
              tooltip: 'End call',
              icon: Icons.call_end_rounded,
              color: AppPalette.of(context).error,
              onPressed: controller.endCall,
            ),
          ],
        );
      case VoiceCallStatus.permissionDenied:
        return Column(
          children: [
            FilledButton.icon(
              onPressed: controller.retryMicrophone,
              icon: Icon(
                state.permanentlyDenied
                    ? Icons.settings_rounded
                    : Icons.mic_rounded,
              ),
              label: Text(
                state.permanentlyDenied
                    ? 'Open microphone settings'
                    : 'Allow microphone',
              ),
            ),
            if (state.callId != null) ...[
              const SizedBox(height: AppSpacing.xs),
              TextButton(
                onPressed: controller.rejectCall,
                child: const Text('Decline call'),
              ),
            ],
          ],
        );
      case VoiceCallStatus.networkFailure:
        return Column(
          children: [
            FilledButton.icon(
              onPressed: controller.retryConnection,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Reconnect'),
            ),
            const SizedBox(height: AppSpacing.xs),
            TextButton(
              onPressed: controller.endCall,
              child: const Text('End call'),
            ),
          ],
        );
    }
  }

  Future<void> _action(
    BuildContext context,
    VoiceCallController controller,
    String callId,
    String action,
  ) async {
    if (action == 'report') {
      var reason = 'HARASSMENT';
      final description = TextEditingController();
      final submitted = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('Report user'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: reason,
                  decoration: const InputDecoration(labelText: 'Reason'),
                  items: const [
                    DropdownMenuItem(value: 'SPAM', child: Text('Spam')),
                    DropdownMenuItem(
                      value: 'HARASSMENT',
                      child: Text('Harassment'),
                    ),
                    DropdownMenuItem(value: 'THREATS', child: Text('Threats')),
                    DropdownMenuItem(
                      value: 'SEXUAL_CONTENT',
                      child: Text('Sexual content'),
                    ),
                    DropdownMenuItem(value: 'SCAM', child: Text('Scam')),
                    DropdownMenuItem(
                      value: 'UNDERAGE',
                      child: Text('Underage user'),
                    ),
                    DropdownMenuItem(value: 'OTHER', child: Text('Other')),
                  ],
                  onChanged: (value) {
                    if (value != null) setDialogState(() => reason = value);
                  },
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: description,
                  minLines: 2,
                  maxLines: 4,
                  maxLength: 2000,
                  decoration: const InputDecoration(
                    hintText: 'Tell us what happened',
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialogContext, true),
                child: const Text('Send report'),
              ),
            ],
          ),
        ),
      );
      if (submitted == true && description.text.trim().isNotEmpty) {
        await controller.report(reason, description.text);
      }
      description.dispose();
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Block this user?'),
        content: const Text(
          'The call will end and they cannot match with you again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Block'),
          ),
        ],
      ),
    );
    if (confirmed == true) await controller.block();
  }

  String _statusText(VoiceCallState state) => switch (state.status) {
    VoiceCallStatus.idle => 'Talk face to face, voice only.',
    VoiceCallStatus.requestingPermission => 'Checking microphone access…',
    VoiceCallStatus.ringing => 'Calling your match…',
    VoiceCallStatus.incoming => 'Your match is calling.',
    VoiceCallStatus.connecting => 'Connecting securely…',
    VoiceCallStatus.connected => 'Connected',
    VoiceCallStatus.reconnecting => 'Network changed. Reconnecting…',
    VoiceCallStatus.permissionDenied => 'Microphone access is required.',
    VoiceCallStatus.networkFailure => 'Connection interrupted.',
    VoiceCallStatus.failed => 'Could not start the call.',
    VoiceCallStatus.rejected => 'Call declined.',
    VoiceCallStatus.ended => 'Call ended.',
  };

  bool _isLive(VoiceCallStatus status) =>
      status == VoiceCallStatus.connected ||
      status == VoiceCallStatus.reconnecting;

  String _formatDuration(int totalSeconds) {
    final minutes = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }
}

class _RoundCallButton extends StatelessWidget {
  const _RoundCallButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
    this.color,
    this.selected = false,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback onPressed;
  final Color? color;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final background =
        color ?? (selected ? palette.accent : palette.surfaceElevated);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton.filled(
          tooltip: tooltip,
          onPressed: onPressed,
          style: IconButton.styleFrom(
            backgroundColor: background,
            foregroundColor: Colors.white,
            fixedSize: const Size(60, 60),
          ),
          icon: Icon(icon),
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(tooltip, style: Theme.of(context).textTheme.labelSmall),
      ],
    );
  }
}
