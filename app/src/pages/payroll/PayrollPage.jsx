// Staff & Payroll: who is paid, how much, and what each month's salaries take off the profit.
// Nothing has to be entered every month: the salaries of every month are worked out from each
// person's salary, pay day and start date (see lib/payroll.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { Database, Plus, RotateCw, Users } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { SearchField } from '../../components/Fields.jsx';
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, Pagination, Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { addMonths, companyMonth } from '../../lib/months.js';
import {
  MONTHS_AHEAD,
  TABS,
  changedMonths,
  firstMonthOf,
  lostItems,
  matchesPerson,
  nextPayDay,
  payrollMonth,
  personMonth,
  salaryOf,
  stateIn,
  stopOf,
  withoutItem,
  withoutTerms,
} from '../../lib/payroll.js';
import { addToPayroll, deleteItem, deletePayroll, deleteSalaryChange, saveItem, saveSalary, stopSalary } from '../../lib/payrollApi.js';
import { usePaged } from '../../lib/usePaged.js';
import { usePayroll } from '../../lib/usePayroll.js';
import { useStaff } from '../../lib/useStaff.js';
import { useToday } from '../../lib/useToday.js';
import DetailsForm from './DetailsForm.jsx';
import ItemForm from './ItemForm.jsx';
import { LostItems, MonthPicker, PersonCell, ProfitChanges, usePeopleCount, useShow } from './PayrollBits.jsx';
import PersonDetails from './PersonDetails.jsx';
import PersonForm from './PersonForm.jsx';
import RemoveSheet from './RemoveSheet.jsx';
import SalaryForm from './SalaryForm.jsx';
import '../../styles/leads.css';
import '../../styles/jobs.css';
import '../../styles/parts.css';
import '../../styles/dispatch.css';
import '../../styles/invoices.css';
import '../../styles/payroll.css';

const REFRESH_AFTER = 60_000;

function Stat({ label, value, note, tone }) {
  return (
    <div className={`stat${tone ? ` stat--${tone}` : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value num">{value}</span>
      <span className="stat__note">{note}</span>
    </div>
  );
}

function StatsSkeleton() {
  return (
    <div className="stats" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div className="stat" key={i}>
          <Skeleton width={110} height={12} />
          <Skeleton width={90} height={26} radius={7} />
          <Skeleton width={130} height={12} />
        </div>
      ))}
    </div>
  );
}

export default function PayrollPage() {
  const { t, lang } = useI18n();
  const { company, isAdmin, timeZone, monthStart, reloadMembership } = useAuth();
  const toast = useToast();
  const show = useShow();
  const peopleCount = usePeopleCount();
  const [params, setParams] = useSearchParams();
  const currency = company.currency;

  const payroll = usePayroll();
  const staff = useStaff();
  const { people, byId } = payroll;
  const ready = payroll.ready && staff.ready;
  const failed = !ready && (payroll.error || staff.error);

  useToday(timeZone); // left open overnight: the page moves on to the new day
  const now = companyMonth(timeZone, monthStart);
  const ctx = { startDay: monthStart, today: now.today };

  const [picked, setPicked] = useState(null); // the month on screen, null = this month
  const month = picked || now.month;
  const [tab, setTab] = useState('on');
  const [query, setQuery] = useState('');
  const [freshId, setFreshId] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [detail, setDetail] = useState({ open: false, id: null });
  const [add, setAdd] = useState({ open: false, person: null });
  // These keep the person as they were when the pop-up opened, so a change is never saved over someone else's.
  const [salary, setSalary] = useState({ open: false, person: null, mode: 'change', fromMonth: null });
  const [item, setItem] = useState({ open: false, person: null, kind: 'bonus', month: null, item: null });
  const [remove, setRemove] = useState({ open: false, person: null });
  const [edit, setEdit] = useState({ open: false, person: null });
  const [ask, setAsk] = useState({ open: false, busy: false, kind: null, person: null, target: null });

  // Payroll or the team may already be loaded by another page: show it, and fetch the latest quietly.
  const reloadPayroll = payroll.reload;
  const reloadStaff = staff.reload;
  const loadedAt = useRef(0);
  const refresh = useCallback(async () => {
    loadedAt.current = Date.now();
    await Promise.all([reloadPayroll(), reloadStaff()]);
  }, [reloadPayroll, reloadStaff]);
  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current >= REFRESH_AFTER) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  // The database step was run while the app was open: it also added the month settings to the company.
  const withoutMonth = company.month_start_day === undefined;
  useEffect(() => {
    if (payroll.ready && !payroll.missing && withoutMonth) reloadMembership();
  }, [payroll.ready, payroll.missing, withoutMonth, reloadMembership]);

  // Link from elsewhere: /payroll?person=…
  useEffect(() => {
    const id = params.get('person');
    if (!id || !ready) return;
    setParams({}, { replace: true });
    if (byId.has(id)) setDetail({ open: true, id });
  }, [params, setParams, ready, byId]);

  const canAdd = !payroll.missing;
  const openAdd = useCallback((person = null) => setAdd({ open: true, person }), []);
  const anyPanelOpen = detail.open || add.open || salary.open || item.open || remove.open || edit.open || ask.open;
  useEffect(() => {
    if (!canAdd || !ready) return undefined;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || anyPanelOpen) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      e.preventDefault();
      openAdd();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canAdd, ready, anyPanelOpen, openAdd]);

  // ---------- The lists ----------
  const nameOf = useCallback((id) => staff.byId.get(id)?.name || t('payroll.unknown'), [staff.byId, t]);
  const lists = useMemo(() => {
    const byName = (a, b) => a.name.localeCompare(b.name, lang);
    const rows = people.map((person) => ({ id: person.id, person, staff: staff.byId.get(person.id) || null, name: nameOf(person.id), state: stateIn(person, month) }));
    return {
      // Someone who starts later is shown too, but not in a past month: they were not here yet.
      on: rows.filter((r) => r.state === 'on' || (r.state === 'later' && month >= now.month)).sort(byName),
      stopped: rows.filter((r) => r.state === 'stopped').sort(byName),
      off: staff.items
        .filter((s) => s.active && !byId.has(s.id))
        .map((s) => ({ id: s.id, person: null, staff: s, name: s.name, state: 'off' }))
        .sort(byName),
    };
  }, [people, byId, staff.items, staff.byId, nameOf, month, now.month, lang]);
  const summary = payrollMonth(people, month, ctx);
  const nextPay = nextPayDay(people, ctx);
  const rows = lists[tab].filter((r) => matchesPerson(r.staff || { name: r.name }, query));
  const paged = usePaged(rows, { list: 'payroll', resetKey: `${tab}|${query}`, revealId: freshId });

  const firstMonth = people.map(firstMonthOf).sort()[0];
  const from = firstMonth && firstMonth < now.month ? firstMonth : now.month;
  const until = addMonths(now.month, MONTHS_AHEAD);

  // ---------- Saving ----------
  /** Runs a change. Returns null when it worked, or the error (with a message on screen, unless quiet). */
  async function run(save, { quiet = false } = {}) {
    try {
      await payroll.change(save);
      return null;
    } catch (err) {
      if (!quiet) toast.error(t('toast.saveFailed'), t(errorKey(err)));
      return err;
    }
  }
  // Someone else changed the same person first: close the pop-up, so the latest numbers are seen before trying again.
  const isOutdated = (err) => errorKey(err) === 'errors.payrollChanged';

  async function saveNew(checked) {
    let id = null;
    const err = await run(
      async () => {
        id = await addToPayroll(company.id, checked, currency);
        await reloadStaff();
      },
      { quiet: true },
    );
    if (err) {
      reloadStaff();
      return err;
    }
    toast.success(t('payroll.added', { name: checked.person.name || nameOf(id) }));
    setAdd((s) => ({ ...s, open: false }));
    setTab('on');
    setQuery('');
    setFreshId(id);
    setDetail({ open: true, id });
    return null;
  }

  async function saveChange(person, checked) {
    const err = await run(() => saveSalary(person, checked, currency));
    if (err && !isOutdated(err)) return false;
    if (!err) toast.success(t('payroll.salary.saved'));
    setSalary((s) => ({ ...s, open: false }));
    return true;
  }

  async function saveRecord(person, old, next) {
    const err = await run(() => saveItem(person, old?.id || null, next, currency));
    if (err && !isOutdated(err)) return false;
    if (!err) toast.success(t('payroll.item.saved', { kind: t(`payroll.kinds.${next.kind}`), month: show.month(next.month) }));
    setItem((s) => ({ ...s, open: false }));
    return true;
  }

  async function saveStop(person, checked, { offCalendar }) {
    const err = await run(() => stopSalary(person, checked, currency));
    if (err && !isOutdated(err)) return false;
    setRemove((s) => ({ ...s, open: false }));
    if (err) return true;
    const name = nameOf(person.id);
    toast.success(t('payroll.remove.stopped', { name }), t('payroll.remove.stoppedText', { month: show.month(checked.lastMonth) }));
    if (offCalendar) {
      try {
        await staff.update(person.id, { active: false });
      } catch (error) {
        toast.error(t('payroll.remove.calendarFailed', { name }), t(errorKey(error)));
      }
    }
    return true;
  }

  async function saveDelete(person) {
    const name = nameOf(person.id);
    const err = await run(async () => {
      await deletePayroll(person);
      await reloadStaff();
    });
    if (err && !isOutdated(err)) return false;
    setRemove((s) => ({ ...s, open: false }));
    if (err) return true;
    setDetail((d) => ({ ...d, open: false }));
    toast.success(t('payroll.remove.deleted', { name }));
    return true;
  }

  async function saveDetails(id, row) {
    try {
      const saved = await staff.update(id, row);
      toast.success(t('staff.updated', { name: saved.name }));
      setEdit((s) => ({ ...s, open: false }));
      return true;
    } catch (err) {
      if (err?.code === '23505') return 'errors.duplicateName';
      toast.error(t('toast.saveFailed'), t(errorKey(err)));
      return false;
    }
  }

  async function confirmAsk() {
    const { kind, person, target } = ask;
    setAsk((s) => ({ ...s, busy: true }));
    const err = await run(() => (kind === 'item' ? deleteItem(person, target.id) : deleteSalaryChange(person, target)));
    if (err && !isOutdated(err)) {
      setAsk((s) => ({ ...s, busy: false }));
      return;
    }
    setAsk((s) => ({ ...s, open: false, busy: false }));
    if (!err) toast.success(t(`payroll.ask.${kind}Done`));
  }

  async function retry() {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  }

  // ---------- Screens without a list ----------
  if (payroll.missing) {
    return (
      <>
        <PageHeader title={t('nav.payroll')} subtitle={t('payroll.subtitle')} />
        <EmptyState
          icon={Database}
          title={t('payroll.missingTitle')}
          text={t('payroll.missingText')}
          action={
            <Button variant="secondary" icon={RotateCw} loading={retrying} onClick={retry}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      </>
    );
  }

  const fmt = (v) => <bdi>{show.money(v)}</bdi>;

  // ---------- Numbers at the top ----------
  const { lines, cost, counted, coming, nextOff, lastOff } = summary;
  let countedNote = t(lines.length ? 'payroll.stats.countedAll' : 'payroll.stats.countedNone');
  if (coming > 0) countedNote = t(nextOff === lastOff ? 'payroll.stats.countedMoreOn' : 'payroll.stats.countedMoreBy', { value: show.money(coming), date: show.shortDay(lastOff) });
  let leftNote = t(lines.length ? 'payroll.stats.leftNone' : 'payroll.stats.countedNone');
  if (summary.leftCount > 0) leftNote = t(summary.advance > 0 ? 'payroll.stats.leftAdvance' : 'payroll.stats.leftNote', { people: peopleCount(summary.leftCount), value: show.money(summary.advance) });

  // ---------- Table ----------
  const lineOf = (r) => personMonth(r.person, month, ctx);
  const person = {
    key: 'person',
    header: t('payroll.columns.person'),
    primary: true,
    render: (r) => (
      <span className="pay-person-cell">
        <PersonCell staff={r.staff} />
        {r.state === 'later' && <Badge tone="sky">{t('payroll.state.starts', { month: show.month(firstMonthOf(r.person)) })}</Badge>}
        {r.state === 'on' && stopOf(r.person)?.lastMonth === month && <Badge tone="neutral">{t('payroll.state.lastSalary')}</Badge>}
      </span>
    ),
  };
  const none = <span className="muted">—</span>;
  const columns = {
    on: [
      person,
      { key: 'salary', header: t('payroll.columns.salary'), align: 'end', render: (r) => fmt(lineOf(r)?.normal ?? salaryOf(r.person.terms[0])) },
      {
        key: 'cost',
        header: t('payroll.columns.cost'),
        align: 'end',
        render: (r) => {
          const line = lineOf(r);
          if (!line) return none;
          // Only what changes the cost: an advance is not a cost.
          const extras = [...new Set(line.items.filter((i) => i.kind !== 'advance').map((i) => t(`payroll.short.${i.kind}`)))];
          return (
            <span className="pay-cost">
              {fmt(line.cost)}
              {extras.length > 0 && <span className="pay-cost__note">{extras.join(' · ')}</span>}
            </span>
          );
        },
      },
      {
        key: 'off',
        header: t('payroll.columns.off'),
        render: (r) => {
          const line = lineOf(r);
          if (!line) return none;
          return <Badge tone={line.counted ? 'green' : 'amber'}>{t(line.counted ? 'payroll.state.off' : 'payroll.state.on', { date: show.shortDay(line.off) })}</Badge>;
        },
      },
      {
        key: 'left',
        header: t('payroll.columns.left'),
        align: 'end',
        render: (r) => {
          const line = lineOf(r);
          return !line || line.paid ? none : fmt(line.left);
        },
      },
    ],
    stopped: [
      person,
      { key: 'last', header: t('payroll.columns.lastMonth'), render: (r) => (stopOf(r.person) ? show.month(stopOf(r.person).lastMonth) : none) },
      { key: 'day', header: t('payroll.columns.lastDay'), render: (r) => (stopOf(r.person)?.lastDay ? show.shortDay(stopOf(r.person).lastDay) : none) },
      { key: 'salary', header: t('payroll.columns.salary'), align: 'end', render: (r) => fmt(salaryOf(r.person.terms[r.person.terms.length - 1])) },
    ],
    off: [
      person,
      {
        key: 'add',
        header: t('payroll.columns.salary'),
        align: 'end',
        render: (r) => (
          <Button
            size="sm"
            variant="secondary"
            icon={Plus}
            onClick={(e) => {
              e.stopPropagation();
              openAdd(r.staff);
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {t('payroll.add')}
          </Button>
        ),
      },
    ],
  };

  let empty;
  if (people.length === 0 && tab === 'on') {
    empty = (
      <EmptyState
        icon={Users}
        title={t('payroll.empty.title')}
        text={t('payroll.empty.text')}
        action={
          <Button icon={Plus} onClick={() => openAdd()}>
            {t('payroll.add')}
          </Button>
        }
      />
    );
  } else if (query) {
    empty = (
      <EmptyState
        compact
        icon={Users}
        title={t('payroll.empty.noMatchTitle')}
        text={t('leads.empty.noMatchText')}
        action={
          <Button variant="secondary" onClick={() => setQuery('')}>
            {t('leads.empty.clearFilters')}
          </Button>
        }
      />
    );
  } else {
    empty = <EmptyState compact icon={Users} title={t(`payroll.empty.tab.${tab}`)} />;
  }

  const detailPerson = detail.id ? byId.get(detail.id) || null : null;
  const detailStaff = detail.id ? staff.byId.get(detail.id) || null : null;

  // "Are you sure?" for a record, a salary change or a stop, with what it does to the profit.
  let askText = null;
  if (ask.person) {
    const after = ask.kind === 'item' ? withoutItem(ask.person, ask.target.id) : withoutTerms(ask.person, ask.target);
    const vars =
      ask.kind === 'item'
        ? { kind: t(`payroll.kinds.${ask.target.kind}`), value: show.money(ask.target.amount), month: show.month(ask.target.month) }
        : { month: show.month(ask.target), name: nameOf(ask.person.id) };
    askText = {
      title: t(`payroll.ask.${ask.kind}Title`),
      message: t(`payroll.ask.${ask.kind}Text`, vars),
      changes: changedMonths(ask.person, after, ctx),
      lost: ask.kind === 'item' ? [] : lostItems(ask.person, after),
    };
  }

  return (
    <>
      <div className="leads-head">
        <PageHeader title={t('nav.payroll')} subtitle={t('payroll.subtitle')}>
          <Button variant="cta" icon={Plus} onClick={() => openAdd()} disabled={!ready} title={t('payroll.shortcut')} aria-keyshortcuts="n">
            {t('payroll.add')}
          </Button>
        </PageHeader>
      </div>
      {ready &&
        createPortal(
          <button type="button" className="fab" onClick={() => openAdd()} aria-label={t('payroll.add')}>
            <Plus size={26} strokeWidth={2.2} aria-hidden="true" />
          </button>,
          document.body,
        )}

      {failed ? (
        <EmptyState
          icon={Users}
          title={t('payroll.loadFailed')}
          text={t(errorKey(failed))}
          action={
            <Button variant="secondary" icon={RotateCw} loading={retrying} onClick={retry}>
              {t('common.tryAgain')}
            </Button>
          }
        />
      ) : (
        <>
          <MonthPicker month={month} from={from} to={until} current={now.month} onChange={(m) => setPicked(m === now.month ? null : m)} />

          {ready ? (
            <div className="stats fade-in">
              <Stat label={t('payroll.stats.cost')} value={fmt(cost)} note={t('payroll.stats.costNote', { people: peopleCount(lines.length), month: show.month(month) })} />
              <Stat label={t('payroll.stats.counted')} value={fmt(counted)} note={countedNote} />
              <Stat label={t('payroll.stats.left')} value={fmt(summary.left)} tone={summary.left > 0 && month <= now.month ? 'amber' : undefined} note={leftNote} />
              <Stat
                label={t('payroll.stats.next')}
                value={!nextPay ? '—' : nextPay.date === now.today ? t('jobs.day.today') : show.shortDay(nextPay.date)}
                note={nextPay ? t('payroll.stats.nextNote', { value: show.money(nextPay.amount), people: peopleCount(nextPay.count) }) : t('payroll.stats.nextNone')}
              />
            </div>
          ) : (
            <StatsSkeleton />
          )}

          <div className="toolbar">
            <div className="toolbar__search">
              <SearchField value={query} onChange={setQuery} placeholder={t('payroll.searchPlaceholder')} />
            </div>
          </div>

          <div className="tabs" role="tablist" aria-label={t('payroll.tabs.label')}>
            {TABS.map((key) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tabs__tab${tab === key ? ' is-active' : ''}`} onClick={() => setTab(key)}>
                {t(`payroll.tabs.${key}`)}
                {ready && <span className="tabs__count num">{lists[key].length}</span>}
              </button>
            ))}
          </div>
          <div className="leads-list list-top" key={tab} ref={paged.topRef}>
            <DataTable
              caption={t(`payroll.tabs.${tab}`)}
              columns={columns[tab]}
              rows={paged.rows}
              loading={!ready}
              onRowClick={(r) => (r.person ? setDetail({ open: true, id: r.id }) : openAdd(r.staff))}
              empty={empty}
              rowClassName={(r) => (r.id === freshId ? 'is-fresh' : undefined)}
            />
            <Pagination paging={paged} />
          </div>
          <p className="pay-foot">{t('payroll.note')}</p>
        </>
      )}

      <PersonForm open={add.open} person={add.person} staff={staff.items} people={people} now={now} onClose={() => setAdd((s) => ({ ...s, open: false }))} onSave={saveNew} />

      <PersonDetails
        open={detail.open && Boolean(detailPerson)}
        person={detailPerson}
        staff={detailStaff}
        name={detail.id ? nameOf(detail.id) : ''}
        month={month}
        now={now}
        canDelete={isAdmin}
        onClose={() => setDetail((d) => ({ ...d, open: false }))}
        onSalary={(mode, fromMonth = null) => setSalary({ open: true, person: detailPerson, mode, fromMonth })}
        onItem={(it) => setItem({ open: true, person: detailPerson, ...it })}
        onDeleteItem={(target) => setAsk({ open: true, busy: false, kind: 'item', person: detailPerson, target })}
        onDeleteChange={(fromMonth) => {
          const undo = detailPerson.terms.find((x) => x.fromMonth === fromMonth)?.stopped;
          setAsk({ open: true, busy: false, kind: undo ? 'stop' : 'change', person: detailPerson, target: fromMonth });
        }}
        onRemove={() => setRemove({ open: true, person: detailPerson })}
        onEdit={() => setEdit({ open: true, person: detailStaff })}
      />

      <SalaryForm
        open={salary.open}
        mode={salary.mode}
        person={salary.person}
        name={salary.person ? nameOf(salary.person.id) : ''}
        fromMonth={salary.fromMonth}
        now={now}
        onClose={() => setSalary((s) => ({ ...s, open: false }))}
        onSave={saveChange}
      />

      <ItemForm
        open={item.open}
        person={item.person}
        name={item.person ? nameOf(item.person.id) : ''}
        kind={item.kind}
        month={item.month}
        item={item.item}
        now={now}
        onClose={() => setItem((s) => ({ ...s, open: false }))}
        onSave={saveRecord}
      />

      <RemoveSheet
        open={remove.open}
        person={remove.person}
        staff={remove.person ? staff.byId.get(remove.person.id) || null : null}
        name={remove.person ? nameOf(remove.person.id) : ''}
        now={now}
        canDelete={isAdmin}
        onClose={() => setRemove((s) => ({ ...s, open: false }))}
        onStop={saveStop}
        onDelete={saveDelete}
      />

      <DetailsForm open={edit.open} person={edit.person} team={staff.items} onClose={() => setEdit((s) => ({ ...s, open: false }))} onSave={saveDetails} />

      <ConfirmDialog
        open={ask.open}
        onClose={() => setAsk((s) => ({ ...s, open: false }))}
        onConfirm={confirmAsk}
        loading={ask.busy}
        tone={ask.kind === 'stop' ? 'primary' : 'danger'}
        title={askText?.title}
        message={askText?.message}
        confirmLabel={t(ask.kind === 'stop' ? 'payroll.details.undoStop' : 'common.delete')}
      >
        {askText && (askText.lost.length > 0 || askText.changes.length > 0) && (
          <div className="pay-ask">
            <LostItems items={askText.lost} />
            <ProfitChanges changes={askText.changes} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
