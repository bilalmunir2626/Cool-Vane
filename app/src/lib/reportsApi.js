// Reading what a report needs from Supabase. Nothing is ever written: every report is worked out on the
// person's own device and stored nowhere.
import { fetchStaff } from './dispatchApi.js';
import { isExpensesMissing } from './expensesApi.js';
import { fetchPayroll, isPayrollMissing } from './payrollApi.js';
import { supabase } from './supabase.js';

const PAGE = 1000; // Supabase sends at most 1000 rows per request, so larger lists are read in pages.
const AT_ONCE = 4; // Once a list turns out to be long, this many pages are asked for at the same time.

async function fetchAll(build) {
  const page = async (n) => {
    const { data, error } = await build().range(n * PAGE, (n + 1) * PAGE - 1);
    if (error) throw error;
    return data;
  };
  const all = await page(0);
  let last = all;
  for (let next = 1; last.length === PAGE; next += AT_ONCE) {
    const pages = await Promise.all(Array.from({ length: AT_ONCE }, (_, i) => page(next + i)));
    for (const rows of pages) all.push(...rows);
    last = pages[AT_ONCE - 1];
  }
  return all;
}

/**
 * Every record a report can be made of, as the database keeps them (see buildBooks in reports.js).
 * All of them, not only those of the chosen dates: other dates are then only another sum, and "new customer"
 * and "still owed" need the older ones anyway.
 */
export async function fetchReportData(companyId) {
  // Ordered by id, so no row is read twice or missed between two pages.
  const read = (table, columns, only = (query) => query) => fetchAll(() => only(supabase.from(table).select(columns).eq('company_id', companyId)).order('id'));

  const [jobs, customers, invoices, jobParts, invoiceParts, moves, parts, leads, expenses, payroll, staff] = await Promise.all([
    read('jobs', 'id, number, customer_id, technician_id, source, service, status, scheduled_on, done_on, charge, parts_cost, parts_price, parts_sold_cost', (q) => q.neq('status', 'cancelled')),
    read('customers', 'id, name, area'),
    read(
      'invoices',
      'id, number, job_id, customer_id, bill_name, status, issued_on, due_on, subtotal, vat_rate, vat_amount, total, paid_amount, counts_in_profit, parts_sales, parts_cost, payments:invoice_payments(id, amount, paid_on, method)',
      (q) => q.eq('status', 'issued'),
    ),
    read('job_parts', 'id, job_id, part_id, name, quantity, total_cost, unit_price, price_total'),
    read('invoice_lines', 'id, invoice_id, part_id, description, quantity, line_total, cost_total', (q) => q.not('part_id', 'is', null)),
    read('part_moves', 'id, part_id, kind, quantity, unit_cost, cost, supplier, note, moved_on', (q) => q.in('kind', ['in', 'out'])),
    read('parts', 'id, name, unit'),
    read('leads', 'id, source, stage, lost_reason, created_at, closed_at'),
    read('expenses', 'id, spent_on, amount, category, lead_source, paid_to, note, created_at, updated_at'),
    fetchPayroll(companyId),
    fetchStaff(companyId),
  ]);
  return { jobs, customers, invoices, jobParts, invoiceParts, moves, parts, leads, expenses, payroll, staff };
}

/** True when a database step is still missing (12_payroll.sql or 13_expenses.sql). */
export const isReportsMissing = (error) => isPayrollMissing(error) || isExpensesMissing(error);
