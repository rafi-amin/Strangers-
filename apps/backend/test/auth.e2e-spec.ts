import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app/app.module';
import { FirebaseService } from '../src/infrastructure/firebase/firebase.service';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let agent: ReturnType<typeof request>;
  let prisma: PrismaService;
  let firebase: FirebaseService;

  const firebaseUid = 'e2e-firebase-uid';
  const email = 'e2e@example.com';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(FirebaseService)
      .useValue({
        verifyIdToken: jest.fn().mockResolvedValue({
          uid: firebaseUid,
          email,
          role: 'USER',
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    agent = request.agent(app.getHttpServer());
    prisma = app.get(PrismaService);
    firebase = app.get(FirebaseService);
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(async () => {
    await prisma.userInterest.deleteMany({ where: {} });
    await prisma.matchPreference.deleteMany({ where: {} });
    await prisma.profile.deleteMany({ where: {} });
    await prisma.ageVerification.deleteMany({ where: {} });
    await prisma.user.deleteMany({ where: {} });
  });

  it('POST /auth/register should register a new user', async () => {
    const res = await agent
      .post('/api/auth/register')
      .send({ firebaseIdToken: 'valid-id-token' })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.email).toBe(email);
    expect(res.body.firebaseUid).toBe(firebaseUid);
    expect(res.body.role).toBe('USER');
    expect(res.body.password).toBeUndefined();
  });

  it('POST /auth/register should reject duplicate registration', async () => {
    await agent
      .post('/api/auth/register')
      .send({ firebaseIdToken: 'valid-id-token' })
      .expect(201);

    await agent
      .post('/api/auth/register')
      .send({ firebaseIdToken: 'valid-id-token' })
      .expect(409);
  });

  it('POST /auth/register should reject missing token', async () => {
    await agent.post('/api/auth/register').send({}).expect(400);
  });

  it('GET /auth/me should return the current user profile', async () => {
    await agent
      .post('/api/auth/register')
      .send({ firebaseIdToken: 'valid-id-token' })
      .expect(201);

    const res = await agent.get('/api/auth/me').expect(200);

    expect(res.body.id).toBeDefined();
    expect(res.body.email).toBe(email);
    expect(res.body.password).toBeUndefined();
    expect(res.body.phoneNumber).toBeUndefined();
  });
});
