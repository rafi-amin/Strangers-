import 'package:firebase_auth/firebase_auth.dart';
import 'package:strangers_plus/features/auth/auth_repository.dart';

class FakeAuthRepository implements AuthRepository {
  bool googleCalled = false;

  @override
  Stream<User?> authStateChanges() => Stream<User?>.value(null);
  @override
  Future<void> confirmPhoneCode(String verificationId, String smsCode) async {}
  @override
  Future<void> createProfile(Map<String, Object?> profile) async {}
  @override
  Future<void> deleteAccount() async {}
  @override
  Future<List<Map<String, dynamic>>> interests() async => const [];
  @override
  Future<void> sendPhoneCode(
    String phoneNumber, {
    required void Function(String) onCodeSent,
    required void Function(FirebaseAuthException) onError,
  }) async => onCodeSent('verification-id');
  @override
  Future<void> signInWithApple() async {}
  @override
  Future<void> signInWithGoogle() async {
    googleCalled = true;
  }

  @override
  Future<void> signOut() async {}
  @override
  Future<Map<String, dynamic>> syncSession() async => const {};
  @override
  Future<void> updateOnboarding({
    required String language,
    required String country,
    required List<String> interestIds,
  }) async {}
}
