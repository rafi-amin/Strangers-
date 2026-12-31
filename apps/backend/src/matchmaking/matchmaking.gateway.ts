import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../infrastructure/firebase/firebase.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { MatchmakingService } from './matchmaking.service';

interface MatchmakingSocket {
  handshake: { auth?: Record<string, unknown> };
  data: Record<string, unknown>;
  emit(event: string, payload: unknown): void;
  disconnect(close?: boolean): void;
  join(room: string): Promise<void>;
}

interface MatchmakingServer {
  to(room: string): { emit(event: string, payload: unknown): void };
  in(room: string): { disconnectSockets(close?: boolean): void };
}

@WebSocketGateway({ namespace: '/matchmaking', cors: { origin: true, credentials: true } })
export class MatchmakingGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: MatchmakingServer;
  private readonly logger = new Logger(MatchmakingGateway.name);

  constructor(
    private readonly firebase: FirebaseService,
    private readonly auth: AuthService,
    private readonly redis: RedisService,
    private readonly matchmaking: MatchmakingService,
  ) {}

  async afterInit(): Promise<void> {
    this.redis.subscriber.on('message', (channel, message) => {
      if (channel === 'account:events') {
        try {
          const event = JSON.parse(message) as {
            userIds: string[];
            event: string;
            payload: unknown;
          };
          for (const userId of event.userIds) {
            this.server.to(userId).emit(event.event, event.payload);
            this.server.in(userId).disconnectSockets(true);
          }
        } catch {
          this.logger.warn('Dropped malformed account event.');
        }
        return;
      }
      if (channel !== 'random-match:events') return;
      try {
        const event = JSON.parse(message) as {
          userIds: string[];
          event: string;
          payload: unknown;
        };
        for (const userId of event.userIds) {
          this.server.to(userId).emit(event.event, event.payload);
        }
      } catch (error) {
        this.logger.warn('Dropped malformed matchmaking event.');
      }
    });
    await this.redis.subscriber.subscribe('random-match:events', 'account:events');
  }

  async handleConnection(client: MatchmakingSocket): Promise<void> {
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
      ) {
        client.emit('auth:error', { message: 'Complete adult profile setup before matchmaking.' });
        client.disconnect(true);
        return;
      }
      client.data.userId = account.id;
      await client.join(account.id);
      await this.matchmaking.heartbeat(account.id);
      const currentMatch = await this.matchmaking.currentMatch(account.id);
      client.emit('session:ready', { userId: account.id, currentMatch });
    } catch (_) {
      client.emit('auth:error', { message: 'Authentication failed.' });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: MatchmakingSocket): Promise<void> {
    const userId = client.data.userId as string | undefined;
    if (userId) {
      await this.redis.client.set(`random-match:online:${userId}`, '1', 'EX', 15);
    }
  }

  @SubscribeMessage('presence:ping')
  async ping(@ConnectedSocket() client: MatchmakingSocket) {
    await this.matchmaking.heartbeat(this.userId(client));
    return { ok: true };
  }

  @SubscribeMessage('queue:join')
  joinQueue(@ConnectedSocket() client: MatchmakingSocket) {
    return this.matchmaking.joinQueue(this.userId(client));
  }

  @SubscribeMessage('queue:cancel')
  cancelQueue(@ConnectedSocket() client: MatchmakingSocket) {
    return this.matchmaking.cancelQueue(this.userId(client));
  }

  @SubscribeMessage('match:accept')
  accept(@ConnectedSocket() client: MatchmakingSocket, @MessageBody() body: { matchId: string }) {
    return this.matchmaking.acceptInvitation(this.userId(client), body.matchId);
  }

  @SubscribeMessage('match:decline')
  decline(@ConnectedSocket() client: MatchmakingSocket, @MessageBody() body: { matchId: string }) {
    return this.matchmaking.declineInvitation(this.userId(client), body.matchId);
  }

  private userId(client: MatchmakingSocket): string {
    const userId = client.data.userId as string | undefined;
    if (!userId) throw new Error('Socket is not authenticated.');
    return userId;
  }
}
