import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design_system/design_system.dart';
import 'admin_repository.dart';

class AdminSnapshot {
  const AdminSnapshot({
    required this.overview,
    required this.users,
    required this.reports,
    required this.appeals,
    required this.analytics,
    required this.settings,
    required this.audit,
  });
  final Map<String, dynamic> overview, users, reports, appeals, analytics;
  final List<dynamic> settings;
  final Map<String, dynamic> audit;
}

final adminControllerProvider =
    AsyncNotifierProvider<AdminController, AdminSnapshot>(AdminController.new);

class AdminController extends AsyncNotifier<AdminSnapshot> {
  AdminRepository get repository => ref.read(adminRepositoryProvider);
  String _search = '';

  @override
  Future<AdminSnapshot> build() => refreshData();

  Future<AdminSnapshot> refreshData() async {
    final values = await Future.wait([
      repository.overview(),
      repository.users(search: _search),
      repository.reports(),
      repository.appeals(),
      repository.analytics(),
      repository.settings().catchError((_) => <dynamic>[]),
      repository.audit().catchError(
        (_) => <String, dynamic>{'items': <dynamic>[]},
      ),
    ]);
    return AdminSnapshot(
      overview: values[0] as Map<String, dynamic>,
      users: values[1] as Map<String, dynamic>,
      reports: values[2] as Map<String, dynamic>,
      appeals: values[3] as Map<String, dynamic>,
      analytics: values[4] as Map<String, dynamic>,
      settings: values[5] as List<dynamic>,
      audit: values[6] as Map<String, dynamic>,
    );
  }

  Future<void> refresh() async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(refreshData);
  }

  Future<void> searchUsers(String value) async {
    _search = value;
    await refresh();
  }

  Future<void> action(Future<void> Function() work) async {
    state = const AsyncLoading();
    state = await AsyncValue.guard(() async {
      await work();
      return refreshData();
    });
  }
}

class AdminDashboardScreen extends ConsumerStatefulWidget {
  const AdminDashboardScreen({super.key});
  @override
  ConsumerState<AdminDashboardScreen> createState() =>
      _AdminDashboardScreenState();
}

class _AdminDashboardScreenState extends ConsumerState<AdminDashboardScreen> {
  int selected = 0;
  final search = TextEditingController();
  static const sections = [
    'Overview',
    'Users',
    'Reports',
    'Moderation',
    'Analytics',
    'Admin settings',
  ];
  static const icons = [
    Icons.space_dashboard_outlined,
    Icons.people_outline,
    Icons.flag_outlined,
    Icons.gavel_outlined,
    Icons.insights_outlined,
    Icons.tune_outlined,
  ];

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final async = ref.watch(adminControllerProvider);
    final wide = MediaQuery.sizeOf(context).width >= 920;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Strangers+  /  Admin'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: () =>
                ref.read(adminControllerProvider.notifier).refresh(),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.shield_outlined, size: 42),
              const SizedBox(height: 12),
              Text('$e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: () =>
                    ref.read(adminControllerProvider.notifier).refresh(),
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (data) => Row(
          children: [
            if (wide)
              NavigationRail(
                extended: MediaQuery.sizeOf(context).width > 1180,
                selectedIndex: selected,
                onDestinationSelected: (i) => setState(() => selected = i),
                destinations: [
                  for (var i = 0; i < sections.length; i++)
                    NavigationRailDestination(
                      icon: Icon(icons[i]),
                      label: Text(sections[i]),
                    ),
                ],
              ),
            if (wide) const VerticalDivider(width: 1),
            Expanded(child: _content(data)),
          ],
        ),
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: selected,
              onDestinationSelected: (i) => setState(() => selected = i),
              destinations: [
                for (var i = 0; i < sections.length; i++)
                  NavigationDestination(
                    icon: Icon(icons[i]),
                    label: sections[i],
                  ),
              ],
            ),
    );
  }

  Widget _content(AdminSnapshot data) {
    final palette = AppPalette.of(context);
    final body = switch (selected) {
      0 => _overview(data),
      1 => _users(data),
      2 => _reports(data),
      3 => _appeals(data),
      4 => _analytics(data),
      _ => _settings(data),
    };
    return ColoredBox(
      color: palette.canvas,
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Text(
            sections[selected],
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          const SizedBox(height: AppSpacing.md),
          body,
        ],
      ),
    );
  }

  Widget _overview(AdminSnapshot d) => Wrap(
    spacing: AppSpacing.md,
    runSpacing: AppSpacing.md,
    children: [
      for (final e in {
        'Open reports': d.overview['openReports'],
        'Pending appeals': d.overview['pendingAppeals'],
        'Active users': d.overview['activeUsers'],
        'Suspended': d.overview['suspendedUsers'],
        'Banned': d.overview['bannedUsers'],
      }.entries)
        SizedBox(width: 220, child: _metric(e.key, '${e.value ?? 0}')),
    ],
  );

  Widget _metric(String title, String value) => AppSurface(
    padding: const EdgeInsets.all(AppSpacing.md),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Theme.of(context).textTheme.bodyMedium),
        const SizedBox(height: 8),
        Text(value, style: Theme.of(context).textTheme.headlineMedium),
      ],
    ),
  );

  Widget _users(AdminSnapshot d) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      TextField(
        controller: search,
        decoration: InputDecoration(
          prefixIcon: const Icon(Icons.search),
          hintText: 'Search by member ID or display name',
          suffixIcon: IconButton(
            onPressed: () => ref
                .read(adminControllerProvider.notifier)
                .searchUsers(search.text),
            icon: const Icon(Icons.search),
          ),
        ),
        onSubmitted: (value) =>
            ref.read(adminControllerProvider.notifier).searchUsers(value),
      ),
      const SizedBox(height: 12),
      ..._items(
        d.users,
      ).map((u) => _userTile(u, canBan: d.settings.isNotEmpty)),
    ],
  );

  Widget _userTile(Map<String, dynamic> u, {required bool canBan}) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: AppSurface(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        runSpacing: 10,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(u['displayName'] ?? 'Member'),
              Text(
                '${u['id']}  ·  ${u['accountStatus']}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ],
          ),
          Wrap(
            spacing: 8,
            children: [
              if (u['accountStatus'] == 'ACTIVE')
                OutlinedButton(
                  onPressed: () => _reasonAction(u, 'suspend'),
                  child: const Text('Suspend'),
                ),
              if (u['accountStatus'] != 'ACTIVE')
                OutlinedButton(
                  onPressed: () => _reasonAction(u, 'restore'),
                  child: const Text('Restore'),
                ),
              if (canBan && u['accountStatus'] != 'BANNED')
                TextButton(
                  onPressed: () => _reasonAction(u, 'ban'),
                  child: const Text('Ban'),
                ),
            ],
          ),
        ],
      ),
    ),
  );

  Widget _reports(AdminSnapshot d) => Column(
    children: _items(d.reports)
        .map(
          (r) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: AppSurface(
              child: ListTile(
                title: Text('${r['reason']} · ${r['status']}'),
                subtitle: Text('Report ${r['id']}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => _reportDetail(r),
              ),
            ),
          ),
        )
        .toList(),
  );

  Future<void> _reportDetail(Map<String, dynamic> r) async {
    late final Map<String, dynamic> detail;
    try {
      detail = await ref
          .read(adminRepositoryProvider)
          .report(r['id'] as String);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not load report: $error')),
        );
      }
      return;
    }
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${detail['reason']} report'),
        content: SizedBox(
          width: 460,
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(detail['description'] as String? ?? ''),
                const SizedBox(height: 12),
                Text(
                  'Reported member: ${(detail['reportedUser'] as Map?)?['displayName'] ?? 'Deleted account'}',
                ),
                if (detail['evidence'] != null)
                  Text(
                    'Evidence: ${(detail['evidence'] as Map)['type']} · ${(detail['evidence'] as Map)['excerpt'] ?? ''}',
                  ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () async {
              Navigator.pop(ctx);
              await ref
                  .read(adminControllerProvider.notifier)
                  .action(
                    () => ref
                        .read(adminRepositoryProvider)
                        .reviewReport(r['id'] as String, 'UNDER_REVIEW'),
                  );
            },
            child: const Text('Assign to me'),
          ),
          TextButton(
            onPressed: () => _closeReport(ctx, r['id'] as String, 'DISMISSED'),
            child: const Text('Dismiss'),
          ),
          FilledButton(
            onPressed: () => _closeReport(ctx, r['id'] as String, 'RESOLVED'),
            child: const Text('Resolve'),
          ),
        ],
      ),
    );
  }

  Future<void> _closeReport(BuildContext ctx, String id, String status) async {
    final note = TextEditingController();
    final ok = await showDialog<bool>(
      context: ctx,
      builder: (c) => AlertDialog(
        title: Text(
          status == 'RESOLVED' ? 'Resolution note' : 'Dismissal note',
        ),
        content: TextField(
          controller: note,
          maxLength: 1000,
          minLines: 2,
          maxLines: 4,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (ok == true && note.text.trim().isNotEmpty) {
      if (ctx.mounted) Navigator.pop(ctx);
      await ref
          .read(adminControllerProvider.notifier)
          .action(
            () => ref
                .read(adminRepositoryProvider)
                .reviewReport(id, status, resolution: note.text),
          );
    }
    note.dispose();
  }

  Widget _appeals(AdminSnapshot d) => Column(
    children: _items(d.appeals)
        .map(
          (a) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: AppSurface(
              child: ListTile(
                title: Text(
                  '${(a['user'] as Map?)?['displayName'] ?? 'Deleted account'} · ${a['status']}',
                ),
                subtitle: Text(a['reason'] as String? ?? ''),
                trailing: Wrap(
                  children: [
                    IconButton(
                      tooltip: 'Accept appeal',
                      onPressed: () => _decide(a, 'ACCEPTED'),
                      icon: const Icon(Icons.check),
                    ),
                    IconButton(
                      tooltip: 'Reject appeal',
                      onPressed: () => _decide(a, 'REJECTED'),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
            ),
          ),
        )
        .toList(),
  );

  Future<void> _decide(Map<String, dynamic> appeal, String status) async {
    final response = await _textDialog('Moderator response');
    if (response != null && response.trim().isNotEmpty) {
      await ref
          .read(adminControllerProvider.notifier)
          .action(
            () => ref
                .read(adminRepositoryProvider)
                .decideAppeal(appeal['id'] as String, status, response),
          );
    }
  }

  Future<void> _reasonAction(Map<String, dynamic> user, String action) async {
    final reason = await _textDialog(
      '${action[0].toUpperCase()}${action.substring(1)} reason',
    );
    if (reason != null && reason.trim().isNotEmpty) {
      await ref
          .read(adminControllerProvider.notifier)
          .action(
            () => ref
                .read(adminRepositoryProvider)
                .userAction(user['id'] as String, action, reason),
          );
    }
  }

  Future<String?> _textDialog(String title) async {
    final c = TextEditingController();
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: c,
          minLines: 2,
          maxLines: 4,
          maxLength: 1000,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, c.text),
            child: const Text('Submit'),
          ),
        ],
      ),
    );
    c.dispose();
    return value;
  }

  Widget _analytics(AdminSnapshot d) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        'Last ${d.analytics['windowDays'] ?? 30} days · ${d.analytics['total'] ?? 0} reports',
      ),
      const SizedBox(height: 12),
      _metric(
        'Reports by reason',
        (d.analytics['byReason'] as List? ?? [])
            .map((x) => '${x['reason']}: ${x['count']}')
            .join('   ·   '),
      ),
      const SizedBox(height: 12),
      _metric(
        'Reports by status',
        (d.analytics['byStatus'] as Map? ?? {}).entries
            .map((e) => '${e.key}: ${e.value}')
            .join('   ·   '),
      ),
    ],
  );

  Widget _settings(AdminSnapshot d) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (d.settings.isEmpty)
        const AppSurface(
          child: ListTile(
            title: Text('Settings are restricted to administrators.'),
          ),
        ),
      ...d.settings.map((raw) {
        final setting = Map<String, dynamic>.from(raw as Map);
        final value = setting['value'] as int;
        return Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: AppSurface(
            child: ListTile(
              title: Text(
                setting['label'] as String? ?? setting['key'] as String,
              ),
              subtitle: Text(setting['key'] as String),
              trailing: SizedBox(
                width: 100,
                child: TextFormField(
                  initialValue: '$value',
                  keyboardType: TextInputType.number,
                  onFieldSubmitted: (text) {
                    final next = int.tryParse(text);
                    if (next != null) {
                      ref
                          .read(adminControllerProvider.notifier)
                          .action(
                            () => ref
                                .read(adminRepositoryProvider)
                                .updateSetting(setting['key'] as String, next),
                          );
                    }
                  },
                ),
              ),
            ),
          ),
        );
      }),
      const SizedBox(height: AppSpacing.md),
      const Text('Recent audit activity'),
      const SizedBox(height: AppSpacing.sm),
      ..._items(d.audit).map(
        (item) => Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: AppSurface(
            child: ListTile(
              dense: true,
              title: Text(item['action'] as String? ?? 'Moderation action'),
              subtitle: Text('${item['targetType']} · ${item['targetId']}'),
              trailing: Text(
                item['createdAt']?.toString().substring(0, 10) ?? '',
              ),
            ),
          ),
        ),
      ),
    ],
  );

  List<Map<String, dynamic>> _items(Map<String, dynamic> response) =>
      (response['items'] as List? ?? [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
}
