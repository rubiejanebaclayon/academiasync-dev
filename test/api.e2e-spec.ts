import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { CourseAssignmentsController, AssignmentsController } from '../src/assignments/assignments.controller';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { CoursesController } from '../src/courses/courses.controller';
import { CoursesService } from '../src/courses/courses.service';
import { EnrollmentsController } from '../src/enrollments/enrollments.controller';
import { EnrollmentsService } from '../src/enrollments/enrollments.service';
import { MessagesController } from '../src/messages/messages.controller';
import { MessagesService } from '../src/messages/messages.service';
import { NotificationsController } from '../src/notifications/notifications.controller';
import { NotificationsService } from '../src/notifications/notifications.service';
import {
  AssignmentSubmissionsController,
  SubmissionsController,
} from '../src/submissions/submissions.controller';
import { SubmissionsService } from '../src/submissions/submissions.service';
import {
  ProfilesController,
  UsersController,
} from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import request = require('supertest');

describe('Backend API controllers (e2e)', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let activeRole: string;
  let activeVerificationStatus: string;

  const TEST_SECRET = 'academiasync-api-e2e-secret-at-least-32-characters';

  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
  };

  const assignmentsService = {
    listForCourse: jest.fn().mockResolvedValue({ items: [] }),
    create: jest.fn().mockResolvedValue({ id: 101 }),
    upcoming: jest.fn().mockResolvedValue([]),
    getOne: jest.fn().mockResolvedValue({ id: 101 }),
    update: jest.fn().mockResolvedValue({ id: 101 }),
    remove: jest.fn().mockResolvedValue({ message: 'Assignment deleted.' }),
    listForAssignment: jest.fn().mockResolvedValue([]),
  };

  const coursesService = {
    listCourses: jest.fn().mockResolvedValue([]),
    createCourse: jest.fn().mockResolvedValue({ id: 1 }),
    getCourseDetail: jest.fn().mockResolvedValue({ id: 1 }),
    updateCourse: jest.fn().mockResolvedValue({ id: 1 }),
    assignInstructor: jest.fn().mockResolvedValue({}),
    syncInstructors: jest.fn().mockResolvedValue({}),
    removeInstructor: jest.fn().mockResolvedValue({}),
    listModules: jest.fn().mockResolvedValue([]),
    createModule: jest.fn().mockResolvedValue({ id: 2 }),
    updateModule: jest.fn().mockResolvedValue({ id: 2 }),
    deleteModule: jest.fn().mockResolvedValue({}),
    listAnnouncements: jest.fn().mockResolvedValue([]),
    createAnnouncement: jest.fn().mockResolvedValue({ id: 3 }),
    updateAnnouncement: jest.fn().mockResolvedValue({ id: 3 }),
    deleteAnnouncement: jest.fn().mockResolvedValue({}),
    listOutcomes: jest.fn().mockResolvedValue([]),
    createOutcome: jest.fn().mockResolvedValue({ id: 4 }),
    updateOutcome: jest.fn().mockResolvedValue({ id: 4 }),
    deleteOutcome: jest.fn().mockResolvedValue({}),
    getClassCOAttainmentMatrix: jest.fn().mockResolvedValue({}),
    recordIntervention: jest.fn().mockResolvedValue({}),
    getStudentCOAttainment: jest.fn().mockResolvedValue({}),
  };

  const enrollmentsService = {
    list: jest.fn().mockResolvedValue([]),
    requestEnrollment: jest.fn().mockResolvedValue({ id: 11 }),
    joinByCode: jest.fn().mockResolvedValue({ id: 11 }),
    updateStatus: jest.fn().mockResolvedValue({ id: 11 }),
    assignSection: jest.fn().mockResolvedValue({ id: 11 }),
    withdraw: jest.fn().mockResolvedValue({ id: 11 }),
    recordFinalGrade: jest.fn().mockResolvedValue({ id: 11 }),
  };

  const messagesService = {
    list: jest.fn().mockResolvedValue([]),
    send: jest.fn().mockResolvedValue({ id: 21 }),
    markRead: jest.fn().mockResolvedValue({ id: 21, isRead: true }),
  };

  const notificationsService = {
    listForUser: jest.fn().mockResolvedValue([]),
    markAllRead: jest.fn().mockResolvedValue({ count: 2 }),
    markRead: jest.fn().mockResolvedValue({ id: 31, isRead: true }),
  };

  const submissionsService = {
    listForAssignment: jest.fn().mockResolvedValue([]),
    submit: jest.fn().mockResolvedValue({ id: 41 }),
    resubmit: jest.fn().mockResolvedValue({ id: 41 }),
    listMine: jest.fn().mockResolvedValue([]),
    getHistories: jest.fn().mockResolvedValue([]),
    grade: jest.fn().mockResolvedValue({ id: 41 }),
  };

  const usersService = {
    list: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({ id: 51 }),
    updateUser: jest.fn().mockResolvedValue({ id: 51 }),
    verifyStudent: jest.fn().mockResolvedValue({ id: 51 }),
    syncInstructorCourses: jest.fn().mockResolvedValue({}),
    getProfile: jest.fn().mockResolvedValue({ id: 10 }),
    updateProfile: jest.fn().mockResolvedValue({ id: 10 }),
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = TEST_SECRET;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [
        CourseAssignmentsController,
        AssignmentsController,
        CoursesController,
        EnrollmentsController,
        MessagesController,
        NotificationsController,
        AssignmentSubmissionsController,
        SubmissionsController,
        UsersController,
        ProfilesController,
      ],
      providers: [
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        { provide: AssignmentsService, useValue: assignmentsService },
        { provide: CoursesService, useValue: coursesService },
        { provide: EnrollmentsService, useValue: enrollmentsService },
        { provide: MessagesService, useValue: messagesService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: SubmissionsService, useValue: submissionsService },
        { provide: UsersService, useValue: usersService },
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

    activeRole = 'STUDENT';
    activeVerificationStatus = 'VERIFIED';

    prisma.user.findUnique.mockImplementation(async ({ where }: any) => ({
      id: where.id,
      email: 'e2e@example.edu',
      role: activeRole,
      isActive: true,
      verificationStatus: activeVerificationStatus,
    }));
  });

  afterAll(async () => {
    await app.close();
    delete process.env.JWT_ACCESS_SECRET;
  });

  async function token(role = 'STUDENT', sub = 10) {
    return jwt.signAsync(
      { sub, email: 'e2e@example.edu', role },
      {
        secret: TEST_SECRET,
        expiresIn: '5m',
      },
    );
  }

  async function authenticatedRequest(role = 'STUDENT') {
    activeRole = role;
    return token(role);
  }

  describe('JWT authentication and route parameters', () => {
    it('rejects an unauthenticated courses request', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/courses')
        .expect(401);

      expect(coursesService.listCourses).not.toHaveBeenCalled();
    });

    it('rejects a pending student from protected course routes', async () => {
      activeVerificationStatus = 'PENDING_VERIFICATION';
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      expect(coursesService.listCourses).not.toHaveBeenCalled();
    });

    it('rejects a non-numeric course ID', async () => {
      const accessToken = await authenticatedRequest();

      await request(app.getHttpServer())
        .get('/api/v1/courses/not-a-number')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);

      expect(coursesService.getCourseDetail).not.toHaveBeenCalled();
    });
  });

  describe('Courses API', () => {
    it('passes the authenticated student to GET /courses', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(coursesService.listCourses).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: 10,
          role: 'STUDENT',
        }),
      );
    });

    it('rejects student access to POST /courses', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ name: 'Test course' })
        .expect(403);

      expect(coursesService.createCourse).not.toHaveBeenCalled();
    });

    it('allows an administrator to create a course', async () => {
      const accessToken = await authenticatedRequest('ADMIN');
      const dto = { name: 'Test course' };

      await request(app.getHttpServer())
        .post('/api/v1/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dto)
        .expect(201);

      expect(coursesService.createCourse).toHaveBeenCalledWith(
        dto,
        expect.objectContaining({ role: 'ADMIN' }),
      );
    });
  });

  describe('Assignments API', () => {
    it('allows an instructor to create a course assignment', async () => {
      const accessToken = await authenticatedRequest('INSTRUCTOR');
      const dto = { title: 'API test assignment' };

      await request(app.getHttpServer())
        .post('/api/v1/courses/5/assignments')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dto)
        .expect(201);

      expect(assignmentsService.create).toHaveBeenCalledWith(
        5,
        dto,
        expect.objectContaining({ role: 'INSTRUCTOR' }),
      );
    });

    it('rejects a student attempting to create an assignment', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .post('/api/v1/courses/5/assignments')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Unauthorized assignment' })
        .expect(403);

      expect(assignmentsService.create).not.toHaveBeenCalled();
    });

    it('allows an authenticated student to view upcoming assignments', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/assignments/upcoming')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(assignmentsService.upcoming).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'STUDENT' }),
      );
    });
  });

  describe('Enrollments API', () => {
    it('allows a student to join using a course code', async () => {
      const accessToken = await authenticatedRequest('STUDENT');
      const dto = { join_code: 'ABC123' };

      await request(app.getHttpServer())
        .post('/api/v1/enrollments/join-code')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dto)
        .expect(201);

      expect(enrollmentsService.joinByCode).toHaveBeenCalledWith(
        dto,
        expect.objectContaining({ role: 'STUDENT' }),
      );
    });

    it('rejects an instructor attempting to join using a student route', async () => {
      const accessToken = await authenticatedRequest('INSTRUCTOR');

      await request(app.getHttpServer())
        .post('/api/v1/enrollments/join-code')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ join_code: 'ABC123' })
        .expect(403);

      expect(enrollmentsService.joinByCode).not.toHaveBeenCalled();
    });

    it('allows an instructor to approve an enrollment', async () => {
      const accessToken = await authenticatedRequest('INSTRUCTOR');

      await request(app.getHttpServer())
        .patch('/api/v1/enrollments/12/approve')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ status: 'APPROVED' })
        .expect(200);

      expect(enrollmentsService.updateStatus).toHaveBeenCalledWith(
        12,
        { status: 'APPROVED' },
        expect.objectContaining({ role: 'INSTRUCTOR' }),
      );
    });
  });

  describe('Messages API', () => {
    it('lists messages for the authenticated user', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/messages')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(messagesService.list).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 10, role: 'STUDENT' }),
      );
    });

    it('forwards a message and authenticated actor to the service', async () => {
      const accessToken = await authenticatedRequest('STUDENT');
      const dto = {
        recipient_id: 20,
        subject: 'E2E test',
        body: 'Testing message route',
      };

      await request(app.getHttpServer())
        .post('/api/v1/messages')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dto)
        .expect(201);

      expect(messagesService.send).toHaveBeenCalledWith(
        dto,
        expect.objectContaining({ sub: 10 }),
      );
    });
  });

  describe('Notifications API', () => {
    it('allows an unverified student to list notifications', async () => {
      activeVerificationStatus = 'PENDING_VERIFICATION';
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(notificationsService.listForUser).toHaveBeenCalledWith(10);
    });

    it('marks all notifications read for the authenticated user', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .patch('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(notificationsService.markAllRead).toHaveBeenCalledWith(10);
    });
  });

  describe('Submissions API', () => {
    it('lists submissions belonging to the authenticated student', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/submissions/mine')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(submissionsService.listMine).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 10, role: 'STUDENT' }),
      );
    });

    it('allows an instructor to grade a submission', async () => {
      const accessToken = await authenticatedRequest('INSTRUCTOR');
      const dto = { score: 90, feedback: 'Good work' };

      await request(app.getHttpServer())
        .patch('/api/v1/submissions/41/grade')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(dto)
        .expect(200);

      expect(submissionsService.grade).toHaveBeenCalledWith(
        41,
        dto,
        expect.objectContaining({ role: 'INSTRUCTOR' }),
      );
    });

    it('rejects a student attempting to grade a submission', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .patch('/api/v1/submissions/41/grade')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ score: 90 })
        .expect(403);

      expect(submissionsService.grade).not.toHaveBeenCalled();
    });
  });

  describe('Users and Profiles API', () => {
    it('passes the authenticated actor to GET /users', async () => {
      const accessToken = await authenticatedRequest('ADMIN');

      await request(app.getHttpServer())
        .get('/api/v1/users?role=STUDENT')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(usersService.list).toHaveBeenCalledWith(
        'STUDENT',
        expect.objectContaining({ role: 'ADMIN' }),
      );
    });

    it('allows a student to access their own profile', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/profiles/10')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(usersService.getProfile).toHaveBeenCalledWith(10);
    });

    it('rejects a student attempting to access another profile', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .get('/api/v1/profiles/20')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      expect(usersService.getProfile).not.toHaveBeenCalled();
    });

    it('rejects a student attempting to update another profile', async () => {
      const accessToken = await authenticatedRequest('STUDENT');

      await request(app.getHttpServer())
        .patch('/api/v1/profiles/20')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ first_name: 'Updated' })
        .expect(403);

      expect(usersService.updateProfile).not.toHaveBeenCalled();
    });
  });
});
