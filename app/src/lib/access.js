// Who may open what. These are the same rules as in the database (supabase/14_team.sql). The database is what
// really protects the records; the rules here only decide what the app shows.

/** The parts of the app that can be switched on or off for one office person, in menu order. */
export const SECTION_KEYS = ['leads', 'customers', 'jobs', 'parts', 'invoices', 'expenses', 'payroll', 'reports'];

/** What office staff see when nothing was chosen for them. Salaries and reports are private. */
export const STANDARD_SECTIONS = ['leads', 'customers', 'jobs', 'parts', 'invoices', 'expenses'];

const NOTHING = { role: null, isOwner: false, isAdmin: false, isTechnician: false, sections: [], hidePhones: false, can: () => false };

/**
 * member: the signed-in person's row in the team (or null).
 * can('jobs'): may they open Jobs and add and edit there?  can('jobs', 'parts'): one of the two is enough.
 * isAdmin: the owner or an admin. They can also delete, change the settings and manage the team.
 */
export function accessOf(member) {
  if (!member || member.turned_off_at) return NOTHING;
  const { role } = member;
  const isAdmin = role === 'owner' || role === 'admin';
  const own = role === 'office' ? member.sections || STANDARD_SECTIONS : [];
  const sections = isAdmin ? SECTION_KEYS : SECTION_KEYS.filter((s) => own.includes(s));
  return {
    role,
    isOwner: role === 'owner',
    isAdmin,
    isTechnician: role === 'technician',
    sections,
    hidePhones: Boolean(member.hide_phones),
    can: (...names) => names.some((name) => sections.includes(name)),
  };
}

/** Jobs and invoices always belong to a customer, so Customers is switched on with them (the database does the same). */
export function withNeeded(sections) {
  const needsCustomers = sections.includes('jobs') || sections.includes('invoices');
  return SECTION_KEYS.filter((s) => sections.includes(s) || (s === 'customers' && needsCustomers));
}

/** One switch was turned: the new list of sections. */
export function toggleSection(sections, key) {
  if (!sections.includes(key)) return withNeeded([...sections, key]);
  // Without customers there can be no jobs and no invoices either.
  const off = key === 'customers' ? ['customers', 'jobs', 'invoices'] : [key];
  return sections.filter((s) => !off.includes(s));
}

export const sameSections = (a, b) => a.length === b.length && a.every((s) => b.includes(s));

/** Sections as they are saved: null for the normal set, so sections that are built later are included too. */
export function sectionsToSave(sections) {
  const list = withNeeded(sections);
  return sameSections(list, STANDARD_SECTIONS) ? null : list;
}
