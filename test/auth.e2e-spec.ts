import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import request = require('supertest');

describe('Authentication API (e2e)', () => {
  let app: INestApplication;
  let jwt: JwtService;

  const TEST_SECRET = 'academiasync-e2e-test-secret-at-least-32-characters';

  const authService = {
    getRegistrationPolicy: jest.fn(),
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    me: jest.fn(),
    updateVerificationProof: jest.fn(),
  };

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = TEST_SECRET;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AuthController],
      providers: [
        JwtAuthGuard,
        {
          provide: AuthService,
          useValue: authService,
        },
        {
          provide: PrismaService,
          useValue: prisma,
        },
        {
          provide: Reflector,
          useValue: new Reflector(),
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();

    app.setGlobalPrefix('api/v1');

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: false,
        forbidNonWhitelisted: false,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );

    await app.init();

    jwt = app.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();

    authService.getRegistrationPolicy.mockReturnValue({
      allowed_email_domains: ['example.edu'],
      student_id_required: true,
    });

    authService.register.mockResolvedValue({
      message: 'Student account created.',
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
    });

    authService.login.mockResolvedValue({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      tokenType: 'Bearer',
      user: { id: 10, email: 'student@example.edu' },
    });

    authService.refresh.mockResolvedValue({
      access_token: 'new-access-token',
      refresh_token: 'new-refresh-token',
    });

    authService.logout.mockResolvedValue({
      message: 'Session revoked.',
    });

    authService.me.mockResolvedValue({
      id: 10,
      email: 'student@example.edu',
      role: 'STUDENT',
    });

    prisma.user.findUnique.mockResolvedValue({
      id: 10,
      email: 'student@example.edu',
      role: 'STUDENT',
      isActive: true,
      verificationStatus: 'PENDING_VERIFICATION',
    });
  });

  afterAll(async () => {
    await app.close();
    delete process.env.JWT_ACCESS_SECRET;
  });

  async function createAccessToken(payload: any = {}) {
    return jwt.signAsync(
      {
        sub: 10,
        email: 'student@example.edu',
        role: 'STUDENT',
        ...payload,
      },
      {
        secret: TEST_SECRET,
        expiresIn: '5m',
      },
    );
  }

  describe('GET /api/v1/auth/registration-policy', () => {
    it('returns the registration policy', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/registration-policy')
        .expect(200);

      expect(response.body).toEqual({
        allowed_email_domains: ['example.edu'],
        student_id_required: true,
      });

      expect(authService.getRegistrationPolicy).toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/auth/register', () => {
    it('rejects an invalid email address', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'not-an-email',
          password: 'Password123!',
        })
        .expect(400);

      expect(authService.register).not.toHaveBeenCalled();
    });

    it('rejects a password shorter than eight characters', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: 'student@example.edu',
          password: 'short',
        })
        .expect(400);

      expect(authService.register).not.toHaveBeenCalled();
    });

    it('accepts a valid registration DTO and calls the service', async () => {
      const dto = {
        email: 'student@example.edu',
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'Doe',
        institutionalId: '2026-1234',
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send(dto)
        .expect(201);

      expect(response.body.message).toBe('Student account created.');
      expect(authService.register).toHaveBeenCalledWith(dto);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('rejects invalid login input', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'invalid-email',
          password: '',
        })
        .expect(400);

      expect(authService.login).not.toHaveBeenCalled();
    });

    it('authenticates valid login input through the service', async () => {
      const dto = {
        email: 'student@example.edu',
        password: 'Password123!',
      };

      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send(dto)
        .expect(201);

      expect(response.body.access_token).toBe('test-access-token');
      expect(response.body.user.id).toBe(10);
      expect(authService.login).toHaveBeenCalledWith(dto);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('passes the refresh token to the service', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refresh_token: 'existing-refresh-token' })
        .expect(201);

      expect(response.body.access_token).toBe('new-access-token');
      expect(authService.refresh).toHaveBeenCalledWith(
        'existing-refresh-token',
      );
    });

    it('supports the camelCase refreshToken property', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: 'camel-case-token' })
        .expect(201);

      expect(authService.refresh).toHaveBeenCalledWith('camel-case-token');
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('revokes the supplied refresh token through the service', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .send({ refresh_token: 'existing-refresh-token' })
        .expect(201);

      expect(response.body.message).toBe('Session revoked.');
      expect(authService.logout).toHaveBeenCalledWith(
        'existing-refresh-token',
      );
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('rejects requests without an authorization token', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .expect(401);

      expect(response.body.message).toBe(
        'Missing or invalid authorization token.',
      );

      expect(authService.me).not.toHaveBeenCalled();
    });

    it('rejects an invalid JWT', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(authService.me).not.toHaveBeenCalled();
    });

    it('allows a pending student to access the explicitly permitted me route', async () => {
      const token = await createAccessToken();

      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(response.body.id).toBe(10);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 10 },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          verificationStatus: true,
        },
      });

      expect(authService.me).toHaveBeenCalledWith(10);
    });

    it('rejects an inactive account even when the JWT is valid', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 10,
        email: 'student@example.edu',
        role: 'STUDENT',
        isActive: false,
        verificationStatus: 'VERIFIED',
      });

      const token = await createAccessToken();

      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      expect(response.body.message).toBe(
        'User account is inactive or no longer exists.',
      );

      expect(authService.me).not.toHaveBeenCalled();
    });
  });
});

