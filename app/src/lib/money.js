// Money helpers. Every amount is handled as a whole number of the smallest unit
// (fils for KWD/BHD/OMR, halala/fils for SAR/AED/QAR, cents for USD) so totals never drift
// the way decimals like 0.1 + 0.2 do in JavaScript.

// Currencies a company can choose. Gulf first. "decimals" = digits after the point.
export const CURRENCIES = {
  KWD: { decimals: 3, gulf: true },
  SAR: { decimals: 2, gulf: true },
  AED: { decimals: 2, gulf: true },
  QAR: { decimals: 2, gulf: true },
  BHD: { decimals: 3, gulf: true },
  OMR: { decimals: 3, gulf: true },
  USD: { decimals: 2 },
  EUR: { decimals: 2 },
  GBP: { decimals: 2 },
  EGP: { decimals: 2 },
  JOD: { decimals: 3 },
  IQD: { decimals: 0 },
  LBP: { decimals: 0 },
  SYP: { decimals: 0 },
  YER: { decimals: 0 },
  SDG: { decimals: 2 },
  LYD: { decimals: 3 },
  TND: { decimals: 3 },
  DZD: { decimals: 2 },
  MAD: { decimals: 2 },
  TRY: { decimals: 2 },
  INR: { decimals: 2 },
  PKR: { decimals: 2 },
  BDT: { decimals: 2 },
  LKR: { decimals: 2 },
  NPR: { decimals: 2 },
  PHP: { decimals: 2 },
};

export const GULF_CURRENCIES = Object.keys(CURRENCIES).filter((c) => CURRENCIES[c].gulf);
export const OTHER_CURRENCIES = Object.keys(CURRENCIES).filter((c) => !CURRENCIES[c].gulf);

export function decimalsFor(currency) {
  const c = CURRENCIES[currency];
  if (!c) throw new Error(`Unknown currency: ${currency}`);
  return c.decimals;
}

/**
 * Turn what a user typed (or a number from the database) into minor units.
 * "12.5" KWD -> 12500. Extra decimals are rounded half away from zero.
 * Returns null for empty or invalid input.
 */
export function toMinor(value, currency) {
  const decimals = decimalsFor(currency);
  if (value === null || value === undefined) return null;
  let s = typeof value === 'number' ? value.toFixed(decimals + 2) : String(value);
  s = s.trim().replace(/[\s,]/g, '');
  // Accept Arabic-Indic digits and the Arabic decimal separator.
  s = s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.');
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) return null;
  const negative = m[1] === '-';
  const whole = m[2] || '0';
  const frac = m[3] || '';
  const kept = (frac + '0'.repeat(decimals)).slice(0, decimals);
  let minor = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(kept || '0');
  const nextDigit = frac.length > decimals ? Number(frac[decimals]) : 0;
  if (nextDigit >= 5) minor += 1n;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const n = Number(minor);
  return negative && n !== 0 ? -n : n;
}

/** Minor units back to a plain decimal string for saving: 12500 KWD -> "12.500". */
export function toDecimalString(minor, currency) {
  const decimals = decimalsFor(currency);
  const negative = minor < 0;
  const abs = String(Math.abs(minor)).padStart(decimals + 1, '0');
  if (decimals === 0) return `${negative ? '-' : ''}${abs}`;
  const whole = abs.slice(0, abs.length - decimals);
  const frac = abs.slice(abs.length - decimals);
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/** Show money to people, e.g. "KWD 1,250.500" or "1,250.500 د.ك." in Arabic. Latin digits in both. */
export function formatMoney(minor, currency, lang = 'en') {
  const decimals = decimalsFor(currency);
  const locale = lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-KW';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(toDecimalString(minor, currency)));
}

export function sumMinor(values) {
  return values.reduce((total, v) => total + (Number.isInteger(v) ? v : 0), 0);
}

/**
 * The agreed profit model:
 * profit = revenue - parts cost - payroll - marketing - other expenses
 * All inputs are minor units (whole numbers).
 */
export function monthlyProfit({ revenue = 0, parts = 0, payroll = 0, marketing = 0, otherExpenses = 0 }) {
  for (const v of [revenue, parts, payroll, marketing, otherExpenses]) {
    if (!Number.isInteger(v)) throw new Error('Amounts must be whole minor units');
  }
  return revenue - parts - payroll - marketing - otherExpenses;
}
