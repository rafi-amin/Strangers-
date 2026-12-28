import { ExecutionContext, Injectable, UnauthorizedException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FirebaseService } from '../../infrastructure/firebase/firebase.service';
import { AuthService } from '../auth.service';

export const IS_PUBLIC_KEY = 'is_public';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@Injectable()
export class FirebaseAuthGuard {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.get<boolean>(IS_PUBLIC_KEY, context.getHandler());

    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      if (isPublic) {
        return true;
      }
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    if (isPublic) {
      return true;
    }

    const idToken = authHeader.slice(7);

    let decodedToken;
    try {
      decodedToken = await this.firebase.verifyIdToken(idToken);
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired Firebase ID token');
    }

    const account = await this.auth.ensureAccount(decodedToken.uid, decodedToken.email ?? null);
    request.user = {
      id: account.id,
      email: decodedToken.email,
      firebaseUid: decodedToken.uid,
      role: account.role,
      adultEligible: account.adultEligible,
      authTime: decodedToken.auth_time,
    };

    return true;
  }
}
