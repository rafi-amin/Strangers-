import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import admin, { AppOptions, ServiceAccount, auth } from 'firebase-admin';

@Injectable()
export class FirebaseService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseService.name);
  private adminApp: admin.app.App;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const projectId = this.config.get<string>('FIREBASE_PROJECT_ID');
    const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');

    if (!projectId || !clientEmail || !privateKey) {
      this.logger.warn(
        'Firebase credentials not fully configured. Firebase ID token verification will fail until FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY are set.',
      );
      return;
    }

    const serviceAccount: ServiceAccount = {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
    };

    const options: AppOptions = { credential: admin.credential.cert(serviceAccount) };
    this.adminApp = admin.initializeApp(options, 'strangers-plus-auth');

    this.logger.log('Firebase Admin SDK initialized');
  }

  get auth(): auth.Auth {
    if (!this.adminApp) {
      throw new Error(
        'Firebase Admin SDK is not initialized. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.',
      );
    }
    return admin.auth(this.adminApp);
  }

  async verifyIdToken(idToken: string): Promise<auth.DecodedIdToken> {
    if (!this.adminApp) {
      throw new Error('Firebase Admin SDK is not initialized.');
    }
    return this.auth.verifyIdToken(idToken);
  }

  async deleteUser(uid: string): Promise<void> {
    await this.auth.deleteUser(uid);
  }
}
