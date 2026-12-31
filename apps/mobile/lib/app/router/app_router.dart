import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design_system/design_system.dart';
import '../../features/admin/admin_dashboard_screen.dart';
import '../../features/auth/auth_screens.dart';
import '../../features/chat/chat_screen.dart';
import '../../features/voice/voice_call_screen.dart';

final appRouter = GoRouter(
  routes: <RouteBase>[
    GoRoute(
      path: '/',
      name: 'foundation',
      builder: (BuildContext context, GoRouterState state) {
        return const AuthGate();
      },
    ),
    GoRoute(
      path: '/chat/:matchId',
      name: 'chat',
      builder: (context, state) =>
          ChatScreen(matchId: state.pathParameters['matchId']!),
    ),
    GoRoute(
      path: '/voice/:matchId',
      name: 'voice-call',
      builder: (context, state) =>
          VoiceCallScreen(matchId: state.pathParameters['matchId']!),
    ),
    GoRoute(
      path: '/admin',
      name: 'admin',
      builder: (context, state) => const AdminDashboardScreen(),
    ),
  ],
);

class FoundationScreen extends ConsumerWidget {
  const FoundationScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeModeProvider);
    final selectedIndex = ref.watch(navigationIndexProvider);
    const destinations = [
      AppNavDestination(
        label: 'Discover',
        icon: Icons.explore_outlined,
        selectedIcon: Icons.explore_rounded,
      ),
      AppNavDestination(
        label: 'Chats',
        icon: Icons.chat_bubble_outline_rounded,
        selectedIcon: Icons.chat_bubble_rounded,
      ),
      AppNavDestination(
        label: 'Friends',
        icon: Icons.people_outline_rounded,
        selectedIcon: Icons.people_rounded,
      ),
      AppNavDestination(
        label: 'Profile',
        icon: Icons.person_outline_rounded,
        selectedIcon: Icons.person_rounded,
      ),
    ];

    final navigation = AppBottomNavigation(
      destinations: destinations,
      selectedIndex: selectedIndex,
      onDestinationSelected: (index) =>
          ref.read(navigationIndexProvider.notifier).select(index),
    );
    final content = CustomScrollView(
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.md,
          ),
          sliver: SliverToBoxAdapter(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1040),
                child: const _DesignSystemGallery(),
              ),
            ),
          ),
        ),
      ],
    );

    return Scaffold(
      appBar: AppBar(
        title: const Text('Strangers+'),
        actions: [
          AppIconButton(
            tooltip: themeMode == ThemeMode.dark
                ? 'Switch to light theme'
                : 'Switch to dark theme',
            onPressed: () => ref.read(themeModeProvider.notifier).toggle(),
            icon: themeMode == ThemeMode.dark
                ? Icons.light_mode_outlined
                : Icons.dark_mode_outlined,
            variant: AppIconButtonVariant.ghost,
          ),
          const SizedBox(width: AppSpacing.xs),
        ],
      ),
      body: LayoutBuilder(
        builder: (context, constraints) {
          if (constraints.maxWidth >= AppBreakpoints.medium) {
            return Row(
              children: [
                navigation,
                const VerticalDivider(width: 1),
                Expanded(child: content),
              ],
            );
          }

          return Column(
            children: [
              Expanded(child: content),
              navigation,
            ],
          );
        },
      ),
    );
  }
}

class _DesignSystemGallery extends StatelessWidget {
  const _DesignSystemGallery();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Designed for real connections',
            style: Theme.of(context).textTheme.headlineLarge,
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            'A calmer space to discover people, start a conversation, and feel at home.',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: AppSpacing.xl),
          const _ComponentPanel(
            title: 'People you might like',
            child: _ProfileExamples(),
          ),
          const SizedBox(height: AppSpacing.md),
          LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 760;
              const buttonPanel = _ComponentPanel(
                title: 'Actions',
                child: _ButtonExamples(),
              );
              const inputPanel = _ComponentPanel(
                title: 'Text field',
                child: AppTextField(
                  label: 'Your bio',
                  hint: 'Tell people what makes you, you',
                  icon: Icons.edit_outlined,
                  maxLines: 3,
                  minLines: 2,
                  textCapitalization: TextCapitalization.sentences,
                ),
              );

              if (!wide) {
                return const Column(
                  children: [
                    buttonPanel,
                    SizedBox(height: AppSpacing.md),
                    inputPanel,
                  ],
                );
              }

              return const Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: buttonPanel),
                  SizedBox(width: AppSpacing.md),
                  Expanded(child: inputPanel),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.md),
          const _ComponentPanel(
            title: 'Avatars and icon buttons',
            child: _AvatarExamples(),
          ),
          const SizedBox(height: AppSpacing.md),
          LayoutBuilder(
            builder: (context, constraints) {
              final wide = constraints.maxWidth >= 760;
              const emptyState = _ComponentPanel(
                title: 'Empty state',
                child: SizedBox(
                  height: 230,
                  child: AppEmptyState(
                    title: 'No matches yet',
                    message: 'Add a few interests to help us find your people.',
                    icon: Icons.favorite_outline_rounded,
                    actionLabel: 'Explore interests',
                    onAction: _noop,
                  ),
                ),
              );
              const errorState = _ComponentPanel(
                title: 'Error state',
                child: SizedBox(
                  height: 230,
                  child: AppErrorState(
                    title: 'Connection lost',
                    message: 'Check your network and try again.',
                    onAction: _noop,
                  ),
                ),
              );

              if (!wide) {
                return const Column(
                  children: [
                    emptyState,
                    SizedBox(height: AppSpacing.md),
                    errorState,
                  ],
                );
              }

              return const Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: emptyState),
                  SizedBox(width: AppSpacing.md),
                  Expanded(child: errorState),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.md),
          const _ComponentPanel(
            title: 'Loading',
            child: SizedBox(
              height: 112,
              child: AppLoadingView(message: 'Finding your people…'),
            ),
          ),
          const SizedBox(height: AppSpacing.xxl),
        ],
      ),
    );
  }
}

class _ProfileExamples extends StatelessWidget {
  const _ProfileExamples();

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        const gap = AppSpacing.md;
        final columns = constraints.maxWidth >= 720
            ? 3
            : constraints.maxWidth >= 480
            ? 2
            : 1;
        final cardWidth =
            (constraints.maxWidth - gap * (columns - 1)) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            SizedBox(
              width: cardWidth,
              child: const ProfileCard(
                name: 'Nabila',
                age: 24,
                location: 'Dhaka, Bangladesh',
                interests: ['Music', 'Travel', 'Coffee'],
                isOnline: true,
              ),
            ),
            SizedBox(
              width: cardWidth,
              child: const ProfileCard(
                name: 'Rafi',
                age: 27,
                location: 'Chattogram, Bangladesh',
                interests: ['Photography', 'Hiking', 'Films'],
                isVerified: false,
              ),
            ),
            if (constraints.maxWidth >= 720)
              SizedBox(
                width: cardWidth,
                child: const ProfileCard(
                  name: 'Samira',
                  age: 25,
                  location: 'Sylhet, Bangladesh',
                  interests: ['Books', 'Art', 'Food'],
                  isOnline: true,
                ),
              ),
          ],
        );
      },
    );
  }
}

class _ButtonExamples extends StatelessWidget {
  const _ButtonExamples();

  @override
  Widget build(BuildContext context) {
    return const Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppButton(
          label: 'Start matching',
          icon: Icons.auto_awesome_outlined,
          onPressed: _noop,
          size: AppButtonSize.large,
        ),
        SizedBox(height: AppSpacing.sm),
        AppButton(
          label: 'View profile',
          icon: Icons.person_outline_rounded,
          variant: AppButtonVariant.secondary,
          onPressed: _noop,
        ),
        SizedBox(height: AppSpacing.sm),
        AppButton(
          label: 'Cancel',
          variant: AppButtonVariant.ghost,
          onPressed: null,
          fullWidth: false,
          size: AppButtonSize.compact,
        ),
      ],
    );
  }
}

class _AvatarExamples extends StatelessWidget {
  const _AvatarExamples();

  @override
  Widget build(BuildContext context) {
    return const Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: AppSpacing.sm,
      runSpacing: AppSpacing.sm,
      children: [
        AppAvatar(name: 'Nabila', radius: 28, isOnline: true),
        AppAvatar(name: 'Rafi Hasan', radius: 22),
        AppAvatar(radius: 18),
        SizedBox(width: AppSpacing.xs),
        AppIconButton(
          icon: Icons.favorite_border_rounded,
          tooltip: 'Like profile',
          onPressed: _noop,
          variant: AppIconButtonVariant.tonal,
        ),
        AppIconButton(
          icon: Icons.chat_bubble_outline_rounded,
          tooltip: 'Send a message',
          onPressed: _noop,
          variant: AppIconButtonVariant.primary,
        ),
      ],
    );
  }
}

class _ComponentPanel extends StatelessWidget {
  const _ComponentPanel({required this.title, required this.child});

  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return AppSurface(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AppSectionHeader(title: title),
          const SizedBox(height: AppSpacing.md),
          child,
        ],
      ),
    );
  }
}

void _noop() {}
