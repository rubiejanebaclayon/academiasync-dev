import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { UsersService } from './users.service';

jest.mock('argon2', () => ({
  hash: jest.fn(),
  verify: jest.fn(),
  argon2id: 2,
}));

describe('UsersService', () => {
  let service: UsersService;
  let prisma: any;
  let notifications: any;

  const profile = {
    id: 1,
    userId: 10,
    firstName: 'Jane',
    lastName: 'Doe',
    institutionalId: '2026-1234',
    department: 'CCIS',
    programOrTitle: null,
    contactNumber: null,
  };

  const user = {
    id: 10,
    email: 'jane@example.com',
    passwordHash: 'hashed-password',
    role: 'STUDENT',
    isActive: true,
    verificationStatus: 'PENDING_VERIFICATION',
    verificationNotes: null,
    verificationProofUrl: null,
    verificationProofName: null,
    verifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profile,
    taughtCourses: [],
    courseAssignments: [],
  };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      profile: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      course: {
        findMany: jest.fn(),
      },
      courseInstructor: {
        findMany: jest.fn(),
      },
      refreshToken: {
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    notifications = {
      create: jest.fn().mockResolvedValue(undefined),
    };

    service = new UsersService(prisma, notifications);

    (argon2.hash as jest.Mock).mockResolvedValue('new-hashed-password');
  });

  describe('list', () => {
    it('returns mapped users', async () => {
      prisma.user.findMany.mockResolvedValue([user]);

      const result = await service.list();

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          orderBy: { id: 'asc' },
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(10);
    });

    it('filters by role using uppercase role', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await service.list('instructor');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { role: 'INSTRUCTOR' },
        }),
      );
    });

    it('restricts student listings to instructors, admins, and themselves', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await service.list(undefined, {
        sub: 10,
        role: 'STUDENT',
      });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { role: { in: ['INSTRUCTOR', 'ADMIN'] } },
              { id: 10 },
            ],
          },
        }),
      );
    });
  });

  describe('create', () => {
    const dto = {
      email: '  JANE@EXAMPLE.COM ',
      password: 'Password123!',
      role: 'STUDENT',
      firstName: 'Jane',
      lastName: 'Doe',
      institutionalId: '2026-1234',
    };

    it('rejects an already registered email', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.create(dto)).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects an institutional ID already in use', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.profile.findFirst.mockResolvedValue(profile);

      await expect(service.create(dto)).rejects.toThrow(
        ConflictException,
      );

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates a user with a normalized email and hashed password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.profile.findFirst.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        ...user,
        email: 'jane@example.com',
      });

      const result = await service.create(dto);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'jane@example.com' },
      });

      expect(argon2.hash).toHaveBeenCalledWith(
        'Password123!',
        { type: argon2.argon2id },
      );

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'jane@example.com',
            passwordHash: 'new-hashed-password',
            role: 'STUDENT',
            isActive: true,
            verificationStatus: 'VERIFIED',
          }),
          include: { profile: true },
        }),
      );

      expect(result!.id).toBe(10);
    });
  });

  describe('getProfile', () => {
    it('returns a mapped profile for an existing user', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      const result = await service.getProfile(10);

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 10 },
        include: { profile: true },
      });
      expect(result!.id).toBe(10);
    });

    it('throws when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getProfile(999)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateProfile', () => {
    it('updates profile fields and returns the refreshed profile', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.update.mockResolvedValue(profile);

      const result = await service.updateProfile(10, {
        firstName: 'Janet',
        lastName: 'Smith',
        department: 'Engineering',
      });

      expect(prisma.profile.update).toHaveBeenCalledWith({
        where: { userId: 10 },
        data: expect.objectContaining({
          firstName: 'Janet',
          lastName: 'Smith',
          department: 'Engineering',
        }),
      });

      expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
      expect(result!.id).toBe(10);
    });

    it('does not update a profile when the user does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.updateProfile(999, { firstName: 'New Name' }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.profile.update).not.toHaveBeenCalled();
    });
  });

  describe('verifyStudent', () => {
    const actor = { sub: 1, role: 'ADMIN' };

    it('rejects a user who does not exist', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.verifyStudent(999, { status: 'VERIFIED' }, actor),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects verification for non-student accounts', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        role: 'INSTRUCTOR',
      });

      await expect(
        service.verifyStudent(10, { status: 'VERIFIED' }, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an invalid verification status', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.verifyStudent(10, { status: 'PENDING' }, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('requires a reason when rejecting verification', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.verifyStudent(
          10,
          { status: 'REJECTED', notes: '  ' },
          actor,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('updates verification status and sends a notification', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.user.update.mockResolvedValue({
        ...user,
        verificationStatus: 'VERIFIED',
      });

      const result = await service.verifyStudent(
        10,
        { status: 'VERIFIED' },
        actor,
      );

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            verificationStatus: 'VERIFIED',
            verifiedById: 1,
          }),
          include: { profile: true },
        }),
      );

      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'VERIFICATION_RESULT',
        }),
      );

      expect(result!.id).toBe(10);
    });

    it('sends the rejection reason in the notification', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.user.update.mockResolvedValue({
        ...user,
        verificationStatus: 'REJECTED',
      });

      await service.verifyStudent(
        10,
        { status: 'REJECTED', notes: 'Please upload a clearer ID.' },
        actor,
      );

      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'VERIFICATION_RESULT',
          subtitle: 'Please upload a clearer ID.',
          link: '/pending-verification',
        }),
      );
    });
  });

  describe('updateUser', () => {
    const actor = { sub: 1, role: 'ADMIN' };

    it('rejects an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.updateUser(999, {}, actor),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents an administrator from deactivating their own account', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...user,
        id: 1,
        role: 'ADMIN',
      });

      await expect(
        service.updateUser(1, { is_active: false }, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an invalid role', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(
        service.updateUser(10, { role: 'SUPERUSER' }, actor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a duplicate institutional ID', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.findFirst.mockResolvedValue({
        ...profile,
        userId: 20,
      });

      await expect(
        service.updateUser(
          10,
          { institutional_id: 'OTHER-ID' },
          actor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects a weak replacement password', async () => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.findFirst.mockResolvedValue(null);

      await expect(
        service.updateUser(10, { password: 'weak' }, actor),
      ).rejects.toThrow(BadRequestException);
    });
  });


  describe('updateUser success paths', () => {
    const actor = { sub: 1, role: 'ADMIN' };

    const prepareTransaction = () => {
      const tx = {
        user: { update: jest.fn().mockResolvedValue(undefined) },
        refreshToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        profile: { update: jest.fn().mockResolvedValue(undefined) },
      };

      prisma.$transaction.mockImplementation(
        async (callback: any) => callback(tx),
      );

      prisma.user.findMany.mockResolvedValue([user]);

      return tx;
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(user);
      prisma.profile.findFirst.mockResolvedValue(null);
    });

    it('updates user and profile fields successfully', async () => {
      const tx = prepareTransaction();

      await service.updateUser(
        10,
        {
          first_name: 'Updated',
          last_name: 'Instructor',
          department: 'Engineering',
          contact_number: '09123456789',
        },
        actor,
      );

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);

      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            role: 'STUDENT',
            isActive: true,
          }),
        }),
      );

      expect(tx.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 10 },
          data: expect.objectContaining({
            firstName: 'Updated',
            lastName: 'Instructor',
            department: 'Engineering',
            contactNumber: '09123456789',
          }),
        }),
      );
    });

    it('deactivates an account and revokes its active refresh tokens', async () => {
      const tx = prepareTransaction();

      await service.updateUser(
        10,
        { is_active: false },
        actor,
      );

      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            isActive: false,
          }),
        }),
      );

      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 10,
            revokedAt: null,
          },
          data: {
            revokedAt: expect.any(Date),
          },
        }),
      );
    });

    it('hashes and saves a valid replacement password', async () => {
      const tx = prepareTransaction();

      await service.updateUser(
        10,
        { password: 'StrongPass123' },
        actor,
      );

      expect(argon2.hash).toHaveBeenCalledWith(
        'StrongPass123',
        { type: argon2.argon2id },
      );

      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({
            passwordHash: 'new-hashed-password',
          }),
        }),
      );
    });
  });

  describe('syncInstructorCourses success paths', () => {
    const instructor = {
      id: 10,
      role: 'INSTRUCTOR',
      isActive: true,
    };

    const prepareTransaction = () => {
      const tx = {
        courseInstructor: {
          deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
          update: jest.fn().mockResolvedValue(undefined),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          create: jest.fn().mockResolvedValue(undefined),
        },
        course: {
          update: jest.fn().mockResolvedValue(undefined),
        },
      };

      prisma.$transaction.mockImplementation(
        async (callback: any) => callback(tx),
      );

      return tx;
    };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(instructor);
      prisma.courseInstructor.findFirst = jest.fn().mockResolvedValue(null);
      prisma.course.findFirst = jest.fn().mockResolvedValue(null);
    });

    it('creates a new section with a unique join code and primary status', async () => {
      const tx = prepareTransaction();

      prisma.course.findMany
        .mockResolvedValueOnce([{ id: 1 }])
        .mockResolvedValueOnce([]);

      prisma.courseInstructor.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            id: 100,
            sectionName: 'Section A',
            joinCode: 'ABC234',
            isPrimary: true,
            course: {
              id: 1,
              courseCode: 'CS101',
              title: 'Computer Science',
            },
          },
        ]);

      const result = await service.syncInstructorCourses(10, {
        course_ids: [1],
      });

      expect(prisma.courseInstructor.findFirst).toHaveBeenCalled();
      expect(prisma.course.findFirst).toHaveBeenCalled();

      expect(tx.courseInstructor.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          courseId: 1,
          instructorId: 10,
          sectionName: 'Section A',
          joinCode: expect.any(String),
          isPrimary: true,
        }),
      });

      expect(tx.courseInstructor.updateMany).toHaveBeenCalledWith({
        where: { courseId: 1 },
        data: { isPrimary: false },
      });

      expect(tx.course.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { instructorId: 10 },
      });

      expect(result.assigned_courses).toHaveLength(1);
      expect(result.assigned_courses[0]).toEqual(
        expect.objectContaining({
          course_id: 1,
          section_name: 'Section A',
          is_primary: true,
        }),
      );
    });

    it('updates an existing section without generating another join code', async () => {
      const tx = prepareTransaction();

      prisma.course.findMany
        .mockResolvedValueOnce([{ id: 1 }])
        .mockResolvedValueOnce([]);

      prisma.courseInstructor.findMany
        .mockResolvedValueOnce([
          {
            id: 100,
            instructorId: 10,
            sectionName: 'Old Section',
            joinCode: 'OLD234',
            isPrimary: false,
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 100,
            sectionName: 'Updated Section',
            joinCode: 'OLD234',
            isPrimary: false,
            course: {
              id: 1,
              courseCode: 'CS101',
              title: 'Computer Science',
            },
          },
        ]);

      const result = await service.syncInstructorCourses(10, {
        course_ids: [1],
        section_names: { 1: 'Updated Section' },
      });

      expect(prisma.courseInstructor.findFirst).not.toHaveBeenCalled();
      expect(prisma.course.findFirst).not.toHaveBeenCalled();

      expect(tx.courseInstructor.update).toHaveBeenCalledWith({
        where: { id: 100 },
        data: {
          sectionName: 'Updated Section',
        },
      });

      expect(tx.courseInstructor.create).not.toHaveBeenCalled();
      expect(result.assigned_courses[0].join_code).toBe('OLD234');
    });

    it('removes an instructor and promotes the replacement primary instructor', async () => {
      const tx = prepareTransaction();

      prisma.course.findMany.mockResolvedValue([
        {
          id: 1,
          courseCode: 'CS101',
          instructorId: 10,
          instructors: [
            {
              id: 100,
              instructorId: 10,
              sectionName: 'Section A',
            },
            {
              id: 200,
              instructorId: 20,
              sectionName: 'Section B',
            },
          ],
          enrollments: [],
        },
      ]);

      prisma.courseInstructor.findMany.mockResolvedValueOnce([]);

      await service.syncInstructorCourses(10, {
        course_ids: [],
      });

      expect(tx.courseInstructor.deleteMany).toHaveBeenCalledWith({
        where: {
          courseId: 1,
          instructorId: 10,
        },
      });

      expect(tx.courseInstructor.update).toHaveBeenCalledWith({
        where: { id: 200 },
        data: { isPrimary: true },
      });

      expect(tx.course.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { instructorId: 20 },
      });
    });
  });
  describe('syncInstructorCourses validation', () => {
    it.each([
      null,
      { role: 'STUDENT', isActive: true },
      { role: 'INSTRUCTOR', isActive: false },
    ])('rejects a missing, non-instructor, or inactive account', async (instructor) => {
      prisma.user.findUnique.mockResolvedValue(instructor);

      await expect(
        service.syncInstructorCourses(10, { course_ids: [] }),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects selected course IDs that do not exist', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 10,
        role: 'INSTRUCTOR',
        isActive: true,
      });
      prisma.course.findMany.mockResolvedValueOnce([]);

      await expect(
        service.syncInstructorCourses(10, { course_ids: [999] }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('prevents removing an instructor who is the only instructor assigned to a course', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 10,
        role: 'INSTRUCTOR',
        isActive: true,
      });
      prisma.course.findMany.mockResolvedValue([
        {
          id: 1,
          courseCode: 'CS101',
          instructorId: 10,
          instructors: [
            { id: 100, instructorId: 10, sectionName: 'Section A' },
          ],
          enrollments: [],
        },
      ]);

      await expect(
        service.syncInstructorCourses(10, { course_ids: [] }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a requested section name already assigned to another instructor', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 10,
        role: 'INSTRUCTOR',
        isActive: true,
      });
      prisma.course.findMany
        .mockResolvedValueOnce([{ id: 1 }])
        .mockResolvedValueOnce([]);
      prisma.courseInstructor.findMany.mockResolvedValue([
        {
          id: 200,
          instructorId: 99,
          sectionName: 'Section A',
        },
      ]);

      await expect(
        service.syncInstructorCourses(10, {
          course_ids: [1],
          section_names: { 1: ' section a ' },
        }),
      ).rejects.toThrow(ConflictException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});




