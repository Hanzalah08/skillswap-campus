import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setAuthToken } from '../services/api.ts';
import type { User } from '../types/index.ts';
import { normalizeUserFields } from '../utils/skillFields.ts';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  showAvatarPrompt: boolean;
  triggerAvatarPrompt: () => void;
  dismissAvatarPrompt: () => void;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    regNo?: string;
    department?: string;
    semester?: number;
    skillsToTeach?: string[];
    skillsToLearn?: string[];
    teachSkills?: string[];
    learnSkills?: string[];
    canTeach?: string[];
    wantsToLearn?: string[];
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  updateLocalUser: (next: User) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const TAB_SESSION_KEY = 'skillswap_tab_session';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAvatarPrompt, setShowAvatarPrompt] = useState(false);

  const triggerAvatarPrompt = useCallback(() => {
    setShowAvatarPrompt(true);
  }, []);

  const dismissAvatarPrompt = useCallback(() => {
    setShowAvatarPrompt(false);
  }, []);

  const applySession = useCallback((nextToken: string | null, nextUser: User | null) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser ? normalizeUserFields(nextUser) : null);
    if (nextToken) sessionStorage.setItem(TAB_SESSION_KEY, 'active');
    else sessionStorage.removeItem(TAB_SESSION_KEY);
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const { data } = await api.get<{ token: string; user: User }>('/auth/me');
      const normalizedUser = normalizeUserFields(data.user);
      applySession(data.token, normalizedUser);
      return normalizedUser;
    } catch {
      applySession(null, null);
      return null;
    }
  }, [applySession]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!sessionStorage.getItem(TAB_SESSION_KEY)) {
          await api.post('/auth/logout').catch(() => undefined);
          if (mounted) applySession(null, null);
          return;
        }
        const { data } = await api.get<{ token: string; user: User }>('/auth/me');
        if (mounted) applySession(data.token, normalizeUserFields(data.user));
      } catch {
        if (mounted) applySession(null, null);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [applySession]);

  useEffect(() => {
    if (!user) return;

    let timeoutId = 0;
    const endIdleSession = () => {
      void api.post('/auth/logout').catch(() => undefined).finally(() => {
        setShowAvatarPrompt(false);
        applySession(null, null);
      });
    };
    const resetIdleTimer = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(endIdleSession, 3 * 60 * 1000);
    };
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'mousemove', 'scroll', 'touchstart'];

    activityEvents.forEach((eventName) => window.addEventListener(eventName, resetIdleTimer, { passive: true }));
    resetIdleTimer();
    return () => {
      window.clearTimeout(timeoutId);
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, resetIdleTimer));
    };
  }, [user, applySession]);

  const login = async (email: string, password: string): Promise<User> => {
    const { data } = await api.post<{ token: string; user: User }>('/auth/login', {
      email,
      password,
    });
    const normalizedUser = normalizeUserFields(data.user);
    applySession(data.token, normalizedUser);
    setShowAvatarPrompt(true);
    return normalizedUser;
  };

  const register = async (payload: {
    name: string;
    email: string;
    password: string;
    regNo?: string;
    department?: string;
    semester?: number;
    skillsToTeach?: string[];
    skillsToLearn?: string[];
    teachSkills?: string[];
    learnSkills?: string[];
    canTeach?: string[];
    wantsToLearn?: string[];
  }): Promise<User> => {
    const { data } = await api.post<{ ok: boolean; message: string; user: User }>('/auth/register', payload);
    return normalizeUserFields(data.user);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setShowAvatarPrompt(false);
      applySession(null, null);
    }
  };

  const updateLocalUser = (next: User) => {
    setUser(normalizeUserFields(next));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        showAvatarPrompt,
        triggerAvatarPrompt,
        dismissAvatarPrompt,
        login,
        register,
        logout,
        refreshUser,
        updateLocalUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
