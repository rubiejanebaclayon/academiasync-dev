import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      notification: {
        create: jest.fn(),
        createMany: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    service = new NotificationsService(prisma);
  });

  it('creates and maps a notification', async () => {
    const createdAt = new Date();
    prisma.notification.create.mockResolvedValue({
      id: 1,
      userId: 10,
      type: 'MESSAGE',
      title: 'New message',
      subtitle: null,
      link: null,
      isRead: false,
      createdAt,
    });

    const result = await service.create(10, {
      type: 'MESSAGE',
      title: 'New message',
    });

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: {
        userId: 10,
        type: 'MESSAGE',
        title: 'New message',
        subtitle: null,
        link: null,
      },
    });
    expect(result).toEqual({
      id: 1,
      user_id: 10,
      type: 'MESSAGE',
      title: 'New message',
      subtitle: null,
      link: null,
      is_read: false,
      created_at: createdAt,
    });
  });

  it('deduplicates user IDs when creating notifications for many users', async () => {
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    await service.createForMany([1, 1, 2, 0, -1], {
      type: 'NOTICE',
      title: 'Announcement',
    });

    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: 1,
          type: 'NOTICE',
          title: 'Announcement',
          subtitle: null,
          link: null,
        },
        {
          userId: 2,
          type: 'NOTICE',
          title: 'Announcement',
          subtitle: null,
          link: null,
        },
      ],
    });
  });

  it('does not call the database when no valid user IDs are provided', async () => {
    await service.createForMany([0, -1], {
      type: 'NOTICE',
      title: 'Announcement',
    });

    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  it('returns notifications and unread count for a user', async () => {
    const createdAt = new Date();

    prisma.notification.findMany.mockResolvedValue([
      {
        id: 5,
        userId: 10,
        type: 'MESSAGE',
        title: 'Hello',
        subtitle: null,
        link: '/messages',
        isRead: false,
        createdAt,
      },
    ]);
    prisma.notification.count.mockResolvedValue(1);

    const result = await service.listForUser(10);

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: { userId: 10 },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    expect(prisma.notification.count).toHaveBeenCalledWith({
      where: { userId: 10, isRead: false },
    });
    expect(result.items).toHaveLength(1);
    expect(result.unread_count).toBe(1);
    expect(result.items[0].user_id).toBe(10);
  });

  it('throws when marking a nonexistent notification as read', async () => {
    prisma.notification.findUnique.mockResolvedValue(null);

    await expect(service.markRead(99, 10)).rejects.toThrow(
      NotFoundException,
    );

    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('prevents a user from marking another user notification as read', async () => {
    prisma.notification.findUnique.mockResolvedValue({
      id: 5,
      userId: 20,
    });

    await expect(service.markRead(5, 10)).rejects.toThrow(
      ForbiddenException,
    );

    expect(prisma.notification.update).not.toHaveBeenCalled();
  });

  it('allows the notification owner to mark it as read', async () => {
    const updated = {
      id: 5,
      userId: 10,
      type: 'MESSAGE',
      title: 'Hello',
      subtitle: null,
      link: null,
      isRead: true,
      createdAt: new Date(),
    };

    prisma.notification.findUnique.mockResolvedValue({
      id: 5,
      userId: 10,
    });
    prisma.notification.update.mockResolvedValue(updated);

    const result = await service.markRead(5, 10);

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { isRead: true },
    });
    expect(result.is_read).toBe(true);
  });

  it('marks only the specified user unread notifications as read', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 3 });

    const result = await service.markAllRead(10);

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 10, isRead: false },
      data: { isRead: true },
    });
    expect(result).toEqual({
      message: 'All notifications marked as read.',
    });
  });
});
