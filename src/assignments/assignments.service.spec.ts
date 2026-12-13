import {
  AssignmentsService,
} from './assignments.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

describe('AssignmentsService', () => {
  let service: AssignmentsService;
  let prisma: any;
  let notifications: any;

  const instructor = { sub: 10, role: 'INSTRUCTOR' };
  const student = { sub: 20, role: 'STUDENT' };
  const admin = { sub: 1, role: 'ADMIN' };

  const course = {
    id: 1,
    courseCode: 'CS101',
    title: 'Introduction to Computing',
    instructors: [
      { id: 100, instructorId: 10, sectionName: 'A' },
      { id: 101, instructorId: 11, sectionName: 'B' },
    ],
  };

  const assignment = {
    id: 5,
    courseId: 1,
    sectionId: 100,
    coId: 2,
    moduleId: null,
    title: 'First Activity',
    description: 'Description',
    category: 'ACTIVITY',
    domainTag: 'C/P',
    maxScore: 20,
    passingScore: 12,
    weightPercentage: 25,
    dueDate: new Date('2026-12-20T00:00:00.000Z'),
    course: {
      courseCode: 'CS101',
      title: 'Introduction to Computing',
    },
    section: { id: 100, sectionName: 'A' },
    outcome: {
      coCode: 'CO1',
      description: 'Learning outcome',
      targetPct: 60,
      weightPct: 40,
    },
    module: null,
    rubrics: [],
    submissions: [],
  };

  const makeAssignment = (overrides: any = {}) => ({
    ...assignment,
    ...overrides,
  });

  beforeEach(() => {
    prisma = {
      course: {
        findUnique: jest.fn(),
      },
      enrollment: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      assignment: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      courseInstructor: {
        findMany: jest.fn(),
      },
      courseOutcome: {
        findFirst: jest.fn(),
      },
      courseModule: {
        findFirst: jest.fn(),
      },
      assignmentRubric: {
        deleteMany: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    notifications = {
      createForMany: jest.fn().mockResolvedValue(undefined),
    };

    service = new AssignmentsService(prisma, notifications);
  });

  describe('listForCourse', () => {
    it('should list assignments for an existing course', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.assignment.findMany.mockResolvedValue([
        makeAssignment(),
      ]);

      const result = await service.listForCourse(1, admin);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(5);
      expect(result[0].course_id).toBe(1);
      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 1 },
        }),
      );
    });

    it('should throw when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.listForCourse(999, admin),
      ).rejects.toThrow(NotFoundException);
    });

    it('should restrict instructors to their assigned section', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.assignment.findMany.mockResolvedValue([]);

      await service.listForCourse(1, instructor);

      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 1, sectionId: 100 },
        }),
      );
    });

    it('should reject an instructor who does not handle the requested section', async () => {
      prisma.course.findUnique.mockResolvedValue(course);

      await expect(
        service.listForCourse(1, instructor, 101),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should use the requested section for an instructor who owns it', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.assignment.findMany.mockResolvedValue([]);

      await service.listForCourse(1, instructor, 100);

      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 1, sectionId: 100 },
        }),
      );
    });

    it('should require an approved enrollment for students', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.listForCourse(1, student),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should restrict students to their enrolled section', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.enrollment.findUnique.mockResolvedValue({
        enrollmentStatus: 'APPROVED',
        sectionId: 100,
      });
      prisma.assignment.findMany.mockResolvedValue([
        makeAssignment(),
      ]);

      await service.listForCourse(1, student);

      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { courseId: 1, sectionId: 100 },
        }),
      );
    });

    it('should reject students with pending enrollment', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.enrollment.findUnique.mockResolvedValue({
        enrollmentStatus: 'PENDING',
        sectionId: 100,
      });

      await expect(
        service.listForCourse(1, student),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return an empty array when no assignments exist', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.assignment.findMany.mockResolvedValue([]);

      const result = await service.listForCourse(1, admin);

      expect(result).toEqual([]);
    });

    it('should map assignment weights and submission counts', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.assignment.findMany.mockResolvedValue([
        makeAssignment({
          submissions: [
            { id: 1, submissionStatus: 'GRADED' },
            { id: 2, submissionStatus: 'SUBMITTED' },
          ],
        }),
      ]);

      const result = await service.listForCourse(1, admin);

      expect(result[0].weight_percentage).toBe(25);
      expect(result[0].final_weight_pct).toBe(10);
      expect(result[0].submission_count).toBe(2);
      expect(result[0].ungraded_count).toBe(1);
    });

    it('should include the current student submission in the mapped result', async () => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.enrollment.findUnique.mockResolvedValue({
        enrollmentStatus: 'APPROVED',
        sectionId: 100,
      });
      prisma.assignment.findMany.mockResolvedValue([
        makeAssignment({
          submissions: [
            {
              id: 50,
              studentId: 20,
              assignmentId: 5,
              submissionStatus: 'SUBMITTED',
              rawScore: null,
              percentageScore: null,
              rubricScores: [],
              attachments: [],
              histories: [],
            },
          ],
        }),
      ]);

      const result = await service.listForCourse(1, student);

      expect(result[0].my_submission).toEqual(
        expect.objectContaining({
          id: 50,
          student_id: 20,
          submission_status: 'SUBMITTED',
        }),
      );
    });
  });

  describe('getOne', () => {
    it('should return an assignment by ID', async () => {
      prisma.assignment.findUnique.mockResolvedValue(
        makeAssignment(),
      );

      const result = await service.getOne(5, admin);

      expect(result.id).toBe(5);
      expect(prisma.assignment.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 5 },
        }),
      );
    });

    it('should throw when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.getOne(999, admin),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject an instructor who does not own the assignment section', async () => {
      prisma.assignment.findUnique.mockResolvedValue(
        makeAssignment({
          course: {
            instructors: [
              { id: 101, instructorId: 11 },
            ],
          },
        }),
      );

      await expect(
        service.getOne(5, instructor),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow the instructor who owns the assignment section', async () => {
      prisma.assignment.findUnique.mockResolvedValue(
        makeAssignment({
          course: {
            instructors: [
              { id: 100, instructorId: 10 },
            ],
          },
        }),
      );

      const result = await service.getOne(5, instructor);

      expect(result.id).toBe(5);
    });

    it('should require students to have approved enrollment', async () => {
      prisma.assignment.findUnique.mockResolvedValue(
        makeAssignment(),
      );
      prisma.enrollment.findUnique.mockResolvedValue(null);

      await expect(
        service.getOne(5, student),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject students enrolled in a different section', async () => {
      prisma.assignment.findUnique.mockResolvedValue(
        makeAssignment(),
      );
      prisma.enrollment.findUnique.mockResolvedValue({
        enrollmentStatus: 'APPROVED',
        sectionId: 101,
      });

      await expect(
        service.getOne(5, student),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('upcoming', () => {
    it('should return no assignments when a student has no approved enrollments', async () => {
      prisma.enrollment.findMany.mockResolvedValue([]);

      const result = await service.upcoming(student);

      expect(result).toEqual([]);
      expect(prisma.assignment.findMany).not.toHaveBeenCalled();
    });

    it('should filter student assignments by approved enrollments', async () => {
      prisma.enrollment.findMany.mockResolvedValue([
        { courseId: 1, sectionId: 100 },
        { courseId: 2, sectionId: null },
      ]);
      prisma.assignment.findMany.mockResolvedValue([]);

      await service.upcoming(student);

      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { courseId: 1, sectionId: 100 },
              { courseId: 2 },
            ],
          },
        }),
      );
    });

    it('should return no assignments when an instructor owns no sections', async () => {
      prisma.courseInstructor.findMany.mockResolvedValue([]);

      const result = await service.upcoming(instructor);

      expect(result).toEqual([]);
      expect(prisma.assignment.findMany).not.toHaveBeenCalled();
    });

    it('should filter instructor assignments by owned section IDs', async () => {
      prisma.courseInstructor.findMany.mockResolvedValue([
        { id: 100 },
        { id: 101 },
      ]);
      prisma.assignment.findMany.mockResolvedValue([]);

      await service.upcoming(instructor);

      expect(prisma.assignment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { sectionId: { in: [100, 101] } },
        }),
      );
    });

    it('should return upcoming assignment summary fields', async () => {
      prisma.assignment.findMany.mockResolvedValue([
        {
          id: 5,
          courseId: 1,
          sectionId: 100,
          course: {
            courseCode: 'CS101',
            title: 'Computing',
          },
          section: { sectionName: 'A' },
          outcome: { coCode: 'CO1' },
          title: 'Activity',
          category: 'ACTIVITY',
          maxScore: 20,
          dueDate: assignment.dueDate,
          submissions: [
            {
              submissionStatus: 'SUBMITTED',
              rawScore: null,
            },
          ],
        },
      ]);

      const result = await service.upcoming(admin);

      expect(result[0]).toEqual(
        expect.objectContaining({
          id: 5,
          course_id: 1,
          course_code: 'CS101',
          co_code: 'CO1',
          submission_status: 'SUBMITTED',
          raw_score: null,
        }),
      );
    });
  });

  describe('create', () => {
    const validDto = {
      title: 'New Activity',
      description: 'Activity description',
      co_id: 2,
      max_score: 20,
      passing_score: 12,
      weight_percentage: 25,
      due_date: '2026-12-20T00:00:00.000Z',
      category: 'ACTIVITY',
      rubrics: [
        {
          criterion_title: 'Knowledge',
          max_points: 10,
        },
        {
          criterion_title: 'Application',
          max_points: 10,
        },
      ],
    };

    beforeEach(() => {
      prisma.course.findUnique.mockResolvedValue(course);
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 2,
        courseId: 1,
        coCode: 'CO1',
      });
      prisma.assignment.create.mockResolvedValue(
        makeAssignment(),
      );
      prisma.enrollment.findMany.mockResolvedValue([
        {
          studentId: 20,
          sectionId: 100,
          facultyInChargeId: 10,
          section: { id: 100 },
        },
      ]);
    });

    it('should create an assignment for the instructor-owned section', async () => {
      const result = await service.create(1, validDto, instructor);

      expect(result.id).toBe(5);
      expect(prisma.assignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            courseId: 1,
            sectionId: 100,
            coId: 2,
            title: 'New Activity',
            maxScore: 20,
            passingScore: 12,
          }),
        }),
      );
    });

    it('should create notifications for students in the section', async () => {
      await service.create(1, validDto, instructor);

      expect(notifications.createForMany).toHaveBeenCalledWith(
        [20],
        expect.objectContaining({
          type: 'NEW_ASSIGNMENT',
          link: '/assignments/5',
        }),
      );
    });

    it('should accept camelCase fields', async () => {
      const dto = {
        title: 'Camel Activity',
        coId: 2,
        maxScore: 20,
        passingScore: 10,
        weightPercentage: 30,
        dueDate: '2026-12-20',
      };

      await service.create(1, dto, instructor);

      expect(prisma.assignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'Camel Activity',
            coId: 2,
            maxScore: 20,
          }),
        }),
      );
    });

    it('should throw when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.create(999, validDto, instructor),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject non-instructors', async () => {
      await expect(
        service.create(1, validDto, admin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject instructors who do not own the requested section', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, section_id: 101 },
          instructor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject titles shorter than three characters', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, title: 'AB' },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an outcome that does not belong to the course', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue(null);

      await expect(
        service.create(1, validDto, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject a module that does not belong to the selected section', async () => {
      prisma.courseModule.findFirst.mockResolvedValue({
        id: 3,
        courseId: 1,
        sectionId: 101,
      });

      await expect(
        service.create(
          1,
          { ...validDto, module_id: 3 },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid assignment category', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, category: 'INVALID' },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject a non-positive or non-integer maximum score', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, max_score: 0 },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          1,
          { ...validDto, max_score: 20.5 },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject a passing score outside the allowed range', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, passing_score: 21 },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid due date', async () => {
      await expect(
        service.create(
          1,
          { ...validDto, due_date: 'not-a-date' },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject rubric points that do not equal the maximum score', async () => {
      await expect(
        service.create(
          1,
          {
            ...validDto,
            rubrics: [{ criterion_title: 'Knowledge', max_points: 5 }],
          },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should use default passing score and weight when omitted', async () => {
      const dto = {
        title: 'Default Activity',
        co_id: 2,
        max_score: 10,
        due_date: '2026-12-20',
      };

      await service.create(1, dto, instructor);

      expect(prisma.assignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            passingScore: 6,
            weightPercentage: 25,
            category: 'ACTIVITY',
          }),
        }),
      );
    });
  });

  describe('update', () => {
    const existing = {
      ...makeAssignment(),
      course: {
        ...course,
        instructors: [
          { id: 100, instructorId: 10 },
        ],
      },
      submissions: [],
      rubrics: [],
    };

    beforeEach(() => {
      prisma.assignment.findUnique.mockResolvedValue(existing);
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 2,
        courseId: 1,
      });
      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          assignmentRubric: {
            deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
          },
          assignment: {
            update: jest.fn().mockResolvedValue(
              makeAssignment({ title: 'Updated Activity' }),
            ),
          },
        }),
      );
    });

    it('should update an assignment owned by the instructor', async () => {
      const result = await service.update(
        5,
        { title: 'Updated Activity' },
        instructor,
      );

      expect(result.title).toBe('Updated Activity');
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('should throw when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.update(999, { title: 'Updated' }, instructor),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject an instructor who does not own the assignment', async () => {
      await expect(
        service.update(5, { title: 'Updated' }, {
          sub: 99,
          role: 'INSTRUCTOR',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject non-instructors', async () => {
      await expect(
        service.update(5, { title: 'Updated' }, admin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject a title shorter than three characters', async () => {
      await expect(
        service.update(5, { title: 'AB' }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid course outcome', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue(null);

      await expect(
        service.update(5, { title: 'Updated' }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid module', async () => {
      prisma.courseModule.findFirst.mockResolvedValue(null);

      await expect(
        service.update(5, { module_id: 999 }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid category', async () => {
      await expect(
        service.update(5, { category: 'INVALID' }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject an invalid maximum score', async () => {
      await expect(
        service.update(5, { max_score: 0 }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject a passing score greater than the maximum score', async () => {
      await expect(
        service.update(5, { passing_score: 21 }, instructor),
      ).rejects.toThrow(BadRequestException);
    });

    it('should prevent changing maximum score after a submission is graded', async () => {
      prisma.assignment.findUnique.mockResolvedValue({
        ...existing,
        submissions: [{ id: 1, submissionStatus: 'GRADED' }],
      });

      await expect(
        service.update(5, { max_score: 30 }, instructor),
      ).rejects.toThrow(ConflictException);
    });

    it('should prevent replacing rubrics after a submission is graded', async () => {
      prisma.assignment.findUnique.mockResolvedValue({
        ...existing,
        submissions: [{ id: 1, submissionStatus: 'GRADED' }],
      });

      await expect(
        service.update(
          5,
          { rubrics: [{ criterion_title: 'New', max_points: 20 }] },
          instructor,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject an invalid due date', async () => {
      await expect(
        service.update(
          5,
          { due_date: 'invalid-date' },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject replacement rubrics whose points do not equal max score', async () => {
      await expect(
        service.update(
          5,
          { rubrics: [{ criterion_title: 'Knowledge', max_points: 5 }] },
          instructor,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should delete existing rubrics inside the transaction when replacing them', async () => {
      const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
      const update = jest.fn().mockResolvedValue(makeAssignment());

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          assignmentRubric: { deleteMany },
          assignment: { update },
        }),
      );

      await service.update(
        5,
        {
          rubrics: [
            { criterion_title: 'Knowledge', max_points: 10 },
            { criterion_title: 'Application', max_points: 10 },
          ],
        },
        instructor,
      );

      expect(deleteMany).toHaveBeenCalledWith({
        where: { assignmentId: 5 },
      });
      expect(update).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    const existing = {
      id: 5,
      title: 'First Activity',
      sectionId: 100,
      course: {
        instructors: [
          { id: 100, instructorId: 10 },
        ],
      },
      submissions: [],
    };

    it('should delete an assignment with no submissions', async () => {
      prisma.assignment.findUnique.mockResolvedValue(existing);
      prisma.assignment.delete.mockResolvedValue(existing);

      const result = await service.remove(5, instructor);

      expect(result).toEqual({
        message: 'Assignment deleted.',
      });
      expect(prisma.assignment.delete).toHaveBeenCalledWith({
        where: { id: 5 },
      });
    });

    it('should throw when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.remove(999, instructor),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject an instructor who does not own the assignment', async () => {
      prisma.assignment.findUnique.mockResolvedValue(existing);

      await expect(
        service.remove(5, {
          sub: 99,
          role: 'INSTRUCTOR',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject non-instructors', async () => {
      prisma.assignment.findUnique.mockResolvedValue(existing);

      await expect(
        service.remove(5, admin),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should prevent deletion when submissions exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue({
        ...existing,
        submissions: [{ id: 1 }, { id: 2 }],
      });

      await expect(
        service.remove(5, instructor),
      ).rejects.toThrow(ConflictException);

      expect(prisma.assignment.delete).not.toHaveBeenCalled();
    });
  });
});
