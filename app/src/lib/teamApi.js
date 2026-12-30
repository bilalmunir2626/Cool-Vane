// The team in Supabase. The database decides who may do what (supabase/14_team.sql).
// Emails, new logins and new passwords go through the function "team" (supabase/functions/team), because they
// need keys that must never be in a browser.
import { supabase } from './supabase.js';

function refusal(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/** { members, invites }: everyone who can (or could) sign in, and the links that are waiting. */
export const fetchTeam = (companyId) => call('team', { p_company_id: companyId });

/** person: see validateTeamForm. replaces: the invitation this one takes the place of. Returns the new invitation. */
export const invitePerson = (companyId, person, replaces = null) => call('team_invite', { p_company_id: companyId, p_person: person, p_replaces: replaces });

/** The link again, with its full time back. One that had stopped working gets a new link. */
export const renewLink = (inviteId, lang = null) => call('team_link', { p_invite_id: inviteId, p_lang: lang });

export const cancelInvite = (inviteId) => call('team_cancel_invite', { p_invite_id: inviteId });

/** changes: only what is different (see changedAccess). Refused when someone else changed the same person first. */
export const updateMember = (companyId, member, changes) =>
  call('team_update', { p_company_id: companyId, p_user_id: member.user_id, p_person: changes, p_expected_updated_at: member.updated_at });

export const turnOff = (companyId, userId) => call('team_turn_off', { p_company_id: companyId, p_user_id: userId });
export const turnOn = (companyId, userId) => call('team_turn_on', { p_company_id: companyId, p_user_id: userId });

/** A link for someone in the team who forgot their password. */
export const passwordLink = (companyId, userId, lang) => call('team_password_link', { p_company_id: companyId, p_user_id: userId, p_lang: lang });

/** The names of the team, { userId: name }, for "Added by". */
export const fetchTeamNames = (companyId) => call('team_names', { p_company_id: companyId });

/** How many jobs a technician still has to do. */
export async function countOpenJobs(companyId, staffId) {
  const { count, error } = await supabase
    .from('jobs')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .eq('technician_id', staffId)
    .in('status', ['scheduled', 'in_progress']);
  if (error) throw error;
  return count || 0;
}

// ---------- Opening a link ----------
export const fetchInvite = (token) => call('invite_info', { p_token: token });

/** For someone who already has a login and is signed in with it. */
export const acceptInvite = (token) => call('accept_invite', { p_token: token });

// ---------- The function "team" ----------
async function ask(action, body = {}, headers = {}) {
  const { data, error } = await supabase.functions.invoke('team', { body: { action, ...body }, headers });
  if (error) {
    // The function is not in Supabase (yet), or the internet is away: a browser can't tell those two apart.
    const missing = error.name === 'FunctionsFetchError' || error.context?.status === 404;
    throw refusal(missing ? 'function_unreachable' : 'function_failed');
  }
  if (data?.error) throw refusal(data.error);
  return data;
}

/**
 * Does the function answer, and can it send emails? { email: true }
 * Asked without a login, like the people who open a link: so "Verify JWT" must be off in Supabase.
 */
export const checkFunction = () => ask('ping', {}, { Authorization: '' });

/** Emails the link of an invitation (or of a new password) to the person. */
export const emailLink = (inviteId) => ask('send', { invite_id: inviteId });

/** Makes the login and joins the company. Fails with "email_exists" when this email has a login already. */
export const joinWithNewLogin = (token, email, password) => ask('join', { token, email, password });

/** Saves the new password of a password link. Returns { email } to sign in with. */
export const saveNewPassword = (token, password) => ask('password', { token, password });
