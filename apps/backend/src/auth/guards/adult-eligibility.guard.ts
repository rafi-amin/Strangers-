import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

@Injectable()
export class AdultEligibilityGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (request.user?.adultEligible !== true) {
      throw new ForbiddenException('Adult eligibility is required for this feature.');
    }
    return true;
  }
}
