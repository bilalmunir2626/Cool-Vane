import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { accessOf } from '../lib/access.js';
import { forgetLists } from '../lib/memory.js';
import { toStartDay } from '../lib/months.js';
import { forgetDevice } from '../lib/push.js';
import { DEFAULT_TIME_ZONE } from '../lib/time.js';

const AuthContext = createContext(null);

const MEMBER_COLUMNS =
  'role, full_name, phone, staff_id, sections, hide_phones, turned_off_at, company:companies(id, name, country, currency, timezone, month_start_day, salary_timing)';

const CHECK_EVERY = 60_000; // the owner can change someone's access, or turn it off, while they are working
const CHECK_PAUSE = 5_000;
const SESSION_EVERY = 5 * 60_000;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const accessPart = (m) => m && [m.role, m.sections, m.hide_phones, m.staff_id, m.turned_off_at, m.company?.id];

// session:    undefined = still checking, null = signed out, object = signed in
// membership: undefined = loading, null = no company yet, object = the person's row in the team, with the company.
//             When their access was turned off, turned_off_at has a date and the company is null.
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
  const userRef = useRef(userId);
  userRef.current = userId;
  const membershipRef = useRef(membership);
  membershipRef.current = membership;
  const checkedAt = useRef(0);
  const sessionCheckedAt = useRef(0);
  const question = useRef(0);

  // Reads the person's company and what they may open. Runs quietly: what is on screen stays until the new
  // data arrives, and nothing is drawn again when nothing changed.
  const loadMembership = useCallback(async () => {
    if (!userId) return;
    checkedAt.current = Date.now();
    question.current += 1;
    const mine = question.current;
    // Someone can have an old, turned-off place in one company and a working one in another: the working one first.
    const { data, error } = await supabase
      .from('company_members')
      .select(MEMBER_COLUMNS)
      .eq('user_id', userId)
      .order('turned_off_at', { ascending: false, nullsFirst: true })
      .limit(1)
      .maybeSingle();
    // Someone else signed in while this was on its way, or a newer answer is coming (they just joined a team).
    if (userRef.current !== userId || question.current !== mine) return;
    if (error) {
      // Keep showing the company we already have; only block the app if we have nothing.
      if (!membershipRef.current) {
        setMembershipError(error);
        setMembership(null);
      }
      return;
    }
    setMembershipError(null);
    const before = membershipRef.current;
    if (before && data && same(before, data)) return;
    // Something was switched on or off for this person: lists that were read with the old rights are read again.
    if (before && !same(accessPart(before), accessPart(data))) forgetLists();
    setMembership(data && before?.company && same(before.company, data.company) ? { ...data, company: before.company } : (data ?? null));
  }, [userId]);

  // A new password signs out this person's other phones and computers. Only the sign-in server knows about that, and
  // without asking it a phone would stay open for up to an hour. When it says so, Supabase signs out here by itself.
  const checkSession = useCallback(() => {
    if (Date.now() - sessionCheckedAt.current < SESSION_EVERY) return;
    sessionCheckedAt.current = Date.now();
    supabase.auth.getUser().catch(() => {});
  }, []);

  // A different person signed in (or out): forget the old company and load the new one.
  useEffect(() => {
    if (session === undefined) return;
    forgetLists();
    setMembershipError(null);
    if (!userId) {
      setMembership(null);
      return;
    }
    setMembership(undefined);
    loadMembership();
    checkSession();
  }, [session === undefined, userId, loadMembership, checkSession]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Did someone change this person's access? Asked while they work, but never more than once in 5 seconds. */
  const checkAccess = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - checkedAt.current >= CHECK_PAUSE) loadMembership();
    checkSession();
  }, [loadMembership, checkSession]);

  useEffect(() => {
    if (!userId) return undefined;
    const timer = setInterval(checkAccess, CHECK_EVERY);
    document.addEventListener('visibilitychange', checkAccess);
    window.addEventListener('focus', checkAccess);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', checkAccess);
      window.removeEventListener('focus', checkAccess);
    };
  }, [userId, checkAccess]);

  // This device only: signing out at the office does not sign out the same person's phone.
  const signOut = useCallback(async () => {
    await forgetDevice(); // no more notifications on this phone
    await supabase.auth.signOut({ scope: 'local' });
    setMembership(null);
  }, []);

  const value = useMemo(() => {
    const access = accessOf(membership);
    return {
      session,
      user: session?.user ?? null,
      membership,
      membershipError,
      company: membership?.company ?? null,
      // All dates in the app use the company's time zone, not the computer's.
      timeZone: membership?.company?.timezone || DEFAULT_TIME_ZONE,
      // The day the company's month starts (Settings > Month and salaries). See lib/months.js.
      monthStart: toStartDay(membership?.company?.month_start_day),
      // Who may open what: see lib/access.js. can('jobs'), isAdmin...
      access,
      role: access.role,
      isAdmin: access.isAdmin,
      can: access.can,
      reloadMembership: loadMembership,
      checkAccess,
      signOut,
    };
  }, [session, membership, membershipError, loadMembership, checkAccess, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
