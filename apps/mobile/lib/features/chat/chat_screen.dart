import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design_system/app_palette.dart';
import '../../core/design_system/tokens/app_dimensions.dart';
import '../voice/voice_call_controller.dart';
import 'chat_controller.dart';
import 'chat_repository.dart';

class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key, required this.matchId});
  final String matchId;

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final _composer = TextEditingController();
  final _scroll = ScrollController();
  Timer? _typingTimer;

  @override
  void dispose() {
    _typingTimer?.cancel();
    _composer.dispose();
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(chatControllerProvider(widget.matchId));
    final callState = ref.watch(voiceCallControllerProvider(widget.matchId));
    final controller = ref.read(
      chatControllerProvider(widget.matchId).notifier,
    );
    final palette = AppPalette.of(context);
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          tooltip: 'Back',
          icon: const Icon(Icons.arrow_back_rounded),
          onPressed: () => Navigator.of(context).maybePop(),
        ),
        titleSpacing: 0,
        title: Row(
          children: [
            CircleAvatar(
              radius: 19,
              backgroundColor: palette.accent.withValues(alpha: .18),
              child: Icon(
                Icons.person_outline_rounded,
                color: palette.accentBright,
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Your match',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(
                  state.connected ? 'Connected' : 'Reconnecting…',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: state.connected
                        ? palette.online
                        : palette.textTertiary,
                  ),
                ),
              ],
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: callState.status == VoiceCallStatus.incoming
                ? 'Answer voice call'
                : 'Start voice call',
            onPressed: () => context.push('/voice/${widget.matchId}'),
            icon: Icon(
              callState.status == VoiceCallStatus.incoming
                  ? Icons.call_received_rounded
                  : Icons.call_outlined,
              color: callState.status == VoiceCallStatus.incoming
                  ? palette.success
                  : null,
            ),
          ),
          PopupMenuButton<String>(
            tooltip: 'Conversation actions',
            onSelected: (action) => _action(action, controller),
            itemBuilder: (context) => const [
              PopupMenuItem(
                value: 'report',
                child: Text('Report conversation'),
              ),
              PopupMenuItem(value: 'block', child: Text('Block user')),
              PopupMenuItem(value: 'leave', child: Text('Leave conversation')),
            ],
          ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: Column(
              children: [
                if (callState.status == VoiceCallStatus.incoming)
                  MaterialBanner(
                    content: const Text('Your match is calling.'),
                    leading: const Icon(Icons.call_received_rounded),
                    actions: [
                      TextButton(
                        onPressed: () =>
                            context.push('/voice/${widget.matchId}'),
                        child: const Text('Answer'),
                      ),
                    ],
                  ),
                Expanded(child: _messages(context, state, controller)),
                if (state.typing)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.md,
                      0,
                      AppSpacing.md,
                      AppSpacing.xs,
                    ),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Text(
                        'They are typing…',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                  ),
                if (state.error != null)
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.md,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            state.error!,
                            style: TextStyle(color: palette.error),
                          ),
                        ),
                        TextButton(
                          onPressed: controller.hasFailedMessage
                              ? controller.retrySend
                              : controller.retry,
                          child: Text(
                            controller.hasFailedMessage
                                ? 'Retry message'
                                : 'Retry',
                          ),
                        ),
                      ],
                    ),
                  ),
                _composerBar(context, state, controller),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _messages(
    BuildContext context,
    ChatState state,
    ChatController controller,
  ) {
    if (state.loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (state.left) {
      return const Center(child: Text('This conversation has ended.'));
    }
    if (state.error != null && state.messages.isEmpty) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Could not load this conversation.'),
            const SizedBox(height: AppSpacing.sm),
            FilledButton(
              onPressed: controller.retry,
              child: const Text('Try again'),
            ),
          ],
        ),
      );
    }
    if (state.messages.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.forum_outlined,
                size: 42,
                color: AppPalette.of(context).accentSoft,
              ),
              const SizedBox(height: AppSpacing.md),
              Text('Say hello', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.xs),
              Text(
                'Start with something simple and see where the conversation goes.',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppPalette.of(context).textSecondary,
                ),
              ),
            ],
          ),
        ),
      );
    }
    return ListView.builder(
      controller: _scroll,
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.md,
        AppSpacing.lg,
      ),
      itemCount: state.messages.length + (state.hasMore ? 1 : 0),
      itemBuilder: (context, index) {
        if (state.hasMore && index == 0) {
          return Center(
            child: TextButton.icon(
              onPressed: state.loadingOlder ? null : controller.loadOlder,
              icon: state.loadingOlder
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.history_rounded),
              label: const Text('Load earlier messages'),
            ),
          );
        }
        final message = state.messages[index - (state.hasMore ? 1 : 0)];
        return _MessageBubble(message: message, mine: message.isMine);
      },
    );
  }

  Widget _composerBar(
    BuildContext context,
    ChatState state,
    ChatController controller,
  ) {
    final palette = AppPalette.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.md,
        AppSpacing.sm,
        AppSpacing.md,
        AppSpacing.md,
      ),
      decoration: BoxDecoration(
        color: palette.canvas,
        border: Border(top: BorderSide(color: palette.border)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: TextField(
              controller: _composer,
              minLines: 1,
              maxLines: 5,
              maxLength: 2000,
              enabled: !state.left,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                hintText: 'Write a message…',
                counterText: '',
                contentPadding: EdgeInsets.symmetric(
                  horizontal: AppSpacing.md,
                  vertical: AppSpacing.sm,
                ),
              ),
              onChanged: (_) {
                unawaited(controller.setTyping(true));
                _typingTimer?.cancel();
                _typingTimer = Timer(const Duration(milliseconds: 900), () {
                  unawaited(controller.setTyping(false));
                });
              },
              onSubmitted: (_) => _send(controller),
            ),
          ),
          const SizedBox(width: AppSpacing.xs),
          IconButton.filled(
            tooltip: 'Send message',
            onPressed: state.sending || state.left
                ? null
                : () => _send(controller),
            icon: state.sending
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.arrow_upward_rounded),
          ),
        ],
      ),
    );
  }

  Future<void> _send(ChatController controller) async {
    final value = _composer.text;
    if (value.trim().isEmpty) return;
    _composer.clear();
    await controller.send(value);
    await controller.setTyping(false);
  }

  Future<void> _action(String action, ChatController controller) async {
    if (action == 'report') {
      var reason = 'HARASSMENT';
      final description = TextEditingController();
      final result = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (context, setDialogState) => AlertDialog(
            title: const Text('Report conversation'),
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
      if (result == true && description.text.trim().isNotEmpty) {
        await controller.report(reason, description.text);
      }
      description.dispose();
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(
          action == 'block' ? 'Block this user?' : 'Leave conversation?',
        ),
        content: Text(
          action == 'block'
              ? 'They will not be able to match with you again.'
              : 'You will leave this conversation.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action == 'block' ? 'Block' : 'Leave'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      if (action == 'block') {
        await controller.block();
      } else {
        await controller.leave();
      }
    }
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({required this.message, required this.mine});
  final ChatMessage message;
  final bool mine;

  @override
  Widget build(BuildContext context) {
    final palette = AppPalette.of(context);
    final background = mine ? palette.accent : palette.surfaceElevated;
    final foreground = mine ? Colors.white : palette.textPrimary;
    final time = TimeOfDay.fromDateTime(
      message.createdAt.toLocal(),
    ).format(context);
    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * .76,
        ),
        child: Container(
          margin: const EdgeInsets.only(bottom: AppSpacing.sm),
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.md,
            AppSpacing.sm,
            AppSpacing.md,
            AppSpacing.xs,
          ),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(AppRadius.lg),
              topRight: const Radius.circular(AppRadius.lg),
              bottomLeft: Radius.circular(mine ? AppRadius.lg : AppRadius.xs),
              bottomRight: Radius.circular(mine ? AppRadius.xs : AppRadius.lg),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  message.body,
                  style: Theme.of(
                    context,
                  ).textTheme.bodyLarge?.copyWith(color: foreground),
                ),
              ),
              const SizedBox(height: AppSpacing.xxs),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    time,
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                      color: foreground.withValues(alpha: .72),
                    ),
                  ),
                  if (mine) ...[
                    const SizedBox(width: AppSpacing.xxs),
                    Icon(
                      message.readAt != null
                          ? Icons.done_all_rounded
                          : Icons.done_rounded,
                      size: 14,
                      color: message.readAt != null
                          ? Colors.white
                          : foreground.withValues(alpha: .7),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
