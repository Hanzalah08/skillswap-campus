import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from './AuthContext.tsx';
import { useToast } from './ToastContext.tsx';
import type { NotificationItem } from '../types/index.ts';
import { api } from '../services/api.ts';

interface UnreadSummary {
  unreadMessages: number;
  pendingSwaps: number;
  pendingFriends: number;
  pendingTotal: number;
}

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  onlineMap: Record<string, boolean>;
  notifications: NotificationItem[];
  unreadCount: number;
  unreadSummary: UnreadSummary;
  refreshNotifications: () => Promise<void>;
  refreshUnreadSummary: () => Promise<void>;
  markAllRead: () => Promise<void>;
  markOneRead: (id: string) => Promise<void>;
}

const EMPTY_SUMMARY: UnreadSummary = {
  unreadMessages: 0,
  pendingSwaps: 0,
  pendingFriends: 0,
  pendingTotal: 0,
};

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const { showToast } = useToast();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [onlineMap, setOnlineMap] = useState<Record<string, boolean>>({});
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadSummary, setUnreadSummary] = useState<UnreadSummary>(EMPTY_SUMMARY);

  const refreshNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/notifications'
      );
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Ignore silent background poll error
    }
  }, [token]);

  const refreshUnreadSummary = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get<UnreadSummary>('/unread-summary');
      setUnreadSummary(data);
    } catch {
      // Ignore silent background error
    }
  }, [token]);

  useEffect(() => {
    if (!token || !user) {
      setSocket((prev) => {
        prev?.disconnect();
        return null;
      });
      setConnected(false);
      setNotifications([]);
      setUnreadCount(0);
      setUnreadSummary(EMPTY_SUMMARY);
      return;
    }

    refreshNotifications();
    refreshUnreadSummary();

    const s = io(window.location.origin, {
  path: '/socket.io',
  auth: { token },
  transports: ['polling', 'websocket'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 20000,
});

s.on('connect_error', (error) => {
  console.error('Socket connection error:', error.message);
  setConnected(false);
});

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));

    s.on('user:status', (payload: { userId: string; isOnline: boolean }) => {
      setOnlineMap((prev) => ({ ...prev, [payload.userId]: payload.isOnline }));
    });

    s.on('notification:new', (notif: NotificationItem) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notif._id)) return prev;
        return [notif, ...prev].slice(0, 30);
      });
      setUnreadCount((c) => c + 1);
      showToast(notif.text, 'info');
      refreshUnreadSummary();
    });

    s.on('chat:message', () => refreshUnreadSummary());
    s.on('chat:readReceipt', () => refreshUnreadSummary());
    s.on('request:update', () => refreshUnreadSummary());
    s.on('friend:update', () => refreshUnreadSummary());

    setSocket(s);

    return () => {
      s.disconnect();
      setConnected(false);
    };
  }, [token, user?._id, refreshNotifications, refreshUnreadSummary]);

  const markAllRead = async () => {
    await api.patch('/notifications/read-all');
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const markOneRead = async (id: string) => {
    await api.patch(`/notifications/${id}/read`);
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        onlineMap,
        notifications,
        unreadCount,
        unreadSummary,
        refreshNotifications,
        refreshUnreadSummary,
        markAllRead,
        markOneRead,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}
