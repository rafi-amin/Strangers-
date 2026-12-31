import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strangers_plus/features/chat/chat_repository.dart';
import 'package:strangers_plus/features/chat/chat_screen.dart';

class _FakeChatRepository implements ChatRepository {
  final controller = StreamController<ChatEvent>.broadcast();
  final sentBodies = <String>[];
  bool hasMessage = true;

  @override
  Stream<ChatEvent> get events => controller.stream;
  @override
  Future<void> connect(String matchId) async {}
  @override
  Future<Map<String, dynamic>> history(
    String matchId, {
    String? beforeId,
  }) async => {
    'messages': hasMessage
        ? [
            {
              'id': 'message-1',
              'clientMessageId': 'client-1',
              'senderId': 'other-user',
              'body': 'Hey, how is your day going?',
              'createdAt': DateTime(2026, 12, 29, 10).toIso8601String(),
              'isMine': false,
            },
          ]
        : <Map<String, Object?>>[],
    'hasMore': false,
  };
  @override
  Future<ChatMessage> send(
    String matchId,
    String clientMessageId,
    String body,
  ) async {
    sentBodies.add(body);
    return ChatMessage(
      id: 'sent-${sentBodies.length}',
      clientMessageId: clientMessageId,
      senderId: 'my-user',
      body: body,
      createdAt: DateTime.now(),
      isMine: true,
    );
  }

  @override
  Future<void> markRead(String matchId, {String? throughId}) async {}
  @override
  Future<void> typing(String matchId, bool value) async {}
  @override
  Future<void> leave(String matchId) async {}
  @override
  Future<void> block(String matchId) async {}
  @override
  Future<void> report(
    String matchId,
    String reason,
    String description, {
    String? messageId,
  }) async {}
  @override
  Future<void> close() => controller.close();
}

void main() {
  testWidgets('shows message history and sends from the dark chat composer', (
    tester,
  ) async {
    final repository = _FakeChatRepository();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [chatRepositoryProvider.overrideWithValue(repository)],
        child: MaterialApp(
          theme: ThemeData.dark(),
          home: const ChatScreen(matchId: 'match-1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Your match'), findsOneWidget);
    expect(find.text('Hey, how is your day going?'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'Nice to meet you!');
    await tester.tap(find.byTooltip('Send message'));
    await tester.pumpAndSettle();

    expect(repository.sentBodies, ['Nice to meet you!']);
  });

  testWidgets('shows a friendly empty state when there is no history', (
    tester,
  ) async {
    final repository = _FakeChatRepository()..hasMessage = false;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [chatRepositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: ChatScreen(matchId: 'match-2')),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Say hello'), findsOneWidget);
    expect(find.text('Write a message…'), findsOneWidget);
  });
}
