import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/design_system/design_system.dart';
import 'adult_eligibility.dart';
import 'auth_providers.dart';

class AuthGate extends ConsumerWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final firebase = ref.watch(firebaseInitializationProvider);
    return firebase.when(
      loading: () => const Scaffold(body: AppLoadingView()),
      error: (error, _) => _RetryState(
        message:
            'Authentication is unavailable. Check app configuration and retry.',
        onRetry: () => ref.invalidate(firebaseInitializationProvider),
      ),
      data: (_) => ref
          .watch(authStateProvider)
          .when(
            loading: () => const Scaffold(body: AppLoadingView()),
            error: (error, _) => _RetryState(
              message: 'We could not restore your session.',
              onRetry: () => ref.invalidate(authStateProvider),
            ),
            data: (user) => user == null
                ? const WelcomeScreen()
                : SessionGate(key: ValueKey(user.uid), user: user),
          ),
    );
  }
}

class SessionGate extends ConsumerWidget {
  const SessionGate({required this.user, super.key});
  final User user;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionBootstrapProvider(user.uid));
    return session.when(
      loading: () => const Scaffold(
        body: AppLoadingView(message: 'Securing your session...'),
      ),
      error: (error, _) => _RetryState(
        message:
            'Could not connect to Strangers+. Check your connection and retry.',
        onRetry: () => ref.invalidate(sessionBootstrapProvider(user.uid)),
      ),
      data: (data) =>
          data['adultEligible'] == true && data['onboardingComplete'] == true
          ? const AuthenticatedHome()
          : const OnboardingScreen(),
    );
  }
}

class WelcomeScreen extends ConsumerStatefulWidget {
  const WelcomeScreen({super.key});

  @override
  ConsumerState<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends ConsumerState<WelcomeScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on FirebaseAuthException catch (error) {
      if (mounted) {
        setState(() => _error = error.message ?? 'Sign-in failed. Try again.');
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'Sign-in failed. Check your connection and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.read(authRepositoryProvider);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                const Icon(Icons.forum_outlined, size: 52),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  'Meet beyond the familiar.',
                  style: Theme.of(context).textTheme.headlineLarge,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  'Find your people through honest conversations and shared interests.',
                  style: Theme.of(context).textTheme.bodyMedium,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.xl),
                if (_error != null) ...[
                  Text(
                    _error!,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: AppPalette.of(context).error),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                ],
                AppButton(
                  label: 'Continue with phone',
                  icon: Icons.phone_outlined,
                  isLoading: _busy,
                  onPressed: _busy
                      ? null
                      : () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => const PhoneSignInScreen(),
                          ),
                        ),
                ),
                const SizedBox(height: AppSpacing.sm),
                AppButton(
                  label: 'Continue with Google',
                  icon: Icons.g_mobiledata_rounded,
                  variant: AppButtonVariant.secondary,
                  isLoading: _busy,
                  onPressed: _busy ? null : () => _run(auth.signInWithGoogle),
                ),
                if (Theme.of(context).platform == TargetPlatform.iOS) ...[
                  const SizedBox(height: AppSpacing.sm),
                  AppButton(
                    label: 'Continue with Apple',
                    icon: Icons.apple,
                    variant: AppButtonVariant.secondary,
                    isLoading: _busy,
                    onPressed: _busy ? null : () => _run(auth.signInWithApple),
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                Text(
                  'By continuing, you confirm you are 18 or older.',
                  style: Theme.of(context).textTheme.bodySmall,
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class PhoneSignInScreen extends ConsumerStatefulWidget {
  const PhoneSignInScreen({super.key});
  @override
  ConsumerState<PhoneSignInScreen> createState() => _PhoneSignInScreenState();
}

class _PhoneSignInScreenState extends ConsumerState<PhoneSignInScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  String? _verificationId;
  String? _error;
  bool _busy = false;

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
      _verificationId = null;
    });
    try {
      await ref
          .read(authRepositoryProvider)
          .sendPhoneCode(
            _phone.text.trim(),
            onCodeSent: (id) {
              if (mounted) setState(() => _verificationId = id);
            },
            onError: (error) {
              if (mounted) {
                setState(
                  () => _error = error.message ?? 'Could not send the code.',
                );
              }
            },
          );
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error is FirebaseAuthException
              ? error.message
              : 'Could not send the code. Try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    final id = _verificationId;
    if (id == null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(authRepositoryProvider)
          .confirmPhoneCode(id, _code.text.trim());
      if (mounted) Navigator.of(context).pop();
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error is FirebaseAuthException
              ? error.message
              : 'That code did not work. Try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Phone sign in')),
    body: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          shrinkWrap: true,
          children: [
            if (_error != null)
              Text(
                _error!,
                style: TextStyle(color: AppPalette.of(context).error),
              ),
            AppTextField(
              label: 'Phone number',
              hint: '+880 1XXXXXXXXX',
              controller: _phone,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.next,
            ),
            if (_verificationId != null) ...[
              const SizedBox(height: AppSpacing.md),
              AppTextField(
                label: 'Verification code',
                controller: _code,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                maxLength: 6,
              ),
              TextButton(
                onPressed: _busy ? null : _send,
                child: const Text('Resend code'),
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            AppButton(
              label: _verificationId == null
                  ? 'Send code'
                  : 'Verify and continue',
              isLoading: _busy,
              onPressed: _busy
                  ? null
                  : _verificationId == null
                  ? _send
                  : _verify,
            ),
          ],
        ),
      ),
    ),
  );
}

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});
  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _name = TextEditingController();
  final _bio = TextEditingController();
  DateTime? _birthdate;
  String _gender = 'PREFER_NOT_TO_SAY';
  String _country = 'BD';
  String _language = 'en';
  final Set<String> _interestIds = {};
  List<Map<String, dynamic>> _interests = const [];
  bool _loading = false;
  bool _profileSaved = false;
  bool _adultConfirmed = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadInterests();
  }

  Future<void> _loadInterests() async {
    try {
      final items = await ref.read(authRepositoryProvider).interests();
      if (mounted) setState(() => _interests = items);
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'Interests could not load. You can retry below.',
        );
      }
    }
  }

  Future<void> _pickBirthdate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 25),
      firstDate: DateTime(now.year - 100),
      lastDate: now,
    );
    if (picked != null) setState(() => _birthdate = picked);
  }

  Future<void> _save() async {
    if (_name.text.trim().length < 2) {
      setState(() => _error = 'Display name must be at least 2 characters.');
      return;
    }
    final birthdate = _birthdate;
    if (birthdate == null) {
      setState(() => _error = 'Choose your date of birth to continue.');
      return;
    }
    if (!isAdult(birthdate)) {
      setState(() => _error = 'Strangers+ is for adults aged 18 and over.');
      return;
    }
    if (!_adultConfirmed) {
      setState(() => _error = 'Confirm that you are 18 or older to continue.');
      return;
    }
    if (_interestIds.isEmpty) {
      setState(() => _error = 'Choose at least one interest.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(authRepositoryProvider);
      if (!_profileSaved) {
        await repo.createProfile({
          'displayName': _name.text.trim(),
          'bio': _bio.text.trim(),
          'birthdate':
              '${birthdate.year.toString().padLeft(4, '0')}-${birthdate.month.toString().padLeft(2, '0')}-${birthdate.day.toString().padLeft(2, '0')}',
          'gender': _gender,
          'country': _country,
          'language': _language,
        });
        _profileSaved = true;
      }
      await repo.updateOnboarding(
        language: _language,
        country: _country,
        interestIds: _interestIds.toList(),
      );
      ref.invalidate(sessionBootstrapProvider);
    } catch (error) {
      if (mounted) {
        setState(
          () => _error =
              'Setup could not be saved. Check your connection and retry.',
        );
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _bio.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Set up your profile'),
      actions: [
        TextButton(
          onPressed: _loading
              ? null
              : () async {
                  await ref.read(authRepositoryProvider).signOut();
                },
          child: const Text('Log out'),
        ),
      ],
    ),
    body: ListView(
      padding: const EdgeInsets.all(AppSpacing.md),
      children: [
        if (_error != null)
          Text(_error!, style: TextStyle(color: AppPalette.of(context).error)),
        AppTextField(
          label: 'Display name',
          controller: _name,
          textCapitalization: TextCapitalization.words,
          maxLength: 50,
        ),
        const SizedBox(height: AppSpacing.md),
        AppTextField(
          label: 'About you',
          controller: _bio,
          maxLines: 3,
          maxLength: 500,
        ),
        const SizedBox(height: AppSpacing.md),
        OutlinedButton.icon(
          onPressed: _pickBirthdate,
          icon: const Icon(Icons.calendar_month_outlined),
          label: Text(
            _birthdate == null
                ? 'Choose date of birth'
                : '${_birthdate!.year}-${_birthdate!.month.toString().padLeft(2, '0')}-${_birthdate!.day.toString().padLeft(2, '0')}',
          ),
        ),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          value: _adultConfirmed,
          onChanged: (value) =>
              setState(() => _adultConfirmed = value ?? false),
          title: const Text(
            'I confirm I am 18 or older and entered my real date of birth.',
          ),
          controlAffinity: ListTileControlAffinity.leading,
        ),
        const SizedBox(height: AppSpacing.md),
        DropdownButtonFormField<String>(
          initialValue: _gender,
          decoration: const InputDecoration(labelText: 'Gender'),
          items: const [
            DropdownMenuItem(
              value: 'PREFER_NOT_TO_SAY',
              child: Text('Prefer not to say'),
            ),
            DropdownMenuItem(value: 'FEMALE', child: Text('Female')),
            DropdownMenuItem(value: 'MALE', child: Text('Male')),
            DropdownMenuItem(value: 'NON_BINARY', child: Text('Non-binary')),
            DropdownMenuItem(value: 'OTHER', child: Text('Other')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _gender = value);
          },
        ),
        const SizedBox(height: AppSpacing.md),
        DropdownButtonFormField<String>(
          initialValue: _country,
          decoration: const InputDecoration(labelText: 'Country'),
          items: const [
            DropdownMenuItem(value: 'BD', child: Text('Bangladesh')),
            DropdownMenuItem(value: 'IN', child: Text('India')),
            DropdownMenuItem(value: 'US', child: Text('United States')),
            DropdownMenuItem(value: 'GB', child: Text('United Kingdom')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _country = value);
          },
        ),
        const SizedBox(height: AppSpacing.md),
        DropdownButtonFormField<String>(
          initialValue: _language,
          decoration: const InputDecoration(labelText: 'Language'),
          items: const [
            DropdownMenuItem(value: 'en', child: Text('English')),
            DropdownMenuItem(value: 'bn', child: Text('বাংলা')),
          ],
          onChanged: (value) {
            if (value != null) setState(() => _language = value);
          },
        ),
        const SizedBox(height: AppSpacing.lg),
        Text(
          'Choose interests',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        if (_interests.isEmpty)
          TextButton(
            onPressed: _loadInterests,
            child: const Text('Retry loading interests'),
          ),
        Wrap(
          spacing: AppSpacing.xs,
          children: _interests.map((item) {
            final id = item['id'] as String;
            final selected = _interestIds.contains(id);
            return FilterChip(
              label: Text(item['name'] as String),
              selected: selected,
              onSelected: (value) => _toggleInterest(id, value),
            );
          }).toList(),
        ),
        const SizedBox(height: AppSpacing.lg),
        AppButton(
          label: 'Finish setup',
          isLoading: _loading,
          onPressed: _loading ? null : _save,
        ),
      ],
    ),
  );

  void _toggleInterest(String id, bool selected) {
    if (selected && _interestIds.length >= 20) {
      setState(() => _error = 'Choose up to 20 interests.');
      return;
    }
    setState(() {
      if (selected) {
        _interestIds.add(id);
      } else {
        _interestIds.remove(id);
      }
      _error = null;
    });
  }
}

class AuthenticatedHome extends ConsumerWidget {
  const AuthenticatedHome({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(
      title: const Text('Strangers+'),
      actions: [
        TextButton(
          onPressed: () => ref.read(authRepositoryProvider).signOut(),
          child: const Text('Log out'),
        ),
        TextButton(
          onPressed: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (context) => AlertDialog(
                title: const Text('Delete account?'),
                content: const Text(
                  'Your account and profile will be deleted.',
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(context, false),
                    child: const Text('Cancel'),
                  ),
                  TextButton(
                    onPressed: () => Navigator.pop(context, true),
                    child: const Text('Delete'),
                  ),
                ],
              ),
            );
            if (ok == true) {
              try {
                await ref.read(authRepositoryProvider).deleteAccount();
              } catch (_) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text(
                        'Account deletion failed. Reauthenticate and retry.',
                      ),
                    ),
                  );
                }
              }
            }
          },
          child: const Text('Delete account'),
        ),
      ],
    ),
    body: const Center(
      child: Text('Your profile is ready. Discover is coming soon.'),
    ),
  );
}

class _RetryState extends StatelessWidget {
  const _RetryState({required this.message, required this.onRetry});
  final String message;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Scaffold(
    body: AppErrorState(
      title: 'Something went wrong',
      message: message,
      onAction: onRetry,
    ),
  );
}
