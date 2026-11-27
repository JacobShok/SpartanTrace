import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type { Session } from '@supabase/supabase-js';
import { UserProfile } from '../types';
import { action, assertDatabaseReady, fromRow, requireClient } from '../services/db';
import { getSupabaseClient } from '../lib/supabase';

type AuthResult = {
  success: boolean;
  error?: string;
};

interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  authError: string;
  login: () => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshUsers: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const SESSION_TIMEOUT = 30 * 60 * 1000; // 30 minutes of inactivity

const validEmail = (email: string) => /^[^\s@]+@sjsu\.edu$/i.test(email);
const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Authentication failed.');

function consumeOAuthCallbackError(): string {
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const rawError =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');
  if (!rawError) return '';

  const hasSearchError =
    searchParams.has('error') || searchParams.has('error_description') || searchParams.has('error_code');
  const cleanSearch = hasSearchError ? '' : window.location.search;
  window.history.replaceState({}, '', `${window.location.pathname}${cleanSearch}`);

  if (/sjsu|saving new user/i.test(rawError)) {
    return 'Sign in requires a valid @sjsu.edu Google account.';
  }
  return rawError;
}

/** Manages verified @sjsu.edu Google/Okta authentication, session restoration, and inactivity expiration. */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');

  const lastActivity = useRef(Date.now());
  const sessionRef = useRef<string | null>(null);
  const generation = useRef(0);
  const signOutPending = useRef<Promise<void> | null>(null);
  const loginPending = useRef(false);

  const logout = useCallback((): Promise<void> => {
    if (signOutPending.current) return signOutPending.current;

    generation.current++;
    const signedInId = sessionRef.current;
    sessionRef.current = null;
    setUser(null);
    localStorage.removeItem('spartantrace_current_user');

    const pending = (async () => {
      const client = getSupabaseClient();
      if (!client) return;

      if (signedInId) {
        try {
          await client.rpc('app_action', { action: 'logout', payload: {} }).abortSignal(AbortSignal.timeout(5000));
        } catch {
          // Database outages should not block local sign-out.
        }
      }

      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) setAuthError(error.message);
    })();

    signOutPending.current = pending;
    void pending
      .finally(() => {
        if (signOutPending.current === pending) signOutPending.current = null;
      })
      .catch(() => undefined);

    return pending;
  }, []);

  const refreshUsers = useCallback(async () => {
    const id = sessionRef.current;
    const current = generation.current;
    if (!id) return;

    // Background profile checks must not extend the server-side inactivity timer.
    const { data, error } = await requireClient().from('profiles').select('*').eq('id', id).maybeSingle();
    if (current !== generation.current || sessionRef.current !== id) return;
    if (error) throw new Error(error.message);

    if (!data || data.is_suspended) {
      await logout();
      setAuthError('Your session ended. Please sign in with an active account.');
      return;
    }

    const profile = fromRow<UserProfile>(data);
    setUser((previous) => {
      if (previous?.id === id && (previous.name !== profile.name || previous.isAdmin !== profile.isAdmin)) {
        return profile;
      }
      return previous;
    });
  }, [logout]);

  // Restore existing Supabase session on mount and listen for Auth state changes.
  useEffect(() => {
    let disposed = false;
    const client = getSupabaseClient();
    localStorage.removeItem('spartantrace_current_user');

    const callbackError = consumeOAuthCallbackError();
    if (callbackError) {
      setAuthError(callbackError);
    }

    if (!client) return;

    const restore = async (session: Session | null, current: number) => {
      if (disposed || current !== generation.current || loginPending.current) return;
      if (!session) {
        sessionRef.current = null;
        setUser(null);
        return;
      }

      if (!validEmail(session.user.email || '')) {
        await logout();
        setAuthError('Sign in requires a valid @sjsu.edu Google account.');
        return;
      }

      if (!session.user.email_confirmed_at) {
        await logout();
        setAuthError('Verify your @sjsu.edu email before signing in.');
        return;
      }

      try {
        const { data: identity, error } = await client.auth.getUser();
        if (error || identity.user?.id !== session.user.id) {
          throw new Error('Please sign in again.');
        }

        const profile = await action<UserProfile>('session');
        if (disposed || current !== generation.current) return;

        sessionRef.current = profile.id;
        setUser(profile);
        setAuthError('');
        lastActivity.current = Date.now();
      } catch (error) {
        if (!disposed && current === generation.current) {
          await logout();
          setAuthError(errorText(error));
        }
      }
    };

    const initial = generation.current;
    void client.auth.getSession().then(({ data }) => restore(data.session, initial));

    const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        generation.current++;
        sessionRef.current = null;
        setUser(null);
      } else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        if (!loginPending.current && session?.user.id !== sessionRef.current) {
          const current = ++generation.current;
          sessionRef.current = null;
          setUser(null);
          setTimeout(() => {
            if (!disposed) void restore(session, current);
          }, 0);
        }
      }
    });

    return () => {
      disposed = true;
      generation.current++;
      subscription.subscription.unsubscribe();
    };
  }, [logout]);

  // Track user activity and enforce the 30-minute inactivity timeout.
  useEffect(() => {
    if (!user) return;

    const onActivity = () => {
      if (Date.now() - lastActivity.current >= SESSION_TIMEOUT) {
        void logout();
        setAuthError('Your session expired after 30 minutes of inactivity.');
      } else {
        lastActivity.current = Date.now();
      }
    };

    const events = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));

    let lastSent = lastActivity.current;
    const timer = setInterval(async () => {
      const current = generation.current;
      if (Date.now() - lastActivity.current >= SESSION_TIMEOUT) {
        await logout();
        setAuthError('Your session expired after 30 minutes of inactivity.');
        return;
      }

      try {
        if (lastActivity.current > lastSent) {
          await action('session');
          lastSent = lastActivity.current;
        } else {
          await refreshUsers();
        }
      } catch (error) {
        if (current === generation.current) {
          await logout();
          setAuthError(errorText(error));
        }
      }
    }, 15000);

    return () => {
      clearInterval(timer);
      events.forEach((event) => window.removeEventListener(event, onActivity));
    };
  }, [user, logout, refreshUsers]);

  const login = async (): Promise<AuthResult> => {
    if (loginPending.current) return { success: false, error: 'A sign-in is already in progress.' };

    loginPending.current = true;
    try {
      await signOutPending.current;
      const client = await assertDatabaseReady();

      // Open Google's sign-in flow; entering an @sjsu.edu email on Google redirects to SJSU Okta SSO.
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            hd: 'sjsu.edu',
            prompt: 'select_account',
          },
        },
      });
      if (error) throw error;

      return { success: true };
    } catch (error) {
      return { success: false, error: errorText(error) };
    } finally {
      loginPending.current = false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isAdmin: !!user?.isAdmin,
        authError,
        login,
        logout,
        refreshUsers,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
