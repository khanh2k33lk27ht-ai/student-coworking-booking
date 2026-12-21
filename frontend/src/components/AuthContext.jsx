import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { request, setUnauthorizedHandler } from '../services/api.js';

const AuthContext = createContext(null);

/**
 * Shared session provider backed solely by GET /me (HttpOnly cookie managed by TV1).
 * Never persists JWT or identity in localStorage.
 * Only enables dev_preview when Vite runs in DEV mode and backend explicitly returns 501 AUTH_NOT_IMPLEMENTED.
 */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, error: null });

  const refreshAuth = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    try {
      const { data } = await request('getMe');
      setState({ status: 'authenticated', user: data, error: null });
      return data;
    } catch (err) {
      if (err.status === 401) {
        setState({ status: 'unauthenticated', user: null, error: null });
        return null;
      }
      if (import.meta.env.DEV && err.status === 501 && ['AUTH_NOT_IMPLEMENTED', 'NOT_IMPLEMENTED'].includes(err.code)) {
        setState({ status: 'dev_preview', user: null, error: err });
        return null;
      }
      setState({ status: 'error', user: null, error: err });
      return null;
    }
  }, []);

  const setAuthenticatedUser = useCallback((user) => {
    setState({ status: user ? 'authenticated' : 'unauthenticated', user: user ?? null, error: null });
  }, []);

  const clearAuth = useCallback(() => {
    setState({ status: 'unauthenticated', user: null, error: null });
  }, []);

  const logout = useCallback(async () => {
    try {
      await request('logout');
    } finally {
      setState({ status: 'unauthenticated', user: null, error: null });
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    setUnauthorizedHandler((err) => {
      setState({ status: 'unauthenticated', user: null, error: err });
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      isAuthenticated: state.status === 'authenticated',
      isDevPreview: state.status === 'dev_preview',
      refreshAuth,
      setAuthenticatedUser,
      clearAuth,
      logout,
    }),
    [state, refreshAuth, setAuthenticatedUser, clearAuth, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được sử dụng bên trong AuthProvider');
  return ctx;
}
