import { Logger } from '@nestjs/common';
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
import * as Joi from 'joi';
import { AuthService } from '../auth/auth.service';
import { FirebaseService } from '../infrastructure/firebase/firebase.service';
import { RedisService } from '../infrastructure/redis/redis.service';
import { MessagingService } from './messaging.service';

interface MessagingSocket {
  handshake: { auth?: Record<string, unknown> };
  data: Record<string, unknown>;
  emit(event: string, payload: unknown): void;
  disconnect(close?: boolean): void;
  join(room: string): Promise<void>;
}
interface MessagingServer {
  to(room: string): { emit(event: string, payload: unknown): void };
  in(room: string): { disconnectSockets(close?: boolean): void };
}

const sendSchema = Joi.object({
  matchId: Joi.string().required(),
  clientMessageId: Joi.string().min(1).max(100).required(),
  body: Joi.string().trim().min(1).max(2000).required(),
});
const matchSchema = Joi.object({ matchId: Joi.string().required() });
const deliveredSchema = Joi.object({
  matchId: Joi.string().required(),
  ids: Joi.array().items(Joi.string().uuid()).max(100).required(),
});
const readSchema = Joi.object({
  matchId: Joi.string().required(),
  throughId: Joi.string().uuid().optional(),
});
const typingSchema = Joi.object({
  matchId: Joi.string().required(),
  isTyping: Joi.boolean().required(),
});
const reportSchema = Joi.object({
  matchId: Joi.string().required(),
  reason: Joi.string()
    .valid('SPAM', 'HARASSMENT', 'THREATS', 'SEXUAL_CONTENT', 'SCAM', 'UNDERAGE', 'OTHER')
    .required(),
  description: Joi.string().trim().min(1).max(2000).required(),
  messageId: Joi.string().uuid().optional(),
});

@WebSocketGateway({ namespace: '/messaging', cors: { origin: true, credentials: true } })
export class MessagingGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: MessagingServer;
  private readonly logger = new Logger(MessagingGateway.name);

  constructor(
    private readonly firebase: FirebaseService,
    private readonly auth: AuthService,
    private readonly redis: RedisService,
    private readonly messaging: MessagingService,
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
      if (channel !== 'message:events') return;
      try {
        const event = JSON.parse(data) as { userIds: string[]; event: string; payload: unknown };
        for (const userId of event.userIds) this.server.to(userId).emit(event.event, event.payload);
      } catch {
        this.logger.warn('Dropped malformed messaging event.');
      }
    });
    await this.redis.subscriber.subscribe('message:events', 'account:events');
  }

  async handleConnection(client: MessagingSocket) {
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
      const matchIds = await this.messaging.activeConversationIds(account.id);
      for (const matchId of matchIds) await client.join(this.conversationRoom(matchId));
      client.emit('session:ready', { conversations: matchIds });
    } catch {
      client.emit('auth:error', { message: 'Authentication failed.' });
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: MessagingSocket) {}

  @SubscribeMessage('conversation:join')
  async join(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const { matchId } = this.validate<{ matchId: string }>(matchSchema, body);
    await this.messaging.join(this.userId(client), matchId);
    await client.join(this.conversationRoom(matchId));
    return { joined: true, matchId };
  }

  @SubscribeMessage('message:send')
  send(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const data = this.validate<{ matchId: string; clientMessageId: string; body: string }>(
      sendSchema,
      body,
    );
    return this.messaging.sendMessage(
      this.userId(client),
      data.matchId,
      data.clientMessageId,
      data.body,
    );
  }

  @SubscribeMessage('message:delivered')
  delivered(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const data = this.validate<{ matchId: string; ids: string[] }>(deliveredSchema, body);
    return this.messaging.acknowledgeDelivered(this.userId(client), data.matchId, data.ids);
  }

  @SubscribeMessage('message:read')
  read(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const data = this.validate<{ matchId: string; throughId?: string }>(readSchema, body);
    return this.messaging.markRead(this.userId(client), data.matchId, data.throughId);
  }

  @SubscribeMessage('conversation:typing')
  typing(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const data = this.validate<{ matchId: string; isTyping: boolean }>(typingSchema, body);
    return this.messaging.typing(this.userId(client), data.matchId, data.isTyping);
  }

  @SubscribeMessage('conversation:leave')
  leave(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const { matchId } = this.validate<{ matchId: string }>(matchSchema, body);
    return this.messaging.leave(this.userId(client), matchId);
  }

  @SubscribeMessage('conversation:block')
  block(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const { matchId } = this.validate<{ matchId: string }>(matchSchema, body);
    return this.messaging.block(this.userId(client), matchId);
  }

  @SubscribeMessage('conversation:report')
  report(@ConnectedSocket() client: MessagingSocket, @MessageBody() body: unknown) {
    const data = this.validate<{
      matchId: string;
      reason: string;
      description: string;
      messageId?: string;
    }>(reportSchema, body);
    return this.messaging.report(
      this.userId(client),
      data.matchId,
      data.reason,
      data.description,
      data.messageId,
    );
  }

  private userId(client: MessagingSocket) {
    const userId = client.data.userId as string | undefined;
    if (!userId) throw new Error('Unauthenticated socket.');
    return userId;
  }

  private conversationRoom(matchId: string) {
    return `conversation:${matchId}`;
  }

  private validate<T extends object>(schema: Joi.ObjectSchema, body: unknown): T {
    const { error, value } = schema.validate(body, { abortEarly: false, stripUnknown: true });
    if (error) throw error;
    return value as T;
  }
}
