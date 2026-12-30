// Lead sources, services and expense categories: the built-in ones plus the company's own
// (e.g. "Facebook", "Duct cleaning", "Staff housing").
// Built-in ones are stored as a key ('whatsapp') and translated. The company's own are stored as their id,
// so renaming one in Settings renames it everywhere.
import { CATEGORIES } from './expenses.js';
import { SERVICES, SOURCES } from './leads.js';

export const OPTION_KINDS = {
  lead_source: { builtIn: SOURCES, group: 'sources' },
  service: { builtIn: SERVICES, group: 'services' },
  expense_category: { builtIn: CATEGORIES, group: 'expenseCategories' },
};
export const MAX_OPTION_LABEL = 40;

/** "  Facebook   Ads " -> "Facebook Ads" */
export function tidyLabel(label) {
  return String(label ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Error key for a new name, or null when it is fine. */
export function checkOptionLabel(label) {
  const clean = tidyLabel(label);
  if (!clean) return 'errors.required';
  if (clean.length > MAX_OPTION_LABEL) return 'errors.tooLong';
  return null;
}

const same = (a, b) => tidyLabel(a).toLocaleLowerCase() === tidyLabel(b).toLocaleLowerCase();

/**
 * Is this name already in the list? Checks the built-in names in every language
 * (builtInNames: { whatsapp: ['WhatsApp', 'واتساب'], ... }) and the company's own, hidden ones too.
 * Returns the existing option ({ value, hidden }) or null.
 */
export function findSameLabel(kind, label, custom, builtInNames) {
  for (const key of OPTION_KINDS[kind].builtIn) {
    if ((builtInNames[key] || []).some((n) => same(n, label))) return { value: key, hidden: false };
  }
  const found = custom.find((o) => o.kind === kind && same(o.label, label));
  return found ? { value: found.id, hidden: found.hidden } : null;
}

/**
 * Choices to show, in order: built-in ones, then the company's own (oldest first), then "Other" last.
 * Hidden ones are left out, except `keep` (the value a record already has, so editing never loses it).
 */
export function optionChoices(kind, custom, { keep = null } = {}) {
  const builtIn = OPTION_KINDS[kind].builtIn;
  const own = custom
    .filter((o) => o.kind === kind && (!o.hidden || o.id === keep))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((o) => ({ value: o.id, label: o.label, own: true }));
  const main = builtIn.filter((k) => k !== 'other').map((k) => ({ value: k, own: false }));
  const tail = builtIn.includes('other') ? [{ value: 'other', own: false }] : [];
  return [...main, ...own, ...tail];
}

/** Is this value allowed for this kind (built-in key or one of the company's own ids)? */
export function isKnownOption(kind, value, custom) {
  if (OPTION_KINDS[kind].builtIn.includes(value)) return true;
  return custom.some((o) => o.kind === kind && o.id === value);
}
