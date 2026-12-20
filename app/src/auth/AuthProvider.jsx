import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { DEFAULT_TIME_ZONE } from '../lib/time.js';

const AuthContext = createContext(null);

// session:    undefined = still checking, null = signed out, object = signed in
// membership: undefined = loading, null = no company yet, object = { role, full_name, company }
export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [membership, setMembership] = useState(undefined);
  const [membershipError, setMembershipError] = useState(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      // Only set state here. Calling Supabase inside this callback can freeze the client.
      setSession(next ?? null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;
  const membershipRef = useRef(membership);
  membershipRef.current = membership;

  // Reads the user's company. Runs quietly: what is on screen stays until the new data arrives.
  const loadMembership = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('company_members')
      .select('role, full_name, company:companies(id, name, country, currency, timezone)')
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle();
    if (error) {
      // Keep showing the company we already have; only block the app if we have nothing.
      if (!membershipRef.current) {
        setMembershipError(error);
        setMembership(null);
      }
      return;
    }
    setMembershipError(null);
    setMembership(data ?? null);
  }, [userId]);

  // A different person signed in (or out): forget the old company and load the new one.
  useEffect(() => {
    if (session === undefined) return;
    setMembershipError(null);
    if (!userId) {
      setMembership(null);
      return;
    }
    setMembership(undefined);
    loadMembership();
  }, [session === undefined, userId, loadMembership]); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMembership(null);
  }, []);

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      membership,
      membershipError,
      company: membership?.company ?? null,
      // All dates in the app use the company's time zone, not the computer's.
      timeZone: membership?.company?.timezone || DEFAULT_TIME_ZONE,
      role: membership?.role ?? null,
      reloadMembership: loadMembership,
      signOut,
    }),
    [session, membership, membershipError, loadMembership, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
