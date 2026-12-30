// Small pieces shared by the Jobs and Customers pages.
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Badge } from '../../components/ui/index.js';
import { formatMoney } from '../../lib/money.js';
import { JOB_STATUSES, STATUS_TONE } from '../../lib/jobs.js';
import { addDays } from '../../lib/time.js';
import { formatTime, parseTime } from '../../lib/dispatch.js';
import { shortDate } from '../leads/LeadBits.jsx';

export function StatusBadge({ status }) {
  const { t } = useI18n();
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {t(`jobStatuses.${status}`)}
    </Badge>
  );
}

/** "Today", "Tomorrow", "Yesterday", otherwise "16 Dec". */
export function dayLabel(key, lang, today, t) {
  if (!key) return null;
  if (key === today) return t('jobs.day.today');
  if (key === addDays(today, 1)) return t('jobs.day.tomorrow');
  if (key === addDays(today, -1)) return t('jobs.day.yesterday');
  return shortDate(key, lang, today);
}

/** When the job is booked (with its start time). Red when the day has passed and the job is still open. */
export function JobDay({ job, today, withTime = true }) {
  const { t, lang } = useI18n();
  if (job.status === 'completed' && job.done_on) return <span>{dayLabel(job.done_on, lang, today, t)}</span>;
  if (!job.scheduled_on) return <span className="muted">{t('jobs.noDate')}</span>;
  const open = job.status === 'scheduled' || job.status === 'in_progress';
  const start = withTime ? parseTime(job.start_time) : null;
  const day = dayLabel(job.scheduled_on, lang, today, t);
  const label = start === null ? day : t('jobs.dayAtTime', { day, time: formatTime(start, lang) });
  if (open && job.scheduled_on < today) return <Badge tone="red">{t('jobs.late', { date: label })}</Badge>;
  if (open && job.scheduled_on === today) return <Badge tone="amber">{label}</Badge>;
  return <span>{label}</span>;
}

/** The four statuses as large tappable pills. */
export function StatusPicker({ value, onChange, labelId, disabled = false }) {
  const { t } = useI18n();
  return (
    <div className="stage-picker" role="radiogroup" aria-labelledby={labelId}>
      {JOB_STATUSES.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          disabled={disabled}
          className={`stage-picker__opt stage-picker__opt--${STATUS_TONE[s]}${value === s ? ' is-on' : ''}`}
          onClick={() => onChange(s)}
        >
          <span className="stage-picker__dot" aria-hidden="true" />
          {t(`jobStatuses.${s}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * Charge − parts = profit, the way an accountant writes it. Amounts in minor units.
 * breakdown (optional): { service, partsPrice } shows what the charge is made of.
 */
export function ProfitBox({ charge, parts, profit, margin, currency, lines = null, breakdown = null }) {
  const { t, lang } = useI18n();
  const money = (v) => <bdi>{formatMoney(v, currency, lang)}</bdi>;
  return (
    <dl className="ledger profit-box">
      <div className="ledger__row">
        <dt>{t('jobs.money.charge')}</dt>
        <dd className="num">{money(charge)}</dd>
      </div>
      {breakdown && (
        <>
          <div className="ledger__row ledger__row--sub">
            <dt>{t('jobs.money.service')}</dt>
            <dd className={`num${breakdown.service < 0 ? ' num--neg' : ''}`}>{money(breakdown.service)}</dd>
          </div>
          <div className="ledger__row ledger__row--sub">
            <dt>{t('jobs.money.partsPrice')}</dt>
            <dd className="num">{money(breakdown.partsPrice)}</dd>
          </div>
        </>
      )}
      <div className="ledger__row">
        <dt>{t('jobs.money.parts')}</dt>
        <dd className="num">
          <span className="ledger__sign">−</span>
          {money(parts)}
        </dd>
      </div>
      {lines}
      <div className="ledger__row ledger__row--total">
        <dt>
          {t('jobs.money.profit')}
          {margin !== null && <span className="profit-box__margin num">{t('jobs.money.margin', { value: margin })}</span>}
        </dt>
        <dd className={`num${profit < 0 ? ' num--neg' : ''}`}>{money(profit)}</dd>
      </div>
    </dl>
  );
}
