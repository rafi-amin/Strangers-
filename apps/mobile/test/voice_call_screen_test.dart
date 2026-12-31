import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strangers_plus/features/voice/voice_call_repository.dart';
import 'package:strangers_plus/features/voice/voice_call_screen.dart';

class _FakeVoiceRepository implements VoiceCallRepository {
  final controller = StreamController<VoiceEvent>.broadcast();
  bool denyMicrophone = false;
  bool permanentlyDenied = false;
  int requests = 0;
  int accepted = 0;

  @override
  Stream<VoiceEvent> get events => controller.stream;
  @override
  Future<void> connectEvents() async {}
  @override
  Future<void> requestMicrophonePermission() async {
    if (denyMicrophone) {
      throw MicrophonePermissionException(permanentlyDenied: permanentlyDenied);
    }
  }

  @override
  Future<Map<String, dynamic>> request(String matchId) async {
    requests += 1;
    return {'callId': 'call-1', 'matchId': matchId, 'status': 'RINGING'};
  }

  @override
  Future<Map<String, dynamic>> accept(String callId) async {
    accepted += 1;
    return {'callId': callId, 'status': 'ACCEPTED'};
  }

  @override
  Future<void> reject(String callId) async {}
  @override
  Future<void> connectCall(String callId) async {
    controller.add(const VoiceEvent('room:connected', {}));
  }

  @override
  Future<void> setMuted(bool muted) async {}
  @override
  Future<void> setSpeaker(bool speaker) async {}
  @override
  Future<void> end(String callId) async {}
  @override
  Future<void> report(String callId, String reason, String description) async {}
  @override
  Future<void> block(String callId) async {}
  @override
  Future<bool> openMicrophoneSettings() async => true;
  @override
  Future<void> disconnect() async {}
}

void main() {
  testWidgets('requests a voice call and shows ringing state', (tester) async {
    final repository = _FakeVoiceRepository();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [voiceCallRepositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: VoiceCallScreen(matchId: 'match-1')),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Start voice call'));
    await tester.pumpAndSettle();

    expect(repository.requests, 1);
    expect(find.text('Calling your match…'), findsOneWidget);
    expect(find.byTooltip('Cancel call'), findsOneWidget);
  });

  testWidgets('accepts an incoming call and displays audio controls', (
    tester,
  ) async {
    final repository = _FakeVoiceRepository();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [voiceCallRepositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: VoiceCallScreen(matchId: 'match-1')),
      ),
    );
    await tester.pumpAndSettle();
    repository.controller.add(
      const VoiceEvent('voice:incoming', {
        'callId': 'call-1',
        'matchId': 'match-1',
        'requesterId': 'other-user',
      }),
    );
    await tester.pump();
    await tester.tap(find.byTooltip('Accept call'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 20));

    expect(repository.accepted, 1);
    expect(find.byTooltip('Mute microphone'), findsOneWidget);
    expect(find.byTooltip('End call'), findsOneWidget);
  });

  testWidgets('shows microphone settings recovery when permission is denied', (
    tester,
  ) async {
    final repository = _FakeVoiceRepository()
      ..denyMicrophone = true
      ..permanentlyDenied = true;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [voiceCallRepositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: VoiceCallScreen(matchId: 'match-1')),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Start voice call'));
    await tester.pumpAndSettle();

    expect(repository.requests, 0);
    expect(find.text('Open microphone settings'), findsOneWidget);
  });
}
