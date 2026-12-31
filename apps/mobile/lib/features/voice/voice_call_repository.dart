import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:livekit_client/livekit_client.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../core/config/app_environment.dart';

class VoiceEvent {
  const VoiceEvent(this.name, this.data);
  final String name;
  final Map<String, dynamic> data;
}

class MicrophonePermissionException implements Exception {
  const MicrophonePermissionException({required this.permanentlyDenied});
  final bool permanentlyDenied;
}

abstract interface class VoiceCallRepository {
  Stream<VoiceEvent> get events;
  Future<void> connectEvents();
  Future<void> requestMicrophonePermission();
  Future<Map<String, dynamic>> request(String matchId);
  Future<Map<String, dynamic>> accept(String callId);
  Future<void> reject(String callId);
  Future<void> connectCall(String callId);
  Future<void> setMuted(bool muted);
  Future<void> setSpeaker(bool speaker);
  Future<void> end(String callId);
  Future<void> report(String callId, String reason, String description);
  Future<void> block(String callId);
  Future<bool> openMicrophoneSettings();
  Future<void> disconnect();
}

final voiceCallRepositoryProvider = Provider<VoiceCallRepository>((ref) {
  final repository = LiveKitVoiceCallRepository(
    FirebaseAuth.instance,
    http.Client(),
  );
  ref.onDispose(() => unawaited(repository.dispose()));
  return repository;
});

class LiveKitVoiceCallRepository implements VoiceCallRepository {
  LiveKitVoiceCallRepository(this.auth, this.client);

  final FirebaseAuth auth;
  final http.Client client;
  final StreamController<VoiceEvent> _events = StreamController.broadcast();
  io.Socket? _socket;
  Room? _room;
  EventsListener<RoomEvent>? _roomListener;
  String? _callId;
  bool _intentionalDisconnect = false;
  bool _recovering = false;

  @override
  Stream<VoiceEvent> get events => _events.stream;

  @override
  Future<void> connectEvents() async {
    if (_socket?.connected == true) return;
    _socket?.dispose();
    if (kReleaseMode && Uri.parse(AppEnvironment.socketUrl).scheme != 'https') {
      throw StateError('Voice signaling requires HTTPS in release builds.');
    }
    final socket = io.io(
      '${AppEnvironment.socketUrl}/voice',
      io.OptionBuilder()
          .setTransports(['websocket'])
          .disableAutoConnect()
          .setAuth({'token': await _token()})
          .enableReconnection()
          .build(),
    );
    _socket = socket;
    socket.onConnectError((error) async {
      _events.add(VoiceEvent('connectionError', {'error': '$error'}));
      try {
        socket.auth = {'token': await _token()};
      } catch (_) {}
    });
    for (final name in [
      'session:ready',
      'voice:incoming',
      'voice:outgoing',
      'voice:accepted',
      'voice:rejected',
      'voice:ended',
      'voice:expired',
    ]) {
      socket.on(name, (dynamic value) {
        if (value is Map) {
          _events.add(VoiceEvent(name, Map<String, dynamic>.from(value)));
        }
      });
    }
    socket.connect();
  }

  @override
  Future<Map<String, dynamic>> request(String matchId) =>
      _post('/voice-calls/matches/$matchId/request', const {});

  @override
  Future<Map<String, dynamic>> accept(String callId) =>
      _post('/voice-calls/$callId/accept', const {});

  @override
  Future<void> reject(String callId) async {
    await _post('/voice-calls/$callId/reject', const {});
  }

  @override
  Future<void> connectCall(String callId) async {
    await requestMicrophonePermission();
    if (_room != null) await _disposeRoom();
    _intentionalDisconnect = false;
    _callId = callId;
    final credentials = await _post(
      '/voice-calls/$callId/credentials',
      const {},
    );
    const roomOptions = RoomOptions(adaptiveStream: false, dynacast: false);
    final room = Room(roomOptions: roomOptions);
    _room = room;
    _roomListener?.dispose();
    _roomListener = room.createListener()
      ..on<RoomConnectedEvent>(
        (_) => _events.add(const VoiceEvent('room:connected', {})),
      )
      ..on<RoomReconnectingEvent>(
        (_) => _events.add(const VoiceEvent('room:reconnecting', {})),
      )
      ..on<RoomResumingEvent>(
        (_) => _events.add(const VoiceEvent('room:reconnecting', {})),
      )
      ..on<RoomReconnectedEvent>(
        (_) => _events.add(const VoiceEvent('room:connected', {})),
      )
      ..on<RoomDisconnectedEvent>((_) {
        if (!_intentionalDisconnect) unawaited(_recoverRoom());
      });
    try {
      await room.prepareConnection(
        credentials['url'] as String,
        credentials['token'] as String,
      );
      await room.connect(
        credentials['url'] as String,
        credentials['token'] as String,
      );
      await room.localParticipant?.setMicrophoneEnabled(true);
    } catch (error) {
      await _disposeRoom();
      rethrow;
    }
  }

  Future<void> _recoverRoom() async {
    if (_recovering ||
        _intentionalDisconnect ||
        _callId == null ||
        _room == null) {
      return;
    }
    _recovering = true;
    _events.add(const VoiceEvent('room:reconnecting', {}));
    try {
      for (var attempt = 0; attempt < 3 && !_intentionalDisconnect; attempt++) {
        await Future<void>.delayed(Duration(seconds: attempt + 1));
        try {
          final credentials = await _post(
            '/voice-calls/$_callId/credentials',
            const {},
          );
          await _room!.connect(
            credentials['url'] as String,
            credentials['token'] as String,
          );
          await _room!.localParticipant?.setMicrophoneEnabled(true);
          _events.add(const VoiceEvent('room:connected', {}));
          return;
        } catch (_) {}
      }
      _events.add(const VoiceEvent('room:failed', {'reason': 'network'}));
    } finally {
      _recovering = false;
    }
  }

  Future<void> _ensureMicrophonePermission() async {
    var permission = await Permission.microphone.status;
    if (!permission.isGranted) {
      permission = await Permission.microphone.request();
    }
    if (!permission.isGranted) {
      throw MicrophonePermissionException(
        permanentlyDenied: permission.isPermanentlyDenied,
      );
    }
  }

  @override
  Future<void> requestMicrophonePermission() => _ensureMicrophonePermission();

  @override
  Future<void> setMuted(bool muted) async {
    final participant = _room?.localParticipant;
    if (participant == null) {
      throw StateError('The voice room is not connected.');
    }
    await participant.setMicrophoneEnabled(!muted);
  }

  @override
  Future<void> setSpeaker(bool speaker) =>
      AudioManager.instance.setSpeakerOutputPreferred(speaker, force: true);

  @override
  Future<void> end(String callId) async {
    try {
      await _post('/voice-calls/$callId/end', const {});
    } finally {
      await disconnect();
    }
  }

  @override
  Future<void> report(String callId, String reason, String description) async {
    await _post('/voice-calls/$callId/report', {
      'reason': reason,
      'description': description,
    });
  }

  @override
  Future<void> block(String callId) async {
    await _post('/voice-calls/$callId/block', const {});
    await disconnect();
  }

  @override
  Future<bool> openMicrophoneSettings() => openAppSettings();

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, Object?> body,
  ) async {
    if (kReleaseMode &&
        Uri.parse(AppEnvironment.apiBaseUrl).scheme != 'https') {
      throw StateError('The production API must use HTTPS.');
    }
    final response = await client.post(
      Uri.parse('${AppEnvironment.apiBaseUrl}$path'),
      headers: {
        'Authorization': 'Bearer ${await _token()}',
        'Content-Type': 'application/json',
      },
      body: jsonEncode(body),
    );
    final decoded = response.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = decoded is Map ? decoded['message'] : null;
      throw VoiceCallApiException(response.statusCode, '$message');
    }
    return Map<String, dynamic>.from(decoded as Map);
  }

  Future<String> _token() async {
    final user = auth.currentUser;
    if (user == null) throw StateError('Sign in to use voice calls.');
    return await user.getIdToken() ??
        (throw StateError('Could not refresh your session.'));
  }

  Future<void> _disposeRoom() async {
    _intentionalDisconnect = true;
    await _roomListener?.dispose();
    _roomListener = null;
    await _room?.disconnect();
    _room = null;
    _callId = null;
  }

  @override
  Future<void> disconnect() => _disposeRoom();

  Future<void> dispose() async {
    await _disposeRoom();
    _socket?.dispose();
    _socket = null;
    await _events.close();
    client.close();
  }
}

class VoiceCallApiException implements Exception {
  const VoiceCallApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  @override
  String toString() => 'Voice call request failed ($statusCode): $message';
}
