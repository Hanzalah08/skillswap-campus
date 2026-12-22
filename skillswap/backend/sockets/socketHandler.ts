import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { verifyToken } from '../middleware/auth.ts';
import { User, Message, Notification, FriendRequest } from '../config/db.ts';

let ioInstance: SocketIOServer | null = null;
const onlineSockets = new Map<string, Set<string>>();

interface ActiveCallRecord {
  callerId: string;
  receiverId: string;
  callType: 'audio' | 'video';
  startedAt: number;
  answeredAt: number | null;
}

const activeCalls = new Map<string, ActiveCallRecord>();

function callKey(a: string, b: string): string {
  return [String(a), String(b)].sort().join('_');
}

async function logCallTimelineEvent(params: {
  callerId: string;
  receiverId: string;
  callType: 'audio' | 'video';
  status: 'completed' | 'missed' | 'declined';
  duration: number;
}) {
  if (!ioInstance) return;
  const conversationId = callKey(params.callerId, params.receiverId);
  const labelType = params.callType === 'video' ? 'Video call' : 'Audio call';
  const summary =
    params.status === 'completed'
      ? `${labelType} · ${Math.max(1, params.duration)}s`
      : params.status === 'declined'
      ? `${labelType} declined`
      : `Missed ${params.callType} call`;

  const created = await Message.create({
    conversationId,
    sender: params.callerId,
    receiver: params.receiverId,
    text: summary,
    messageType: 'call',
    callInfo: {
      callType: params.callType,
      status: params.status,
      duration: params.duration,
    },
    readAt: params.status === 'completed' ? new Date() : null,
  });

  const populated = await Message.findById(String(created._id))
    .populate('sender', 'name avatarUrl department regNo')
    .populate('receiver', 'name avatarUrl department regNo');

  ioInstance.to(`user:${params.callerId}`).emit('chat:message', populated);
  ioInstance.to(`user:${params.receiverId}`).emit('chat:message', populated);

  if (params.status === 'missed') {
    const caller = await User.findById(params.callerId).select('name');
    const notif = await Notification.create({
      user: params.receiverId,
      type: 'call_missed',
      text: `Missed ${params.callType} call from ${caller?.name || 'a student'}`,
      link: `/chat?user=${params.callerId}`,
      isRead: false,
    });
    ioInstance.to(`user:${params.receiverId}`).emit('notification:new', notif);
  }
}

export function getIO(): SocketIOServer | null {
  return ioInstance;
}

export function isUserOnline(userId: string): boolean {
  const set = onlineSockets.get(String(userId));
  return Boolean(set && set.size > 0);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${String(userId)}`).emit(event, payload);
}

export function broadcastEvent(event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.emit(event, payload);
}

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7)
          : undefined);

      if (!token) {
        return next(new Error('Unauthorized'));
      }
      const decoded = verifyToken(token);
      const user = await User.findById(decoded.userId).select('isBlocked name role');
      if (!user || user.isBlocked) {
        return next(new Error('Account unavailable'));
      }
      socket.data.userId = String(decoded.userId);
      socket.data.userName = String(user.name);
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const userId = String(socket.data.userId);
    socket.join(`user:${userId}`);

    if (!onlineSockets.has(userId)) {
      onlineSockets.set(userId, new Set());
    }
    onlineSockets.get(userId)!.add(socket.id);

    await User.findByIdAndUpdate(userId, { isOnline: true, lastSeen: new Date() });
    io.emit('user:status', { userId, isOnline: true, lastSeen: new Date().toISOString() });

    socket.on(
      'chat:send',
      async (
        payload: { receiverId: string; text: string; tempId?: string },
        ack?: (res: { ok: boolean; message?: unknown; error?: string }) => void
      ) => {
        try {
          const receiverId = String(payload?.receiverId || '').trim();
          const text = String(payload?.text || '').trim();
          if (!receiverId || !text || text.length > 2000) {
            ack?.({ ok: false, error: 'Invalid message payload.' });
            return;
          }
          if (receiverId === userId) {
            ack?.({ ok: false, error: 'Cannot message yourself.' });
            return;
          }

          const receiver = await User.findById(receiverId).select('_id name isBlocked');
          if (!receiver || receiver.isBlocked) {
            ack?.({ ok: false, error: 'Recipient not found.' });
            return;
          }

          const conversationId = [userId, receiverId].sort().join('_');
          const msg = await Message.create({
            conversationId,
            sender: userId,
            receiver: receiverId,
            text,
            messageType: 'text',
            readAt: null,
          });

          const populated = await Message.findById(String(msg._id))
            .populate('sender', 'name avatarUrl department regNo')
            .populate('receiver', 'name avatarUrl department regNo')
            // The sender payload is spread below, so it must be a plain object.
            .lean();

          io.to(`user:${receiverId}`).emit('chat:message', populated);
          io.to(`user:${userId}`).emit('chat:message', { ...populated, tempId: payload.tempId });

          const notif = await Notification.create({
            user: receiverId,
            type: 'message',
            text: `${socket.data.userName}: ${text.slice(0, 72)}${text.length > 72 ? '...' : ''}`,
            link: `/chat?user=${userId}`,
            isRead: false,
          });
          io.to(`user:${receiverId}`).emit('notification:new', notif);

          ack?.({ ok: true, message: populated });
        } catch (err) {
          ack?.({ ok: false, error: (err as Error).message });
        }
      }
    );

    socket.on('chat:typing', (payload: { receiverId: string; isTyping: boolean }) => {
      const receiverId = String(payload?.receiverId || '');
      if (!receiverId) return;
      io.to(`user:${receiverId}`).emit('chat:typing', {
        senderId: userId,
        isTyping: Boolean(payload.isTyping),
      });
    });

    socket.on('chat:read', async (payload: { partnerId: string }) => {
      const partnerId = String(payload?.partnerId || '');
      if (!partnerId) return;
      const conversationId = [userId, partnerId].sort().join('_');
      const now = new Date();
      await Message.updateMany(
        { conversationId, sender: partnerId, receiver: userId, readAt: null },
        { $set: { readAt: now } }
      );
      io.to(`user:${partnerId}`).emit('chat:readReceipt', {
        readerId: userId,
        conversationId,
        readAt: now.toISOString(),
      });
    });

    // WebRTC Audio & Video Call Signaling + Call Privacy + Call Timeline Logs
    socket.on(
      'call:offer',
      async (payload: {
        receiverId: string;
        callType: 'audio' | 'video';
        offer: unknown;
      }) => {
        const receiverId = String(payload?.receiverId || '').trim();
        if (!receiverId || receiverId === userId) return;

        const receiver = await User.findById(receiverId).select('_id allowCallsFrom isBlocked');
        if (!receiver || receiver.isBlocked) {
          io.to(`user:${userId}`).emit('call:rejected', {
            byId: receiverId,
            reason: 'Student is unavailable.',
          });
          return;
        }

        if (receiver.allowCallsFrom === 'friends') {
          const isFriend = await FriendRequest.findOne({
            status: 'accepted',
            $or: [
              { sender: userId, receiver: receiverId },
              { sender: receiverId, receiver: userId },
            ],
          });
          if (!isFriend) {
            io.to(`user:${userId}`).emit('call:rejected', {
              byId: receiverId,
              reason: 'This student only accepts calls from campus friends.',
            });
            return;
          }
        }

        const cType = payload.callType === 'video' ? 'video' : 'audio';
        activeCalls.set(callKey(userId, receiverId), {
          callerId: userId,
          receiverId,
          callType: cType,
          startedAt: Date.now(),
          answeredAt: null,
        });

        const caller = await User.findById(userId).select('name avatarUrl department');
        io.to(`user:${receiverId}`).emit('call:incoming', {
          callerId: userId,
          callerName: caller?.name || socket.data.userName,
          callerAvatar: caller?.avatarUrl || '',
          callType: cType,
          offer: payload.offer,
        });
      }
    );

    socket.on('call:answer', (payload: { targetId: string; answer: unknown }) => {
      const targetId = String(payload?.targetId || '').trim();
      if (!targetId) return;
      const rec = activeCalls.get(callKey(userId, targetId));
      if (rec) {
        rec.answeredAt = Date.now();
      }
      io.to(`user:${targetId}`).emit('call:answered', {
        answererId: userId,
        answer: payload.answer,
      });
    });

    socket.on('call:ice', (payload: { targetId: string; candidate: unknown }) => {
      const targetId = String(payload?.targetId || '').trim();
      if (!targetId) return;
      io.to(`user:${targetId}`).emit('call:ice', {
        fromId: userId,
        candidate: payload.candidate,
      });
    });

    socket.on('call:reject', async (payload: { targetId: string }) => {
      const targetId = String(payload?.targetId || '').trim();
      if (!targetId) return;
      const key = callKey(userId, targetId);
      const rec = activeCalls.get(key);
      if (rec) {
        activeCalls.delete(key);
        await logCallTimelineEvent({
          callerId: rec.callerId,
          receiverId: rec.receiverId,
          callType: rec.callType,
          status: 'declined',
          duration: 0,
        });
      }
      io.to(`user:${targetId}`).emit('call:rejected', {
        byId: userId,
      });
    });

    socket.on('call:end', async (payload: { targetId: string }) => {
      const targetId = String(payload?.targetId || '').trim();
      if (!targetId) return;
      const key = callKey(userId, targetId);
      const rec = activeCalls.get(key);
      if (rec) {
        activeCalls.delete(key);
        const duration = rec.answeredAt
          ? Math.max(1, Math.round((Date.now() - rec.answeredAt) / 1000))
          : 0;
        await logCallTimelineEvent({
          callerId: rec.callerId,
          receiverId: rec.receiverId,
          callType: rec.callType,
          status: rec.answeredAt ? 'completed' : 'missed',
          duration,
        });
      }
      io.to(`user:${targetId}`).emit('call:ended', {
        byId: userId,
      });
    });

    socket.on('disconnect', async () => {
      const set = onlineSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineSockets.delete(userId);
          const now = new Date();
          await User.findByIdAndUpdate(userId, { isOnline: false, lastSeen: now });
          io.emit('user:status', { userId, isOnline: false, lastSeen: now.toISOString() });
        }
      }
    });
  });

  return io;
}
