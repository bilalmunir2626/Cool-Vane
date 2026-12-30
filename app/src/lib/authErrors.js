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
  // Two people at the same record: the first one to save wins, the second one is told
  job_changed: 'dispatch.changedByOtherText',
  lead_changed: 'dispatch.changedByOtherText',
  customer_changed: 'dispatch.changedByOtherText',
  part_changed: 'dispatch.changedByOtherText',
  record_gone: 'errors.recordGone',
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
  // Parts and stock
  part_exists: 'errors.partExists',
  part_in_use: 'errors.partInUse', // a part on jobs is archived, never deleted
  part_not_found: 'errors.partNotFound',
  stock_not_tracked: 'errors.stockNotTracked',
  parts_price_above_charge: 'errors.partsPriceAboveCharge', // parts are priced above the job's charge
  invalid_quantity: 'errors.invalidQuantity',
  // The technician's own jobs (supabase/15_technician_view_and_alerts.sql)
  job_not_yours: 'errors.jobNotYours',
  job_cancelled: 'errors.jobCancelled',
  job_finished: 'errors.jobFinished',
  too_long: 'errors.noteTooLong',
  too_many_photos: 'errors.tooManyPhotos',
  photo_unreadable: 'errors.photoUnreadable',
  // Notifications
  device_off: 'errors.deviceOff',
  alerts_function_missing: 'errors.alertsFunction',
  alerts_no_push: 'errors.alertsNoPush',
  alerts_blocked: 'errors.alertsBlocked',
  // Payroll
  payroll_exists: 'errors.payrollExists',
  payroll_changed: 'errors.payrollChanged', // someone else changed the same person first
  payroll_no_salary: 'errors.payrollNoSalary',
  payroll_too_low: 'errors.payrollTooLow',
  payroll_start_after_change: 'errors.payrollStartAfterChange',
  // Expenses
  expense_changed: 'errors.expenseChanged', // someone else changed or deleted the same expense first
  // Team and invitations
  invalid_access: 'errors.invalidAccess',
  invalid_name: 'errors.invalidName',
  invalid_email: 'errors.invalidEmail',
  invalid_phone: 'errors.invalidPhone',
  member_exists: 'errors.memberExists',
  member_turned_off: 'errors.memberTurnedOff',
  member_not_found: 'errors.memberNotFound',
  member_changed: 'errors.memberChanged',
  member_elsewhere: 'errors.memberElsewhere',
  staff_not_found: 'errors.staffNotFound',
  staff_has_login: 'errors.staffHasLogin',
  invite_exists: 'errors.inviteExists',
  too_many_invites: 'errors.tooManyInvites',
  invite_used: 'errors.inviteUsed',
  invite_cancelled: 'errors.inviteCancelled',
  invite_expired: 'errors.inviteExpired',
  invite_unknown: 'errors.inviteUnknown',
  invite_other_email: 'errors.inviteOtherEmail',
  // The function "team" (supabase/functions/team)
  email_too_soon: 'errors.emailTooSoon',
  email_limit: 'errors.emailLimit',
  email_off: 'errors.emailOff',
  email_refused: 'errors.emailRefused',
  function_unreachable: 'errors.functionMissing',
  password_long: 'errors.tooLong',
  email_address_invalid: 'errors.invalidEmail',
  // Changing your own password
  current_password_invalid: 'errors.currentPassword',
  current_password_required: 'errors.currentPassword',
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
