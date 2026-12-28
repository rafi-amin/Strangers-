import 'dart:convert';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;

import '../../core/config/app_environment.dart';

class AuthRepository {
  AuthRepository(this._auth, this._client);

  final FirebaseAuth _auth;
  final http.Client _client;
  bool _googleInitialized = false;

  Stream<User?> authStateChanges() => _auth.authStateChanges();

  Future<void> sendPhoneCode(
    String phoneNumber, {
    required void Function(String verificationId) onCodeSent,
    required void Function(FirebaseAuthException error) onError,
  }) async {
    await _auth.verifyPhoneNumber(
      phoneNumber: phoneNumber,
      verificationCompleted: (credential) async {
        await _auth.signInWithCredential(credential);
      },
      verificationFailed: onError,
      codeSent: (verificationId, _) => onCodeSent(verificationId),
      codeAutoRetrievalTimeout: onCodeSent,
      timeout: const Duration(seconds: 60),
    );
  }

  Future<void> confirmPhoneCode(String verificationId, String smsCode) async {
    final credential = PhoneAuthProvider.credential(
      verificationId: verificationId,
      smsCode: smsCode,
    );
    await _auth.signInWithCredential(credential);
  }

  Future<void> signInWithGoogle() async {
    if (!_googleInitialized) {
      const serverClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
      await GoogleSignIn.instance.initialize(
        serverClientId: serverClientId.isEmpty ? null : serverClientId,
      );
      _googleInitialized = true;
    }
    final account = await GoogleSignIn.instance.authenticate();
    final idToken = account.authentication.idToken;
    if (idToken == null) throw StateError('Google did not return an ID token.');
    await _auth.signInWithCredential(
      GoogleAuthProvider.credential(idToken: idToken),
    );
  }

  Future<void> signInWithApple() async {
    final provider = AppleAuthProvider();
    if (defaultTargetPlatform == TargetPlatform.android) {
      provider.addScope('email');
      provider.addScope('name');
    }
    await _auth.signInWithProvider(provider);
  }

  Future<Map<String, dynamic>> syncSession() async {
    final user = _auth.currentUser;
    if (user == null) throw StateError('No Firebase user is signed in.');
    final token = await user.getIdToken();
    final response = await _client.get(
      _apiUri('/auth/session'),
      headers: {'Authorization': 'Bearer $token'},
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AuthApiException(response.statusCode, response.body);
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<void> createProfile(Map<String, Object?> profile) async {
    await _authorizedRequest('POST', '/users/profile', profile);
  }

  Future<void> updateOnboarding({
    required String language,
    required String country,
    required List<String> interestIds,
  }) async {
    await _authorizedRequest('PATCH', '/users/onboarding', {
      'language': language,
      'country': country,
      'interestIds': interestIds,
    });
  }

  Future<void> _authorizedRequest(
    String method,
    String path,
    Map<String, Object?> body,
  ) async {
    final token = await _auth.currentUser?.getIdToken();
    if (token == null) throw StateError('Session expired. Sign in again.');
    final request = http.Request(method, _apiUri(path))
      ..headers.addAll({
        'Authorization': 'Bearer $token',
        'Content-Type': 'application/json',
      })
      ..body = jsonEncode(body);
    final streamed = await _client.send(request);
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw AuthApiException(response.statusCode, response.body);
    }
  }

  Future<List<Map<String, dynamic>>> interests() async {
    final response = await _client.get(_apiUri('/interests'));
    if (response.statusCode != 200) {
      throw AuthApiException(response.statusCode, response.body);
    }
    return (jsonDecode(response.body) as List).cast<Map<String, dynamic>>();
  }

  Future<void> signOut() => _auth.signOut();

  Future<void> deleteAccount() async {
    await _authorizedRequest('DELETE', '/auth/account', const {});
    await _auth.signOut();
  }

  Uri _apiUri(String path) {
    final base = Uri.parse(AppEnvironment.apiBaseUrl);
    if (kReleaseMode && base.scheme != 'https') {
      throw StateError('The production API must use HTTPS.');
    }
    return Uri.parse('${AppEnvironment.apiBaseUrl}$path');
  }
}

class AuthApiException implements Exception {
  const AuthApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  @override
  String toString() => 'Request failed ($statusCode): $message';
}
