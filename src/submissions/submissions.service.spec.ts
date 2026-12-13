import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SubmissionsService } from './submissions.service';

describe('SubmissionsService', () => {
  let service: SubmissionsService;
  let prisma: any;
  let notifications: any;

  const student = { sub: 20, role: 'STUDENT' };
  const instructor = { sub: 10, role: 'INSTRUCTOR' };
  const admin = { sub: 1, role: 'ADMIN' };

  const assignment = {
    id: 5,
    courseId: 1,
    sectionId: 100,
    dueDate: new Date('2099-12-31T23:59:59.000Z'),
    maxScore: 100,
    passingScore: 75,
    title: 'Test Assignment',
    course: {
      id: 1,
      instructorId: 10,
      instructors: [
        { id: 100, instructorId: 10, isPrimary: true },
      ],
    },
    rubrics: [],
  };

  const submission = {
    id: 50,
    assignmentId: 5,
    studentId: 20,
    contentUrl: 'https://example.com/work',
    submissionStatus: 'SUBMITTED',
    rawScore: null,
    percentageScore: null,
    performanceStatus: 'PENDING',
    feedback: null,
    gradedById: null,
    submittedAt: new Date('2026-12-01T10:00:00Z'),
    gradedAt: null,
    histories: [],
    attachments: [],
    assignment: {
      ...assignment,
      sectionId: 100,
    },
  };

  beforeEach(() => {
    prisma = {
      assignment: {
        findUnique: jest.fn().mockResolvedValue(assignment),
      },
      enrollment: {
        findFirst: jest.fn().mockResolvedValue({
          studentId: 20,
          courseId: 1,
          sectionId: 100,
          enrollmentStatus: 'APPROVED',
          section: { sectionName: 'BSIT-1A' },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      submission: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
      submissionRubricScore: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn(async (callback: any) =>
        callback({
          submissionRubricScore: {
            deleteMany: prisma.submissionRubricScore.deleteMany,
          },
          submission: {
            update: prisma.submission.update,
          },
        }),
      ),
    };

    notifications = {
      create: jest.fn().mockResolvedValue({ id: 1 }),
    };

    service = new SubmissionsService(prisma, notifications);
  });

  describe('listMine', () => {
    it('returns an empty list when the user has no submissions', async () => {
      const result = await service.listMine(student);

      expect(prisma.submission.findMany).toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('filters student submissions by the authenticated student ID', async () => {
      await service.listMine(student);

      expect(prisma.submission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { studentId: student.sub },
        }),
      );
    });

    it('uses instructor course assignments when listing instructor submissions', async () => {
      await service.listMine(instructor);

      expect(prisma.submission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            assignment: {
              course: {
                OR: [
                  { instructorId: instructor.sub },
                  {
                    instructors: {
                      some: { instructorId: instructor.sub },
                    },
                  },
                ],
              },
            },
          },
        }),
      );
    });

    it('allows administrators to list submissions without a student filter', async () => {
      await service.listMine(admin);

      expect(prisma.submission.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  describe('listForAssignment', () => {
    it('throws when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.listForAssignment(999, admin),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents an instructor from viewing another instructor section', async () => {
      prisma.assignment.findUnique.mockResolvedValue({
        ...assignment,
        course: {
          ...assignment.course,
          instructors: [
            { id: 200, instructorId: 30 },
          ],
        },
      });

      await expect(
        service.listForAssignment(5, instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns an empty list for an authorized administrator', async () => {
      const result = await service.listForAssignment(5, admin);

      expect(prisma.submission.findMany).toHaveBeenCalled();
      expect(prisma.enrollment.findMany).toHaveBeenCalled();
      expect(result).toEqual([]);
    });
  });

  describe('submit', () => {
    it('throws when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.submit(999, { contentUrl: 'https://example.com/work' }, student),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('requires an approved enrollment', async () => {
      prisma.enrollment.findFirst.mockResolvedValue(null);

      await expect(
        service.submit(5, { contentUrl: 'https://example.com/work' }, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents submission to another section assignment', async () => {
      prisma.enrollment.findFirst.mockResolvedValue({
        studentId: 20,
        courseId: 1,
        sectionId: 200,
      });

      await expect(
        service.submit(5, { contentUrl: 'https://example.com/work' }, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents duplicate submissions', async () => {
      prisma.submission.findUnique.mockResolvedValue(submission);

      await expect(
        service.submit(5, { contentUrl: 'https://example.com/work' }, student),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('requires a written response or at least one attachment', async () => {
      await expect(
        service.submit(5, { contentUrl: 'abc' }, student),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.submission.create).not.toHaveBeenCalled();
    });

    it('creates a submission with an initial history record', async () => {
      prisma.submission.create.mockResolvedValue({
        ...submission,
        submissionStatus: 'SUBMITTED',
      });

      const result = await service.submit(
        5,
        { contentUrl: 'https://example.com/work' },
        student,
      );

      expect(prisma.submission.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignmentId: 5,
            studentId: 20,
            submissionStatus: 'SUBMITTED',
            performanceStatus: 'PENDING',
            histories: {
              create: expect.objectContaining({
                actedById: 20,
                versionNumber: 1,
              }),
            },
          }),
        }),
      );
      expect(result.submission_status).toBe('SUBMITTED');
    });

    it('marks a submission as late when submitted after the deadline', async () => {
      prisma.assignment.findUnique.mockResolvedValue({
        ...assignment,
        dueDate: new Date('2000-01-01T00:00:00Z'),
      });
      prisma.submission.create.mockResolvedValue({
        ...submission,
        submissionStatus: 'LATE',
      });

      const result = await service.submit(
        5,
        { contentUrl: 'https://example.com/work' },
        student,
      );

      expect(prisma.submission.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            submissionStatus: 'LATE',
          }),
        }),
      );
      expect(result.submission_status).toBe('LATE');
    });

    it('accepts attachment metadata supplied in the DTO', async () => {
      prisma.submission.create.mockResolvedValue({
        ...submission,
        attachments: [
          {
            id: 1,
            submissionId: 50,
            fileName: 'work.pdf',
            fileUrl: '/uploads/work.pdf',
            fileType: 'APPLICATION/PDF',
          },
        ],
      });

      await service.submit(
        5,
        {
          attachments: [
            {
              file_name: 'work.pdf',
              file_url: '/uploads/work.pdf',
              file_type: 'application/pdf',
            },
          ],
        },
        student,
      );

      expect(prisma.submission.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            contentUrl: 'Uploaded submission: work.pdf',
            attachments: {
              create: [
                {
                  fileName: 'work.pdf',
                  fileUrl: '/uploads/work.pdf',
                  fileType: 'APPLICATION/PDF',
                },
              ],
            },
          }),
        }),
      );
    });
  });

  describe('resubmit', () => {
    it('throws when the assignment does not exist', async () => {
      prisma.assignment.findUnique.mockResolvedValue(null);

      await expect(
        service.resubmit(999, {}, student),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws when the student has no existing submission', async () => {
      prisma.submission.findUnique.mockResolvedValue(null);

      await expect(
        service.resubmit(5, {}, student),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents resubmission of a graded submission', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        submissionStatus: 'GRADED',
      });

      await expect(
        service.resubmit(5, {}, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('requires content when no previous attachment exists', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        attachments: [],
      });

      await expect(
        service.resubmit(5, {}, student),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('updates an existing submission and increments its history version', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        histories: [{ id: 1, versionNumber: 1 }],
        attachments: [],
      });
      prisma.submission.update.mockResolvedValue({
        ...submission,
        contentUrl: 'https://example.com/revised',
      });

      const result = await service.resubmit(
        5,
        { contentUrl: 'https://example.com/revised' },
        student,
      );

      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 50 },
          data: expect.objectContaining({
            histories: {
              create: expect.objectContaining({
                actedById: 20,
                versionNumber: 2,
              }),
            },
          }),
        }),
      );
      expect(result.id).toBe(50);
    });
  });

  describe('getHistories', () => {
    it('throws when the submission does not exist', async () => {
      prisma.submission.findUnique.mockResolvedValue(null);

      await expect(
        service.getHistories(999, student),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents a student from viewing another student history', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        studentId: 30,
        assignment: {
          course: { instructorId: 10, instructors: [] },
        },
      });

      await expect(
        service.getHistories(50, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents an unassigned instructor from viewing histories', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        assignment: {
          course: {
            instructorId: 30,
            instructors: [],
          },
        },
      });

      await expect(
        service.getHistories(50, instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('returns submission history to its owner', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        assignment: {
          course: {
            instructorId: 10,
            instructors: [],
          },
        },
        attachments: [],
        histories: [],
      });

      const result = await service.getHistories(50, student);

      expect(result).toEqual({
        submission_id: 50,
        current_status: 'SUBMITTED',
        attachments: [],
        histories: [],
      });
    });
  });

  describe('grade', () => {
    const gradingSubmission = {
      ...submission,
      assignment: {
        ...assignment,
        sectionId: null,
        course: {
          id: 1,
          instructorId: 10,
          instructors: [],
        },
        rubrics: [],
      },
      histories: [],
    };

    it('throws when the submission does not exist', async () => {
      prisma.submission.findUnique.mockResolvedValue(null);

      await expect(
        service.grade(999, { raw_score: 80 }, instructor),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('prevents students from grading submissions', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);

      await expect(
        service.grade(50, { raw_score: 80 }, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('requires an instructor assigned to the course', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...gradingSubmission,
        assignment: {
          ...gradingSubmission.assignment,
          course: {
            id: 1,
            instructorId: 30,
            instructors: [],
          },
        },
      });

      await expect(
        service.grade(50, { raw_score: 80 }, instructor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('requires revision feedback when returning a submission', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);

      await expect(
        service.grade(
          50,
          { submissionStatus: 'RETURNED', feedback: 'No' },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns a submission for revision and notifies the student', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);
      prisma.submission.update.mockResolvedValue({
        ...submission,
        submissionStatus: 'RETURNED',
        feedback: 'Please revise your work.',
      });

      const result = await service.grade(
        50,
        {
          submissionStatus: 'RETURNED',
          feedback: 'Please revise your work.',
        },
        instructor,
      );

      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            submissionStatus: 'RETURNED',
            feedback: 'Please revise your work.',
          }),
        }),
      );
      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'SUBMISSION_RETURNED',
        }),
      );
      expect(result.submission_status).toBe('RETURNED');
    });

    it('rejects a score above the assignment maximum', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);

      await expect(
        service.grade(50, { raw_score: 101 }, instructor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a negative score', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);

      await expect(
        service.grade(50, { raw_score: -1 }, instructor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a decimal score', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);

      await expect(
        service.grade(50, { raw_score: 80.5 }, instructor),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('grades a submission and calculates percentage and performance status', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);
      prisma.submission.update.mockResolvedValue({
        ...submission,
        rawScore: 80,
        percentageScore: 80,
        performanceStatus: 'PASSED',
        submissionStatus: 'GRADED',
      });

      const result = await service.grade(
        50,
        { raw_score: 80, feedback: 'Good work.' },
        instructor,
      );

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rawScore: 80,
            percentageScore: 80,
            performanceStatus: 'PASSED',
            submissionStatus: 'GRADED',
          }),
        }),
      );
      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'SUBMISSION_GRADED',
        }),
      );
      expect(result.submission_status).toBe('GRADED');
    });

    it('marks a below-passing score as needing improvement', async () => {
      prisma.submission.findUnique.mockResolvedValue(gradingSubmission);
      prisma.submission.update.mockResolvedValue({
        ...submission,
        rawScore: 60,
        percentageScore: 60,
        performanceStatus: 'NEEDS_IMPROVEMENT',
        submissionStatus: 'GRADED',
      });

      await service.grade(50, { raw_score: 60 }, instructor);

      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            performanceStatus: 'NEEDS_IMPROVEMENT',
          }),
        }),
      );
    });

    it('calculates and saves rubric scores', async () => {
      const rubricSubmission = {
        ...gradingSubmission,
        assignment: {
          ...gradingSubmission.assignment,
          rubrics: [
            { id: 1, criterionTitle: 'Research', maxPoints: 30 },
            { id: 2, criterionTitle: 'Writing', maxPoints: 70 },
          ],
        },
      };

      prisma.submission.findUnique.mockResolvedValue(rubricSubmission);
      prisma.submission.update.mockResolvedValue({
        ...submission,
        rawScore: 80,
        percentageScore: 80,
        performanceStatus: 'PASSED',
        submissionStatus: 'GRADED',
      });

      await service.grade(
        50,
        {
          rubric_scores: [
            { rubric_id: 1, points_awarded: 25 },
            { rubric_id: 2, points_awarded: 55 },
          ],
        },
        instructor,
      );

      expect(prisma.submissionRubricScore.deleteMany).toHaveBeenCalledWith({
        where: { submissionId: 50 },
      });
      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rawScore: 80,
            rubricScores: {
              create: expect.arrayContaining([
                expect.objectContaining({
                  rubricId: 1,
                  pointsAwarded: 25,
                }),
                expect.objectContaining({
                  rubricId: 2,
                  pointsAwarded: 55,
                }),
              ]),
            },
          }),
        }),
      );
    });

    it('rejects rubric points exceeding the criterion maximum', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...gradingSubmission,
        assignment: {
          ...gradingSubmission.assignment,
          rubrics: [
            { id: 1, criterionTitle: 'Research', maxPoints: 30 },
          ],
        },
      });

      await expect(
        service.grade(
          50,
          {
            rubric_scores: [
              { rubric_id: 1, points_awarded: 40 },
            ],
          },
          instructor,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
  describe('additional coverage for mapping and section branches', () => {
    it('maps student, rubric, and enrollment details in listMine', async () => {
      prisma.submission.findMany.mockResolvedValue([
        {
          ...submission,
          student: {
            email: 'alex@example.com',
            profile: {
              firstName: 'Alex',
              lastName: 'Student',
              institutionalId: 'STU-020',
            },
          },
          gradedBy: {
            profile: {
              firstName: 'Taylor',
              lastName: 'Instructor',
            },
          },
          assignment: {
            ...assignment,
            outcome: { coCode: 'CO-1' },
            course: {
              id: 1,
              courseCode: 'BSIT101',
              instructorId: 10,
            },
          },
          rubricScores: [
            {
              rubricId: 7,
              pointsAwarded: 8,
              comment: 'Good work',
              rubric: {
                criterionTitle: 'Research',
                maxPoints: 10,
              },
            },
          ],
          attachments: [],
        },
      ]);

      prisma.enrollment.findMany.mockResolvedValue([
        {
          studentId: 20,
          courseId: 1,
          sectionId: 100,
          section: { sectionName: 'BSIT-1A' },
        },
      ]);

      const result = await service.listMine(student);

      expect(result[0]).toEqual(
        expect.objectContaining({
          student_name: 'Alex Student',
          student_email: 'alex@example.com',
          student_institutional_id: 'STU-020',
          graded_by_name: 'Taylor Instructor',
          assignment_co_code: 'CO-1',
          course_code: 'BSIT101',
          section_id: 100,
          section_name: 'BSIT-1A',
          rubric_scores: [
            expect.objectContaining({
              rubric_id: 7,
              criterion_title: 'Research',
              max_points: 10,
              points_awarded: 8,
              comment: 'Good work',
            }),
          ],
        }),
      );
    });

    it('maps assignment submission histories and attachments', async () => {
      prisma.submission.findMany.mockResolvedValue([
        {
          ...submission,
          student: {
            email: 'alex@example.com',
            profile: {
              firstName: 'Alex',
              lastName: 'Student',
              institutionalId: 'STU-020',
            },
          },
          assignment: {
            ...assignment,
            outcome: { coCode: 'CO-1' },
            course: {
              id: 1,
              courseCode: 'BSIT101',
              instructorId: 10,
            },
          },
          attachments: [
            {
              id: 4,
              submissionId: 50,
              fileName: 'project.pdf',
              fileUrl: '/uploads/project.pdf',
              fileType: 'APPLICATION/PDF',
              uploadedAt: new Date('2026-12-01T10:00:00Z'),
            },
          ],
          histories: [
            {
              id: 9,
              submissionId: 50,
              actedById: 20,
              actedBy: {
                role: 'STUDENT',
                profile: {
                  firstName: 'Alex',
                  lastName: 'Student',
                },
              },
              versionNumber: 1,
              statusSnapshot: 'SUBMITTED',
              contentUrlSnapshot: 'https://example.com/work',
              scoreSnapshot: null,
              remarks: 'Initial submission',
              recordedAt: new Date('2026-12-01T10:00:00Z'),
            },
          ],
          rubricScores: [],
        },
      ]);

      const result = await service.listForAssignment(5, admin);

      expect(result).toHaveLength(1);
      expect(result[0].attachments[0]).toEqual(
        expect.objectContaining({
          id: 4,
          file_name: 'project.pdf',
          file_url: '/uploads/project.pdf',
          file_type: 'APPLICATION/PDF',
        }),
      );
      expect(result[0].histories[0]).toEqual(
        expect.objectContaining({
          id: 9,
          version_number: 1,
          status_snapshot: 'SUBMITTED',
          acted_by_id: 20,
          acted_by_name: 'Alex Student',
          acted_by_role: 'STUDENT',
          remarks: 'Initial submission',
        }),
      );
    });

    it('parses JSON attachment metadata when submitting', async () => {
      prisma.submission.create.mockResolvedValue({
        ...submission,
        contentUrl: 'Uploaded submission: report.pdf',
      });

      await service.submit(
        5,
        {
          attachments: JSON.stringify([
            {
              fileName: ' report.pdf ',
              fileUrl: ' /uploads/report.pdf ',
              fileType: ' application/pdf ',
            },
          ]),
        },
        student,
      );

      expect(prisma.submission.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            contentUrl: 'Uploaded submission: report.pdf',
            attachments: {
              create: [
                {
                  fileName: 'report.pdf',
                  fileUrl: '/uploads/report.pdf',
                  fileType: 'APPLICATION/PDF',
                },
              ],
            },
          }),
        }),
      );
    });

    it('replaces attachments when resubmitting with attachment metadata', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        histories: [{ id: 1, versionNumber: 1 }],
        attachments: [],
      });

      prisma.submission.update.mockResolvedValue({
        ...submission,
        contentUrl: 'Uploaded submission: revised.pdf',
      });

      await service.resubmit(
        5,
        {
          attachments: [
            {
              fileName: 'revised.pdf',
              fileUrl: '/uploads/revised.pdf',
              fileType: 'application/pdf',
            },
          ],
        },
        student,
      );

      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 50 },
          data: expect.objectContaining({
            contentUrl: 'Uploaded submission: revised.pdf',
            attachments: {
              deleteMany: {},
              create: [
                {
                  fileName: 'revised.pdf',
                  fileUrl: '/uploads/revised.pdf',
                  fileType: 'APPLICATION/PDF',
                },
              ],
            },
            histories: {
              create: expect.objectContaining({
                versionNumber: 2,
                contentUrlSnapshot: 'Uploaded submission: revised.pdf',
              }),
            },
          }),
        }),
      );
    });

    it('maps attachment and history details in getHistories', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        assignment: {
          course: {
            instructorId: 10,
            instructors: [],
          },
        },
        attachments: [
          {
            id: 3,
            fileName: 'evidence.pdf',
            fileUrl: '/uploads/evidence.pdf',
            fileType: 'APPLICATION/PDF',
          },
        ],
        histories: [
          {
            id: 8,
            versionNumber: 1,
            statusSnapshot: 'SUBMITTED',
            contentUrlSnapshot: 'https://example.com/work',
            scoreSnapshot: null,
            actedById: 20,
            actedBy: {
              role: 'STUDENT',
              profile: {
                firstName: 'Alex',
                lastName: 'Student',
              },
            },
            remarks: 'Initial submission',
            recordedAt: new Date('2026-12-01T10:00:00Z'),
          },
        ],
      });

      const result = await service.getHistories(50, student);

      expect(result.attachments[0]).toEqual({
        id: 3,
        file_name: 'evidence.pdf',
        file_url: '/uploads/evidence.pdf',
        file_type: 'APPLICATION/PDF',
      });

      expect(result.histories[0]).toEqual(
        expect.objectContaining({
          id: 8,
          version_number: 1,
          status_snapshot: 'SUBMITTED',
          acted_by_id: 20,
          acted_by_name: 'Alex Student',
          acted_by_role: 'STUDENT',
          remarks: 'Initial submission',
        }),
      );
    });

    it('grades a submission assigned to the instructor through its section', async () => {
      prisma.submission.findUnique.mockResolvedValue({
        ...submission,
        assignment: {
          ...assignment,
          sectionId: 100,
          course: {
            id: 1,
            instructorId: 30,
            instructors: [
              { id: 100, instructorId: 10, isPrimary: true },
            ],
          },
          rubrics: [],
        },
        histories: [],
      });

      prisma.enrollment.findUnique.mockResolvedValue(null);

      prisma.submission.update.mockResolvedValue({
        ...submission,
        rawScore: 85,
        percentageScore: 85,
        performanceStatus: 'PASSED',
        submissionStatus: 'GRADED',
      });

      const result = await service.grade(
        50,
        { raw_score: 85 },
        instructor,
      );

      expect(prisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            rawScore: 85,
            percentageScore: 85,
            performanceStatus: 'PASSED',
            submissionStatus: 'GRADED',
          }),
        }),
      );
      expect(result.submission_status).toBe('GRADED');
    });
  });
});


