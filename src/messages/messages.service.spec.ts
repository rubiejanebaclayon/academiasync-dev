import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  let service: MessagesService;
  let prisma: any;
  let notifications: any;

  const student = { sub: 10, role: 'STUDENT' };
  const instructor = { sub: 20, role: 'INSTRUCTOR' };
  const admin = { sub: 30, role: 'ADMIN' };

  beforeEach(() => {
    prisma = {
      message: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
    };

    notifications = {
      create: jest.fn().mockResolvedValue({}),
    };

    service = new MessagesService(prisma, notifications);
  });

  describe('send', () => {
    it('rejects a message without a recipient', async () => {
      await expect(
        service.send(
          { subject: 'Hello', body: 'A valid message body' },
          student,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('prevents users from messaging themselves', async () => {
      await expect(
        service.send(
          {
            recipientId: 10,
            subject: 'Hello',
            body: 'A valid message body',
          },
          student,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects subjects shorter than three characters', async () => {
      await expect(
        service.send(
          {
            recipientId: 20,
            subject: 'Hi',
            body: 'A valid message body',
          },
          student,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects message bodies shorter than five characters', async () => {
      await expect(
        service.send(
          {
            recipientId: 20,
            subject: 'Hello',
            body: 'Test',
          },
          student,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects nonexistent or inactive recipients', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.send(
          {
            recipientId: 20,
            subject: 'Hello',
            body: 'A valid message body',
          },
          student,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('prevents students from messaging other students', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 20,
        role: 'STUDENT',
        isActive: true,
      });

      await expect(
        service.send(
          {
            recipientId: 20,
            subject: 'Hello',
            body: 'A valid message body',
          },
          student,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('creates a message and notifies its recipient', async () => {
      const createdAt = new Date();

      prisma.user.findUnique.mockResolvedValue({
        id: 20,
        role: 'INSTRUCTOR',
        isActive: true,
      });

      prisma.message.create.mockResolvedValue({
        id: 1,
        senderId: 10,
        recipientId: 20,
        courseId: null,
        subject: '  Question  ',
        body: '  I need some help.  ',
        isRead: false,
        sentAt: createdAt,
        sender: {
          role: 'STUDENT',
          profile: { firstName: 'Jane', lastName: 'Doe' },
        },
        recipient: {
          role: 'INSTRUCTOR',
          profile: { firstName: 'John', lastName: 'Smith' },
        },
        course: null,
      });

      const result = await service.send(
        {
          recipientId: 20,
          subject: '  Question  ',
          body: '  I need some help.  ',
        },
        student,
      );

      expect(prisma.message.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            senderId: 10,
            recipientId: 20,
            courseId: null,
            subject: 'Question',
            body: 'I need some help.',
          },
        }),
      );

      expect(notifications.create).toHaveBeenCalledWith(
        20,
        expect.objectContaining({
          type: 'MESSAGE',
          title: 'Question',
          link: '/messages',
        }),
      );

      expect(result.id).toBe(1);
      expect(result.sender_id).toBe(10);
      expect(result.recipient_id).toBe(20);
    });
  });

  describe('list', () => {
    it('returns messages involving the authenticated user', async () => {
      prisma.message.findMany.mockResolvedValue([]);

      const result = await service.list(student);

      expect(prisma.message.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { senderId: 10 },
              { recipientId: 10 },
            ],
          },
          orderBy: { sentAt: 'desc' },
        }),
      );
      expect(result).toEqual([]);
    });
  });

  describe('markRead', () => {
    it('throws when the message does not exist', async () => {
      prisma.message.findUnique.mockResolvedValue(null);

      await expect(
        service.markRead(1, student),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.message.update).not.toHaveBeenCalled();
    });

    it('prevents a non-recipient from marking a message as read', async () => {
      prisma.message.findUnique.mockResolvedValue({
        id: 1,
        senderId: 10,
        recipientId: 20,
      });

      await expect(
        service.markRead(1, student),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.message.update).not.toHaveBeenCalled();
    });

    it('allows the recipient to mark a message as read', async () => {
      prisma.message.findUnique.mockResolvedValue({
        id: 1,
        senderId: 10,
        recipientId: 20,
      });
      prisma.message.update.mockResolvedValue({
        id: 1,
        isRead: true,
      });

      const result = await service.markRead(1, instructor);

      expect(prisma.message.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { isRead: true },
      });
      expect(result.isRead).toBe(true);
    });

    it('allows an administrator to mark a message as read', async () => {
      prisma.message.findUnique.mockResolvedValue({
        id: 1,
        senderId: 10,
        recipientId: 20,
      });
      prisma.message.update.mockResolvedValue({
        id: 1,
        isRead: true,
      });

      await expect(
        service.markRead(1, admin),
      ).resolves.toEqual({
        id: 1,
        isRead: true,
      });
    });
  });
});
