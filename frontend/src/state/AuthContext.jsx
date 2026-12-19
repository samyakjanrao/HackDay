import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase.js';
import { registerUnauthorizedHandler } from '../services/api.js';

const AuthContext = createContext(null);

const LEGACY_KEYS = ['fq:v1', 'fq:v2', 'fq:splitRatio'];

/**
 * Removes all user-scoped ForensicQuery localStorage caches plus legacy
 * unscoped case/split keys so zero stale evidence survives logout or
 * leaks across accounts.
 */
export function clearUserLocalCaches(userId) {
  try {
    const ls = window.localStorage;
    if (!ls) return;

    if (userId) {
      ls.removeItem(`fq:v1:${userId}`);
      ls.removeItem(`fq:v2:${userId}`);
      ls.removeItem(`fq:splitRatio:${userId}`);
      const keysToRemove = [];
      for (let i = 0; i < ls.length; i += 1) {
        const key = ls.key(i);
        if (key && key.startsWith('fq:') && key.includes(userId)) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        ls.removeItem(key);
      }
    }

    for (const legacyKey of LEGACY_KEYS) {
      ls.removeItem(legacyKey);
    }
  } catch {
    // Ignore storage access errors (private browsing / restricted storage)
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [authNotice, setAuthNotice] = useState(null);

  const sessionRef = useRef(null);
  const unauthorizedInFlightRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
    if (session?.user?.id) {
      unauthorizedInFlightRef.current = false;
    }
  }, [session]);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setSession(null);
        } else {
          setSession(data?.session ?? null);
        }
        setAuthLoading(false);
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setAuthLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession ?? null);
      if (nextSession?.user?.id) {
        setAuthNotice(null);
      }
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signInWithPassword = useCallback(async (email, password) => {
    if (!supabase) {
      return {
        error: new Error(
          'Authentication is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        ),
      };
    }
    setAuthNotice(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) return { error };
    return { data, error: null };
  }, []);

  const signUpWithPassword = useCallback(async (email, password) => {
    if (!supabase) {
      return {
        error: new Error(
          'Authentication is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        ),
      };
    }
    setAuthNotice(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) return { error };
    const needsConfirmation = Boolean(data?.user && !data?.session);
    return { data, error: null, needsConfirmation };
  }, []);

  const signInWithMagicLink = useCallback(async (email) => {
    if (!supabase) {
      return {
        error: new Error(
          'Authentication is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        ),
      };
    }
    setAuthNotice(null);
    const { data, error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) return { error };
    return { data, error: null };
  }, []);

  const signOut = useCallback(async () => {
    const activeUserId = sessionRef.current?.user?.id;
    clearUserLocalCaches(activeUserId);
    setAuthNotice(null);
    setSession(null);
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Local session and caches are already cleared
      }
    }
  }, []);

  const handleUnauthorized = useCallback(async () => {
    if (unauthorizedInFlightRef.current) return;
    unauthorizedInFlightRef.current = true;

    const activeUserId = sessionRef.current?.user?.id;
    clearUserLocalCaches(activeUserId);
    setAuthNotice('Your session expired. Please sign in again.');
    setSession(null);

    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore network failure while forcing local sign-out
      }
    }
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(handleUnauthorized);
    return () => registerUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  const user = useMemo(() => {
    const rawUser = session?.user;
    if (!rawUser) return null;
    return {
      id: rawUser.id,
      email: rawUser.email || '',
    };
  }, [session]);

  const value = useMemo(
    () => ({
      session,
      user,
      authLoading,
      authNotice,
      clearAuthNotice: () => setAuthNotice(null),
      isSupabaseConfigured,
      signInWithPassword,
      signUpWithPassword,
      signInWithMagicLink,
      signOut,
      handleUnauthorized,
    }),
    [
      session,
      user,
      authLoading,
      authNotice,
      signInWithPassword,
      signUpWithPassword,
      signInWithMagicLink,
      signOut,
      handleUnauthorized,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
