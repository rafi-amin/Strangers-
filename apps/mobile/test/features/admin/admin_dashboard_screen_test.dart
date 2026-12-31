import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:strangers_plus/features/admin/admin_dashboard_screen.dart';
import 'package:strangers_plus/features/admin/admin_repository.dart';
import 'package:strangers_plus/core/design_system/app_theme.dart';
import 'package:material_ui/material_ui.dart';

class _AdminRepository implements AdminRepository {
  @override
  Future<Map<String, dynamic>> overview() async => {
    'openReports': 4,
    'pendingAppeals': 2,
    'activeUsers': 20,
    'suspendedUsers': 1,
    'bannedUsers': 3,
  };
  @override
  Future<Map<String, dynamic>> users({String search = ''}) async => {
    'items': [],
  };
  @override
  Future<Map<String, dynamic>> reports() async => {'items': []};
  @override
  Future<Map<String, dynamic>> report(String id) async => {};
  @override
  Future<Map<String, dynamic>> appeals() async => {'items': []};
  @override
  Future<Map<String, dynamic>> analytics() async => {
    'windowDays': 30,
    'total': 0,
    'byReason': [],
    'byStatus': {},
  };
  @override
  Future<List<dynamic>> settings() async => [];
  @override
  Future<Map<String, dynamic>> audit() async => {'items': []};
  @override
  Future<void> reviewReport(
    String id,
    String status, {
    String? resolution,
  }) async {}
  @override
  Future<void> userAction(String id, String action, String reason) async {}
  @override
  Future<void> decideAppeal(String id, String status, String response) async {}
  @override
  Future<void> updateSetting(String key, int value) async {}
}

void main() {
  testWidgets('renders overview and moderation counts', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          adminRepositoryProvider.overrideWithValue(_AdminRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.dark,
          home: const AdminDashboardScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Overview'), findsOneWidget);
    expect(find.text('Open reports'), findsOneWidget);
    expect(find.text('4'), findsOneWidget);
  });

  testWidgets('switches to report management section', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          adminRepositoryProvider.overrideWithValue(_AdminRepository()),
        ],
        child: MaterialApp(
          theme: AppTheme.dark,
          home: const AdminDashboardScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Reports').first);
    await tester.pumpAndSettle();
    expect(find.text('Reports').last, findsOneWidget);
  });
}
