import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'voice_call_repository.dart';

final voiceCallControllerProvider =
    NotifierProvider.family<VoiceCallController, VoiceCallState, String>(
      VoiceCallController.new,
    );

enum VoiceCallStatus {
  idle,
  requestingPermission,
  ringing,
  incoming,
  connecting,
  connected,
  reconnecting,
  permissionDenied,
  networkFailure,
  failed,
  rejected,
  ended,
}

class VoiceCallState {
  const VoiceCallState({
    this.status = VoiceCallStatus.idle,
    this.callId,
    this.callerId,
    this.muted = false,
    this.speaker = false,
    this.durationSeconds = 0,
    this.permanentlyDenied = false,
    this.error,
  });

  final VoiceCallStatus status;
  final String? callId;
  final String? callerId;
  final bool muted;
  final bool speaker;
  final int durationSeconds;
  final bool permanentlyDenied;
  final String? error;

  VoiceCallState copyWith({
    VoiceCallStatus? status,
    String? callId,
    String? callerId,
    bool? muted,
    bool? speaker,
    int? durationSeconds,
    bool? permanentlyDenied,
    String? error,
    bool clearError = false,
  }) => VoiceCallState(
    status: status ?? this.status,
    callId: callId ?? this.callId,
    callerId: callerId ?? this.callerId,
    muted: muted ?? this.muted,
    speaker: speaker ?? this.speaker,
    durationSeconds: durationSeconds ?? this.durationSeconds,
    permanentlyDenied: permanentlyDenied ?? this.permanentlyDenied,
    error: clearError ? null : error ?? this.error,
  );
}

class VoiceCallController extends Notifier<VoiceCallState> {
  VoiceCallController(this.matchId);
  final String matchId;
  late VoiceCallRepository _repository;
  StreamSubscription<VoiceEvent>? _events;
  Timer? _durationTimer;
  String? _pendingAcceptedCallId;

  @override
  VoiceCallState build() {
    _repository = ref.watch(voiceCallRepositoryProvider);
    _events?.cancel();
    _events = _repository.events.listen(_onEvent);
    ref.onDispose(() {
      _durationTimer?.cancel();
      _events?.cancel();
    });
    Future.microtask(() => _connectEvents());
    return const VoiceCallState();
  }

  Future<void> _connectEvents() async {
    try {
      await _repository.connectEvents();
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> requestCall() async {
    if (state.status == VoiceCallStatus.requestingPermission ||
        state.status == VoiceCallStatus.connecting ||
        state.status == VoiceCallStatus.connected) {
      return;
    }
    state = state.copyWith(
      status: VoiceCallStatus.requestingPermission,
      clearError: true,
    );
    try {
      await _repository.requestMicrophonePermission();
      final call = await _repository.request(matchId);
      final callId = call['callId'] as String;
      final accepted = call['status'] == 'ACCEPTED';
      state = state.copyWith(
        status: accepted ? VoiceCallStatus.connecting : VoiceCallStatus.ringing,
        callId: callId,
        callerId: null,
      );
      if (_pendingAcceptedCallId == state.callId) {
        _pendingAcceptedCallId = null;
        unawaited(_join(callId));
      } else if (accepted) {
        unawaited(_join(callId));
      }
    } on MicrophonePermissionException catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.permissionDenied,
        permanentlyDenied: error.permanentlyDenied,
        error: 'Microphone access is needed for a voice call.',
      );
    } catch (error) {
      state = state.copyWith(status: VoiceCallStatus.failed, error: '$error');
    }
  }

  Future<void> acceptCall() async {
    final callId = state.callId;
    if (callId == null) return;
    state = state.copyWith(
      status: VoiceCallStatus.requestingPermission,
      clearError: true,
    );
    try {
      await _repository.requestMicrophonePermission();
      await _repository.accept(callId);
      await _join(callId);
    } on MicrophonePermissionException catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.permissionDenied,
        permanentlyDenied: error.permanentlyDenied,
        error: 'Microphone access is needed to accept this call.',
      );
    } catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.networkFailure,
        error: '$error',
      );
    }
  }

  Future<void> rejectCall() async {
    final callId = state.callId;
    if (callId == null) return;
    try {
      await _repository.reject(callId);
      state = state.copyWith(status: VoiceCallStatus.rejected);
    } catch (error) {
      state = state.copyWith(status: VoiceCallStatus.failed, error: '$error');
    }
  }

  Future<void> retryMicrophone() async {
    try {
      await _repository.requestMicrophonePermission();
    } on MicrophonePermissionException catch (error) {
      state = state.copyWith(permanentlyDenied: error.permanentlyDenied);
      if (error.permanentlyDenied) await _repository.openMicrophoneSettings();
      return;
    }
    if (state.callerId != null) {
      await acceptCall();
    } else if (state.callId != null) {
      await retryConnection();
    } else {
      await requestCall();
    }
  }

  Future<void> retryConnection() async {
    final callId = state.callId;
    if (callId == null) return;
    if (state.callerId != null) {
      await acceptCall();
      return;
    }
    state = state.copyWith(
      status: VoiceCallStatus.connecting,
      clearError: true,
    );
    try {
      await _repository.connectCall(callId);
    } catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.networkFailure,
        error: '$error',
      );
    }
  }

  Future<void> _join(String callId) async {
    state = state.copyWith(
      status: VoiceCallStatus.connecting,
      clearError: true,
    );
    try {
      await _repository.connectCall(callId);
    } on MicrophonePermissionException catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.permissionDenied,
        permanentlyDenied: error.permanentlyDenied,
        error: 'Microphone access is needed for a voice call.',
      );
    } catch (error) {
      state = state.copyWith(
        status: VoiceCallStatus.networkFailure,
        error: '$error',
      );
    }
  }

  Future<void> toggleMute() async {
    final muted = !state.muted;
    try {
      await _repository.setMuted(muted);
      state = state.copyWith(muted: muted);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> toggleSpeaker() async {
    final speaker = !state.speaker;
    try {
      await _repository.setSpeaker(speaker);
      state = state.copyWith(speaker: speaker);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> endCall() async {
    final callId = state.callId;
    _durationTimer?.cancel();
    if (callId != null) {
      try {
        await _repository.end(callId);
      } catch (error) {
        state = state.copyWith(error: '$error');
      }
    } else {
      await _repository.disconnect();
    }
    state = state.copyWith(status: VoiceCallStatus.ended);
  }

  Future<void> report(String reason, String description) async {
    final callId = state.callId;
    if (callId == null) return;
    try {
      await _repository.report(callId, reason, description);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  Future<void> block() async {
    final callId = state.callId;
    if (callId == null) return;
    try {
      await _repository.block(callId);
      _durationTimer?.cancel();
      state = state.copyWith(status: VoiceCallStatus.ended);
    } catch (error) {
      state = state.copyWith(error: '$error');
    }
  }

  void _onEvent(VoiceEvent event) {
    if (event.name == 'session:ready') {
      final calls = event.data['pendingCalls'] as List? ?? const [];
      final incoming = calls
          .cast<Map>()
          .map(Map<String, dynamic>.from)
          .firstWhere(
            (call) => call['matchId'] == matchId,
            orElse: () => <String, dynamic>{},
          );
      if (incoming.isNotEmpty && state.status == VoiceCallStatus.idle) {
        state = state.copyWith(
          status: VoiceCallStatus.incoming,
          callId: incoming['callId'] as String?,
          callerId: incoming['requesterId'] as String?,
        );
      }
      return;
    }
    if (event.data['matchId'] != null && event.data['matchId'] != matchId) {
      return;
    }
    final eventCallId = event.data['callId'] as String?;
    if (state.callId != null &&
        eventCallId != null &&
        eventCallId != state.callId) {
      return;
    }
    switch (event.name) {
      case 'voice:incoming':
        state = state.copyWith(
          status: VoiceCallStatus.incoming,
          callId: eventCallId,
          callerId: event.data['requesterId'] as String?,
        );
      case 'voice:outgoing':
        state = state.copyWith(
          status: VoiceCallStatus.ringing,
          callId: eventCallId,
        );
      case 'voice:accepted':
        if (eventCallId != null &&
            state.status == VoiceCallStatus.requestingPermission &&
            state.callerId == null) {
          _pendingAcceptedCallId = eventCallId;
        } else if (eventCallId != null &&
            state.status == VoiceCallStatus.ringing) {
          unawaited(_join(eventCallId));
        }
      case 'voice:rejected':
        state = state.copyWith(status: VoiceCallStatus.rejected);
      case 'voice:ended':
      case 'voice:expired':
        _durationTimer?.cancel();
        unawaited(_repository.disconnect());
        state = state.copyWith(status: VoiceCallStatus.ended);
      case 'room:connected':
        state = state.copyWith(
          status: VoiceCallStatus.connected,
          clearError: true,
        );
        _startDuration();
      case 'room:reconnecting':
        state = state.copyWith(status: VoiceCallStatus.reconnecting);
      case 'room:failed':
        state = state.copyWith(
          status: VoiceCallStatus.networkFailure,
          error: 'Could not reconnect. Check your network and try again.',
        );
      case 'connectionError':
        if (state.status == VoiceCallStatus.connected) {
          state = state.copyWith(error: 'Call signaling is reconnecting.');
        }
    }
  }

  void _startDuration() {
    _durationTimer?.cancel();
    _durationTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      state = state.copyWith(durationSeconds: state.durationSeconds + 1);
    });
  }
}
