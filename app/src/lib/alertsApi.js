// The notifications in Supabase (supabase/15_technician_view_and_alerts.sql).
import { supabase } from './supabase.js';

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/**
 * { alerts, unread, off, morning_at, key, device, devices }
 * off: the switches that are off. key: needed to turn notifications on (null before the function "alerts" ran once).
 * device: are notifications on for this phone or computer?
 */
export const fetchAlerts = (companyId, endpoint) => call('my_alerts', { p_company_id: companyId, p_endpoint: endpoint });
export const markSeen = (companyId, upTo) => call('alerts_seen', { p_company_id: companyId, p_up_to: upTo });
export const saveSwitches = (companyId, off) => call('alerts_save', { p_company_id: companyId, p_off: off });
export const saveMorning = (companyId, hour) => call('alerts_save', { p_company_id: companyId, p_morning_at: hour });

export const deviceOn = (companyId, { endpoint, p256dh, auth }, lang) =>
  call('push_on', { p_company_id: companyId, p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_app: window.location.origin, p_lang: lang });
export const deviceOff = (endpoint) => call('push_off', { p_endpoint: endpoint });
export const sendTest = (companyId, endpoint) => call('push_test', { p_company_id: companyId, p_endpoint: endpoint });

/** Asks the function "alerts" itself, without a login, like the database does: so "Verify JWT" must be off in Supabase. */
export async function functionKey() {
  const { data, error } = await supabase.functions.invoke('alerts', { body: { action: 'key' }, headers: { Authorization: '' } });
  if (error || !data?.key) {
    const err = new Error('alerts_function_missing');
    err.code = 'alerts_function_missing';
    throw err;
  }
  return data.key;
}
