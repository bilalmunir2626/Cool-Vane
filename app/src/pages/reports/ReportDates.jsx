// Which dates the report is about: a few quick choices, or any two dates.
import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { DateField } from '../../components/Fields.jsx';
import { Button } from '../../components/ui/index.js';
import { PERIODS, checkDates, reportLimits } from '../../lib/periods.js';
import { datesText } from '../../lib/reportTables.js';

/** Two dates to type. They count when the button is pressed, so half a date never makes a strange report. */
function TypedDates({ from, to, today, onChange }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState({ from, to });
  const [errors, setErrors] = useState({});
  const { min, max } = reportLimits(today);
  const changed = typed.from !== from || typed.to !== to;

  function submit(e) {
    e.preventDefault();
    const result = checkDates(typed, { today });
    setErrors(result.errors || {});
    if (!result.errors) onChange(result);
  }
  const field = (key) => (
    <DateField
      label={t(`reports.dates.${key}`)}
      value={typed[key]}
      min={min}
      max={max}
      required
      error={errors[key] && t(errors[key])}
      onChange={(e) => {
        const { value } = e.target;
        setTyped((v) => ({ ...v, [key]: value }));
        setErrors({});
      }}
    />
  );
  return (
    <form className="rep-typed" onSubmit={submit} noValidate>
      {field('from')}
      {field('to')}
      <Button type="submit" disabled={!changed}>
        {t('reports.dates.show')}
      </Button>
    </form>
  );
}

/** compared: the dates of the period before, or null. onChange({ period, from, to }). */
export default function ReportDates({ period, from, to, today, compared, onChange }) {
  const { t, lang } = useI18n();
  return (
    <section className="rep-dates" aria-label={t('reports.dates.label')}>
      <div className="chips">
        {PERIODS.map((key) => (
          <button key={key} type="button" className={`chip${key === period ? ' is-on' : ''}`} aria-pressed={key === period} onClick={() => key !== period && onChange({ period: key, from, to })}>
            {t(`reports.dates.${key}`)}
          </button>
        ))}
      </div>
      {period === 'custom' && <TypedDates key={`${from}:${to}`} from={from} to={to} today={today} onChange={(dates) => onChange({ period: 'custom', ...dates })} />}
      <p className="rep-dates__now">
        <CalendarRange size={18} strokeWidth={1.8} aria-hidden="true" />
        <strong>{datesText({ from, to }, lang)}</strong>
        {compared && <span>{t('reports.dates.compared', { dates: datesText(compared, lang) })}</span>}
      </p>
    </section>
  );
}
