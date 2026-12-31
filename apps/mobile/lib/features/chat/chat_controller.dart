import 'dart:async';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'chat_repository.dart';

final chatControllerProvider =
    NotifierProvider.family<ChatController, ChatState, String>(
      ChatController.new,
    );

class ChatState {
  const ChatState({
    this.messages = const [],
    this.loading = true,
    this.loadingOlder = false,
    this.sending = false,
    this.hasMore = false,
    this.connected = false,
    this.typing = false,
    this.left = false,
    this.error,
  });

  final List<ChatMessage> messages;
  final bool loading;
  final bool loadingOlder;
  final bool sending;
  final bool hasMore;
  final bool connected;
  final bool typing;
  final bool left;
  final String? error;

  ChatState copyWith({
    List<ChatMessage>? messages,
    bool? loading,
    bool? loadingOlder,
    bool? sending,
    bool? hasMore,
    bool? connected,
    bool? typing,
    bool? left,
    String? error,
    bool clearError = false,
  }) => ChatState(
    messages: messages ?? this.messages,
    loading: loading ?? this.loading,
    loadingOlder: loadingOlder ?? this.loadingOlder,
    sending: sending ?? this.sending,
    hasMore: hasMore ?? this.hasMore,
    connected: connected ?? this.connected,
    typing: typing ?? this.typing,
    left: left ?? this.left,
    error: clearError ? null : error ?? this.error,
  );
}

class ChatController extends Notifier<ChatState> {
  ChatController(this.matchId);

  final String matchId;
  late ChatRepository _repository;
  StreamSubscription<ChatEvent>? _events;
  String? _failedClientMessageId;
  String? _failedBody;

  bool get hasFailedMessage => _failedClientMessageId != null;

  @override
  ChatState build() {
    _repository = ref.watch(chatRepositoryProvider);
    _events?.cancel();
    _events = _repository.events.listen(_handleEvent);
    ref.onDispose(() => _events?.cancel());
    Future.microtask(() => _loadInitial(matchId));
    return const ChatState();
  }

  Future<void> _loadInitial(String matchId) async {
    try {
      await _repository.connect(matchId);
      final page = await _repository.history(matchId);
      state = state.copyWith(
        messages: _parseMessages(page['messages']),
        hasMore: page['hasMore'] as bool? ?? false,
        loading: false,
        clearError: true,
      );
      if (state.messages.isNotEmpty) {
        await _repository.markRead(matchId, throughId: state.messages.last.id);
      }
    } catch (error) {
      state = state.copyWith(loading: false, error: '$error');
    }
  }

  Future<void> retry() async {
    state = state.copyWith(loading: true, clearError: true);
    await _loadInitial(matchId);
  }

  Future<void> loadOlder() async {
    if (state.loadingOlder || !state.hasMore || state.messages.isEmpty) return;
    state = state.copyWith(loadingOlder: true);
    try {
      final page = await _repository.history(
        matchId,
        beforeId: state.messages.first.id,
      );
      final older = _parseMessages(page['messages']);
      state = state.copyWith(
        messages: [...older, ...state.messages],
        hasMore: page['hasMore'] as bool? ?? false,
        loadingOlder: false,
      );
    } catch (error) {
      state = state.copyWith(loadingOlder: false, error: '$error');
    }
  }

  Future<void> send(String value) async {
    final body = value.trim();
    if (body.isEmpty || body.length > 2000 || state.sending || state.left) {
      return;
    }
    final id = _failedBody == body && _failedClientMessageId != null
        ? _failedClientMessageId!
        : '${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 32)}';
    await _sendWithId(id, body);
  }

  Future<void> retrySend() async {
    final id = _failedClientMessageId;
    final body = _failedBody;
    if (id != null && body != null) await _sendWithId(id, body);
  }

  Future<void> _sendWithId(String id, String body) async {
    state = state.copyWith(sending: true, clearError: true);
    try {
      final message = await _repository.send(matchId, id, body);
      _failedClientMessageId = null;
      _failedBody = null;
      state = state.copyWith(
        messages: _merge(state.messages, message),
        sending: false,
      );
    } catch (error) {
      _failedClientMessageId = id;
      _failedBody = body;
      state = state.copyWith(sending: false, error: '$error');
    }
  }

  Future<void> setTyping(bool value) => _repository.typing(matchId, value);

  Future<void> leave() async {
    try {
      await _repository.leave(matchId);
      state = state.copyWith(left: true);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> block() async {
    try {
      await _repository.block(matchId);
      state = state.copyWith(left: true);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> report(String reason, String description) async {
    try {
      await _repository.report(matchId, reason, description);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  void _handleEvent(ChatEvent event) {
    switch (event.name) {
      case 'connection':
        state = state.copyWith(
          connected: event.data['connected'] as bool? ?? false,
        );
      case 'connectionError':
        state = state.copyWith(error: 'Connection lost. Reconnecting…');
      case 'message:new':
        final message = ChatMessage.fromJson(event.data);
        state = state.copyWith(messages: _merge(state.messages, message));
        unawaited(_repository.markRead(matchId, throughId: message.id));
      case 'message:status':
        final id = event.data['id'];
        state = state.copyWith(
          messages: state.messages.map((message) {
            if (message.id != id) return message;
            return ChatMessage(
              id: message.id,
              clientMessageId: message.clientMessageId,
              senderId: message.senderId,
              body: message.body,
              createdAt: message.createdAt,
              isMine: message.isMine,
              deliveredAt: event.data['deliveredAt'] == null
                  ? message.deliveredAt
                  : DateTime.parse(event.data['deliveredAt'] as String),
              readAt: message.readAt,
            );
          }).toList(),
        );
      case 'message:read':
        final ids = (event.data['messageIds'] as List? ?? const []).toSet();
        final now = DateTime.now();
        state = state.copyWith(
          messages: state.messages.map((message) {
            if (!ids.contains(message.id) || message.readAt != null) {
              return message;
            }
            return ChatMessage(
              id: message.id,
              clientMessageId: message.clientMessageId,
              senderId: message.senderId,
              body: message.body,
              createdAt: message.createdAt,
              isMine: message.isMine,
              deliveredAt: message.deliveredAt,
              readAt: now,
            );
          }).toList(),
        );
      case 'conversation:typing':
        state = state.copyWith(
          typing: event.data['isTyping'] as bool? ?? false,
        );
      case 'conversation:left':
        state = state.copyWith(left: true);
    }
  }

  List<ChatMessage> _parseMessages(dynamic value) =>
      (value as List? ?? const [])
          .map(
            (row) =>
                ChatMessage.fromJson(Map<String, dynamic>.from(row as Map)),
          )
          .toList();

  List<ChatMessage> _merge(List<ChatMessage> current, ChatMessage next) {
    final index = current.indexWhere(
      (message) =>
          message.id == next.id ||
          message.clientMessageId == next.clientMessageId,
    );
    if (index < 0) return [...current, next];
    final result = [...current];
    result[index] = next;
    return result;
  }
}
