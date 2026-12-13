import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { EnrollmentsService } from './enrollments.service';

describe('EnrollmentsService', () => {
  let service: EnrollmentsService;
  let prisma: any;
  let notifications: any;

  const student = {
    id: 10,
    email: 'student@example.com',
    role: 'STUDENT',
    isActive: true,
    verificationStatus: 'VERIFIED',
    profile: {
      firstName: 'Jane',
      lastName: 'Doe',
      institutionalId: '2026-001',
      programOrTitle: 'BSIT',
    },
  };

  const instructor = {
    id: 20,
    email: 'instructor@example.com',
    role: 'INSTRUCTOR',
    profile: {
      firstName: 'John',
      lastName: 'Smith',
    },
  };

  const course = {
    id: 100,
    courseCode: 'CS101',
    title: 'Introduction to Computing',
    instructorId: 20,
    joinCode: 'COURSE1',
    instructors: [
      {
        id: 5,
        instructorId: 20,
        sectionName: 'Section A',
        isPrimary: true,
        instructor,
      },
    ],
  };

  const enrollment = {
    id: 1,
    studentId: 10,
    courseId: 100,
    sectionId: 5,
    facultyInChargeId: 20,
    enrollmentStatus: 'APPROVED',
    statusReason: null,
    enrolledAt: new Date('2026-01-01'),
    finalGrade: null,
    finalGradeStatus: null,
    gradeRemarks: null,
    gradedById: null,
    gradedAt: null,
    student,
    course,
    section: {
      id: 5,
      sectionName: 'Section A',
      instructorId: 20,
    },
    facultyInCharge: instructor,
    gradedBy: null,
  };

  const studentActor = {
    sub: 10,
    role: 'STUDENT',
  };

  const instructorActor = {
    sub: 20,
    role: 'INSTRUCTOR',
  };

  beforeEach(() => {
    prisma = {
      enrollment: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      course: {
        findUnique: jest.fn(),
      },
      courseInstructor: {
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
    };

    notifications = {
      create: jest.fn().mockResolvedValue(undefined),
    };

    service = new EnrollmentsService(prisma, notifications);
  });

  describe('list', () => {
    it('returns mapped enrollment records', async () => {
      prisma.enrollment.findMany.mockResolvedValue([enrollment]);

      const result = await service.list({ sub: 10, role: 'ADMIN' });

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 1,
        student_id: 10,
        course_id: 100,
        student_name: 'Jane Doe',
        course_code: 'CS101',
        course_title: 'Introduction to Computing',
        section_name: 'Section A',
      });
    });

    it('filters records by course ID', async () => {
      prisma.enrollment.findMany.mockResolvedValue([]);

      await service.list({ sub: 1, role: 'ADMIN' }, 100);

      expect(prisma.enrollment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 100 },
        }),
      );
    });

    it('restricts student listings to their own enrollments', async () => {
      prisma.enrollment.findMany.mockResolvedValue([]);

      await service.list(studentActor);

      expect(prisma.enrollment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { studentId: 10 },
        }),
      );
    });

    it('restricts instructor listings to assigned sections and legacy enrollments', async () => {
      prisma.enrollment.findMany.mockResolvedValue([]);

      await service.list(instructorActor);

      expect(prisma.enrollment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { section: { instructorId: 20 } },
              { sectionId: null, facultyInChargeId: 20 },
            ],
          },
        }),
      );
    });

    it('returns an empty array when no records exist', async () => {
      prisma.enrollment.findMany.mockResolvedValue([]);

      await expect(
        service.list({ sub: 1, role: 'ADMIN' }),
      ).resolves.toEqual([]);
    });
  });

  describe('requestEnrollment', () => {
    beforeEach(() => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.user.findUnique.mockResolvedValue(student);
      prisma.enrollment.findUnique.mockResolvedValue(null);
      prisma.enrollment.create.mockResolvedValue(enrollment);
    });

    it('allows a student to request enrollment', async () => {
      const result = await service.requestEnrollment(
        { courseId: 100 },
        studentActor,
      );

      expect(prisma.enrollment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            studentId: 10,
            courseId: 100,
            sectionId: 5,
            facultyInChargeId: 20,
            enrollmentStatus: 'PENDING',
          }),
        }),
      );

      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'ENROLLMENT_REQUEST',
        }),
      );

      expect(result.id).toBe(1);
    });

    it('allows an assigned instructor to enroll a student directly', async () => {
      await service.requestEnrollment(
        { courseId: 100, studentId: 10 },
        instructorActor,
      );

      expect(prisma.enrollment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            enrollmentStatus: 'APPROVED',
            studentId: 10,
          }),
        }),
      );

      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'ENROLLMENT_APPROVED',
        }),
      );
    });

    it('accepts snake_case request fields', async () => {
      await service.requestEnrollment(
        { course_id: 100, student_id: 10 },
        { sub: 1, role: 'ADMIN' },
      );

      expect(prisma.enrollment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            courseId: 100,
            studentId: 10,
          }),
        }),
      );
    });

    it('rejects missing course or student IDs', async () => {
      await expect(
        service.requestEnrollment({}, studentActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a nonexistent course', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.requestEnrollment({ courseId: 999 }, studentActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects an instructor who is not assigned to the course', async () => {
      prisma.course.findUnique.mockResolvedValue({
        ...course,
        instructors: [],
      });

      await expect(
        service.requestEnrollment(
          { courseId: 100, studentId: 10 },
          instructorActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects an instructor requesting another instructor section', async () => {
      prisma.course.findUnique.mockResolvedValue({
        ...course,
        instructors: [
          {
            id: 6,
            instructorId: 30,
            sectionName: 'Section B',
            isPrimary: true,
          },
        ],
      });

      await expect(
        service.requestEnrollment(
          { courseId: 100, studentId: 10, sectionId: 6 },
          instructorActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects a section that does not belong to the course', async () => {
      await expect(
        service.requestEnrollment(
          { courseId: 100, sectionId: 999 },
          studentActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an inactive or unverified student', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...student,
        isActive: false,
      });

      await expect(
        service.requestEnrollment({ courseId: 100 }, studentActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an existing pending enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'PENDING',
      });

      await expect(
        service.requestEnrollment({ courseId: 100 }, studentActor),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects changes after a final grade has been recorded', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'GRADED',
      });

      await expect(
        service.requestEnrollment({ courseId: 100 }, studentActor),
      ).rejects.toThrow(ConflictException);
    });

    it('reactivates a rejected enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'REJECTED',
        statusReason: 'Previous rejection',
      });

      prisma.enrollment.update.mockResolvedValue(enrollment);

      await service.requestEnrollment(
        { courseId: 100 },
        studentActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            enrollmentStatus: 'PENDING',
            statusReason: null,
          }),
        }),
      );
    });
  });

  describe('joinByCode', () => {
    beforeEach(() => {
      prisma.courseInstructor.findUnique.mockResolvedValue({
        ...course.instructors[0],
        course,
        instructor,
      });

      prisma.user.findUnique.mockResolvedValue(student);
      prisma.enrollment.findUnique.mockResolvedValue(null);
      prisma.enrollment.create.mockResolvedValue(enrollment);
    });

    it('joins a course using a section join code', async () => {
      const result = await service.joinByCode(
        { join_code: ' section1 ' },
        studentActor,
      );

      expect(prisma.courseInstructor.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { joinCode: 'SECTION1' },
        }),
      );

      expect(prisma.enrollment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            enrollmentStatus: 'APPROVED',
            studentId: 10,
            courseId: 100,
          }),
        }),
      );

      expect(result.id).toBe(1);
    });

    it('falls back to a course join code', async () => {
      prisma.courseInstructor.findUnique.mockResolvedValue(null);

      prisma.course.findUnique.mockResolvedValue(course);

      await service.joinByCode(
        { joinCode: 'course1' },
        studentActor,
      );

      expect(prisma.course.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { joinCode: 'COURSE1' },
        }),
      );

      expect(prisma.enrollment.create).toHaveBeenCalled();
    });

    it('rejects an invalid join code', async () => {
      await expect(
        service.joinByCode({ join_code: 'ab' }, studentActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an unknown join code', async () => {
      prisma.courseInstructor.findUnique.mockResolvedValue(null);
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.joinByCode(
          { join_code: 'UNKNOWN' },
          studentActor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a student already enrolled in the course', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'APPROVED',
      });

      await expect(
        service.joinByCode(
          { join_code: 'SECTION1' },
          studentActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects joining after a final grade is recorded', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'PENDING',
        finalGradeStatus: 'GRADED',
      });

      await expect(
        service.joinByCode(
          { join_code: 'SECTION1' },
          studentActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('notifies the faculty after a successful join', async () => {
      await service.joinByCode(
        { join_code: 'SECTION1' },
        studentActor,
      );

      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'ENROLLMENT_JOIN_CODE',
        }),
      );
    });
  });

  describe('updateStatus', () => {
    beforeEach(() => {
      prisma.enrollment.findUnique.mockResolvedValue(enrollment);
      prisma.enrollment.update.mockResolvedValue(enrollment);
    });

    it('updates an enrollment status', async () => {
      await service.updateStatus(
        1,
        { enrollmentStatus: 'APPROVED' },
        instructorActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: expect.objectContaining({
            enrollmentStatus: 'APPROVED',
            facultyInChargeId: 20,
          }),
        }),
      );
    });

    it('supports snake_case status fields', async () => {
      await service.updateStatus(
        1,
        { enrollment_status: 'REJECTED', status_reason: 'Incomplete requirements' },
        instructorActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            enrollmentStatus: 'REJECTED',
            statusReason: 'Incomplete requirements',
          }),
        }),
      );
    });

    it('rejects a missing enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.updateStatus(999, {}, instructorActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a student attempting to update enrollment status', async () => {
      await expect(
        service.updateStatus(1, {}, studentActor),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects an instructor who does not own the section', async () => {
      await expect(
        service.updateStatus(
          1,
          {},
          { sub: 30, role: 'INSTRUCTOR' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects invalid enrollment statuses', async () => {
      await expect(
        service.updateStatus(
          1,
          { enrollmentStatus: 'INVALID' },
          instructorActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects status changes after a final grade', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'GRADED',
      });

      await expect(
        service.updateStatus(
          1,
          { enrollmentStatus: 'REJECTED' },
          instructorActor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('notifies the student after a status update', async () => {
      await service.updateStatus(
        1,
        { enrollmentStatus: 'APPROVED' },
        instructorActor,
      );

      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'ENROLLMENT_APPROVED',
        }),
      );
    });
  });

  describe('assignSection', () => {
    beforeEach(() => {
      prisma.enrollment.findUnique.mockResolvedValue(enrollment);
      prisma.enrollment.update.mockResolvedValue(enrollment);
    });

    it('assigns an enrollment to a valid section', async () => {
      const result = await service.assignSection(
        1,
        { section_id: 5 },
        { sub: 1, role: 'ADMIN' },
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            sectionId: 5,
            facultyInChargeId: 20,
          },
        }),
      );

      expect(result.id).toBe(1);
    });

    it('rejects a missing enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.assignSection(999, { section_id: 5 }, {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a missing section ID', async () => {
      await expect(
        service.assignSection(1, {}, {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a section belonging to another course', async () => {
      await expect(
        service.assignSection(1, { section_id: 999 }, {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects reassignment after a final grade', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'GRADED',
      });

      await expect(
        service.assignSection(1, { section_id: 5 }, {}),
      ).rejects.toThrow(ConflictException);
    });

    it('notifies the student and assigned instructor', async () => {
      await service.assignSection(1, { section_id: 5 }, {});

      expect(notifications.create).toHaveBeenCalledTimes(2);
      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'SECTION_ASSIGNED',
        }),
      );
      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'SECTION_STUDENT_ASSIGNED',
        }),
      );
    });
  });

  describe('withdraw', () => {
    beforeEach(() => {
      prisma.enrollment.findUnique.mockResolvedValue(enrollment);
      prisma.enrollment.update.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'WITHDRAWN',
      });
    });

    it('allows a student to withdraw their own approved enrollment', async () => {
      const result = await service.withdraw(
        1,
        { reason: 'Schedule conflict' },
        studentActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            enrollmentStatus: 'WITHDRAWN',
            statusReason: 'Schedule conflict',
          },
        }),
      );

      expect(result.enrollment_status).toBe('WITHDRAWN');
    });

    it('rejects a missing enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.withdraw(999, {}, studentActor),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents students from withdrawing another student enrollment', async () => {
      await expect(
        service.withdraw(1, {}, { sub: 99, role: 'STUDENT' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects withdrawal of a non-approved enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'PENDING',
      });

      await expect(
        service.withdraw(1, {}, studentActor),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects withdrawal after a final grade', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'GRADED',
      });

      await expect(
        service.withdraw(1, {}, studentActor),
      ).rejects.toThrow(ConflictException);
    });

    it('uses a default withdrawal reason when none is provided', async () => {
      await service.withdraw(1, {}, studentActor);

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            statusReason: 'Student initiated withdrawal.',
          }),
        }),
      );
    });

    it('notifies the faculty after withdrawal', async () => {
      await service.withdraw(1, {}, studentActor);

      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'ENROLLMENT_WITHDRAWN',
        }),
      );
    });
  });

  describe('recordFinalGrade', () => {
    beforeEach(() => {
      prisma.enrollment.findUnique.mockResolvedValue(enrollment);
      prisma.enrollment.update.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'GRADED',
        finalGrade: 1.5,
        gradedBy: instructor,
      });
    });

    it('records a valid numerical final grade', async () => {
      const result = await service.recordFinalGrade(
        1,
        {
          status: 'GRADED',
          finalGrade: 1.5,
          gradeRemarks: 'Excellent performance',
        },
        instructorActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            finalGradeStatus: 'GRADED',
            finalGrade: 1.5,
            gradeRemarks: 'Excellent performance',
            gradedById: 20,
          }),
        }),
      );

      expect(result.final_grade).toBe(1.5);
    });

    it('records an INC grade without a numerical grade', async () => {
      prisma.enrollment.update.mockResolvedValue({
        ...enrollment,
        finalGradeStatus: 'INC',
        finalGrade: null,
        gradedBy: instructor,
      });

      await service.recordFinalGrade(
        1,
        { status: 'INC', gradeRemarks: 'Incomplete requirements' },
        instructorActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            finalGradeStatus: 'INC',
            finalGrade: null,
          }),
        }),
      );
    });

    it('rejects a missing enrollment', async () => {
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.recordFinalGrade(
          999,
          { status: 'GRADED', finalGrade: 1.5 },
          instructorActor,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects unauthorized instructors', async () => {
      await expect(
        service.recordFinalGrade(
          1,
          { status: 'GRADED', finalGrade: 1.5 },
          { sub: 30, role: 'INSTRUCTOR' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects non-instructor actors', async () => {
      await expect(
        service.recordFinalGrade(
          1,
          { status: 'GRADED', finalGrade: 1.5 },
          { sub: 10, role: 'STUDENT' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects final grades for non-approved enrollments', async () => {
      prisma.enrollment.findUnique.mockResolvedValue({
        ...enrollment,
        enrollmentStatus: 'PENDING',
      });

      await expect(
        service.recordFinalGrade(
          1,
          { status: 'GRADED', finalGrade: 1.5 },
          instructorActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid grade statuses', async () => {
      await expect(
        service.recordFinalGrade(
          1,
          { status: 'INVALID' },
          instructorActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([0.9, 5.1, 'invalid', null])(
      'rejects an invalid numerical grade: %s',
      async (grade) => {
        await expect(
          service.recordFinalGrade(
            1,
            { status: 'GRADED', finalGrade: grade },
            instructorActor,
          ),
        ).rejects.toThrow(BadRequestException);
      },
    );

    it('rejects an INC status with a numerical grade', async () => {
      await expect(
        service.recordFinalGrade(
          1,
          { status: 'INC', finalGrade: 2.0 },
          instructorActor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('supports snake_case grade fields', async () => {
      await service.recordFinalGrade(
        1,
        { final_grade_status: 'GRADED', final_grade: 2.0 },
        instructorActor,
      );

      expect(prisma.enrollment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            finalGradeStatus: 'GRADED',
            finalGrade: 2,
          }),
        }),
      );
    });

    it('notifies the student after recording a final grade', async () => {
      await service.recordFinalGrade(
        1,
        { status: 'GRADED', finalGrade: 1.5 },
        instructorActor,
      );

      expect(notifications.create).toHaveBeenCalledWith(
        10,
        expect.objectContaining({
          type: 'FINAL_GRADE',
        }),
      );
    });
  });
});
