// Two people can have the same record open. A save only goes through when nobody else changed the record in the
// meantime; otherwise nothing is overwritten, and the person is told.
import { supabase } from './supabase.js';

const turns = new Map(); // record id -> its last save
const own = new Map(); // "id updated_at" -> the version this person made of that one

/** Saves of the same record go one after the other, so two quick taps never overtake each other. */
function inTurn(id, run) {
  const result = (turns.get(id) || Promise.resolve()).then(run);
  const done = result
    .catch(() => {})
    .then(() => {
      if (turns.get(id) === done) turns.delete(id);
    });
  turns.set(id, done);
  return result;
}

/**
 * The version of a record to compare with: the one on screen, or what this person has made of it since.
 * Someone who taps a new status and opens the form right away must not be told that "someone else" did it.
 */
export function versionOf(record) {
  let version = record.updated_at;
  while (own.has(`${record.id} ${version}`)) version = own.get(`${record.id} ${version}`);
  return version;
}

/** err.code: "lead_changed", "not_allowed"... err.fresh: the record as it is now. */
export function refusal(code, fresh = null) {
  const err = new Error(code);
  err.code = code;
  err.fresh = fresh;
  return err;
}

/**
 * Saves changes to one record and returns it.
 * source: { table, columns, what }, for example { table: 'leads', columns: 'id, name...', what: 'lead' }.
 * record: the record as it is on this person's screen.
 * fields: only for a change made with one tap, such as a status. It also goes through when someone else changed
 *   the record, as long as these fields are still what this person saw.
 */
export function saveIfSame({ table, columns, what }, record, changes, fields = null) {
  return inTurn(record.id, async () => {
    const save = async (same) => {
      let query = supabase.from(table).update(changes).eq('id', record.id);
      for (const [key, value] of Object.entries(same)) query = (value ?? null) === null ? query.is(key, null) : query.eq(key, value);
      const { data, error } = await query.select(columns).maybeSingle();
      if (error) throw error;
      return data;
    };

    const version = versionOf(record);
    const saved = await save({ updated_at: version });
    if (saved) {
      if (saved.updated_at !== version) own.set(`${record.id} ${version}`, saved.updated_at);
      return saved;
    }
    if (fields) {
      const onTop = await save(Object.fromEntries(fields.map((key) => [key, record[key]])));
      if (onTop) return onTop;
    }

    // Nothing was saved. Find out why.
    const { data: fresh, error } = await supabase.from(table).select(columns).eq('id', record.id).maybeSingle();
    if (error) throw error;
    if (!fresh) throw refusal('record_gone');
    throw refusal(fresh.updated_at === version ? 'not_allowed' : `${what}_changed`, fresh);
  });
}
