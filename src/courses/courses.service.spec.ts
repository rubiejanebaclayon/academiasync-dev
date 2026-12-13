import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CoursesService } from './courses.service';

describe('CoursesService', () => {
  let service: CoursesService;
  let prisma: any;
  let notifications: any;

  const instructor = { sub: 10, role: 'INSTRUCTOR' };
  const course = {
    id: 1,
    instructorId: 10,
    instructors: [
      { id: 100, instructorId: 10, isPrimary: true },
    ],
  };

  beforeEach(() => {
    prisma = {
      course: {
        findUnique: jest.fn().mockResolvedValue(course),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
      courseInstructor: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(),
      },
      courseModule: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      assignment: {
        updateMany: jest.fn(),
      },
      courseOutcome: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      courseAnnouncement: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      enrollment: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
      },
      courseIntervention: {
        upsert: jest.fn(),
      },
      $transaction: jest.fn(async (callback: any) =>
        callback({
          assignment: {
            updateMany: prisma.assignment.updateMany,
          },
          courseModule: {
            delete: prisma.courseModule.delete,
          },
        }),
      ),
    };

    notifications = {
      createMany: jest.fn(),
      createForMany: jest.fn(),
      create: jest.fn(),
      notify: jest.fn(),
    };

    service = new CoursesService(prisma, notifications);
  });

  describe('instructor authorization', () => {
    it('throws when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.createModule(1, { title: 'Module One' }, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents an administrator from using instructor-only module creation', async () => {
      await expect(
        service.createModule(
          1,
          { title: 'Module One' },
          { sub: 99, role: 'ADMIN' },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents an unassigned instructor from creating a module', async () => {
      prisma.course.findUnique.mockResolvedValue({
        id: 1,
        instructorId: 20,
        instructors: [],
      });

      await expect(
        service.createModule(1, { title: 'Module One' }, instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('createModule', () => {
    it('creates a module with the supplied title', async () => {
      const created = {
        id: 5,
        courseId: 1,
        sectionId: 100,
        title: 'Module One',
        summary: null,
        sequenceOrder: 1,
        isPublished: true,
      };
      prisma.courseModule.create.mockResolvedValue(created);

      const result = await service.createModule(
        1,
        { title: 'Module One' },
        instructor,
      );

      expect(prisma.courseModule.create).toHaveBeenCalled();
      expect(result).toEqual({
        id: 5,
        course_id: 1,
        section_id: 100,
        title: 'Module One',
        summary: null,
        sequence_order: 1,
        is_published: true,
      });
    });

    it('rejects a title shorter than three characters', async () => {
      await expect(
        service.createModule(1, { title: 'AB' }, instructor),
      ).rejects.toBeDefined();

      expect(prisma.courseModule.create).not.toHaveBeenCalled();
    });
  });

  describe('updateModule', () => {
    it('updates an existing module', async () => {
      const existing = {
        id: 5,
        courseId: 1,
        sectionId: 100,
        title: 'Old Module',
      };
      const updated = { ...existing, title: 'Updated Module' };

      prisma.courseModule.findFirst.mockResolvedValue(existing);
      prisma.courseModule.update.mockResolvedValue(updated);

      const result = await service.updateModule(
        1,
        5,
        { title: 'Updated Module' },
        instructor,
      );

      expect(prisma.courseModule.findFirst).toHaveBeenCalled();
      expect(prisma.courseModule.update).toHaveBeenCalled();
      expect(result).toEqual({
        id: 5,
        course_id: 1,
        section_id: 100,
        title: 'Updated Module',
        summary: undefined,
        sequence_order: undefined,
        is_published: undefined,
      });
    });

    it('rejects an update when the module does not exist in the course', async () => {
      prisma.courseModule.findFirst.mockResolvedValue(null);

      await expect(
        service.updateModule(
          1,
          999,
          { title: 'Updated Module' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.courseModule.update).not.toHaveBeenCalled();
    });

    it('rejects a title shorter than three characters', async () => {
      prisma.courseModule.findFirst.mockResolvedValue({
        id: 5,
        courseId: 1,
        sectionId: 100,
        title: 'Existing Module',
      });

      await expect(
        service.updateModule(1, 5, { title: 'AB' }, instructor),
      ).rejects.toBeDefined();

      expect(prisma.courseModule.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteModule', () => {
    it('rejects deletion when the module does not exist', async () => {
      prisma.courseModule.findFirst.mockResolvedValue(null);

      await expect(
        service.deleteModule(1, 999, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('deletes the module through a transaction', async () => {
      prisma.courseModule.findFirst.mockResolvedValue({
        id: 5,
        courseId: 1,
        sectionId: 100,
        title: 'Module One',
      });
      prisma.assignment.updateMany.mockResolvedValue({ count: 0 });
      prisma.courseModule.delete.mockResolvedValue({ id: 5 });

      await service.deleteModule(1, 5, instructor);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.assignment.updateMany).toHaveBeenCalled();
      expect(prisma.courseModule.delete).toHaveBeenCalled();
    });
  });

  describe('course outcome deletion', () => {
    it('rejects deletion when the outcome does not exist', async () => {
      prisma.courseOutcome.findUnique.mockResolvedValue(null);

      await expect(
        service.deleteOutcome(1, 7, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
  describe('createAnnouncement', () => {
    const announcementCourse = {
      ...course,
      courseCode: 'CS101',
      instructors: [
        { id: 100, instructorId: 10, isPrimary: true, sectionName: 'Section A' },
      ],
    };

    const author = {
      id: 10,
      role: 'INSTRUCTOR',
      profile: { firstName: 'Alex', lastName: 'Teacher' },
    };

    it('creates an announcement and notifies students in the instructor section', async () => {
      prisma.course.findUnique.mockResolvedValue(announcementCourse);

      prisma.courseAnnouncement.create.mockResolvedValue({
        id: 50,
        courseId: 1,
        sectionId: 100,
        authorId: 10,
        author,
        title: 'Class Update',
        content: 'Please read this update.',
        isPinned: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      prisma.enrollment.findMany.mockResolvedValue([
        { studentId: 21, sectionId: 100, facultyInChargeId: 10 },
        { studentId: 22, sectionId: 200, facultyInChargeId: 20 },
      ]);

      const result = await service.createAnnouncement(
        1,
        { title: 'Class Update', content: 'Please read this update.', isPinned: true },
        instructor,
      );

      expect(prisma.courseAnnouncement.create).toHaveBeenCalled();
      expect(notifications.createForMany).toHaveBeenCalledWith(
        [21],
        expect.objectContaining({ type: 'ANNOUNCEMENT' }),
      );
      expect(result.title).toBe('Class Update');
      expect(result.author_name).toBe('Alex Teacher');
      expect(result.section_id).toBe(100);
    });

    it('rejects an announcement title shorter than three characters', async () => {
      prisma.course.findUnique.mockResolvedValue(announcementCourse);

      await expect(
        service.createAnnouncement(
          1,
          { title: 'AB', content: 'Valid announcement content' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseAnnouncement.create).not.toHaveBeenCalled();
    });

    it('rejects announcement content shorter than five characters', async () => {
      prisma.course.findUnique.mockResolvedValue(announcementCourse);

      await expect(
        service.createAnnouncement(
          1,
          { title: 'Valid title', content: 'ABCD' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseAnnouncement.create).not.toHaveBeenCalled();
    });

    it('rejects an instructor who does not own the requested section', async () => {
      prisma.course.findUnique.mockResolvedValue(announcementCourse);

      await expect(
        service.createAnnouncement(
          1,
          { section_id: 999, title: 'Valid title', content: 'Valid content' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.courseAnnouncement.create).not.toHaveBeenCalled();
    });
  });

  describe('updateAnnouncement', () => {
    const existingAnnouncement = {
      id: 50,
      courseId: 1,
      sectionId: 100,
      authorId: 10,
      title: 'Old title',
      content: 'Old announcement content',
      isPinned: false,
    };

    it('updates an existing announcement', async () => {
      prisma.courseAnnouncement.findFirst.mockResolvedValue(existingAnnouncement);
      prisma.courseAnnouncement.update.mockResolvedValue({
        ...existingAnnouncement,
        title: 'Updated title',
        content: 'Updated announcement content',
        isPinned: true,
        author: {
          id: 10,
          role: 'INSTRUCTOR',
          profile: { firstName: 'Alex', lastName: 'Teacher' },
        },
      });

      const result = await service.updateAnnouncement(
        1,
        50,
        { title: 'Updated title', content: 'Updated announcement content', isPinned: true },
        instructor,
      );

      expect(prisma.courseAnnouncement.update).toHaveBeenCalled();
      expect(result.title).toBe('Updated title');
      expect(result.is_pinned).toBe(true);
    });

    it('rejects an update when the announcement does not exist', async () => {
      prisma.courseAnnouncement.findFirst.mockResolvedValue(null);

      await expect(
        service.updateAnnouncement(1, 999, {}, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.courseAnnouncement.update).not.toHaveBeenCalled();
    });

    it('rejects an updated title shorter than three characters', async () => {
      prisma.courseAnnouncement.findFirst.mockResolvedValue(existingAnnouncement);

      await expect(
        service.updateAnnouncement(1, 50, { title: 'AB' }, instructor),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseAnnouncement.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteAnnouncement', () => {
    it('deletes an existing announcement', async () => {
      prisma.courseAnnouncement.findFirst.mockResolvedValue({
        id: 50,
        courseId: 1,
        sectionId: 100,
      });

      prisma.courseAnnouncement.delete.mockResolvedValue({ id: 50 });

      const result = await service.deleteAnnouncement(1, 50, instructor);

      expect(prisma.courseAnnouncement.delete).toHaveBeenCalledWith({
        where: { id: 50 },
      });
      expect(result).toEqual({ message: 'Announcement deleted.' });
    });

    it('rejects deletion when the announcement does not exist', async () => {
      prisma.courseAnnouncement.findFirst.mockResolvedValue(null);

      await expect(
        service.deleteAnnouncement(1, 999, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.courseAnnouncement.delete).not.toHaveBeenCalled();
    });
  });

  describe('listOutcomes', () => {
    it('returns mapped course outcomes', async () => {
      prisma.courseOutcome.findMany.mockResolvedValue([
        {
          id: 7,
          courseId: 1,
          coCode: 'CO1',
          description: 'Understand programming',
          targetPct: 75,
          weightPct: 40,
          poMapping: 'PO1',
          domainTag: 'COGNITIVE',
          assignments: [{ id: 1 }, { id: 2 }],
        },
      ]);

      const result = await service.listOutcomes(1);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: 7,
        course_id: 1,
        co_code: 'CO1',
        description: 'Understand programming',
        target_pct: 75,
        weight_pct: 40,
        po_mapping: 'PO1',
        domain_tag: 'COGNITIVE',
        assignment_count: 2,
      });
    });
  });

  describe('createOutcome', () => {
    it('creates a valid course outcome', async () => {
      prisma.courseOutcome.findUnique.mockResolvedValue(null);
      prisma.courseOutcome.create.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        description: 'Understand programming',
        targetPct: 75,
        weightPct: 40,
        poMapping: 'PO1',
        domainTag: 'COGNITIVE',
      });

      const result = await service.createOutcome(
        1,
        {
          co_code: 'co1',
          description: 'Understand programming',
          target_pct: 75,
          weight_pct: 40,
          po_mapping: 'PO1',
          domain_tag: 'cognitive',
        },
        instructor,
      );

      expect(prisma.courseOutcome.create).toHaveBeenCalled();
      expect(result.co_code).toBe('CO1');
      expect(result.target_pct).toBe(75);
      expect(result.weight_pct).toBe(40);
    });

    it('rejects an invalid course outcome code', async () => {
      await expect(
        service.createOutcome(
          1,
          { co_code: 'A', description: 'Valid description' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseOutcome.create).not.toHaveBeenCalled();
    });

    it('rejects a target percentage above 100', async () => {
      await expect(
        service.createOutcome(
          1,
          { co_code: 'CO1', description: 'Valid description', target_pct: 101 },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseOutcome.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate outcome code', async () => {
      prisma.courseOutcome.findUnique.mockResolvedValue({ id: 99 });

      await expect(
        service.createOutcome(
          1,
          { co_code: 'CO1', description: 'Valid description' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.courseOutcome.create).not.toHaveBeenCalled();
    });
  });

  describe('updateOutcome', () => {
    it('updates an existing course outcome', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        description: 'Old description',
        targetPct: 60,
        weightPct: null,
        poMapping: null,
        domainTag: null,
        assignments: [{ id: 1 }],
      });

      prisma.courseOutcome.update.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        description: 'Updated description',
        targetPct: 80,
        weightPct: 30,
        poMapping: 'PO1',
        domainTag: 'COGNITIVE',
      });

      const result = await service.updateOutcome(
        1,
        7,
        {
          description: 'Updated description',
          target_pct: 80,
          weight_pct: 30,
          po_mapping: 'PO1',
          domain_tag: 'cognitive',
        },
        instructor,
      );

      expect(prisma.courseOutcome.update).toHaveBeenCalled();
      expect(result.description).toBe('Updated description');
      expect(result.target_pct).toBe(80);
      expect(result.assignment_count).toBe(1);
    });

    it('rejects an update when the outcome does not exist', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue(null);

      await expect(
        service.updateOutcome(1, 999, {}, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.courseOutcome.update).not.toHaveBeenCalled();
    });

    it('rejects an invalid target percentage', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        description: 'Valid description',
        targetPct: 60,
        weightPct: null,
        assignments: [],
      });

      await expect(
        service.updateOutcome(1, 7, { target_pct: 101 }, instructor),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.courseOutcome.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteOutcome', () => {
    it('rejects deletion when assignments are mapped to the outcome', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        assignments: [{ id: 1 }],
      });

      await expect(
        service.deleteOutcome(1, 7, instructor),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.courseOutcome.delete).not.toHaveBeenCalled();
    });

    it('deletes an outcome that has no mapped assignments', async () => {
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 7,
        courseId: 1,
        coCode: 'CO1',
        assignments: [],
      });

      const result = await service.deleteOutcome(1, 7, instructor);

      expect(prisma.courseOutcome.delete).toHaveBeenCalledWith({
        where: { id: 7 },
      });
      expect(result).toEqual({ message: 'Course Outcome deleted.' });
    });
  });

  describe('listCourses', () => {
    it('returns one course card for an instructor assigned to a section', async () => {
      prisma.course.findMany.mockResolvedValue([
        {
          id: 1,
          courseCode: 'CS101',
          title: 'Introduction to Computing',
          description: 'Basic computing concepts',
          academicTerm: 'AY 2025-2026',
          joinCode: 'COURSE1',
          instructorId: 10,
          instructors: [
            {
              id: 100,
              courseId: 1,
              instructorId: 10,
              sectionName: 'Section A',
              joinCode: 'SECTION1',
              isPrimary: true,
              instructor: {
                id: 10,
                email: 'instructor@example.com',
                profile: {
                  firstName: 'Test',
                  lastName: 'Instructor',
                  programOrTitle: 'Faculty',
                },
              },
            },
            {
              id: 101,
              courseId: 1,
              instructorId: 20,
              sectionName: 'Section B',
              joinCode: 'SECTION2',
              isPrimary: false,
              instructor: {
                id: 20,
                email: 'other@example.com',
                profile: {
                  firstName: 'Other',
                  lastName: 'Instructor',
                },
              },
            },
          ],
          enrollments: [
            {
              id: 1,
              studentId: 50,
              sectionId: 100,
              facultyInChargeId: 10,
              enrollmentStatus: 'APPROVED',
            },
            {
              id: 2,
              studentId: 51,
              sectionId: 101,
              facultyInChargeId: 20,
              enrollmentStatus: 'PENDING',
            },
          ],
          assignments: [
            { id: 1, sectionId: 100 },
            { id: 2, sectionId: 101 },
          ],
          outcomes: [{ id: 1 }, { id: 2 }],
        },
      ]);

      const result = await service.listCourses(instructor);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(1);
      expect(result[0].section_id).toBe(100);
      expect(result[0].section_name).toBe('Section A');
      expect(result[0].assignment_count).toBe(1);
      expect(result[0].enrolled_count).toBe(1);
      expect(result[0].pending_enrollment_count).toBe(0);
      expect(result[0].sections).toHaveLength(1);
      expect(result[0].sections[0].instructor_id).toBe(10);
    });

    it('returns course cards for an administrator', async () => {
      prisma.course.findMany.mockResolvedValue([
        {
          id: 1,
          courseCode: 'CS101',
          title: 'Introduction to Computing',
          description: null,
          academicTerm: 'AY 2025-2026',
          joinCode: 'COURSE1',
          instructorId: 10,
          instructor: {
            id: 10,
            email: 'instructor@example.com',
            profile: {
              firstName: 'Test',
              lastName: 'Instructor',
            },
          },
          instructors: [
            {
              id: 100,
              courseId: 1,
              instructorId: 10,
              sectionName: 'Section A',
              joinCode: 'SECTION1',
              isPrimary: true,
              instructor: {
                id: 10,
                email: 'instructor@example.com',
                profile: {
                  firstName: 'Test',
                  lastName: 'Instructor',
                },
              },
            },
          ],
          enrollments: [],
          assignments: [],
          outcomes: [],
        },
      ]);

      const result = await service.listCourses({
        sub: 99,
        role: 'ADMIN',
      });

      expect(result).toHaveLength(1);
      expect(result[0].course_code).toBe('CS101');
      expect(result[0].title).toBe('Introduction to Computing');
      expect(result[0].join_code).toBe('COURSE1');
    });
  });

  describe('createCourse', () => {
    it('rejects a course code shorter than three characters', async () => {
      await expect(
        service.createCourse(
          { courseCode: 'AB', title: 'Valid Course Title' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.course.create).not.toHaveBeenCalled();
    });

    it('rejects a course title shorter than three characters', async () => {
      await expect(
        service.createCourse(
          { courseCode: 'CS101', title: 'AB' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.course.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate course code', async () => {
      prisma.course.findUnique.mockResolvedValueOnce({
        id: 2,
        courseCode: 'CS101',
      });

      await expect(
        service.createCourse(
          {
            courseCode: ' cs101 ',
            title: 'Introduction to Computing',
          },
          instructor,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.course.create).not.toHaveBeenCalled();
    });
  });

  describe('updateCourse', () => {
    it('rejects an update when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.updateCourse(1, { description: 'Updated description' }, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.course.update).not.toHaveBeenCalled();
    });

    it('allows an assigned instructor to update the course description', async () => {
      const existingCourse = {
        id: 1,
        instructorId: 10,
        instructors: [
          {
            id: 100,
            instructorId: 10,
            sectionName: 'Section A',
            joinCode: 'SECTION1',
            isPrimary: true,
          },
        ],
      };

      const updatedCourse = {
        id: 1,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        description: 'Updated description',
        academicTerm: 'AY 2025-2026',
        joinCode: 'COURSE1',
        instructorId: 10,
        instructor: {
          id: 10,
          email: 'instructor@example.com',
          profile: {
            firstName: 'Test',
            lastName: 'Instructor',
          },
        },
        instructors: [
          {
            id: 100,
            courseId: 1,
            instructorId: 10,
            sectionName: 'Section A',
            joinCode: 'SECTION1',
            isPrimary: true,
            instructor: {
              id: 10,
              email: 'instructor@example.com',
              profile: {
                firstName: 'Test',
                lastName: 'Instructor',
              },
            },
          },
        ],
        enrollments: [],
      };

      prisma.course.findUnique.mockResolvedValue(existingCourse);
      prisma.course.update.mockResolvedValue(updatedCourse);

      const result = await service.updateCourse(
        1,
        { description: '  Updated description  ' },
        instructor,
      );

      expect(prisma.course.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: { description: 'Updated description' },
        }),
      );

      expect(result.description).toBe('Updated description');
      expect(result.my_section?.section_name).toBe('Section A');
    });
  });

  describe('getCourseDetail', () => {
    it('throws when the requested course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.getCourseDetail(999, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects an instructor who is not assigned to the course', async () => {
      prisma.course.findUnique.mockResolvedValue({
        id: 1,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        instructorId: 20,
        instructors: [
          {
            id: 200,
            instructorId: 20,
            sectionName: 'Section A',
            joinCode: 'SECTION2',
            isPrimary: true,
            instructor: {
              id: 20,
              email: 'other@example.com',
              profile: {
                firstName: 'Other',
                lastName: 'Instructor',
              },
            },
          },
        ],
        enrollments: [],
        modules: [],
        announcements: [],
        outcomes: [],
        assignments: [],
      });

      await expect(
        service.getCourseDetail(1, instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user?.findMany).toBeUndefined();
    });
  });

  describe('getCourseDetail section visibility and mapping', () => {
    const makeSection = (
      id: number,
      instructorId: number,
      sectionName: string,
      isPrimary: boolean,
      email: string,
      firstName: string,
    ) => ({
      id,
      courseId: 1,
      instructorId,
      sectionName,
      joinCode: `SECTION${id}`,
      isPrimary,
      assignedAt: new Date('2026-01-01T00:00:00Z'),
      instructor: {
        id: instructorId,
        email,
        profile: {
          firstName,
          lastName: 'Instructor',
          programOrTitle: 'Faculty',
          institutionalId: `FAC-${instructorId}`,
        },
      },
    });

    const makeEnrollment = (
      id: number,
      studentId: number,
      sectionId: number,
      instructorId: number,
      enrollmentStatus: string,
    ) => ({
      id,
      studentId,
      courseId: 1,
      sectionId,
      facultyInChargeId: instructorId,
      enrollmentStatus,
      section: {
        id: sectionId,
        sectionName: sectionId === 100 ? 'Section A' : 'Section B',
        instructorId,
      },
      facultyInCharge: {
        id: instructorId,
        email: instructorId === 10 ? 'instructor@example.com' : 'other@example.com',
        profile: {
          firstName: instructorId === 10 ? 'Test' : 'Other',
          lastName: 'Instructor',
          programOrTitle: 'Faculty',
        },
      },
    });

    const makeAssignment = (
      id: number,
      sectionId: number,
      submissions: any[] = [],
    ) => ({
      id,
      courseId: 1,
      sectionId,
      coId: null,
      moduleId: null,
      title: `Assignment ${id}`,
      description: `Description ${id}`,
      category: 'QUIZ',
      domainTag: null,
      maxScore: 100,
      passingScore: 60,
      weightPercentage: 20,
      dueDate: new Date('2026-12-31T00:00:00Z'),
      outcome: null,
      module: null,
      rubrics: [
        {
          id: 501,
          assignmentId: id,
          criterionTitle: 'Accuracy',
          criterionDesc: 'Correctness of the answer',
          maxPoints: 10,
          weightPct: 100,
        },
      ],
      submissions,
    });

    const makeSubmission = (id: number, studentId: number) => ({
      id,
      assignmentId: 1,
      studentId,
      gradedById: 10,
      submissionStatus: 'SUBMITTED',
      contentUrl: null,
      rawScore: 85,
      percentageScore: 85,
      performanceStatus: 'PASSED',
      feedback: 'Good work',
      rubricScores: [
        {
          rubricId: 501,
          pointsAwarded: 9,
          comment: 'Accurate response',
        },
      ],
      attachments: [
        {
          id: 701,
          submissionId: id,
          fileName: 'work.pdf',
          fileUrl: '/uploads/work.pdf',
          fileType: 'application/pdf',
          uploadedAt: new Date('2026-12-01T00:00:00Z'),
        },
      ],
      submittedAt: new Date('2026-12-01T00:00:00Z'),
      gradedAt: null,
    });

    const makeDetailCourse = () => {
      const sections = [
        makeSection(100, 10, 'Section A', true, 'instructor@example.com', 'Test'),
        makeSection(101, 20, 'Section B', false, 'other@example.com', 'Other'),
      ];

      const enrollments = [
        makeEnrollment(30, 50, 100, 10, 'APPROVED'),
        makeEnrollment(31, 51, 101, 20, 'PENDING'),
      ];

      return {
        id: 1,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        description: 'Basic computing concepts',
        academicTerm: 'AY 2026-2027',
        joinCode: 'COURSE1',
        instructorId: 10,
        instructor: {
          id: 10,
          email: 'instructor@example.com',
          profile: {
            firstName: 'Test',
            lastName: 'Instructor',
            programOrTitle: 'Faculty',
          },
        },
        instructors: sections,
        modules: [
          {
            id: 201,
            courseId: 1,
            sectionId: 100,
            title: 'Published Module',
            summary: 'Visible module',
            sequenceOrder: 1,
            isPublished: true,
          },
          {
            id: 202,
            courseId: 1,
            sectionId: 100,
            title: 'Unpublished Module',
            summary: 'Hidden from students',
            sequenceOrder: 2,
            isPublished: false,
          },
          {
            id: 203,
            courseId: 1,
            sectionId: 101,
            title: 'Other Section Module',
            summary: 'Different section',
            sequenceOrder: 1,
            isPublished: true,
          },
        ],
        announcements: [
          {
            id: 301,
            courseId: 1,
            sectionId: 100,
            authorId: 10,
            author: {
              id: 10,
              email: 'instructor@example.com',
              role: 'INSTRUCTOR',
              profile: {
                firstName: 'Test',
                lastName: 'Instructor',
              },
            },
            title: 'Section A Announcement',
            content: 'Announcement content',
            isPinned: true,
            createdAt: new Date('2026-12-01T00:00:00Z'),
            updatedAt: new Date('2026-12-01T00:00:00Z'),
          },
        ],
        outcomes: [],
        enrollments,
        assignments: [
          makeAssignment(1, 100, [
            makeSubmission(401, 50),
            makeSubmission(402, 51),
          ]),
          makeAssignment(2, 101, []),
        ],
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
      };
    };

    const makeRoster = () => [
      {
        id: 50,
        email: 'student50@example.com',
        profile: {
          firstName: 'Student',
          lastName: 'One',
          institutionalId: 'STU-50',
        },
      },
      {
        id: 51,
        email: 'student51@example.com',
        profile: {
          firstName: 'Student',
          lastName: 'Two',
          institutionalId: 'STU-51',
        },
      },
      {
        id: 52,
        email: 'student52@example.com',
        profile: {
          firstName: 'Student',
          lastName: 'Three',
          institutionalId: 'STU-52',
        },
      },
    ];

    it('returns only published materials and the student submission for an approved student', async () => {
      prisma.course.findUnique.mockResolvedValue(makeDetailCourse());

      const result = await service.getCourseDetail(1, {
        sub: 50,
        role: 'STUDENT',
      });

      expect(result.enrollment_status).toBe('APPROVED');
      expect(result.enrollment_id).toBe(30);
      expect(result.section_id).toBe(100);
      expect(result.modules.map((module: any) => module.id)).toEqual([201]);
      expect(result.announcements.map((announcement: any) => announcement.id)).toEqual([301]);
      expect(result.assignments).toHaveLength(1);
      expect(result.assignments[0].id).toBe(1);
      expect(result.assignments[0].my_submission?.id).toBe(401);
      expect(result.assignments[0].my_submission?.rubric_scores).toEqual([
        {
          rubric_id: 501,
          points_awarded: 9,
          comment: 'Accurate response',
        },
      ]);
      expect(result.assignments[0].my_submission?.attachments[0].file_name).toBe('work.pdf');
      expect(result.assignments[0].submission_count).toBe(2);
      expect(result).not.toHaveProperty('join_code');
      expect(prisma.user).toBeUndefined();
    });

    it('hides course materials and assignments from a pending student', async () => {
      const detailCourse = makeDetailCourse();
      detailCourse.enrollments = [
        makeEnrollment(31, 51, 100, 10, 'PENDING'),
      ];
      prisma.course.findUnique.mockResolvedValue(detailCourse);

      const result = await service.getCourseDetail(1, {
        sub: 51,
        role: 'STUDENT',
      });

      expect(result.enrollment_status).toBe('PENDING');
      expect(result.section_id).toBe(100);
      expect(result.modules).toEqual([]);
      expect(result.announcements).toEqual([]);
      expect(result.assignments).toEqual([]);
    });

    it('limits an instructor to their assigned section and its students submissions', async () => {
      prisma.course.findUnique.mockResolvedValue(makeDetailCourse());
      prisma.user = {
        findMany: jest.fn().mockResolvedValue(makeRoster()),
      };

      const result = await service.getCourseDetail(1, instructor);

      expect(result.my_section?.id).toBe(100);
      expect(result.sections).toHaveLength(1);
      expect(result.sections[0].id).toBe(100);
      expect(result.modules.map((module: any) => module.id)).toEqual([201, 202]);
      expect(result.assignments).toHaveLength(1);
      expect(result.assignments[0].submission_count).toBe(1);
      expect(result.assignments[0].ungraded_count).toBe(1);
      expect(result.roster.map((student: any) => student.student_id)).toEqual([50, 52]);
      expect(result.roster[0].status).toBe('APPROVED');
      expect(result.roster[1].status).toBe('UNENROLLED');
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            role: 'STUDENT',
            isActive: true,
            verificationStatus: 'VERIFIED',
          },
        }),
      );
    });

    it('allows an administrator to inspect a selected section and filters its active roster', async () => {
      prisma.course.findUnique.mockResolvedValue(makeDetailCourse());
      prisma.user = {
        findMany: jest.fn().mockResolvedValue(makeRoster()),
      };

      const result = await service.getCourseDetail(1, {
        sub: 1,
        role: 'ADMIN',
      }, 100);

      expect(result.my_section?.id).toBe(100);
      expect(result.sections).toHaveLength(2);
      expect(result.instructors).toHaveLength(2);
      expect(result.section_id).toBe(100);
      expect(result.modules.map((module: any) => module.id)).toEqual([201, 202]);
      expect(result.assignments).toHaveLength(1);
      expect(result.roster.map((student: any) => student.student_id)).toEqual([50, 52]);
      expect(result.join_code).toBe('SECTION100');
    });

    it('allows an administrator to inspect the entire course without selecting a section', async () => {
      prisma.course.findUnique.mockResolvedValue(makeDetailCourse());
      prisma.user = {
        findMany: jest.fn().mockResolvedValue(makeRoster()),
      };

      const result = await service.getCourseDetail(1, {
        sub: 1,
        role: 'ADMIN',
      });

      expect(result.my_section).toBeNull();
      expect(result.sections).toHaveLength(2);
      expect(result.modules).toHaveLength(3);
      expect(result.assignments).toHaveLength(2);
      expect(result.roster).toHaveLength(3);
      expect(result.roster.map((student: any) => student.status)).toEqual([
        'APPROVED',
        'PENDING',
        'UNENROLLED',
      ]);
      expect(result.join_code).toBe('COURSE1');
    });

    it('rejects an administrator requesting a section that does not belong to the course', async () => {
      prisma.course.findUnique.mockResolvedValue(makeDetailCourse());

      await expect(
        service.getCourseDetail(1, {
          sub: 1,
          role: 'ADMIN',
        }, 999),
      ).rejects.toThrow('Section not found in this course.');

      expect(prisma.user).toBeUndefined();
    });
  });
  describe('CO attainment and intervention validation', () => {
    it('rejects student attainment lookup when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.getStudentCOAttainment(1, 20, { sub: 20, role: 'STUDENT' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents a student from viewing another student attainment report', async () => {
      await expect(
        service.getStudentCOAttainment(1, 20, { sub: 21, role: 'STUDENT' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents a student without approved enrollment from viewing attainment', async () => {
      prisma.course.findUnique.mockResolvedValue({
        ...course,
        enrollments: [],
      });

      await expect(
        service.getStudentCOAttainment(1, 20, { sub: 20, role: 'STUDENT' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents an unassigned instructor from viewing student attainment', async () => {
      await expect(
        service.getStudentCOAttainment(1, 20, { sub: 99, role: 'INSTRUCTOR' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects class attainment matrix lookup when the course does not exist', async () => {
      prisma.course.findUnique.mockResolvedValue(null);

      await expect(
        service.getClassCOAttainmentMatrix(1, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents an unassigned instructor from viewing the class attainment matrix', async () => {
      await expect(
        service.getClassCOAttainmentMatrix(1, { sub: 99, role: 'INSTRUCTOR' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects intervention recording when required enrollment or outcome IDs are missing', async () => {
      await expect(
        service.recordIntervention(
          1,
          {
            enrollment_id: 0,
            co_id: 2,
            intervention_score_pct: 50,
          },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([101, -1])(
      'rejects an intervention score of %s because it is outside the allowed range',
      async (score) => {
        await expect(
          service.recordIntervention(
            1,
            {
              enrollment_id: 2,
              co_id: 2,
              intervention_score_pct: score,
            },
            instructor,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );
    it('returns a student CO attainment report successfully', async () => {
      const student = {
        id: 20,
        email: 'student@example.com',
        profile: { firstName: 'Alex', lastName: 'Student' },
      };

      const reportCourse = {
        ...course,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        academicTerm: '2026-2027',
        outcomes: [{
          id: 2,
          coCode: 'CO1',
          description: 'Demonstrate computing fundamentals',
          targetPct: 70,
          weightPct: 100,
          domainTag: 'COGNITIVE',
          poMapping: [],
        }],
        assignments: [{
          id: 5,
          coId: 2,
          title: 'Activity One',
          category: 'QUIZ',
          weightPercentage: 100,
          maxScore: 100,
          domainTag: null,
          submissions: [{
            studentId: 20,
            rawScore: 80,
            percentageScore: 80,
            submissionStatus: 'GRADED',
            performanceStatus: 'SATISFACTORY',
          }],
        }],
        enrollments: [{
          id: 30,
          studentId: 20,
          enrollmentStatus: 'APPROVED',
          sectionId: 100,
          section: {
            id: 100,
            sectionName: 'Section A',
            instructorId: 10,
          },
          facultyInCharge: {
            profile: { firstName: 'Taylor', lastName: 'Instructor' },
          },
          interventions: [],
          finalGrade: null,
          finalGradeStatus: null,
          gradeRemarks: null,
          gradedAt: null,
        }],
      };

      prisma.course.findUnique.mockResolvedValue(reportCourse);
      prisma.user = {
        findUnique: jest.fn().mockResolvedValue(student),
      };

      const result = await service.getStudentCOAttainment(1, 20, instructor);

      expect(result.course_id).toBe(1);
      expect(result.course_code).toBe('CS101');
      expect(result.student_id).toBe(20);
      expect(result.student_name).toBe('Alex Student');
      expect(result.enrollment_id).toBe(30);
      expect(result.section_name).toBe('Section A');
      expect(result.total_outcomes).toBe(1);
      expect(result.total_tasks_count).toBe(1);
      expect(result.graded_tasks_count).toBe(1);
      expect(result.outcomes[0].co_id).toBe(2);
      expect(result.outcomes[0].co_score_pct).not.toBeNull();
      expect(result.csu_grading).toBeDefined();
      expect(prisma.user.findUnique).toHaveBeenCalled();
    });

    it('returns a class CO attainment matrix filtered by section', async () => {
      const matrixCourse = {
        ...course,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        academicTerm: '2026-2027',
        outcomes: [{
          id: 2,
          coCode: 'CO1',
          targetPct: 70,
          weightPct: 100,
        }],
        assignments: [{
          id: 5,
          coId: 2,
          title: 'Activity One',
          category: 'QUIZ',
          weightPercentage: 100,
          maxScore: 100,
          domainTag: null,
          submissions: [{
            studentId: 20,
            rawScore: 80,
            percentageScore: 80,
            submissionStatus: 'GRADED',
            performanceStatus: 'SATISFACTORY',
          }],
        }],
        enrollments: [{
          id: 30,
          studentId: 20,
          enrollmentStatus: 'APPROVED',
          sectionId: 100,
          section: { id: 100, sectionName: 'Section A' },
          facultyInCharge: {
            profile: { firstName: 'Taylor', lastName: 'Instructor' },
          },
          student: {
            email: 'student@example.com',
            profile: {
              firstName: 'Alex',
              lastName: 'Student',
              institutionalId: 'STU-0020',
              programOrTitle: 'BSCS',
            },
          },
          interventions: [],
          finalGrade: 90,
          finalGradeStatus: 'FINALIZED',
          gradeRemarks: 'Good work',
        }],
      };

      prisma.course.findUnique.mockResolvedValue(matrixCourse);

      const result = await service.getClassCOAttainmentMatrix(
        1,
        { sub: 99, role: 'ADMIN' },
        100,
      );

      expect(result.course_id).toBe(1);
      expect(result.course_code).toBe('CS101');
      expect(result.academic_term).toBe('2026-2027');
      expect(result.outcomes).toHaveLength(1);
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].student_id).toBe(20);
      expect(result.rows[0].student_name).toBe('Alex Student');
      expect(result.rows[0].section_id).toBe(100);
      expect(result.rows[0].outcomes).toHaveLength(1);
      expect(result.rows[0].weighted_average_pct).not.toBeNull();
    });

    it('records an intervention, returns its mapped result, and notifies the student', async () => {
      const student = {
        id: 20,
        email: 'student@example.com',
        profile: { firstName: 'Alex', lastName: 'Student' },
      };

      const reportCourse = {
        ...course,
        courseCode: 'CS101',
        title: 'Introduction to Computing',
        academicTerm: '2026-2027',
        outcomes: [{
          id: 2,
          coCode: 'CO1',
          description: 'Demonstrate computing fundamentals',
          targetPct: 70,
          weightPct: 100,
          domainTag: 'COGNITIVE',
          poMapping: [],
        }],
        assignments: [{
          id: 5,
          coId: 2,
          title: 'Activity One',
          category: 'QUIZ',
          weightPercentage: 100,
          maxScore: 100,
          domainTag: null,
          submissions: [{
            studentId: 20,
            rawScore: 60,
            percentageScore: 60,
            submissionStatus: 'GRADED',
            performanceStatus: 'NEEDS_IMPROVEMENT',
          }],
        }],
        enrollments: [{
          id: 30,
          studentId: 20,
          enrollmentStatus: 'APPROVED',
          sectionId: 100,
          section: {
            id: 100,
            sectionName: 'Section A',
            instructorId: 10,
          },
          facultyInCharge: {
            profile: { firstName: 'Taylor', lastName: 'Instructor' },
          },
          interventions: [],
          finalGrade: null,
          finalGradeStatus: null,
          gradeRemarks: null,
          gradedAt: null,
        }],
      };

      prisma.course.findUnique.mockResolvedValue(reportCourse);
      prisma.user = {
        findUnique: jest.fn().mockResolvedValue(student),
      };
      prisma.enrollment.findFirst.mockResolvedValue({
        id: 30,
        studentId: 20,
        courseId: 1,
        enrollmentStatus: 'APPROVED',
        sectionId: 100,
        section: {
          id: 100,
          sectionName: 'Section A',
          instructorId: 10,
        },
      });
      prisma.courseOutcome.findFirst.mockResolvedValue({
        id: 2,
        courseId: 1,
        coCode: 'CO1',
      });

      const savedIntervention = {
        id: 50,
        enrollmentId: 30,
        coId: 2,
        recordedById: 10,
        originalScorePct: 60,
        interventionScorePct: 85,
        passed: true,
        remarks: 'Completed remediation',
        recordedAt: new Date('2026-12-12T10:00:00Z'),
        recordedBy: {
          profile: { firstName: 'Taylor', lastName: 'Instructor' },
        },
      };

      prisma.courseIntervention.upsert.mockResolvedValue(savedIntervention);

      const result = await service.recordIntervention(
        1,
        {
          enrollment_id: 30,
          co_id: 2,
          intervention_score_pct: 85,
          passed: true,
          remarks: '  Completed remediation  ',
        },
        instructor,
      );

      expect(result).toEqual({
        id: 50,
        enrollment_id: 30,
        co_id: 2,
        recorded_by_id: 10,
        recorded_by_name: 'Taylor Instructor',
        original_score_pct: 60,
        intervention_score_pct: 85,
        passed: true,
        remarks: 'Completed remediation',
        recorded_at: savedIntervention.recordedAt,
      });

      expect(prisma.courseIntervention.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            enrollmentId_coId: {
              enrollmentId: 30,
              coId: 2,
            },
          },
          create: expect.objectContaining({
            enrollmentId: 30,
            coId: 2,
            recordedById: 10,
            interventionScorePct: 85,
            passed: true,
            remarks: 'Completed remediation',
          }),
        }),
      );

      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'INTERVENTION',
          title: expect.stringContaining('CS101 CO1'),
          link: '/courses/1?tab=attainment',
        }),
      );
    });
  });
});








