// Turn Supabase error codes into translation keys, so users never see raw English errors.
const MAP = {
  invalid_credentials: 'errors.invalidCredentials',
  email_not_confirmed: 'errors.emailNotConfirmed',
  user_already_exists: 'errors.userExists',
  email_exists: 'errors.userExists',
  weak_password: 'errors.weakPassword',
  over_email_send_rate_limit: 'errors.rateLimit',
  over_request_rate_limit: 'errors.rateLimit',
  same_password: 'errors.samePassword',
  already_has_company: 'errors.alreadyHasCompany',
  invalid_timezone: 'errors.invalidTimezone',
  not_allowed: 'errors.notAllowed',
  invalid_option: 'errors.invalidOption',
  customer_not_found: 'errors.customerNotFound',
  job_not_found: 'errors.jobNotFound',
  job_locked: 'errors.jobLocked', // a Done job is kept as a record
  technician_not_found: 'errors.technicianNotFound',
  invalid_time: 'errors.invalidTime',
  job_changed: 'dispatch.changedByOtherText', // someone else moved the same job first
  // Invoices and payments
  job_invoiced: 'errors.jobInvoiced', // the job's charge, status or customer is set by its invoice
  invoice_job_not_done: 'errors.invoiceJobNotDone',
  invoice_exists: 'errors.invoiceExists',
  invoice_not_found: 'errors.invoiceNotFound',
  invoice_void: 'errors.invoiceVoid',
  invoice_changed: 'errors.invoiceChanged',
  invoice_below_paid: 'errors.invoiceBelowPaid',
  invoice_has_payments: 'errors.invoiceHasPayments',
  invalid_invoice: 'errors.invalidInvoice',
  invalid_line: 'errors.invalidLine',
  invalid_amount: 'errors.invalidAmount',
  invalid_date: 'errors.invalidDate',
  payment_too_much: 'errors.paymentTooMuch',
  23503: 'errors.customerHasJobs', // a customer that still has jobs cannot be deleted
  42501: 'errors.notAllowed', // blocked by a security rule
};

// Older Supabase responses only carry an English message, so match those too.
const MESSAGES = [
  [/invalid login credentials/i, 'errors.invalidCredentials'],
  [/email not confirmed/i, 'errors.emailNotConfirmed'],
  [/already registered|already exists/i, 'errors.userExists'],
  [/password should be|weak password/i, 'errors.weakPassword'],
  [/rate limit|too many/i, 'errors.rateLimit'],
  [/different from the old/i, 'errors.samePassword'],
];

export function errorKey(error) {
  if (!error) return null;
  if (error.code && MAP[error.code]) return MAP[error.code];
  const msg = String(error.message || '');
  for (const code of Object.keys(MAP)) if (msg.includes(code)) return MAP[code];
  for (const [re, key] of MESSAGES) if (re.test(msg)) return key;
  if (/fetch|network/i.test(msg)) return 'errors.network';
  return 'errors.generic';
}
