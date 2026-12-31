import { Logger } from '@nestjs/common';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../infrastructure/firebase/firebase.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { VoiceCallsService } from './voice-calls.service';

interface VoiceSocket {
  handshake: { auth?: Record<string, unknown> };
  data: Record<string, unknown>;
  emit(event: string, payload: unknown): void;
  disconnect(close?: boolean): void;
  join(room: string): Promise<void>;
}
interface VoiceServer {
  to(room: string): { emit(event: string, payload: unknown): void };
  in(room: string): { disconnectSockets(close?: boolean): void };
}

@WebSocketGateway({ namespace: '/voice', cors: { origin: true, credentials: true } })
export class VoiceCallsGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: VoiceServer;
  private readonly logger = new Logger(VoiceCallsGateway.name);

  constructor(
    private readonly firebase: FirebaseService,
    private readonly auth: AuthService,
    private readonly redis: RedisService,
    private readonly calls: VoiceCallsService,
  ) {}

  async afterInit() {
    this.redis.subscriber.on('message', (channel, data) => {
      if (channel === 'account:events') {
        try {
          const event = JSON.parse(data) as { userIds: string[]; event: string; payload: unknown };
          for (const userId of event.userIds) {
            this.server.to(userId).emit(event.event, event.payload);
            this.server.in(userId).disconnectSockets(true);
          }
        } catch {
          this.logger.warn('Dropped malformed account event.');
        }
        return;
      }
      if (channel !== 'voice-call:events') return;
      try {
        const event = JSON.parse(data) as { userIds: string[]; event: string; payload: unknown };
        for (const userId of event.userIds) this.server.to(userId).emit(event.event, event.payload);
      } catch {
        this.logger.warn('Dropped malformed voice-call event.');
      }
    });
    await this.redis.subscriber.subscribe('voice-call:events', 'account:events');
  }

  async handleConnection(client: VoiceSocket) {
    try {
      const rawToken = client.handshake.auth?.token;
      const token = typeof rawToken === 'string' ? rawToken.replace(/^Bearer\s+/i, '') : '';
      if (!token) throw new Error('Missing Firebase token.');
      const decoded = await this.firebase.verifyIdToken(token);
      const account = await this.auth.ensureAccount(decoded.uid, decoded.email ?? null);
      if (
        account.accountStatus !== 'ACTIVE' ||
        !account.adultEligible ||
        !account.onboardingComplete
      )
        throw new Error('Ineligible account.');
      client.data.userId = account.id;
      await client.join(account.id);
      const pendingCalls = await this.calls.pendingFor(account.id);
      client.emit('session:ready', { pendingCalls });
    } catch {
      client.emit('auth:error', { message: 'Authentication failed.' });
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: VoiceSocket) {}
}
