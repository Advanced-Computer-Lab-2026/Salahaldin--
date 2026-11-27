import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../services/api.js';
import { setFoldScope } from './folds.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const refresh = useCallback(async () => {
    setStatus('loading');
    try {
      const me = await api.get('/users/me');
      setUser(me);
      setStatus('ready');
      return me;
    } catch (err) {
      setUser(null);
      setStatus(err instanceof ApiError && err.status === 401 ? 'signed-out' : 'error');
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
    setStatus('signed-out');
  }, []);

  setFoldScope(user?.role || '');
  const value = useMemo(() => ({ user, status, setUser, refresh, logout }), [user, status, refresh, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
