import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const MODERATION_PERMISSIONS_KEY = 'moderation_permissions';
export type ModerationPermission =
  | 'reports.read'
  | 'reports.review'
  | 'users.read_limited'
  | 'users.suspend'
  | 'users.ban'
  | 'users.restore'
  | 'appeals.read'
  | 'appeals.review'
  | 'analytics.read'
  | 'settings.read'
  | 'settings.write';

const rolePermissions: Record<string, Set<ModerationPermission>> = {
  MODERATOR: new Set([
    'reports.read',
    'reports.review',
    'users.read_limited',
    'users.suspend',
    'users.restore',
    'appeals.read',
    'appeals.review',
    'analytics.read',
  ]),
  ADMIN: new Set([
    'reports.read',
    'reports.review',
    'users.read_limited',
    'users.suspend',
    'users.ban',
    'users.restore',
    'appeals.read',
    'appeals.review',
    'analytics.read',
    'settings.read',
    'settings.write',
  ]),
};

export const RequirePermissions = (...permissions: ModerationPermission[]) =>
  SetMetadata(MODERATION_PERMISSIONS_KEY, permissions);

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<ModerationPermission[]>(
      MODERATION_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;
    const user = context.switchToHttp().getRequest().user as { role?: string } | undefined;
    if (!user?.role) throw new ForbiddenException('An authenticated admin role is required.');
    const granted = rolePermissions[user.role];
    if (!granted || required.some((permission) => !granted.has(permission))) {
      throw new ForbiddenException('Insufficient moderation permissions.');
    }
    return true;
  }
}
