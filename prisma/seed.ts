
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomInt } from 'crypto';

const prisma = new PrismaClient();

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length = 10): string {
  return Array.from({ length }, () =>
    alphabet[randomInt(0, alphabet.length)],
  ).join('');
}

async function uniqueCourseCode(): Promise<string> {
  while (true) {
    const code = generateCode();
    const existing = await prisma.course.findUnique({
      where: { joinCode: code },
    });
    if (!existing) return code;
  }
}

async function uniqueSectionCode(): Promise<string> {
  while (true) {
    const code = generateCode();
    const existing = await prisma.courseInstructor.findUnique({
      where: { joinCode: code },
    });
    if (!existing) return code;
  }
}

async function main() {
  const password = process.env.DEV_SEED_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error(
      'Set DEV_SEED_PASSWORD to a development-only password of at least 12 characters before running the seed.',
    );
  }

  console.log('Starting AcademiaSync development seed...');

  // ---------------------------------------------------------
  // 1. USERS AND PROFILES
  // ---------------------------------------------------------

  const userDefinitions = [
    {
      email: 'admin@example.com',
      firstName: 'Ana',
      lastName: 'Reyes',
      role: 'ADMIN',
      verificationStatus: 'VERIFIED',
      institutionalId: 'ADM-2018-003',
      department: 'Academic Affairs',
      programOrTitle: 'System Administrator',
    },
    {
      email: 'instructor@example.com',
      firstName: 'Ramon',
      lastName: 'Dela Cruz',
      role: 'INSTRUCTOR',
      verificationStatus: 'VERIFIED',
      institutionalId: 'FAC-2019-014',
      department: 'CCIS',
      programOrTitle: 'Assistant Professor III',
    },
    {
      email: 'maria@example.com',
      firstName: 'Maria',
      lastName: 'Lopez',
      role: 'INSTRUCTOR',
      verificationStatus: 'VERIFIED',
      institutionalId: 'FAC-2020-021',
      department: 'CCIS',
      programOrTitle: 'Instructor II',
    },
    {
      email: 'student@example.com',
      firstName: 'Jane',
      lastName: 'Doe',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2024-01042',
      department: 'CCIS',
      programOrTitle: 'BSIT',
    },
    {
      email: 'mark@example.com',
      firstName: 'Mark',
      lastName: 'Santos',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2024-01088',
      department: 'CCIS',
      programOrTitle: 'BSIT',
    },
    {
      email: 'claire@example.com',
      firstName: 'Claire',
      lastName: 'Villanueva',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2024-01105',
      department: 'CCIS',
      programOrTitle: 'BSIT',
    },
    {
      email: 'daniel@example.com',
      firstName: 'Daniel',
      lastName: 'Mendoza',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2024-01129',
      department: 'CCIS',
      programOrTitle: 'BSIT',
    },
    {
      email: 'sofia@example.com',
      firstName: 'Sofia',
      lastName: 'Lim',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2024-01144',
      department: 'CCIS',
      programOrTitle: 'BSCS',
    },
    {
      email: 'pending@example.com',
      firstName: 'Carlo',
      lastName: 'Mendoza',
      role: 'STUDENT',
      verificationStatus: 'PENDING_VERIFICATION',
      institutionalId: '2026-01409',
      department: 'CCIS',
      programOrTitle: 'BSIT',
    },
    {
      email: 'asdad@gmail.com',
      firstName: 'jobert',
      lastName: 'bautita',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2026-8975',
      department: null,
      programOrTitle: null,
    },
    {
      email: 'ashley@gmail.com',
      firstName: 'ashley',
      lastName: 'buba',
      role: 'STUDENT',
      verificationStatus: 'VERIFIED',
      institutionalId: '2026-1234',
      department: null,
      programOrTitle: null,
    },
  ] as const;

  const userIds: Record<string, number> = {};

  for (const user of userDefinitions) {
    // Each account receives its own Argon2id salt and hash.
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    const profile = {
      firstName: user.firstName,
      lastName: user.lastName,
      institutionalId: user.institutionalId,
      department: user.department,
      programOrTitle: user.programOrTitle,
    };

    const savedUser = await prisma.user.upsert({
      where: { email: user.email },
      create: {
        email: user.email,
        passwordHash,
        role: user.role as any,
        isActive: true,
        verificationStatus: user.verificationStatus as any,
        verifiedAt:
          user.verificationStatus === 'VERIFIED' ? new Date() : null,
        profile: {
          create: profile,
        },
      },
      update: {
        passwordHash,
        role: user.role as any,
        isActive: true,
        verificationStatus: user.verificationStatus as any,
        verifiedAt:
          user.verificationStatus === 'VERIFIED' ? new Date() : null,
        profile: {
          upsert: {
            create: profile,
            update: profile,
          },
        },
      },
    });

    userIds[user.email] = savedUser.id;
    console.log(`User prepared: ${user.email}`);
  }

  // ---------------------------------------------------------
  // 2. COURSES AND INSTRUCTOR SECTIONS
  // ---------------------------------------------------------

  const courseDefinitions = [
    {
      courseCode: 'ITE-18',
      title: 'Application Development and Emerging Technologies',
      description:
        'Development sample course covering full-stack component-based web applications, REST APIs, normalized databases, role-based access control, and outcome-based education.',
      academicTerm: 'AY 2025-2026 · 2nd Semester',
      primaryInstructor: 'instructor@example.com',
      sections: [
        {
          instructor: 'instructor@example.com',
          sectionName: 'Section A',
          isPrimary: true,
        },
        {
          instructor: 'maria@example.com',
          sectionName: 'Section B',
          isPrimary: false,
        },
      ],
    },
    {
      courseCode: 'IT 108',
      title: 'Advanced Database Management Systems',
      description:
        'Development sample course covering advanced SQL, database normalization from 1NF to BCNF, views, indexing, functions, stored procedures, transactions, authorization, triggers, backup and recovery, distributed databases, cloud databases, and NoSQL.',
      academicTerm: 'AY 2025-2026 · 2nd Semester',
      primaryInstructor: 'maria@example.com',
      sections: [
        {
          instructor: 'maria@example.com',
          sectionName: 'Section A',
          isPrimary: true,
        },
      ],
    },
    {
      courseCode: 'IT-101',
      title: 'Introduction to Computing',
      description:
        'Development sample introductory course covering fundamental computing concepts, computer systems, software, hardware, and information technology.',
      academicTerm: 'AY 2025-2026 · 1st Semester',
      primaryInstructor: 'instructor@example.com',
      sections: [
        {
          instructor: 'instructor@example.com',
          sectionName: 'Section A',
          isPrimary: true,
        },
      ],
    },
    {
      courseCode: 'IT-220',
      title: 'Human-Computer Interaction',
      description:
        'Development sample course covering user-centered design, usability, interaction principles, prototyping, accessibility, and interface evaluation.',
      academicTerm: 'AY 2025-2026 · 2nd Semester',
      primaryInstructor: 'maria@example.com',
      sections: [
        {
          instructor: 'maria@example.com',
          sectionName: 'Section A',
          isPrimary: true,
        },
      ],
    },
  ] as const;

  const courseIds: Record<string, number> = {};
  const sectionIds: Record<string, number> = {};

  for (const course of courseDefinitions) {
    const primaryInstructorId = userIds[course.primaryInstructor];

    const savedCourse = await prisma.course.upsert({
      where: { courseCode: course.courseCode },
      create: {
        courseCode: course.courseCode,
        title: course.title,
        description: course.description,
        academicTerm: course.academicTerm,
        instructorId: primaryInstructorId,
        joinCode: await uniqueCourseCode(),
      },
      update: {
        title: course.title,
        description: course.description,
        academicTerm: course.academicTerm,
        instructorId: primaryInstructorId,
      },
    });

    courseIds[course.courseCode] = savedCourse.id;

    // Ensure exactly the intended section is primary.
    await prisma.courseInstructor.updateMany({
      where: { courseId: savedCourse.id },
      data: { isPrimary: false },
    });

    for (const section of course.sections) {
      const instructorId = userIds[section.instructor];

      const savedSection = await prisma.courseInstructor.upsert({
        where: {
          courseId_sectionName: {
            courseId: savedCourse.id,
            sectionName: section.sectionName,
          },
        },
        create: {
          courseId: savedCourse.id,
          instructorId,
          sectionName: section.sectionName,
          joinCode: await uniqueSectionCode(),
          isPrimary: section.isPrimary,
        },
        update: {
          instructorId,
          isPrimary: section.isPrimary,
        },
      });

      sectionIds[
        `${course.courseCode}|${section.sectionName}`
      ] = savedSection.id;
    }

    console.log(`Course prepared: ${course.courseCode}`);
  }

  // ---------------------------------------------------------
  // 3. COURSE OUTCOMES
  // ---------------------------------------------------------

  const outcomeDefinitions = [
    {
      courseCode: 'ITE-18',
      coCode: 'CO1',
      description:
        '[DEVELOPMENT SAMPLE] Analyze application requirements and design suitable full-stack application architectures.',
    },
    {
      courseCode: 'ITE-18',
      coCode: 'CO2',
      description:
        '[DEVELOPMENT SAMPLE] Develop component-based web applications that communicate through REST APIs.',
    },
    {
      courseCode: 'ITE-18',
      coCode: 'CO3',
      description:
        '[DEVELOPMENT SAMPLE] Integrate normalized databases, authentication, and role-based access control into web applications.',
    },
    {
      courseCode: 'IT 108',
      coCode: 'CO1',
      description:
        '[DEVELOPMENT SAMPLE] Apply database normalization principles to design reliable relational database structures.',
    },
    {
      courseCode: 'IT 108',
      coCode: 'CO2',
      description:
        '[DEVELOPMENT SAMPLE] Construct advanced SQL queries, views, functions, and stored procedures.',
    },
    {
      courseCode: 'IT 108',
      coCode: 'CO3',
      description:
        '[DEVELOPMENT SAMPLE] Evaluate database performance, security, transaction management, and recovery strategies.',
    },
    {
      courseCode: 'IT-101',
      coCode: 'CO1',
      description:
        '[DEVELOPMENT SAMPLE] Explain fundamental computing concepts and the components of computer systems.',
    },
    {
      courseCode: 'IT-220',
      coCode: 'CO1',
      description:
        '[DEVELOPMENT SAMPLE] Apply human-computer interaction principles to evaluate and design usable interfaces.',
    },
  ] as const;

  const outcomeIds: Record<string, number> = {};

  for (const outcome of outcomeDefinitions) {
    const courseId = courseIds[outcome.courseCode];

    const savedOutcome = await prisma.courseOutcome.upsert({
      where: {
        courseId_coCode: {
          courseId,
          coCode: outcome.coCode,
        },
      },
      create: {
        courseId,
        coCode: outcome.coCode,
        description: outcome.description,
        targetPct: 60,
      },
      update: {
        description: outcome.description,
        targetPct: 60,
      },
    });

    outcomeIds[
      `${outcome.courseCode}|${outcome.coCode}`
    ] = savedOutcome.id;
  }

  console.log('Eight course outcomes prepared.');

  // ---------------------------------------------------------
  // 4. DEVELOPMENT SAMPLE ASSIGNMENTS
  // ---------------------------------------------------------

  const assignmentDefinitions = [
    // ITE-18: 5 assignments
    {
      courseCode: 'ITE-18',
      sectionName: 'Section A',
      coCode: 'CO1',
      title: 'Sample Requirements Analysis Quiz',
      category: 'QUIZ',
      weightPercentage: 20,
      dueDate: '2027-01-15T23:59:00.000Z',
    },
    {
      courseCode: 'ITE-18',
      sectionName: 'Section A',
      coCode: 'CO1',
      title: 'Sample Application Architecture Activity',
      category: 'ACTIVITY',
      weightPercentage: 20,
      dueDate: '2027-01-22T23:59:00.000Z',
    },
    {
      courseCode: 'ITE-18',
      sectionName: 'Section A',
      coCode: 'CO2',
      title: 'Sample REST API Laboratory',
      category: 'LABORATORY',
      weightPercentage: 20,
      dueDate: '2027-01-29T23:59:00.000Z',
    },
    {
      courseCode: 'ITE-18',
      sectionName: 'Section B',
      coCode: 'CO2',
      title: 'Sample Component-Based Application Project',
      category: 'PROJECT',
      weightPercentage: 20,
      dueDate: '2027-02-05T23:59:00.000Z',
    },
    {
      courseCode: 'ITE-18',
      sectionName: 'Section B',
      coCode: 'CO3',
      title: 'Sample Application Security Presentation',
      category: 'PRESENTATION',
      weightPercentage: 20,
      dueDate: '2027-02-12T23:59:00.000Z',
    },

    // IT 108: 6 assignments
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO1',
      title: 'Sample Database Normalization Quiz',
      category: 'QUIZ',
      weightPercentage: 15,
      dueDate: '2027-01-15T23:59:00.000Z',
    },
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO1',
      title: 'Sample Relational Design Activity',
      category: 'ACTIVITY',
      weightPercentage: 15,
      dueDate: '2027-01-22T23:59:00.000Z',
    },
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO2',
      title: 'Sample Advanced SQL Laboratory',
      category: 'LABORATORY',
      weightPercentage: 15,
      dueDate: '2027-01-29T23:59:00.000Z',
    },
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO2',
      title: 'Sample Stored Procedure Project',
      category: 'PROJECT',
      weightPercentage: 15,
      dueDate: '2027-02-05T23:59:00.000Z',
    },
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO3',
      title: 'Sample Database Security Examination',
      category: 'EXAM',
      weightPercentage: 20,
      dueDate: '2027-02-12T23:59:00.000Z',
    },
    {
      courseCode: 'IT 108',
      sectionName: 'Section A',
      coCode: 'CO3',
      title: 'Sample Backup and Recovery Presentation',
      category: 'PRESENTATION',
      weightPercentage: 20,
      dueDate: '2027-02-19T23:59:00.000Z',
    },

    // IT-101: 1 assignment
    {
      courseCode: 'IT-101',
      sectionName: 'Section A',
      coCode: 'CO1',
      title: 'Sample Introduction to Computing Quiz',
      category: 'QUIZ',
      weightPercentage: 100,
      dueDate: '2027-01-15T23:59:00.000Z',
    },
  ] as const;

  for (const assignment of assignmentDefinitions) {
    const courseId = courseIds[assignment.courseCode];
    const sectionId =
      sectionIds[
        `${assignment.courseCode}|${assignment.sectionName}`
      ];
    const coId =
      outcomeIds[
        `${assignment.courseCode}|${assignment.coCode}`
      ];

    if (!courseId || !sectionId || !coId) {
      throw new Error(
        `Missing course, section, or outcome for ${assignment.title}`,
      );
    }

    const data = {
      courseId,
      sectionId,
      coId,
      title: assignment.title,
      description:
        '[DEVELOPMENT SAMPLE] This assignment is sample content generated for local AcademiaSync development and testing. Replace it with the approved academic instructions when available.',
      category: assignment.category as any,
      maxScore: 100,
      passingScore: 60,
      weightPercentage: assignment.weightPercentage,
      dueDate: new Date(assignment.dueDate),
    };

    const existing = await prisma.assignment.findFirst({
      where: {
        courseId,
        title: assignment.title,
      },
    });

    if (existing) {
      await prisma.assignment.update({
        where: { id: existing.id },
        data,
      });
    } else {
      await prisma.assignment.create({ data });
    }
  }

  console.log('Twelve development sample assignments prepared.');

  // ---------------------------------------------------------
  // 5. FINAL SUMMARY
  // ---------------------------------------------------------

  const [
    totalUsers,
    totalCourses,
    totalSections,
    totalOutcomes,
    totalAssignments,
    pendingUsers,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.course.count(),
    prisma.courseInstructor.count(),
    prisma.courseOutcome.count(),
    prisma.assignment.count(),
    prisma.user.count({
      where: { verificationStatus: 'PENDING_VERIFICATION' },
    }),
  ]);

  console.log('\n===== DEVELOPMENT SEED SUMMARY =====');
  console.log(`Users: ${totalUsers}`);
  console.log(`Courses: ${totalCourses}`);
  console.log(`Instructor sections: ${totalSections}`);
  console.log(`Course outcomes: ${totalOutcomes}`);
  console.log(`Assignments: ${totalAssignments}`);
  console.log(`Pending-verification users: ${pendingUsers}`);
  console.log('\nStudent enrollments were intentionally not generated.');
  console.log('No grades, submissions, or messages were generated.');
  console.log('Development seed completed.');
}

main()
  .catch((error) => {
    console.error('Development seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
