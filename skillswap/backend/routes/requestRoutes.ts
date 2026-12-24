import { Router } from 'express';
import { z } from 'zod';
import { ExchangeRequest, User, Notification } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { emitToUser } from '../sockets/socketHandler.ts';

const router = Router();

const createRequestSchema = z.object({
  receiverId: z.string().min(1),
  offeredSkill: z.string().trim().min(1).max(80),
  requestedSkill: z.string().trim().min(1).max(80),
  message: z.string().trim().max(500).optional().default(''),
  scheduledDate: z.string().trim().max(20).optional().default(''),
  scheduledTime: z.string().trim().max(20).optional().default(''),
  sessionMode: z.enum(['in-person', 'online', 'audio', 'video', 'chat']).optional().default('in-person'),
  sessionLocation: z.string().trim().max(140).optional().default(''),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const direction = typeof req.query.direction === 'string' ? req.query.direction.trim() : 'all';

    const query: Record<string, unknown> = {};
    if (direction === 'incoming') {
      query.receiver = req.user!.userId;
    } else if (direction === 'outgoing') {
      query.sender = req.user!.userId;
    } else {
      query.$or = [{ sender: req.user!.userId }, { receiver: req.user!.userId }];
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    const requests = await ExchangeRequest.find(query)
      .populate('sender', 'name avatarUrl department regNo avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo avgRating isOnline')
      .sort({ createdAt: -1 });

    res.json({ requests });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid swap request' });
      return;
    }

    const {
      receiverId,
      offeredSkill,
      requestedSkill,
      message,
      scheduledDate,
      scheduledTime,
      sessionMode,
      sessionLocation,
    } = parsed.data;

    if (receiverId === req.user!.userId) {
      res.status(400).json({ error: 'You cannot send a swap request to yourself.' });
      return;
    }

    const receiver = await User.findById(receiverId).select('_id name isBlocked');
    if (!receiver || receiver.isBlocked) {
      res.status(404).json({ error: 'Recipient student not found.' });
      return;
    }

    const created = await ExchangeRequest.create({
      sender: req.user!.userId,
      receiver: receiverId,
      offeredSkill,
      requestedSkill,
      message,
      scheduledDate,
      scheduledTime,
      sessionMode,
      sessionLocation,
      status: 'pending',
    });

    const populated = await ExchangeRequest.findById(String(created._id))
      .populate('sender', 'name avatarUrl department regNo avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo avgRating isOnline');

    const notif = await Notification.create({
      user: receiverId,
      type: 'request',
      text: `${req.user!.name} requested a swap: ${offeredSkill} ↔ ${requestedSkill}`,
      link: '/requests',
      isRead: false,
    });

    emitToUser(receiverId, 'notification:new', notif);
    emitToUser(receiverId, 'request:update', populated);
    emitToUser(req.user!.userId, 'request:update', populated);

    res.status(201).json({ request: populated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const scheduleSchema = z.object({
  scheduledDate: z.string().trim().min(1).max(20),
  scheduledTime: z.string().trim().min(1).max(20),
  sessionMode: z.enum(['in-person', 'online', 'audio', 'video', 'chat']),
  sessionLocation: z.string().trim().max(140).optional().default(''),
});

router.patch('/:id/schedule', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = scheduleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select a valid date, time, and session mode.' });
      return;
    }

    const existing = await ExchangeRequest.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Exchange request not found.' });
      return;
    }

    const userId = req.user!.userId;
    const isSender = String(existing.sender) === userId;
    const isReceiver = String(existing.receiver) === userId;
    if (!isSender && !isReceiver) {
      res.status(403).json({ error: 'Not authorized to schedule this session.' });
      return;
    }
    if (existing.status !== 'pending' && existing.status !== 'accepted') {
      res.status(400).json({ error: 'Only pending or accepted swaps can be scheduled.' });
      return;
    }

    const updated = await ExchangeRequest.findByIdAndUpdate(
      String(existing._id),
      {
        scheduledDate: parsed.data.scheduledDate,
        scheduledTime: parsed.data.scheduledTime,
        sessionMode: parsed.data.sessionMode,
        sessionLocation: parsed.data.sessionLocation,
      },
      { returnDocument: 'after' }
    )
      .populate('sender', 'name avatarUrl department regNo avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo avgRating isOnline');

    const otherUserId = isSender ? String(existing.receiver) : String(existing.sender);
    const notif = await Notification.create({
      user: otherUserId,
      type: 'request',
      text: `${req.user!.name} scheduled your swap session for ${parsed.data.scheduledDate} at ${parsed.data.scheduledTime}`,
      link: '/requests',
      isRead: false,
    });

    emitToUser(otherUserId, 'notification:new', notif);
    emitToUser(otherUserId, 'request:update', updated);
    emitToUser(userId, 'request:update', updated);

    res.json({ request: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const statusSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'cancelled', 'completed']),
});

router.patch('/:id/status', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status transition' });
      return;
    }

    const existing = await ExchangeRequest.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Exchange request not found.' });
      return;
    }

    const userId = req.user!.userId;
    const isSender = String(existing.sender) === userId;
    const isReceiver = String(existing.receiver) === userId;
    if (!isSender && !isReceiver) {
      res.status(403).json({ error: 'Not authorized to modify this request.' });
      return;
    }

    const nextStatus = parsed.data.status;
    if (nextStatus === 'accepted' || nextStatus === 'rejected') {
      if (!isReceiver || existing.status !== 'pending') {
        res.status(400).json({ error: 'Only the recipient can accept or reject a pending request.' });
        return;
      }
    } else if (nextStatus === 'cancelled') {
      if (!isSender || existing.status !== 'pending') {
        res.status(400).json({ error: 'Only the sender can cancel a pending request.' });
        return;
      }
    } else if (nextStatus === 'completed') {
      if (existing.status !== 'accepted') {
        res.status(400).json({ error: 'Only accepted swaps can be marked as completed.' });
        return;
      }
    }

    const updated = await ExchangeRequest.findByIdAndUpdate(
      String(existing._id),
      { status: nextStatus },
      { returnDocument: 'after' }
    )
      .populate('sender', 'name avatarUrl department regNo avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo avgRating isOnline');

    const otherUserId = isSender ? String(existing.receiver) : String(existing.sender);
    const labelMap: Record<string, string> = {
      accepted: `${req.user!.name} accepted your skill swap (${existing.offeredSkill} ↔ ${existing.requestedSkill})`,
      rejected: `${req.user!.name} declined your swap request`,
      cancelled: `${req.user!.name} cancelled the swap request`,
      completed: `${req.user!.name} marked your swap as completed! Leave a review.`,
    };

    const notif = await Notification.create({
      user: otherUserId,
      type: nextStatus === 'accepted' ? 'accepted' : nextStatus === 'completed' ? 'completed' : 'rejected',
      text: labelMap[nextStatus],
      link: '/requests',
      isRead: false,
    });

    emitToUser(otherUserId, 'notification:new', notif);
    emitToUser(otherUserId, 'request:update', updated);
    emitToUser(userId, 'request:update', updated);

    res.json({ request: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
