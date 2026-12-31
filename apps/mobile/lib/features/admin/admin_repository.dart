import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../../core/config/app_environment.dart';

abstract interface class AdminRepository {
  Future<Map<String, dynamic>> overview();
  Future<Map<String, dynamic>> users({String search = ''});
  Future<Map<String, dynamic>> reports();
  Future<Map<String, dynamic>> report(String id);
  Future<Map<String, dynamic>> appeals();
  Future<Map<String, dynamic>> analytics();
  Future<List<dynamic>> settings();
  Future<Map<String, dynamic>> audit();
  Future<void> reviewReport(String id, String status, {String? resolution});
  Future<void> userAction(String id, String action, String reason);
  Future<void> decideAppeal(String id, String status, String response);
  Future<void> updateSetting(String key, int value);
}

final adminRepositoryProvider = Provider<AdminRepository>(
  (ref) => FirebaseAdminRepository(FirebaseAuth.instance, http.Client()),
);

class FirebaseAdminRepository implements AdminRepository {
  FirebaseAdminRepository(this.auth, this.client);
  final FirebaseAuth auth;
  final http.Client client;

  Future<dynamic> _request(
    String path, {
    String method = 'GET',
    Object? body,
  }) async {
    final token = await auth.currentUser?.getIdToken();
    if (token == null) throw StateError('Sign in to access moderation tools.');
    final uri = Uri.parse('${AppEnvironment.apiBaseUrl}/moderation$path');
    final headers = {
      'Authorization': 'Bearer $token',
      'Content-Type': 'application/json',
    };
    final request = http.Request(method, uri)..headers.addAll(headers);
    if (body != null) request.body = jsonEncode(body);
    final streamed = await client.send(request);
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        response.statusCode == 403
            ? 'Your account does not have permission for this action.'
            : 'Moderation request failed (${response.statusCode}).',
      );
    }
    return response.body.isEmpty ? null : jsonDecode(response.body);
  }

  @override
  Future<Map<String, dynamic>> overview() async =>
      Map<String, dynamic>.from(await _request('/overview') as Map);
  @override
  Future<Map<String, dynamic>> users({String search = ''}) async =>
      Map<String, dynamic>.from(
        await _request('/users?search=${Uri.encodeQueryComponent(search)}')
            as Map,
      );
  @override
  Future<Map<String, dynamic>> reports() async =>
      Map<String, dynamic>.from(await _request('/reports') as Map);
  @override
  Future<Map<String, dynamic>> report(String id) async =>
      Map<String, dynamic>.from(await _request('/reports/$id') as Map);
  @override
  Future<Map<String, dynamic>> appeals() async =>
      Map<String, dynamic>.from(await _request('/appeals') as Map);
  @override
  Future<Map<String, dynamic>> analytics() async =>
      Map<String, dynamic>.from(await _request('/analytics') as Map);
  @override
  Future<List<dynamic>> settings() async =>
      List<dynamic>.from(await _request('/settings') as List);
  @override
  Future<Map<String, dynamic>> audit() async =>
      Map<String, dynamic>.from(await _request('/audit') as Map);
  @override
  Future<void> reviewReport(
    String id,
    String status, {
    String? resolution,
  }) async {
    await _request(
      '/reports/$id',
      method: 'PATCH',
      body: {
        'status': status,
        if (resolution != null) 'resolution': resolution,
      },
    );
  }

  @override
  Future<void> userAction(String id, String action, String reason) async {
    await _request(
      '/users/$id/$action',
      method: 'POST',
      body: {'reason': reason},
    );
  }

  @override
  Future<void> decideAppeal(String id, String status, String response) async {
    await _request(
      '/appeals/$id',
      method: 'PATCH',
      body: {'status': status, 'response': response},
    );
  }

  @override
  Future<void> updateSetting(String key, int value) async {
    await _request(
      '/settings/${Uri.encodeComponent(key)}',
      method: 'PATCH',
      body: {'value': value},
    );
  }
}
