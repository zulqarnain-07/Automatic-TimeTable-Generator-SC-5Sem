import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState(null); // live "timetable published" message
  const [publishTick, setPublishTick] = useState(0); // pages refetch when this changes

  useEffect(() => {
    if (!getToken()) { setReady(true); return; }
    api('/auth/me').then((r) => setUser(r.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);

  // Socket.IO: connected users hear about newly published timetables.
  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ auth: { token: getToken() } });
    socket.on('timetable:published', (p) => {
      setNotice(`${p.message} Published ${new Date(p.publishedAt).toLocaleString()}.`);
      setPublishTick((n) => n + 1);
    });
    return () => socket.close();
  }, [user]);

  const login = useCallback(async (email, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    setToken(r.token);
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(() => { setToken(null); setUser(null); setNotice(null); }, []);

  return <Ctx.Provider value={{ user, ready, login, logout, notice, dismissNotice: () => setNotice(null), publishTick }}>{children}</Ctx.Provider>;
}
