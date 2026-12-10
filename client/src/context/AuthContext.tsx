import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearStoredTokens, getStoredTokens, setStoredTokens } from '../services/api';
import type { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    phone?: string;
    organization: string;
    department?: string;
    role: 'student' | 'finder';
  }) => Promise<{ user: UserProfile; verificationTokenPreview?: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.data.user);
    } catch {
      clearStoredTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string): Promise<UserProfile> => {
    const res = await api.post('/auth/login', { email, password });
    const { user: loggedInUser, accessToken, refreshToken } = res.data.data;
    setStoredTokens(accessToken, refreshToken);
    setUser(loggedInUser);
    return loggedInUser;
  };

  const register = async (payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    phone?: string;
    organization: string;
    department?: string;
    role: 'student' | 'finder';
  }) => {
    const res = await api.post('/auth/register', payload);
    const { user: newUser, accessToken, refreshToken, verificationTokenPreview } = res.data.data;
    setStoredTokens(accessToken, refreshToken);
    setUser(newUser);
    return { user: newUser, verificationTokenPreview };
  };

  const logout = async () => {
    const { refreshToken } = getStoredTokens();
    try {
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // Ignore logout network error
    }
    clearStoredTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
