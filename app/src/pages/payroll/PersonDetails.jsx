// One person: what each month costs, what is left to pay, one-month extras, and every salary they had.
import { useEffect, useState } from 'react';
import { ChevronRight, MessageCircle, Pencil, Phone, Plus, Trash2, Undo2, UserMinus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { Badge, Button, Drawer } from '../../components/ui/index.js';
import { whatsappLink } from '../../lib/leads.js';
import { sumMinor } from '../../lib/money.js';
import { addMonths } from '../../lib/months.js';
import { ITEM_KINDS, MONTHS_AHEAD, firstMonthOf, personMonth, personMonths, salaryOf, stateIn, stopOf, termsIn } from '../../lib/payroll.js';
import { useTeamNames } from '../../lib/useTeamNames.js';
import { ITEM_ICONS, MonthPicker, jobTitleOf, useShow } from './PayrollBits.jsx';

const SHOWN_MONTHS = 6;

function Row({ label, hint, sign, value, total }) {
  return (
    <div className={`ledger__row${total ? ' ledger__row--total' : ''}`}>
      <dt>
        {label}
        {hint && <span className="ledger__hint">{hint}</span>}
      </dt>
      <dd className="num">
        {sign && <span className="ledger__sign">{sign}</span>}
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

/** One line of a list with small buttons at the end. */
function Record({ icon: Icon, title, meta, value, children }) {
  return (
    <li className="part-history__item">
      <div className="part-history__link pay-record">
        {Icon && <Icon size={17} strokeWidth={1.8} className="pay-record__icon" aria-hidden="true" />}
        <span className="part-history__main">
          <span className="part-history__title">{title}</span>
          {meta && <span className="part-history__meta">{meta}</span>}
        </span>
        {value && (
          <span className="part-history__qty num">
            <bdi>{value}</bdi>
          </span>
        )}
        {children && <span className="pay-record__actions">{children}</span>}
      </div>
    </li>
  );
}

/** The money of one month: salary, extras, what comes off the profit and what is left to pay. */
function MonthLedger({ line }) {
  const { t } = useI18n();
  const show = useShow();
  const { terms } = line;
  const allowances = [
    ['housing', terms.housing],
    ['transport', terms.transport],
    ['other', terms.other],
  ].filter(([, v]) => v > 0);
  return (
    <dl className="ledger ledger--plain pay-ledger">
      {line.changed ? (
        <Row label={t('payroll.details.changedSalary')} hint={t('payroll.details.normally', { value: show.money(line.normal) })} value={show.money(line.salary)} />
      ) : (
        <>
          <Row label={t('payroll.form.basic')} value={show.money(terms.basic)} />
          {allowances.map(([key, v]) => (
            <Row key={key} label={t(`payroll.form.${key}`)} sign="+" value={show.money(v)} />
          ))}
        </>
      )}
      {line.bonus > 0 && <Row label={t('payroll.kinds.bonus')} sign="+" value={show.money(line.bonus)} />}
      {line.overtime > 0 && <Row label={t('payroll.kinds.overtime')} sign="+" value={show.money(line.overtime)} />}
      {line.deduction > 0 && <Row label={t('payroll.kinds.deduction')} sign="−" value={show.money(line.deduction)} />}
      <Row total label={t('payroll.details.off')} hint={t(line.counted ? 'payroll.details.offSince' : 'payroll.details.offOn', { date: show.day(line.off) })} value={show.money(line.cost)} />
      {line.advance > 0 && <Row label={t('payroll.kinds.advance')} hint={t('payroll.details.advanceHint')} sign="−" value={show.money(line.advance)} />}
      <Row label={t(line.paid ? 'payroll.details.paidOn' : 'payroll.details.leftOn', { date: show.day(line.payOn) })} value={show.money(line.left)} />
    </dl>
  );
}

/** canDelete: owner or admin. Others who can open Salaries add and change, but delete nothing. */
export default function PersonDetails({ open, person, staff, name, month: startMonth, now, canDelete, onClose, onSalary, onItem, onDeleteItem, onDeleteChange, onRemove, onEdit }) {
  const { t } = useI18n();
  const { monthStart } = useAuth();
  const show = useShow();
  const ctx = { startDay: monthStart, today: now.today };
  const [month, setMonth] = useState(startMonth);
  const [showAll, setShowAll] = useState(false);
  const nameOf = useTeamNames((person?.items || []).map((i) => i.createdBy)); // who added a bonus, an advance...

  const id = person?.id;
  useEffect(() => {
    if (!open || !person) return;
    const first = firstMonthOf(person);
    setMonth(startMonth < first ? first : startMonth);
    setShowAll(false);
  }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!person) return null;

  const first = firstMonthOf(person);
  const until = [addMonths(now.month, MONTHS_AHEAD), first].sort().pop();
  const shown = month < first ? first : month;
  const line = personMonth(person, shown, ctx);
  const stop = stopOf(person);
  const isStopped = stop && stateIn(person, now.month) === 'stopped';
  const latest = termsIn(person, now.month) || person.terms[person.terms.length - 1];
  const past = personMonths(person, now.month, ctx);
  const total = sumMinor(past.filter((m) => m.counted).map((m) => m.cost));
  const listed = showAll ? past : past.slice(0, SHOWN_MONTHS);
  const payDay = (terms) => (terms.payDay === 31 ? t('payroll.form.lastDay') : t('payroll.details.day', { day: terms.payDay }));
  const note = !stop && first > now.month ? t('payroll.details.startsNote', { month: show.month(first) }) : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={name}
      description={[staff && jobTitleOf(staff, t), t('payroll.details.since', { date: show.shortDay(person.since) })].filter(Boolean).join(' · ')}
      footer={
        <>
          <Button variant="ghost" className="btn--danger-text lead-detail__delete" icon={UserMinus} onClick={onRemove}>
            {t('payroll.details.remove')}
          </Button>
          {staff && (
            <Button variant="secondary" icon={Pencil} onClick={onEdit}>
              {t('payroll.details.edit')}
            </Button>
          )}
          <Button onClick={() => onSalary(isStopped ? 'back' : 'change')}>{t(isStopped ? 'payroll.salary.backTitle' : 'payroll.salary.changeTitle')}</Button>
        </>
      }
    >
      <div className="lead-detail">
        {staff?.phone && (
          <div className="lead-detail__contact">
            <a className="btn btn--secondary btn--md" href={`tel:${staff.phone}`}>
              <Phone size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.call')}</span>
            </a>
            <a className="btn btn--secondary btn--md btn--whatsapp" href={whatsappLink(staff.phone)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon" />
              <span className="btn__label">{t('leads.details.whatsapp')}</span>
            </a>
          </div>
        )}

        {note && <p className="lead-detail__note">{note}</p>}
        {stop && (
          <div className="lead-detail__note pay-stop">
            <span>{t(isStopped ? 'payroll.details.stoppedNote' : 'payroll.details.stopsNote', { date: show.day(stop.lastDay), month: show.month(stop.lastMonth) })}</span>
            <button type="button" className="link-btn pay-stop__undo" onClick={() => onDeleteChange(addMonths(stop.lastMonth, 1))}>
              <Undo2 size={15} className="flip-rtl" aria-hidden="true" />
              {t('payroll.details.undoStop')}
            </button>
          </div>
        )}

        <div className="mini-stats">
          <div className="mini-stat">
            <span className="mini-stat__label">{t('payroll.columns.salary')}</span>
            <span className="mini-stat__value num">
              <bdi>{show.money(salaryOf(latest))}</bdi>
            </span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat__label">{t('payroll.form.payDay')}</span>
            <span className="mini-stat__value">{payDay(latest)}</span>
            <span className="mini-stat__note muted">{t(`payroll.timing.${latest.timing}`)}</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat__label">{t('payroll.details.total')}</span>
            <span className="mini-stat__value num">
              <bdi>{show.money(total)}</bdi>
            </span>
          </div>
        </div>

        <section className="lead-detail__section" id="pay-month">
          <h3 className="lead-detail__label">{t('payroll.details.month')}</h3>
          <MonthPicker month={shown} from={first} to={until} current={now.month < first ? first : now.month} onChange={setMonth} label={t('payroll.details.month')} />
          {line ? (
            <>
              <MonthLedger line={line} />
              <h4 className="pay-sub">{t('payroll.details.oneMonth')}</h4>
              {line.items.length > 0 && (
                <ul className="part-history">
                  {line.items.map((i) => (
                    <Record
                      key={i.id}
                      icon={ITEM_ICONS[i.kind]}
                      title={t(`payroll.kinds.${i.kind}`)}
                      meta={[i.givenOn && t('payroll.details.given', { date: show.shortDay(i.givenOn) }), i.note, nameOf(i.createdBy)].filter(Boolean).join(' · ')}
                      value={show.money(i.amount)}
                    >
                      <button type="button" className="icon-btn part-history__remove" onClick={() => onItem({ item: i, kind: i.kind, month: i.month })} aria-label={t('payroll.item.editTitle')} title={t('common.edit')}>
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      {canDelete && (
                        <button type="button" className="icon-btn part-history__remove" onClick={() => onDeleteItem(i)} aria-label={t('payroll.item.delete')} title={t('common.delete')}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </Record>
                  ))}
                </ul>
              )}
              <div className="part-actions">
                {ITEM_KINDS.map((kind) => {
                  // A month has one different salary: the button changes the one that is there.
                  const item = kind === 'salary' ? line.items.find((i) => i.kind === 'salary') || null : null;
                  return (
                    <Button key={kind} size="sm" variant="secondary" icon={ITEM_ICONS[kind]} onClick={() => onItem({ item, kind, month: shown })}>
                      {t(`payroll.kinds.${kind}`)}
                    </Button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="history-empty">{t('payroll.details.noSalary', { month: show.month(shown) })}</p>
          )}
        </section>

        <section className="lead-detail__section">
          <div className="section-head">
            <h3 className="lead-detail__label">{t('payroll.details.history')}</h3>
            {!isStopped && (
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => onSalary('change')}>
                {t('payroll.details.raise')}
              </Button>
            )}
          </div>
          <ul className="part-history">
            {[...person.terms].reverse().map((x) =>
              x.stopped ? (
                <Record key={x.fromMonth} title={t('payroll.details.stopped')} meta={t('payroll.details.stoppedMeta', { date: x.stoppedOn ? show.shortDay(x.stoppedOn) : '—', month: show.month(addMonths(x.fromMonth, -1)) })} />
              ) : (
                <Record
                  key={x.fromMonth}
                  title={t('payroll.details.from', { month: show.month(x.fromMonth) })}
                  meta={`${payDay(x)} · ${t(`payroll.timing.${x.timing}`)}`}
                  value={show.money(salaryOf(x))}
                >
                  <button type="button" className="icon-btn part-history__remove" onClick={() => onSalary('edit', x.fromMonth)} aria-label={t('payroll.details.editFrom', { month: show.month(x.fromMonth) })} title={t('common.edit')}>
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                  {canDelete && x.fromMonth !== first && (
                    <button type="button" className="icon-btn part-history__remove" onClick={() => onDeleteChange(x.fromMonth)} aria-label={t('payroll.details.deleteFrom', { month: show.month(x.fromMonth) })} title={t('common.delete')}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  )}
                </Record>
              ),
            )}
          </ul>
        </section>

        <section className="lead-detail__section">
          <h3 className="lead-detail__label">{t('payroll.details.months')}</h3>
          {past.length === 0 ? (
            <p className="history-empty">{t('payroll.details.noMonths')}</p>
          ) : (
            <ul className="part-history pay-months">
              {listed.map((m) => (
                <li key={m.month} className="part-history__item">
                  <button
                    type="button"
                    className={`part-history__link${m.month === shown ? ' is-current' : ''}`}
                    onClick={() => {
                      setMonth(m.month);
                      document.getElementById('pay-month')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                    }}
                  >
                    <span className="part-history__main">
                      <span className="part-history__title pay-months__title">
                        {show.month(m.month)}
                        {!m.counted && <Badge tone="amber">{t('payroll.state.waiting')}</Badge>}
                      </span>
                      <span className="part-history__meta">{t(m.counted ? 'payroll.details.offSince' : 'payroll.details.offOn', { date: show.shortDay(m.off) })}</span>
                    </span>
                    <span className="part-history__qty num">
                      <bdi>{show.money(m.cost)}</bdi>
                    </span>
                    <ChevronRight size={16} className="history__chev flip-rtl" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {past.length > SHOWN_MONTHS && (
            <button type="button" className="link-btn pay-more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? t('payroll.details.showLess') : t('payroll.details.showAll', { count: past.length })}
            </button>
          )}
        </section>
      </div>
    </Drawer>
  );
}
