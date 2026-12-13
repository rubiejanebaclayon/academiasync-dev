import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import { AuthService } from './auth.service';

jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
  argon2id: 2,
}));

describe('AuthService', () => {
  let service: AuthService;
  let prisma: any;
  let jwt: any;
  let notifications: any;

  const originalSecret = process.env.JWT_ACCESS_SECRET;

  const user = {
    id: 10,
    email: 'student@example.com',
    passwordHash: 'hashed-password',
    role: 'STUDENT',
    isActive: true,
    verificationStatus: 'PENDING_VERIFICATION',
    verificationProofUrl: null,
    verificationProofName: null,
    verificationNotes: null,
    verifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profile: {
      id: 1,
      userId: 10,
      firstName: 'Jane',
      lastName: 'Doe',
      institutionalId: '2026-1234',
      department: 'CCIS',
      programOrTitle: null,
      contactNumber: null,
    },
  };

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-secret-at-least-32-characters-long';
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalSecret;
    }
  });

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
      },
      profile: {
        findFirst: jest.fn(),
      },
      refreshToken: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(),
    };

    jwt = {
      signAsync: jest.fn().mockResolvedValue('mock-access-token'),
    };

    notifications = {
      createForMany: jest.fn().mockResolvedValue(undefined),
    };

    service = new AuthService(
      prisma,
      jwt as JwtService,
      notifications,
    );

    jest.clearAllMocks();
    prisma.refreshToken.create.mockResolvedValue({});
    prisma.refreshToken.update.mockResolvedValue({});
    jwt.signAsync.mockResolvedValue('mock-access-token');
  });

  describe('getRegistrationPolicy', () => {
    it('returns an empty allowed-domain list when no policy is configured', () => {
      const previous = process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
      delete process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;

      expect(service.getRegistrationPolicy()).toEqual({
        allowed_email_domains: [],
        student_id_required: true,
      });

      if (previous === undefined) {
        delete process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
      } else {
        process.env.ALLOWED_STUDENT_EMAIL_DOMAINS = previous;
      }
    });

    it('normalizes configured institutional email domains', () => {
      const previous = process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
      process.env.ALLOWED_STUDENT_EMAIL_DOMAINS =
        ' @example.edu, UNIVERSITY.EDU , ';

      expect(service.getRegistrationPolicy()).toEqual({
        allowed_email_domains: ['example.edu', 'university.edu'],
        student_id_required: true,
      });

      if (previous === undefined) {
        delete process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
      } else {
        process.env.ALLOWED_STUDENT_EMAIL_DOMAINS = previous;
      }
    });
  });


  describe('register', () => {
    beforeEach(() => {
      prisma.user.create = jest.fn().mockResolvedValue(user);
      prisma.user.findMany = jest.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]);
      (argon2.hash as jest.Mock).mockResolvedValue('new-password-hash');
    });

    it('rejects a first name shorter than two characters', async () => {
      await expect(service.register({
        email: user.email,
        password: 'Password123!',
        firstName: 'J',
        lastName: 'Doe',
        institutionalId: '2026-1234',
      } as any)).rejects.toThrow(BadRequestException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a last name shorter than two characters', async () => {
      await expect(service.register({
        email: user.email,
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'D',
        institutionalId: '2026-1234',
      } as any)).rejects.toThrow(BadRequestException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects an invalid institutional student ID', async () => {
      await expect(service.register({
        email: user.email,
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'Doe',
        institutionalId: '12!',
      } as any)).rejects.toThrow(BadRequestException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects email domains outside the configured registration policy', async () => {
      const previous = process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
      process.env.ALLOWED_STUDENT_EMAIL_DOMAINS = 'example.edu, university.edu';

      try {
        await expect(service.register({
          email: 'student@other.com',
          password: 'Password123!',
          firstName: 'Jane',
          lastName: 'Doe',
          institutionalId: '2026-1234',
        } as any)).rejects.toThrow(BadRequestException);

        expect(prisma.user.findUnique).not.toHaveBeenCalled();
      } finally {
        if (previous === undefined) {
          delete process.env.ALLOWED_STUDENT_EMAIL_DOMAINS;
        } else {
          process.env.ALLOWED_STUDENT_EMAIL_DOMAINS = previous;
        }
      }
    });

    it('rejects an email that is already registered', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.register({
        email: ' STUDENT@EXAMPLE.COM ',
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'Doe',
        institutionalId: '2026-1234',
      } as any)).rejects.toThrow(ConflictException);

      expect(prisma.profile.findFirst).not.toHaveBeenCalled();
    });

    it('rejects an institutional ID that is already registered', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.profile.findFirst.mockResolvedValue({ id: 1 });

      await expect(service.register({
        email: 'new@example.com',
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'Doe',
        institutionalId: '2026-1234',
      } as any)).rejects.toThrow(ConflictException);

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates a pending student account, notifies administrators, and issues tokens', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.profile.findFirst.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue(user);

      const result = await service.register({
        email: '  STUDENT@EXAMPLE.COM ',
        password: 'Password123!',
        firstName: ' Jane ',
        lastName: ' Doe ',
        institutionalId: ' 2026-1234 ',
        verificationProofUrl: ' https://example.com/proof.pdf ',
        verificationProofName: ' proof.pdf ',
      } as any);

      expect(argon2.hash).toHaveBeenCalledWith(
        'Password123!',
        expect.objectContaining({ type: 2 }),
      );

      expect(prisma.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: 'student@example.com',
          passwordHash: 'new-password-hash',
          role: 'STUDENT',
          verificationStatus: 'PENDING_VERIFICATION',
          verificationProofUrl: 'https://example.com/proof.pdf',
          verificationProofName: 'proof.pdf',
          profile: {
            create: expect.objectContaining({
              firstName: 'Jane',
              lastName: 'Doe',
              institutionalId: '2026-1234',
              department: 'CCIS',
            }),
          },
        }),
        include: { profile: true },
      });

      expect(notifications.createForMany).toHaveBeenCalledWith(
        [1, 2],
        expect.objectContaining({
          type: 'STUDENT_VERIFICATION',
          link: '/admin/users?filter=PENDING_VERIFICATION',
        }),
      );

      expect(prisma.refreshToken.create).toHaveBeenCalled();
      expect(result.message).toContain('Pending administrator verification');
      expect(result.access_token).toBe('mock-access-token');
      expect(result.refresh_token).toEqual(expect.any(String));
    });
  });

  describe('updateVerificationProof', () => {
    beforeEach(() => {
      prisma.user.update = jest.fn().mockResolvedValue({
        ...user,
        verificationStatus: 'PENDING_VERIFICATION',
      });
      prisma.profile.update = jest.fn().mockResolvedValue({});
      prisma.user.findMany = jest.fn().mockResolvedValue([{ id: 1 }]);
    });

    it('rejects a user who does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.updateVerificationProof(999, {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects non-student accounts', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        role: 'INSTRUCTOR',
      });

      await expect(
        service.updateVerificationProof(10, {}),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects accounts that are already verified', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        verificationStatus: 'VERIFIED',
      });

      await expect(
        service.updateVerificationProof(10, {}),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects an invalid replacement institutional ID', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.updateVerificationProof(10, {
          institutional_id: '12!',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.profile.findFirst).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects an institutional ID belonging to another account', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.findFirst.mockResolvedValue({
        id: 2,
        userId: 20,
      });

      await expect(
        service.updateVerificationProof(10, {
          institutional_id: '2026-9999',
        }),
      ).rejects.toThrow(ConflictException);

      expect(prisma.profile.update).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('updates the student ID and verification proof successfully', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.findFirst.mockResolvedValue(null);

      const updatedUser = {
        ...user,
        verificationStatus: 'PENDING_VERIFICATION',
        verificationProofUrl: 'https://example.com/new-proof.pdf',
        verificationProofName: 'new-proof.pdf',
      };
      prisma.user.update.mockResolvedValue(updatedUser);

      await service.updateVerificationProof(10, {
        institutional_id: '2026-9999',
        verification_proof_url: 'https://example.com/new-proof.pdf',
        verification_proof_name: 'new-proof.pdf',
      });

      expect(prisma.profile.findFirst).toHaveBeenCalledWith({
        where: {
          institutionalId: {
            equals: '2026-9999',
            mode: 'insensitive',
          },
          userId: { not: 10 },
        },
      });

      expect(prisma.profile.update).toHaveBeenCalledWith({
        where: { userId: 10 },
        data: { institutionalId: '2026-9999' },
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: {
          verificationStatus: 'PENDING_VERIFICATION',
          verificationProofUrl: 'https://example.com/new-proof.pdf',
          verificationProofName: 'new-proof.pdf',
          verificationNotes: null,
        },
        include: { profile: true },
      });

      expect(notifications.createForMany).toHaveBeenCalledWith(
        [1],
        expect.objectContaining({
          type: 'STUDENT_VERIFICATION',
          link: '/admin/users?filter=PENDING_VERIFICATION',
        }),
      );
    });

    it('preserves existing proof details when replacements are omitted', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      const updatedUser = {
        ...user,
        verificationStatus: 'PENDING_VERIFICATION',
      };
      prisma.user.update.mockResolvedValue(updatedUser);

      await service.updateVerificationProof(10, {});

      expect(prisma.profile.update).not.toHaveBeenCalled();

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: {
          verificationStatus: 'PENDING_VERIFICATION',
          verificationProofUrl: user.verificationProofUrl,
          verificationProofName: user.verificationProofName,
          verificationNotes: null,
        },
        include: { profile: true },
      });
    });
  });
  describe('login', () => {
    it('rejects an account that does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'missing@example.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects inactive accounts', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        isActive: false,
      });

      await expect(
        service.login({
          email: user.email,
          password: 'Password123!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('rejects an incorrect password', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      (argon2.verify as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({
          email: user.email,
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('normalizes email and issues tokens after valid credentials', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      (argon2.verify as jest.Mock).mockResolvedValue(true);

      const result = await service.login({
        email: '  STUDENT@EXAMPLE.COM ',
        password: 'Password123!',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'student@example.com' },
        include: { profile: true },
      });

      expect(argon2.verify).toHaveBeenCalledWith(
        'hashed-password',
        'Password123!',
      );

      expect(jwt.signAsync).toHaveBeenCalledWith(
        {
          sub: 10,
          email: 'student@example.com',
          role: 'STUDENT',
        },
        expect.objectContaining({
          secret: 'test-secret-at-least-32-characters-long',
        }),
      );

      expect(prisma.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 10,
          tokenHash: expect.any(String),
          expiresAt: expect.any(Date),
        }),
      });

      expect(result.access_token).toBe('mock-access-token');
      expect(result.refresh_token).toEqual(expect.any(String));
      expect(result.tokenType).toBe('Bearer');
      expect(result.user!.id).toBe(10);
    });
  });

  describe('refresh', () => {
    it('rejects a missing refresh token', async () => {
      await expect(service.refresh('')).rejects.toThrow(
        BadRequestException,
      );

      expect(prisma.refreshToken.findUnique).not.toHaveBeenCalled();
    });

    it('looks up refresh tokens using their SHA-256 hash', async () => {
      const rawToken = 'sample-refresh-token';
      const tokenHash = createHash('sha256')
        .update(rawToken)
        .digest('hex');

      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(service.refresh(rawToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash },
        include: { user: { include: { profile: true } } },
      });
    });

    it('rejects an unknown refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        service.refresh('unknown-token'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a revoked refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 1,
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 86400000),
        user,
      });

      await expect(
        service.refresh('revoked-token'),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an expired refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 1,
        revokedAt: null,
        expiresAt: new Date(Date.now() - 86400000),
        user,
      });

      await expect(
        service.refresh('expired-token'),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects refresh tokens belonging to inactive accounts', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 1,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
        user: { ...user, isActive: false },
      });

      await expect(
        service.refresh('inactive-user-token'),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rotates a valid refresh token inside a transaction', async () => {
      const rawToken = 'valid-refresh-token';

      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 5,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 86400000),
        user,
      });

      const tx = {
        refreshToken: {
          update: jest.fn().mockResolvedValue({}),
          create: jest.fn().mockResolvedValue({}),
        },
      };

      prisma.$transaction.mockImplementation(
        async (callback: (transaction: any) => Promise<any>) =>
          callback(tx),
      );

      const result = await service.refresh(rawToken);

      expect(tx.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { revokedAt: expect.any(Date) },
      });

      expect(jwt.signAsync).toHaveBeenCalled();

      expect(tx.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 10,
          tokenHash: expect.any(String),
          expiresAt: expect.any(Date),
        }),
      });

      expect(result.access_token).toBe('mock-access-token');
      expect(result.refresh_token).toEqual(expect.any(String));
      expect(result.refresh_token).not.toBe(rawToken);
      expect(result.user!.id).toBe(10);
    });
  });

  describe('logout', () => {
    it('returns successfully when no refresh token is provided', async () => {
      await expect(service.logout()).resolves.toEqual({
        message: 'Session revoked.',
      });

      expect(prisma.refreshToken.findUnique).not.toHaveBeenCalled();
    });

    it('revokes an active refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 8,
        revokedAt: null,
      });

      const result = await service.logout('active-refresh-token');

      expect(prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: {
          tokenHash: createHash('sha256')
            .update('active-refresh-token')
            .digest('hex'),
        },
      });

      expect(prisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 8 },
        data: { revokedAt: expect.any(Date) },
      });

      expect(result).toEqual({
        message: 'Session revoked.',
      });
    });

    it('does not revoke a token that is already revoked', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: 8,
        revokedAt: new Date(),
      });

      await service.logout('already-revoked-token');

      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    });

    it('does not fail when the token is unknown', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        service.logout('unknown-token'),
      ).resolves.toEqual({
        message: 'Session revoked.',
      });

      expect(prisma.refreshToken.update).not.toHaveBeenCalled();
    });
  });

  describe('me', () => {
    it('returns the mapped authenticated user', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.me(10);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 10 },
        include: { profile: true },
      });

      expect(result!.id).toBe(10);
      expect(result!.email).toBe('student@example.com');
      expect(result!.profile.first_name).toBe('Jane');
    });

    it('rejects when the authenticated user no longer exists', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.me(999)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});




