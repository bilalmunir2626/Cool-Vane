// Expenses: everything the company pays for besides parts and salaries, month by month.
// Each expense comes off the profit of the month its date is in (see lib/expenses.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Database, Plus, ReceiptText, RotateCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import ShowAll from '../../components/ShowAll.jsx';
import { Button, ConfirmDialog, EmptyState, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import {
  buildExpenses,
  byCategory,
  changedMonths,
  compareWithLast,
  expenseToRow,
  expensesMonth,
  groupByDay,
  matchesExpense,
  monthChoices,
  monthTotals,
  startDate,
  trendMonths,
  whenItCounts,
} from '../../lib/expenses.js';
import { createExpense, deleteExpense, updateExpense } from '../../lib/expensesApi.js';
import { prefersReducedMotion } from '../../lib/hooks.js';
import { sumMinor } from '../../lib/money.js';
import { addMonths, companyMonth, monthFrom, monthOf, monthText } from '../../lib/months.js';
import { isKnownOption } from '../../lib/options.js';
import { shortList } from '../../lib/shortList.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useExpenses } from '../../lib/useExpenses.js';
import { useToday } from '../../lib/useToday.js';
import { MonthPicker, ProfitChanges, useShow } from '../payroll/PayrollBits.jsx';
import { useExpenseCount, useExpenseNames } from './ExpenseBits.jsx';
import ExpenseDetails from './ExpenseDetails.jsx';
import ExpenseForm from './ExpenseForm.jsx';
import ExpenseList, { ListSkeleton } from './ExpenseList.jsx';
import { ExpenseSummary, SummarySkeleton } from './ExpenseSummary.jsx';

const REFRESH_AFTER = 60_000;
const CLOSE_ROW_MS = 320; // how long a deleted row takes to close
const FRESH_MS = 2600; // how long a saved row stands out

export default function ExpensesPage() {
  const { t, lang } = useI18n();
  const { company, can, isAdmin, timeZone, monthStart } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const show = useShow();
  const countText = useExpenseCount();
  const names = useExpenseNames();
  const options = useCompanyOptions();
  const currency = company.currency;
  const canSeeProfit = can('reports');

  useToday(timeZone); // left open overnight: the page moves on to the new day
  const now = companyMonth(timeZone, monthStart);
  const { today } = now;
  const ctx = { startDay: monthStart, today };

  // The month and the category are in the address, so the Dashboard can link to them and Back returns to them.
  const [params, setParams] = useSearchParams();
  const month = monthFrom(params.get('month'), now.month, addMonths(now.month, 13));
  const askedCategory = params.get('category') || '';
  const category = isKnownOption('expense_category', askedCategory, options.items) ? askedCategory : '';
  const go = useCallback(
    (nextMonth, nextCategory) => {
      const next = {};
      if (nextMonth !== now.month) next.month = nextMonth;
      if (nextCategory) next.category = nextCategory;
      setParams(next, { replace: true });
    },
    [setParams, now.month],
  );

  // Six months for the small chart, and the one before them to compare with.
  const chart = trendMonths(month, now.month);
  const expenses = useExpenses(addMonths(chart[0], -1), chart[chart.length - 1]);
  const { ready, missing, items, dates, reload } = expenses;
  const failed = !ready && expenses.error;

  const [query, setQuery] = useState('');
  const [openMonth, setOpenMonth] = useState(null); // the month whose expenses are all on screen, not only the first few
  const [savedId, setSavedId] = useState(null); // the last one that was saved: always in sight, also in the short list
  const [freshId, setFreshId] = useState(null);
  const [leavingId, setLeavingId] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [detail, setDetail] = useState({ open: false, expense: null });
  const [form, setForm] = useState({ open: false, expense: null, copy: null });
  const [ask, setAsk] = useState({ open: false, busy: false, expense: null });

  // Back on this tab after a while: fetch the latest quietly.
  const loadedAt = useRef(Date.now());
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - loadedAt.current < REFRESH_AFTER) return;
      loadedAt.current = Date.now();
      reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  // A saved row stands out once, not again each time its month is opened.
  useEffect(() => {
    if (!freshId) return undefined;
    const timer = setTimeout(() => setFreshId(null), FRESH_MS);
    return () => clearTimeout(timer);
  }, [freshId]);

  const canAdd = ready && !missing;
  const openAdd = useCallback((copy = null) => {
    setDetail((d) => ({ ...d, open: false }));
    setForm({ open: true, expense: null, copy });
  }, []);
  const anyPanelOpen = detail.open || form.open || ask.open;
  useEffect(() => {
    if (!canAdd) return undefined;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canAdd, anyPanelOpen, openAdd]);

  // ---------- The numbers and the list ----------
  const summary = useMemo(() => expensesMonth(items, month, { startDay: monthStart, today }), [items, month, monthStart, today]);
  const categories = useMemo(() => byCategory(summary.rows), [summary.rows]);
  const rows = summary.rows.filter((e) => (!category || e.category === category) && matchesExpense(e, query, currency, [names.category(e), names.source(e)]));
  const filtered = Boolean(category || query.trim());
  const all = openMonth === month;
  const shown = all ? rows : shortList(rows, (e) => e.id === savedId);

  // Going to a later month the list comes in from that side, and the other way around.
  const [moved, setMoved] = useState({ month, to: 'none' });
  if (moved.month !== month) setMoved({ month, to: month > moved.month ? 'next' : 'prev' });

  // ---------- Saving ----------
  // Someone else changed the same expense first: close the pop-up, so the latest numbers are seen before trying again.
  const isOutdated = (err) => errorKey(err) === 'errors.expenseChanged';

  async function save({ id, expense, values, another }) {
    const row = expenseToRow(values, currency);
    let saved;
    try {
      const result = await expenses.change(async () => {
        const data = expense ? await updateExpense(expense, row) : await createExpense(company.id, id, row);
        return { id: data.id, row: data };
      });
      [saved] = buildExpenses([result], currency);
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      if (isOutdated(err)) {
        setForm((f) => ({ ...f, open: false }));
        setDetail((d) => ({ ...d, open: false }));
      }
      return false;
    }
    // Show it where it is: in its own month, without a search or a category that would hide it.
    const { month: savedMonth, when } = whenItCounts(saved.spentOn, ctx);
    go(savedMonth, category === saved.category ? category : '');
    setQuery('');
    setSavedId(saved.id);
    setFreshId(saved.id);
    if (another) return true;
    setForm((f) => ({ ...f, open: false }));
    setDetail((d) => ({ ...d, open: false }));
    const profitLink = canSeeProfit && when !== 'later' ? { action: { label: t('expenses.seeProfit'), onClick: () => navigate(savedMonth === now.month ? '/' : `/?month=${savedMonth}`) } } : undefined;
    toast.success(t(expense ? 'expenses.updated' : 'expenses.added'), t(`expenses.when.${when}`, { month: monthText(savedMonth, monthStart, lang), date: show.day(saved.spentOn) }), profitLink);
    return true;
  }

  async function confirmDelete() {
    const { expense } = ask;
    setAsk((a) => ({ ...a, busy: true }));
    try {
      await expenses.change(async () => {
        await deleteExpense(expense);
        // The pop-ups go first, so the row is seen closing.
        setAsk((a) => ({ ...a, open: false, busy: false }));
        setDetail((d) => ({ ...d, open: false }));
        setLeavingId(expense.id);
        if (!prefersReducedMotion()) await new Promise((done) => setTimeout(done, CLOSE_ROW_MS));
        return { id: expense.id, row: null };
      });
      toast.success(t('expenses.deleted'), expense.spentOn <= today ? t('expenses.deletedText', { value: show.money(expense.amount), month: monthText(monthOf(expense.spentOn, monthStart), monthStart, lang) }) : undefined);
    } catch (err) {
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      setAsk((a) => ({ ...a, busy: false, open: isOutdated(err) ? false : a.open }));
      if (isOutdated(err)) setDetail((d) => ({ ...d, open: false }));
    }
  }

  async function retry() {
    setRetrying(true);
    await reload();
    setRetrying(false);
  }

  // ---------- Screens without a list ----------
  if (missing || failed) {
    return (
      <>
        <PageHeader title={t('nav.expenses')} subtitle={t('expenses.subtitle')} />
        <EmptyState
          icon={missing ? Database : ReceiptText}
          title={t(missing ? 'expenses.missingTitle' : 'expenses.loadFailed')}
          text={missing ? t('expenses.missingText') : t(errorKey(failed))}
          action={
            <Button variant="secondary" icon={RotateCw} loading={retrying} onClick={retry}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      </>
    );
  }

  const nothingYet = ready && !dates.first && items.length === 0;
  const { from, to } = monthChoices(dates, now.month, monthStart);
  const clear = () => {
    setQuery('');
    go(month, '');
  };

  let empty = null;
  if (ready && rows.length === 0) {
    const emptyMonth = summary.rows.length === 0;
    if (query.trim() && !emptyMonth) {
      empty = (
        <EmptyState
          compact
          icon={ReceiptText}
          title={t('expenses.empty.noMatch')}
          text={t('leads.empty.noMatchText')}
          action={
            <Button variant="secondary" onClick={clear}>
              {t('leads.empty.clearFilters')}
            </Button>
          }
        />
      );
    } else {
      // Nothing in this month, or nothing in the category that was asked for (Marketing on the Dashboard, for example).
      empty = (
        <EmptyState
          compact
          icon={ReceiptText}
          title={t(emptyMonth ? 'expenses.empty.month' : 'expenses.empty.category', { month: show.month(month), name: options.label('expense_category', category) })}
          text={t('expenses.empty.monthText')}
          action={
            <div className="exp-none">
              <Button variant="secondary" icon={Plus} onClick={() => openAdd()}>
                {t('expenses.add')}
              </Button>
              {!emptyMonth && (
                <Button variant="ghost" onClick={clear}>
                  {t('expenses.showAll')}
                </Button>
              )}
            </div>
          }
        />
      );
    }
  }

  // The latest version of the one that is open. Gone from its month: someone else deleted it.
  const openExpense = detail.expense && (items.find((e) => e.id === detail.expense.id) || (detail.open && ready ? null : detail.expense));

  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.expenses')} subtitle={t('expenses.subtitle')}>
          <Button variant="cta" icon={Plus} onClick={() => openAdd()} disabled={!canAdd} title={t('expenses.shortcut')} aria-keyshortcuts="n">
            {t('expenses.add')}
          </Button>
        </PageHeader>
      </div>
      {canAdd &&
        createPortal(
          <button type="button" className="fab" onClick={() => openAdd()} aria-label={t('expenses.add')}>
            <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>,
          document.body,
        )}

      {nothingYet ? (
        <EmptyState
          icon={ReceiptText}
          title={t('expenses.empty.title')}
          text={t('expenses.empty.text')}
          action={
            <Button icon={Plus} onClick={() => openAdd()}>
              {t('expenses.add')}
            </Button>
          }
        />
      ) : (
        <>
          <MonthPicker month={month} from={from} to={to} current={now.month} onChange={(m) => go(m, category)} />

          {ready ? (
            <ExpenseSummary
              month={month}
              previous={addMonths(month, -1)}
              summary={summary}
              totals={monthTotals(items, chart, monthStart)}
              compared={compareWithLast(items, month, ctx)}
              categories={categories}
              names={(c) => options.label('expense_category', c)}
              category={category}
              onMonth={(m) => go(m, category)}
              onCategory={(c) => go(month, c)}
            />
          ) : (
            <SummarySkeleton />
          )}

          {(!ready || summary.rows.length > 0) && (
            <div className="toolbar">
              <div className="toolbar__search">
                <SearchField value={query} onChange={setQuery} placeholder={t('expenses.searchPlaceholder')} />
              </div>
              <select className="input exp-filter" value={category} onChange={(e) => go(month, e.target.value)} aria-label={t('expenses.fields.filter')}>
                <option value="">{t('expenses.allCategories')}</option>
                {[...new Set([...categories.map((c) => c.category), category].filter(Boolean))].map((c) => (
                  <option key={c} value={c}>
                    {options.label('expense_category', c)}
                  </option>
                ))}
              </select>
              {ready && rows.length > 0 && (
                <p className="exp-found" aria-live="polite">
                  {countText(rows.length)}
                  {filtered && (
                    <>
                      {' · '}
                      <bdi className="num">{show.money(sumMinor(rows.map((e) => e.amount)))}</bdi>
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          <div className={`leads-list exp-list exp-list--${moved.to}`} key={`${month}|${ready}`}>
            {!ready ? (
              <ListSkeleton />
            ) : (
              empty || (
                <ExpenseList
                  groups={groupByDay(shown, rows)}
                  rows={rows}
                  names={names}
                  today={today}
                  freshId={freshId}
                  leavingId={leavingId}
                  onOpen={(e) => setDetail({ open: true, expense: e })}
                />
              )
            )}
            {ready && <ShowAll total={rows.length} open={all} onChange={(open) => setOpenMonth(open ? month : null)} className="exp-list__more" />}
          </div>
          <p className="pay-foot">{t('expenses.note')}</p>
        </>
      )}

      <ExpenseForm
        open={form.open}
        expense={form.expense}
        copy={form.copy}
        day={startDate(month, ctx)}
        category={category}
        items={items}
        today={today}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSave={save}
      />

      <ExpenseDetails
        open={detail.open && Boolean(openExpense)}
        expense={openExpense}
        names={names}
        today={today}
        canDelete={isAdmin}
        canSeeProfit={canSeeProfit}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onEdit={(expense) => setForm({ open: true, expense, copy: null })}
        onAgain={openAdd}
        onDelete={(expense) => setAsk({ open: true, busy: false, expense })}
      />

      <ConfirmDialog
        open={ask.open}
        onClose={() => setAsk((a) => ({ ...a, open: false }))}
        onConfirm={confirmDelete}
        loading={ask.busy}
        tone="danger"
        title={t('expenses.askTitle')}
        message={ask.expense ? t('expenses.askText', { name: names.category(ask.expense), value: show.money(ask.expense.amount), date: show.day(ask.expense.spentOn) }) : ''}
        confirmLabel={t('common.delete')}
      >
        {ask.expense && <ProfitChanges changes={changedMonths(ask.expense, null, ctx)} />}
      </ConfirmDialog>
    </>
  );
}
