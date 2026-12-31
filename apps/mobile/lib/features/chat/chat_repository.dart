import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../core/config/app_environment.dart';

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.clientMessageId,
    required this.senderId,
    required this.body,
    required this.createdAt,
    this.isMine = false,
    this.deliveredAt,
    this.readAt,
  });

  final String id;
  final String clientMessageId;
  final String senderId;
  final String body;
  final DateTime createdAt;
  final bool isMine;
  final DateTime? deliveredAt;
  final DateTime? readAt;

  factory ChatMessage.fromJson(Map<String, dynamic> json) => ChatMessage(
    id: json['id'] as String,
    clientMessageId: json['clientMessageId'] as String? ?? json['id'] as String,
    senderId: json['senderId'] as String,
    body: json['body'] as String,
    createdAt: DateTime.parse(json['createdAt'] as String),
    isMine: json['isMine'] as bool? ?? false,
    deliveredAt: json['deliveredAt'] == null
        ? null
        : DateTime.parse(json['deliveredAt'] as String),
    readAt: json['readAt'] == null
        ? null
        : DateTime.parse(json['readAt'] as String),
  );
}

class ChatEvent {
  const ChatEvent(this.name, this.data);
  final String name;
  final Map<String, dynamic> data;
}

abstract interface class ChatRepository {
  Stream<ChatEvent> get events;
  Future<void> connect(String matchId);
  Future<Map<String, dynamic>> history(String matchId, {String? beforeId});
  Future<ChatMessage> send(String matchId, String clientMessageId, String body);
  Future<void> markRead(String matchId, {String? throughId});
  Future<void> typing(String matchId, bool value);
  Future<void> leave(String matchId);
  Future<void> block(String matchId);
  Future<void> report(
    String matchId,
    String reason,
    String description, {
    String? messageId,
  });
  Future<void> close();
}

final chatRepositoryProvider = Provider<ChatRepository>((ref) {
  final repository = FirebaseChatRepository(
    FirebaseAuth.instance,
    http.Client(),
  );
  ref.onDispose(() => unawaited(repository.close()));
  return repository;
});

class FirebaseChatRepository implements ChatRepository {
  FirebaseChatRepository(this.auth, this.client);

  final FirebaseAuth auth;
  final http.Client client;
  final StreamController<ChatEvent> _events = StreamController.broadcast();
  io.Socket? _socket;

  @override
  Stream<ChatEvent> get events => _events.stream;

  @override
  Future<void> connect(String matchId) async {
    _socket?.dispose();
    final token = await _token();
    final socket = io.io(
      '${AppEnvironment.socketUrl}/messaging',
      io.OptionBuilder()
          .setTransports(['websocket'])
          .disableAutoConnect()
          .setAuth({'token': token})
          .enableReconnection()
          .build(),
    );
    _socket = socket;
    socket.onConnect((_) {
      socket.emit('conversation:join', {'matchId': matchId});
      _events.add(const ChatEvent('connection', {'connected': true}));
    });
    socket.onDisconnect(
      (_) => _events.add(const ChatEvent('connection', {'connected': false})),
    );
    socket.onConnectError((error) async {
      _events.add(ChatEvent('connectionError', {'error': '$error'}));
      try {
        socket.auth = {'token': await _token()};
      } catch (_) {
        // Firebase auth state may be signed out; reconnect will fail closed.
      }
    });
    for (final name in [
      'message:new',
      'message:status',
      'message:read',
      'conversation:typing',
      'conversation:left',
    ]) {
      socket.on(name, (dynamic value) {
        if (value is Map) {
          final data = Map<String, dynamic>.from(value);
          if (name == 'message:new' && data['id'] is String) {
            socket.emit('message:delivered', {
              'matchId': matchId,
              'ids': [data['id']],
            });
          }
          _events.add(ChatEvent(name, data));
        }
      });
    }
    socket.connect();
  }

  @override
  Future<Map<String, dynamic>> history(
    String matchId, {
    String? beforeId,
  }) async {
    final uri = _apiUri(
      '/conversations/$matchId/messages',
    ).replace(queryParameters: beforeId == null ? null : {'before': beforeId});
    final response = await client.get(uri, headers: await _headers());
    final data = _decode(response);
    return Map<String, dynamic>.from(data as Map);
  }

  @override
  Future<ChatMessage> send(
    String matchId,
    String clientMessageId,
    String body,
  ) async {
    final response = await client.post(
      _apiUri('/conversations/$matchId/messages'),
      headers: await _headers(json: true),
      body: jsonEncode({'clientMessageId': clientMessageId, 'body': body}),
    );
    final data = _decode(response) as Map<String, dynamic>;
    return ChatMessage.fromJson(
      Map<String, dynamic>.from(data['message'] as Map),
    );
  }

  @override
  Future<void> markRead(String matchId, {String? throughId}) async {
    _socket?.emit('message:read', {
      'matchId': matchId,
      ...?(throughId == null ? null : {'throughId': throughId}),
    });
  }

  @override
  Future<void> typing(String matchId, bool value) async {
    _socket?.emit('conversation:typing', {
      'matchId': matchId,
      'isTyping': value,
    });
  }

  @override
  Future<void> leave(String matchId) =>
      _post('/conversations/$matchId/leave', const {});

  @override
  Future<void> block(String matchId) =>
      _post('/conversations/$matchId/block', const {});

  @override
  Future<void> report(
    String matchId,
    String reason,
    String description, {
    String? messageId,
  }) => _post('/conversations/$matchId/report', {
    'reason': reason,
    'description': description,
    ...?(messageId == null ? null : {'messageId': messageId}),
  });

  Future<void> _post(String path, Map<String, Object?> body) async {
    final response = await client.post(
      _apiUri(path),
      headers: await _headers(json: true),
      body: jsonEncode(body),
    );
    _decode(response);
  }

  Future<String> _token() async {
    final user = auth.currentUser;
    if (user == null) throw StateError('Sign in to open chat.');
    return await user.getIdToken() ??
        (throw StateError('Could not refresh session.'));
  }

  Future<Map<String, String>> _headers({bool json = false}) async => {
    'Authorization': 'Bearer ${await _token()}',
    if (json) 'Content-Type': 'application/json',
  };

  Uri _apiUri(String path) => Uri.parse('${AppEnvironment.apiBaseUrl}$path');

  dynamic _decode(http.Response response) {
    final data = response.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = data is Map ? data['message'] : null;
      throw ChatApiException(response.statusCode, '$message');
    }
    return data;
  }

  @override
  Future<void> close() async {
    _socket?.dispose();
    _socket = null;
    await _events.close();
    client.close();
  }
}

class ChatApiException implements Exception {
  const ChatApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  @override
  String toString() => 'Chat request failed ($statusCode): $message';
}
