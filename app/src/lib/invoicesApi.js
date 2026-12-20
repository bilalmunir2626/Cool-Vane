// Reading and saving invoices and payments in Supabase. Security rules in the database decide who may do what:
// invoices are only written by the save_invoice and void_invoice functions, which check everything first.
import { supabase } from './supabase.js';
import { logoPath } from './logo.js';

const PAGE = 1000; // Supabase sends at most 1000 rows per request, so larger lists are read in pages.

async function fetchAll(build) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

// updated_at lets an edit notice when someone else changed the same invoice first (for example added a payment).
export const INVOICE_COLUMNS =
  'id, number, job_id, customer_id, status, issued_on, due_on, bill_name, bill_phone, bill_address, seller, subtotal, vat_rate, vat_amount, total, paid_amount, counts_in_profit, notes, void_reason, voided_at, created_at, updated_at, ' +
  'job:jobs(id, number, service, description, done_on), customer:customers(id, name, phone, area), payments:invoice_payments(id, amount, paid_on, method, reference, created_at)';

// Done jobs, with their invoices, to find the ones still waiting for an invoice.
const DONE_JOB_COLUMNS =
  'id, number, customer_id, service, description, status, done_on, charge, customer:customers(id, name, phone, area, address), invoices(id, number, status)';

const SETTINGS_COLUMNS = 'id, name, vat_rate, vat_number, invoice_address, invoice_phone, invoice_email, payment_days, invoice_footer, invoice_logo';
const LOGO_BUCKET = 'company-logos';

// Payments are shown oldest first.
const sortPayments = (inv) => (inv ? { ...inv, payments: [...(inv.payments || [])].sort((a, b) => a.paid_on.localeCompare(b.paid_on) || a.created_at.localeCompare(b.created_at)) } : inv);

export async function fetchInvoices(companyId) {
  const rows = await fetchAll(() => supabase.from('invoices').select(INVOICE_COLUMNS).eq('company_id', companyId).order('number', { ascending: false }));
  return rows.map(sortPayments);
}

export async function fetchInvoice(id) {
  const { data, error } = await supabase.from('invoices').select(INVOICE_COLUMNS).eq('id', id).single();
  if (error) throw error;
  return sortPayments(data);
}

/** Same as fetchInvoice, but null when it can't be found. */
export async function findInvoice(id) {
  const { data, error } = await supabase.from('invoices').select(INVOICE_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return sortPayments(data);
}

export async function fetchInvoiceLines(invoiceId) {
  const { data, error } = await supabase
    .from('invoice_lines')
    .select('id, description, quantity, unit_price, line_total, position')
    .eq('invoice_id', invoiceId)
    .order('position');
  if (error) throw error;
  return data;
}

export function fetchDoneJobs(companyId) {
  return fetchAll(() => supabase.from('jobs').select(DONE_JOB_COLUMNS).eq('company_id', companyId).eq('status', 'completed').order('number'));
}

/** One job, to start an invoice from it. null when it no longer exists. */
export async function fetchJobForInvoice(jobId) {
  const { data, error } = await supabase.from('jobs').select(DONE_JOB_COLUMNS).eq('id', jobId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Creates or edits an invoice with its lines: all or nothing.
 * New from a Done job: jobId. New without a job: customerId (saved customer) or newCustomer (added in the same step).
 * expectedUpdatedAt (editing): refuse to save over someone else's newer change.
 * Returns the saved invoice, read back with its job, customer and payments.
 */
export async function saveInvoice({ companyId, invoiceId = null, jobId = null, customerId = null, newCustomer = null, invoice, lines, expectedUpdatedAt = null }) {
  const { data: id, error } = await supabase.rpc('save_invoice', {
    p_company_id: companyId,
    p_invoice_id: invoiceId,
    p_job_id: jobId,
    p_invoice: invoice,
    p_lines: lines,
    p_expected_updated_at: expectedUpdatedAt,
    p_customer_id: customerId,
    p_new_customer: newCustomer,
  });
  if (error) throw error;
  return fetchInvoice(id);
}

export async function voidInvoice(id, reason) {
  const { error } = await supabase.rpc('void_invoice', { p_invoice_id: id, p_reason: reason || null });
  if (error) throw error;
  return fetchInvoice(id);
}

/** Adds a payment and returns the invoice with its new paid amount. */
export async function addPayment(invoiceId, row) {
  const { error } = await supabase.from('invoice_payments').insert({ ...row, invoice_id: invoiceId });
  if (error) throw error;
  return fetchInvoice(invoiceId);
}

export async function deletePayment(invoiceId, paymentId) {
  const { data, error } = await supabase.from('invoice_payments').delete().eq('id', paymentId).select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
  return fetchInvoice(invoiceId);
}

// ---------- Company invoice details ----------
export async function fetchInvoiceSettings(companyId) {
  const { data, error } = await supabase.from('companies').select(SETTINGS_COLUMNS).eq('id', companyId).single();
  if (error) throw error;
  return data;
}

export async function saveInvoiceSettings(companyId, row) {
  const { data, error } = await supabase.from('companies').update(row).eq('id', companyId).select(SETTINGS_COLUMNS);
  if (error) throw error;
  if (!data || data.length === 0) {
    const refused = new Error('not_allowed');
    refused.code = 'not_allowed';
    throw refused;
  }
  return data[0];
}

/** What the dashboard needs: money still owed and payments received. */
export function fetchInvoiceSummaries(companyId) {
  return fetchAll(() =>
    supabase
      .from('invoices')
      .select('id, number, job_id, status, issued_on, due_on, subtotal, total, paid_amount, counts_in_profit, payments:invoice_payments(amount, paid_on)')
      .eq('company_id', companyId)
      .order('number'),
  );
}

// ---------- Company logo (Supabase Storage, public bucket "company-logos") ----------
/** The web address of a saved logo, or null. */
export function logoUrl(path) {
  if (!path) return null;
  return supabase.storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Uploads a new logo (a prepared Blob), points the company at it, then removes the old file.
 * If the company can't be updated, the new file is removed again, so nothing is left behind.
 */
export async function uploadLogo(companyId, blob, oldPath) {
  const path = logoPath(companyId, blob.type);
  const { error: upErr } = await supabase.storage.from(LOGO_BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (upErr) throw upErr;
  try {
    const saved = await saveInvoiceSettings(companyId, { invoice_logo: path });
    if (oldPath && oldPath !== path) await supabase.storage.from(LOGO_BUCKET).remove([oldPath]).catch(() => {});
    return saved;
  } catch (err) {
    await supabase.storage.from(LOGO_BUCKET).remove([path]).catch(() => {});
    throw err;
  }
}

/** Takes the logo off invoices and deletes the file. */
export async function removeLogo(companyId, oldPath) {
  const saved = await saveInvoiceSettings(companyId, { invoice_logo: null });
  if (oldPath) await supabase.storage.from(LOGO_BUCKET).remove([oldPath]).catch(() => {});
  return saved;
}
