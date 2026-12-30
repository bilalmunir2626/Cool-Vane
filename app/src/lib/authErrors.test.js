import { describe, it, expect } from 'vitest';
import { errorKey } from './authErrors.js';
import en from '../i18n/en.js';

const exists = (key) => key.split('.').reduce((o, k) => o?.[k], en) !== undefined;

describe('errorKey', () => {
  it('maps Supabase error codes', () => {
    expect(errorKey({ code: 'invalid_credentials', message: 'x' })).toBe('errors.invalidCredentials');
    expect(errorKey({ code: 'email_not_confirmed' })).toBe('errors.emailNotConfirmed');
    expect(errorKey({ code: 'over_email_send_rate_limit' })).toBe('errors.rateLimit');
  });
  it('maps English messages when there is no code', () => {
    expect(errorKey({ message: 'Invalid login credentials' })).toBe('errors.invalidCredentials');
    expect(errorKey({ message: 'User already registered' })).toBe('errors.userExists');
    expect(errorKey({ message: 'already_has_company' })).toBe('errors.alreadyHasCompany');
    expect(errorKey({ message: 'TypeError: Failed to fetch' })).toBe('errors.network');
  });
  it('falls back to a generic message', () => {
    expect(errorKey({ message: 'something odd' })).toBe('errors.generic');
    expect(errorKey(null)).toBeNull();
  });
  it('every key it returns has a translation', () => {
    for (const msg of ['invalid_credentials', 'x', 'fetch', 'weak_password', 'same_password', 'email_exists']) {
      expect(exists(errorKey({ message: msg }))).toBe(true);
    }
  });
  it('explains when a security rule blocks an action', () => {
    expect(errorKey({ code: '42501', message: 'new row violates row-level security policy for table "leads"' })).toBe('errors.notAllowed');
    expect(errorKey({ code: 'not_allowed', message: 'not_allowed' })).toBe('errors.notAllowed');
    expect(errorKey({ code: 'P0001', message: 'invalid_option' })).toBe('errors.invalidOption');
    expect(exists('errors.notAllowed')).toBe(true);
  });
  it('explains customer and job problems', () => {
    expect(errorKey({ code: '23503', message: 'update or delete on table "customers" violates foreign key constraint' })).toBe('errors.customerHasJobs');
    expect(errorKey({ code: 'P0001', message: 'customer_not_found' })).toBe('errors.customerNotFound');
    expect(errorKey({ code: 'P0001', message: 'job_not_found' })).toBe('errors.jobNotFound');
    expect(errorKey({ code: 'P0001', message: 'job_locked', hint: 'Done jobs cannot be deleted.' })).toBe('errors.jobLocked');
    for (const k of ['errors.customerHasJobs', 'errors.customerNotFound', 'errors.jobNotFound', 'errors.jobLocked', 'errors.invalidQuantity']) expect(exists(k), k).toBe(true);
  });
  it('explains invoice and payment problems', () => {
    const cases = {
      job_invoiced: 'errors.jobInvoiced',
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
    };
    for (const [code, key] of Object.entries(cases)) {
      expect(errorKey({ code: 'P0001', message: code }), code).toBe(key);
      expect(exists(key), key).toBe(true);
    }
    // Older error names inside longer ones must not be mixed up.
    expect(errorKey({ code: 'P0001', message: 'job_not_found' })).toBe('errors.jobNotFound');
    expect(errorKey({ code: 'P0001', message: 'not_allowed' })).toBe('errors.notAllowed');
  });
  it('explains payroll problems', () => {
    const cases = {
      payroll_exists: 'errors.payrollExists',
      payroll_changed: 'errors.payrollChanged',
      payroll_no_salary: 'errors.payrollNoSalary',
      payroll_too_low: 'errors.payrollTooLow',
      payroll_start_after_change: 'errors.payrollStartAfterChange',
    };
    for (const [code, key] of Object.entries(cases)) {
      expect(errorKey({ code: 'P0001', message: code, hint: '2026-12' }), code).toBe(key);
      expect(exists(key), key).toBe(true);
    }
  });
  it('explains expense problems', () => {
    // The first comes from the app itself, the others from the rules in 13_expenses.sql.
    const cases = { expense_changed: 'errors.expenseChanged', invalid_amount: 'errors.invalidAmount', invalid_date: 'errors.invalidDate', invalid_option: 'errors.invalidOption' };
    for (const [code, key] of Object.entries(cases)) {
      expect(errorKey({ code: 'P0001', message: code }), code).toBe(key);
      expect(exists(key), key).toBe(true);
    }
    expect(errorKey({ code: 'expense_changed', message: 'expense_changed' })).toBe('errors.expenseChanged');
    expect(errorKey({ code: '42501', message: 'new row violates row-level security policy' })).toBe('errors.notAllowed');
  });
  it('explains dispatch problems', () => {
    expect(errorKey({ code: 'P0001', message: 'technician_not_found' })).toBe('errors.technicianNotFound');
    expect(errorKey({ code: 'P0001', message: 'invalid_time', hint: 'ends_after_midnight' })).toBe('errors.invalidTime');
    expect(errorKey({ code: 'job_changed', message: 'job_changed' })).toBe('dispatch.changedByOtherText');
    for (const k of ['errors.technicianNotFound', 'errors.invalidTime', 'dispatch.changedByOtherText']) expect(exists(k), k).toBe(true);
  });
});
