import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strangers_plus/features/auth/adult_eligibility.dart';
import 'package:strangers_plus/features/auth/auth_providers.dart';
import 'package:strangers_plus/features/auth/auth_screens.dart';

import 'fakes/fake_auth_repository.dart';

void main() {
  testWidgets('welcome screen offers phone and Google sign in', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(FakeAuthRepository()),
        ],
        child: const MaterialApp(home: WelcomeScreen()),
      ),
    );

    expect(find.text('Continue with phone'), findsOneWidget);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('Continue with Apple'), findsNothing);
  });

  test('adult eligibility uses the exact 18th birthday boundary', () {
    final today = DateTime(2026, 12, 29);
    expect(isAdult(DateTime(2008, 12, 29), today: today), isTrue);
    expect(isAdult(DateTime(2008, 12, 30), today: today), isFalse);
  });
}
