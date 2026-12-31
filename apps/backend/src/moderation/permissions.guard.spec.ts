import { ForbiddenException } from '@nestjs/common';
import { PermissionsGuard } from './permissions.guard';

describe('PermissionsGuard', () => {
  function guard(role: string | undefined, required: string[]) {
    const reflector = { getAllAndOverride: jest.fn(() => required) } as any;
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as any;
    return new PermissionsGuard(reflector).canActivate(context);
  }

  it('allows a moderator to review reports and suspend users', () => {
    expect(guard('MODERATOR', ['reports.review', 'users.suspend'])).toBe(true);
  });

  it('denies a moderator access to bans and private settings', () => {
    expect(() => guard('MODERATOR', ['users.ban'])).toThrow(ForbiddenException);
    expect(() => guard('MODERATOR', ['settings.read'])).toThrow(ForbiddenException);
  });

  it('denies regular users even if they request the admin endpoint', () => {
    expect(() => guard('USER', ['reports.read'])).toThrow(ForbiddenException);
    expect(() => guard(undefined, ['reports.read'])).toThrow(ForbiddenException);
  });

  it('allows administrators to manage settings and ban accounts', () => {
    expect(guard('ADMIN', ['settings.write', 'users.ban'])).toBe(true);
  });
});
