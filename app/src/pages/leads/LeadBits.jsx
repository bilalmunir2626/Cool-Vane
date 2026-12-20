// Small pieces shared by the Leads list, board and details.
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Badge } from '../../components/ui/index.js';
import { FOLLOW_UP_PRESETS, STAGE_TONE, followUpState } from '../../lib/leads.js';
import { addDays, formatDateKey } from '../../lib/time.js';

export function StageBadge({ stage }) {
  const { t } = useI18n();
  return (
    <Badge tone={STAGE_TONE[stage]} dot>
      {t(`stages.${stage}`)}
    </Badge>
  );
}

/** "16 Dec" this year, "16 Dec 2027" for another year. */
export function shortDate(key, lang, today) {
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return formatDateKey(key, lang, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Follow-up date with its urgency: red when late, amber for today. */
export function FollowUp({ lead, today }) {
  const { t, lang } = useI18n();
  const state = followUpState(lead, today);
  if (!state) return <span className="muted">—</span>;
  const date = shortDate(lead.follow_up_on, lang, today);
  if (state === 'overdue') return <Badge tone="red">{t('leads.followUp.overdue', { date })}</Badge>;
  if (state === 'today') return <Badge tone="amber">{t('leads.followUp.today')}</Badge>;
  if (lead.follow_up_on === addDays(today, 1)) return <span>{t('leads.followUp.tomorrow')}</span>;
  return <span>{date}</span>;
}

/**
 * Quick follow-up choices (Today, Tomorrow, In 3 days, Next week, None) plus a date picker.
 * value / onChange use "YYYY-MM-DD" days in the company's time zone ('' = no follow-up).
 */
export function FollowUpPicker({ value, onChange, today, label, id, error, disabled = false, optional = true, status = null }) {
  const { t } = useI18n();
  const presets = FOLLOW_UP_PRESETS.map((p) => ({ ...p, date: addDays(today, p.days) }));
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <div className="field__top">
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
        {status || (optional && <span className="field__optional">{t('leads.fields.optional')}</span>)}
      </div>
      <div className="chips" role="group" aria-label={label}>
        {presets.map((p) => (
          <button
            key={p.key}
            type="button"
            className={`chip${value === p.date ? ' is-on' : ''}`}
            aria-pressed={value === p.date}
            onClick={() => onChange(p.date)}
            disabled={disabled}
          >
            <span>{t(`leads.followUp.${p.key}`)}</span>
          </button>
        ))}
        <button type="button" className={`chip${!value ? ' is-on' : ''}`} aria-pressed={!value} onClick={() => onChange('')} disabled={disabled}>
          <span>{t('leads.followUp.clear')}</span>
        </button>
      </div>
      <input
        id={id}
        className="input input--date"
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={t('leads.followUp.pickDate')}
        disabled={disabled}
      />
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
