import { beforeEach, describe, expect, it, vi } from 'vitest';

// A small pretend database: update().eq().is().select().maybeSingle() works like Supabase's.
const db = vi.hoisted(() => ({ rows: new Map(), refuse: false, version: 1, saves: 0, wait: null }));
vi.mock('./supabase.js', () => ({
  supabase: {
    from: () => {
      const filters = [];
      let changes = null;
      const query = {
        update: (row) => {
          changes = row;
          return query;
        },
        eq: (key, value) => {
          filters.push([key, value]);
          return query;
        },
        is: (key) => {
          filters.push([key, null]);
          return query;
        },
        select: () => query,
        maybeSingle: async () => {
          await db.wait;
          const row = [...db.rows.values()].find((r) => filters.every(([key, value]) => (r[key] ?? null) === value));
          if (!changes) return { data: row ? { ...row } : null, error: null };
          db.saves += 1;
          if (!row || db.refuse) return { data: null, error: null };
          Object.assign(row, changes, { updated_at: `v${(db.version += 1)}` });
          return { data: { ...row }, error: null };
        },
      };
      return query;
    },
  },
}));

const { saveIfSame, versionOf } = await import('./saveIfSame.js');

const LEADS = { table: 'leads', columns: '*', what: 'lead' };
const now = (id) => ({ ...db.rows.get(id) });
/** Someone else saves the same record on another computer. */
const someoneElse = (id, changes) => Object.assign(db.rows.get(id), changes, { updated_at: `v${(db.version += 1)}` });
let next = 0;
/** A new record for each test: the helper remembers what was saved before. */
function record(fields = {}) {
  const row = { id: `lead-${(next += 1)}`, name: 'Ahmed', stage: 'new', notes: null, updated_at: `v${(db.version += 1)}`, ...fields };
  db.rows.set(row.id, row);
  return { ...row };
}

beforeEach(() => {
  db.refuse = false;
  db.wait = null;
  db.saves = 0;
});

describe('two people with the same record', () => {
  it('saves when nobody changed it, and gives the new version back', async () => {
    const lead = record();
    const saved = await saveIfSame(LEADS, lead, { name: 'Ahmed Ali' });
    expect(saved).toEqual(now(lead.id));
    expect(saved.name).toBe('Ahmed Ali');
    expect(saved.updated_at).not.toBe(lead.updated_at);
  });

  it('never saves a form over what someone else saved, and brings the record as it is now', async () => {
    const lead = record();
    someoneElse(lead.id, { name: 'Ahmed (Salmiya)' });
    const err = await saveIfSame(LEADS, lead, { name: 'Ahmed Ali' }).catch((e) => e);
    expect(err.code).toBe('lead_changed');
    expect(err.fresh).toEqual(now(lead.id));
    expect(now(lead.id).name).toBe('Ahmed (Salmiya)');
    // After the warning the person can save again, on top of the version they were told about.
    expect((await saveIfSame(LEADS, err.fresh, { name: 'Ahmed Ali' })).name).toBe('Ahmed Ali');
  });

  it('says so when the record was deleted, or when this person may not change it', async () => {
    const gone = record();
    db.rows.delete(gone.id);
    expect((await saveIfSame(LEADS, gone, { name: 'X' }).catch((e) => e)).code).toBe('record_gone');
    const lead = record();
    db.refuse = true;
    expect((await saveIfSame(LEADS, lead, { name: 'X' }).catch((e) => e)).code).toBe('not_allowed');
  });
});

describe('a change with one tap', () => {
  it('goes through when someone else changed something else', async () => {
    const lead = record();
    someoneElse(lead.id, { notes: 'Call after 5' });
    const saved = await saveIfSame(LEADS, lead, { stage: 'contacted' }, ['stage']);
    expect(saved).toMatchObject({ stage: 'contacted', notes: 'Call after 5' });
  });

  it('does not go through when someone else changed the same thing', async () => {
    const lead = record();
    someoneElse(lead.id, { stage: 'won' });
    const err = await saveIfSame(LEADS, lead, { stage: 'contacted' }, ['stage']).catch((e) => e);
    expect(err.code).toBe('lead_changed');
    expect(err.fresh.stage).toBe('won');
    expect(now(lead.id).stage).toBe('won');
  });

  it('compares an empty box too', async () => {
    const lead = record();
    someoneElse(lead.id, { stage: 'contacted' });
    expect((await saveIfSame(LEADS, lead, { notes: 'Mine' }, ['notes'])).notes).toBe('Mine');
    const other = record();
    someoneElse(other.id, { notes: 'Theirs' });
    expect((await saveIfSame(LEADS, other, { notes: 'Mine' }, ['notes']).catch((e) => e)).code).toBe('lead_changed');
  });
});

describe('one person who is quick', () => {
  it('is never told that someone else did what they did themselves', async () => {
    const lead = record();
    await saveIfSame(LEADS, lead, { stage: 'contacted' }, ['stage']);
    // The form was opened with the record from before that tap.
    expect(versionOf(lead)).toBe(now(lead.id).updated_at);
    expect((await saveIfSame(LEADS, lead, { name: 'Ahmed Ali' })).stage).toBe('contacted');
    // Really someone else after that: the warning comes.
    someoneElse(lead.id, { name: 'Ahmed (Salmiya)' });
    expect((await saveIfSame(LEADS, lead, { name: 'Ahmed B' }).catch((e) => e)).code).toBe('lead_changed');
  });

  it('two taps wait for each other, and the last one wins', async () => {
    const lead = record();
    let go;
    db.wait = new Promise((done) => {
      go = done;
    });
    const first = saveIfSame(LEADS, lead, { stage: 'contacted' }, ['stage']);
    const second = saveIfSame(LEADS, { ...lead, stage: 'contacted' }, { stage: 'won' }, ['stage']);
    go();
    await Promise.all([first, second]);
    expect(now(lead.id).stage).toBe('won');
    expect(db.saves).toBe(2);
  });

  it('a save that failed does not stop the next one', async () => {
    const lead = record();
    someoneElse(lead.id, { stage: 'lost' });
    const failed = saveIfSame(LEADS, lead, { stage: 'won' }, ['stage']).catch((e) => e.code);
    const other = saveIfSame(LEADS, lead, { notes: 'Call back' }, ['notes']);
    expect(await failed).toBe('lead_changed');
    expect((await other).notes).toBe('Call back');
  });
});
