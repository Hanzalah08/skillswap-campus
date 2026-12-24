import { Router } from 'express';
import { z } from 'zod';
import { FriendRequest, User, Notification } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { emitToUser } from '../sockets/socketHandler.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const requests = await FriendRequest.find({
      $or: [{ sender: userId }, { receiver: userId }],
    })
      .populate('sender', 'name avatarUrl department regNo semester avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo semester avgRating isOnline')
      .sort({ createdAt: -1 });

    res.json({ requests });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const sendFriendSchema = z.object({
  receiverId: z.string().min(1),
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = sendFriendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Recipient user ID is required.' });
      return;
    }

    const userId = req.user!.userId;
    const { receiverId } = parsed.data;

    if (receiverId === userId) {
      res.status(400).json({ error: 'You cannot send a friend request to yourself.' });
      return;
    }

    const receiver = await User.findById(receiverId).select('_id name isBlocked');
    if (!receiver || receiver.isBlocked) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    // Check accepted friendships separately so an older accepted record cannot
    // be hidden by a newer pending/rejected record for the same pair.
    const acceptedFriendship = await FriendRequest.findOne({
      $or: [
        { sender: userId, receiver: receiverId, status: 'accepted' },
        { sender: receiverId, receiver: userId, status: 'accepted' },
      ],
    });

    if (acceptedFriendship) {
      res.status(409).json({ error: 'You are already friends with this student.' });
      return;
    }

    const pendingRequest = await FriendRequest.findOne({
      $or: [
        { sender: userId, receiver: receiverId, status: 'pending' },
        { sender: receiverId, receiver: userId, status: 'pending' },
      ],
    });

    if (pendingRequest) {
      res.status(409).json({ error: 'A friend request is already pending.' });
      return;
    }

    const created = await FriendRequest.create({
      sender: userId,
      receiver: receiverId,
      status: 'pending',
    });

    const populated = await FriendRequest.findById(String(created._id))
      .populate('sender', 'name avatarUrl department regNo semester avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo semester avgRating isOnline');

    const notif = await Notification.create({
      user: receiverId,
      type: 'friend_request',
      text: `${req.user!.name} sent you a friend request`,
      link: '/requests?section=friends',
      isRead: false,
    });

    emitToUser(receiverId, 'notification:new', notif);
    emitToUser(receiverId, 'friend:update', populated);
    emitToUser(userId, 'friend:update', populated);

    res.status(201).json({ request: populated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const statusSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'cancelled']),
});

router.patch('/:id/status', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const existing = await FriendRequest.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Friend request not found.' });
      return;
    }

    const userId = req.user!.userId;
    const isSender = String(existing.sender) === userId;
    const isReceiver = String(existing.receiver) === userId;
    if (!isSender && !isReceiver) {
      res.status(403).json({ error: 'Not authorized to update this friend request.' });
      return;
    }

    const nextStatus = parsed.data.status;
    if ((nextStatus === 'accepted' || nextStatus === 'rejected') && (!isReceiver || existing.status !== 'pending')) {
      res.status(400).json({ error: 'Only the recipient can accept or decline a pending friend request.' });
      return;
    }
    if (nextStatus === 'cancelled' && (!isSender || existing.status !== 'pending')) {
      res.status(400).json({ error: 'Only the sender can cancel a pending friend request.' });
      return;
    }

    const updated = await FriendRequest.findByIdAndUpdate(
      String(existing._id),
      { status: nextStatus },
      { returnDocument: 'after' }
    )
      .populate('sender', 'name avatarUrl department regNo semester avgRating isOnline')
      .populate('receiver', 'name avatarUrl department regNo semester avgRating isOnline');

    const otherUserId = isSender ? String(existing.receiver) : String(existing.sender);
    if (nextStatus === 'accepted') {
      const notif = await Notification.create({
        user: otherUserId,
        type: 'friend_accepted',
        text: `${req.user!.name} accepted your friend request`,
        link: '/requests?section=friends',
        isRead: false,
      });
      emitToUser(otherUserId, 'notification:new', notif);
    }

    emitToUser(otherUserId, 'friend:update', updated);
    emitToUser(userId, 'friend:update', updated);

    res.json({ request: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await FriendRequest.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Friend record not found.' });
      return;
    }

    const userId = req.user!.userId;
    const isSender = String(existing.sender) === userId;
    const isReceiver = String(existing.receiver) === userId;
    if (!isSender && !isReceiver) {
      res.status(403).json({ error: 'Not authorized to remove this friend connection.' });
      return;
    }

    await FriendRequest.findByIdAndDelete(String(existing._id));
    const otherUserId = isSender ? String(existing.receiver) : String(existing.sender);

    emitToUser(otherUserId, 'friend:update', { _id: String(existing._id), removed: true });
    emitToUser(userId, 'friend:update', { _id: String(existing._id), removed: true });

    res.json({ ok: true, removedId: String(existing._id) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
