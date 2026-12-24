import fs from 'fs';
import { Router } from 'express';
import { z } from 'zod';
import { Message, User, Notification, ExchangeRequest, FriendRequest } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { uploadAudio, uploadStudyFile, validateMagicBytes } from '../middleware/upload.ts';
import { emitToUser } from '../sockets/socketHandler.ts';

const router = Router();

router.get('/unread-summary', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [unreadMessages, pendingSwaps, pendingFriends] = await Promise.all([
      Message.countDocuments({ receiver: userId, readAt: null }),
      ExchangeRequest.countDocuments({ receiver: userId, status: 'pending' }),
      FriendRequest.countDocuments({ receiver: userId, status: 'pending' }),
    ]);

    res.json({
      unreadMessages,
      pendingSwaps,
      pendingFriends,
      pendingTotal: pendingSwaps + pendingFriends,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/conversations', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const allMessages = await Message.find({
      $or: [{ sender: userId }, { receiver: userId }],
    })
      .populate('sender', 'name avatarUrl department regNo isOnline lastSeen')
      .populate('receiver', 'name avatarUrl department regNo isOnline lastSeen')
      .sort({ createdAt: -1 });

    const convMap = new Map<
      string,
      {
        conversationId: string;
        partner: Record<string, unknown>;
        lastMessage: Record<string, unknown>;
        unreadCount: number;
      }
    >();

    for (const msg of Array.isArray(allMessages) ? allMessages : []) {
      const senderId = String((msg.sender as Record<string, unknown>)?._id || msg.sender);
      const receiverId = String((msg.receiver as Record<string, unknown>)?._id || msg.receiver);
      const partnerObj = senderId === userId ? msg.receiver : msg.sender;
      const partnerId = senderId === userId ? receiverId : senderId;
      if (!partnerObj || !partnerId) continue;

      const convId = String(msg.conversationId);
      if (!convMap.has(convId)) {
        convMap.set(convId, {
          conversationId: convId,
          partner: partnerObj as Record<string, unknown>,
          lastMessage: msg,
          unreadCount: 0,
        });
      }
      if (receiverId === userId && !msg.readAt) {
        convMap.get(convId)!.unreadCount += 1;
      }
    }

    res.json({ conversations: Array.from(convMap.values()) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/messages/:partnerId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const partnerId = String(req.params.partnerId);
    const partner = await User.findById(partnerId).select(
      'name avatarUrl department regNo semester isOnline lastSeen avgRating'
    );
    if (!partner) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const conversationId = [userId, partnerId].sort().join('_');
    const now = new Date();
    await Message.updateMany(
      { conversationId, sender: partnerId, receiver: userId, readAt: null },
      { $set: { readAt: now } }
    );

    emitToUser(partnerId, 'chat:readReceipt', {
      readerId: userId,
      conversationId,
      readAt: now.toISOString(),
    });

    const messages = await Message.find({ conversationId })
      .populate('sender', 'name avatarUrl department regNo')
      .populate('receiver', 'name avatarUrl department regNo')
      .sort({ createdAt: 1 });

    res.json({ partner, conversationId, messages });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/messages/:messageId/file', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const message = await Message.findById(String(req.params.messageId)).select('+fileData');
    const userId = req.user!.userId;
    if (!message || message.messageType !== 'file' ||
        String(message.sender) !== userId && String(message.receiver) !== userId) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const data = message.fileData;
    if (data) {
      res.type(message.fileMimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(message.fileName || 'download')}`);
      res.send(data);
      return;
    }
    const legacyPath = typeof message.fileUrl === 'string' && message.fileUrl.startsWith('/uploads/')
      ? `${process.cwd()}${message.fileUrl}` : '';
    if (legacyPath && fs.existsSync(legacyPath)) {
      res.download(legacyPath, message.fileName || 'download');
      return;
    }
    res.status(404).json({ error: 'This older attachment is no longer stored on the server.' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const sendMessageSchema = z.object({
  receiverId: z.string().min(1),
  text: z.string().trim().min(1).max(2000),
});

router.post('/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message' });
      return;
    }

    const userId = req.user!.userId;
    const { receiverId, text } = parsed.data;
    if (receiverId === userId) {
      res.status(400).json({ error: 'Cannot message yourself.' });
      return;
    }

    const receiver = await User.findById(receiverId).select('_id name isBlocked');
    if (!receiver || receiver.isBlocked) {
      res.status(404).json({ error: 'Recipient not found.' });
      return;
    }

    const conversationId = [userId, receiverId].sort().join('_');
    const created = await Message.create({
      conversationId,
      sender: userId,
      receiver: receiverId,
      text,
      messageType: 'text',
      audioUrl: '',
      audioDuration: 0,
      readAt: null,
    });

    const populated = await Message.findById(String(created._id))
      .populate('sender', 'name avatarUrl department regNo')
      .populate('receiver', 'name avatarUrl department regNo');

    emitToUser(receiverId, 'chat:message', populated);
    emitToUser(userId, 'chat:message', populated);

    const notif = await Notification.create({
      user: receiverId,
      type: 'message',
      text: `${req.user!.name}: ${text.slice(0, 72)}${text.length > 72 ? '...' : ''}`,
      link: `/chat?user=${userId}`,
      isRead: false,
    });
    emitToUser(receiverId, 'notification:new', notif);

    res.status(201).json({ message: populated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post(
  '/messages/voice',
  requireAuth,
  uploadAudio.single('audio'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.userId;
      const receiverId = typeof req.body.receiverId === 'string' ? req.body.receiverId.trim() : '';
      const audioDuration = Math.max(1, Math.min(600, Number(req.body.duration) || 1));

      if (!receiverId || !req.file) {
        res.status(400).json({ error: 'Recipient and audio recording are required.' });
        return;
      }
      if (!validateMagicBytes(req.file.path, 'audio')) {
        fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Invalid audio file signature.' });
        return;
      }
      if (receiverId === userId) {
        fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Cannot send voice message to yourself.' });
        return;
      }

      const receiver = await User.findById(receiverId).select('_id name isBlocked');
      if (!receiver || receiver.isBlocked) {
        fs.unlink(req.file.path, () => {});
        res.status(404).json({ error: 'Recipient not found.' });
        return;
      }

      const audioUrl = `/uploads/${req.file.filename}`;
      const conversationId = [userId, receiverId].sort().join('_');
      const created = await Message.create({
        conversationId,
        sender: userId,
        receiver: receiverId,
        text: 'Voice message',
        messageType: 'voice',
        audioUrl,
        audioDuration,
        readAt: null,
      });

      const populated = await Message.findById(String(created._id))
        .populate('sender', 'name avatarUrl department regNo')
        .populate('receiver', 'name avatarUrl department regNo');

      emitToUser(receiverId, 'chat:message', populated);
      emitToUser(userId, 'chat:message', populated);

      const notif = await Notification.create({
        user: receiverId,
        type: 'message',
        text: `${req.user!.name} sent a voice message (${audioDuration}s)`,
        link: `/chat?user=${userId}`,
        isRead: false,
      });
      emitToUser(receiverId, 'notification:new', notif);

      res.status(201).json({ message: populated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

router.post(
  '/messages/file',
  requireAuth,
  uploadStudyFile.single('file'),
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.userId;
      const receiverId = typeof req.body.receiverId === 'string' ? req.body.receiverId.trim() : '';
      const caption = typeof req.body.caption === 'string' ? req.body.caption.trim().slice(0, 200) : '';

      if (!receiverId || !req.file) {
        res.status(400).json({ error: 'Recipient and study file are required.' });
        return;
      }
      if (!validateMagicBytes(req.file.path, 'document')) {
        fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'File signature does not match an allowed study document or image.' });
        return;
      }
      if (receiverId === userId) {
        fs.unlink(req.file.path, () => {});
        res.status(400).json({ error: 'Cannot share files with yourself.' });
        return;
      }

      const receiver = await User.findById(receiverId).select('_id name isBlocked');
      if (!receiver || receiver.isBlocked) {
        fs.unlink(req.file.path, () => {});
        res.status(404).json({ error: 'Recipient not found.' });
        return;
      }

      const safeName = req.file.originalname.replace(/[^\w.\- ()]/g, '_').slice(0, 100);
      const conversationId = [userId, receiverId].sort().join('_');

      const created = await Message.create({
        conversationId,
        sender: userId,
        receiver: receiverId,
        text: caption || `Shared study file: ${safeName}`,
        messageType: 'file',
        fileUrl: '',
        fileName: safeName,
        fileSize: req.file.size,
        fileData: fs.readFileSync(req.file.path),
        fileMimeType: req.file.mimetype,
        readAt: null,
      });
      created.fileUrl = `/api/messages/${created._id}/file`;
      await created.save();
      fs.unlink(req.file.path, () => {});

      const populated = await Message.findById(String(created._id))
        .populate('sender', 'name avatarUrl department regNo')
        .populate('receiver', 'name avatarUrl department regNo');

      emitToUser(receiverId, 'chat:message', populated);
      emitToUser(userId, 'chat:message', populated);

      const notif = await Notification.create({
        user: receiverId,
        type: 'message',
        text: `${req.user!.name} shared a study file: ${safeName}`,
        link: `/chat?user=${userId}`,
        isRead: false,
      });
      emitToUser(receiverId, 'notification:new', notif);

      res.status(201).json({ message: populated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

export default router;
