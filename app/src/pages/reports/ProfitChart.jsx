// Revenue up, costs down, and a dark line for what was left: one column for each day, month or year.
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { niceScale, placeNames } from '../../lib/chart.js';
import { decimalsFor } from '../../lib/money.js';
import { periodName, showValue } from '../../lib/reportTables.js';
import { formatDateKey } from '../../lib/time.js';
import { fitAll } from './ReportBits.jsx';

export const SERIES = ['revenue', 'costs', 'profit'];
const LOCALES = { en: 'en-GB', ar: 'ar-KW-u-nu-latn' };

/** The amounts next to the lines: in full while they are short ("2,500"), otherwise all of them short ("25K"). */
function tickText(ticks, currency, lang) {
  const unit = 10 ** decimalsFor(currency);
  const biggest = Math.max(...ticks.map(Math.abs)) / unit;
  const format = new Intl.NumberFormat(LOCALES[lang], biggest >= 10_000 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: decimalsFor(currency) });
  return (tick) => format.format(tick / unit).replace('-', '−');
}

/** The names under the columns: "5 Dec", "Dec" (with the year when there are several), "2026". */
function columnNames(columns, unit, lang) {
  if (unit === 'year') return columns.map((c) => c.key);
  if (unit === 'day') return columns.map((c) => formatDateKey(c.key, lang, { day: 'numeric', month: 'short' }));
  const years = columns[0].key.slice(0, 4) !== columns[columns.length - 1].key.slice(0, 4);
  return columns.map((c) => formatDateKey(`${c.key}-01`, lang, { month: 'short', ...(years && { year: '2-digit' }) }));
}

/** The width of the columns together, so that only as many names are shown as fit under them. */
function useWidth(fixed) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fixed || 0);
  useEffect(() => {
    if (fixed) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [fixed]);
  return [ref, width];
}

/**
 * The columns themselves. chart: see buildReport. words and currency: of the report.
 * selected: the number of the column that stands out, or null. width: when it is drawn on paper.
 */
export function Plot({ chart, words, currency, selected = null, width: fixed, ...rest }) {
  const { lang } = words;
  const { unit, columns } = chart;
  const [ref, width] = useWidth(fixed);
  const scale = niceScale(Math.min(...columns.map((c) => 0 - c.costs)), Math.max(...columns.map((c) => c.revenue)));
  const { min, max, ticks } = scale;
  const span = max - min;
  const at = (value) => `${((max - value) / span) * 100}%`; // from the top
  const tall = (value) => `${(value / span) * 100}%`;
  const text = tickText(ticks, currency, lang);

  const names = columnNames(columns, unit, lang);
  const { every, last, aside } = placeNames(unit, columns.length, width, Math.max(...names.map((n) => n.length)) * 6.8);
  // The end of the last name: 6 pixels past the last column, whichever column it belongs to.
  const atTheEnd = { left: 'auto', transform: 'none', insetInlineEnd: `calc(${(last - columns.length + 1) * 100}% - 6px)` };

  return (
    <div className="rep-plot">
      <div className="rep-plot__axis" aria-hidden="true">
        {/* Every amount once, one on top of the other, only to make this column as wide as the widest */}
        {ticks.map((tick) => (
          <span key={tick} className="rep-plot__size num">
            {text(tick)}
          </span>
        ))}
        {ticks.map((tick) => (
          <bdi key={tick} className="rep-plot__tick num" style={{ top: at(tick) }}>
            {text(tick)}
          </bdi>
        ))}
      </div>
      <div className="rep-plot__area" ref={ref} {...rest}>
        {ticks.map((tick) => (
          <span key={tick} className={`rep-plot__line${tick === 0 ? ' rep-plot__line--zero' : ''}`} style={{ top: at(tick) }} aria-hidden="true" />
        ))}
        <div className="rep-plot__cols" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }} aria-hidden="true">
          {columns.map((c, i) => (
            <span key={c.key} className={`rep-col${i === selected ? ' is-on' : ''}`} style={{ '--i': i / columns.length }}>
              {c.revenue > 0 && <span className="rep-col__bar rep-col__bar--revenue" style={{ bottom: tall(0 - min), height: tall(c.revenue) }} />}
              {c.costs > 0 && <span className="rep-col__bar rep-col__bar--costs" style={{ top: at(0), height: tall(c.costs) }} />}
              {(c.revenue !== 0 || c.costs !== 0) && <span className="rep-col__left" style={{ top: at(c.profit) }} />}
              {i % every === 0 && i <= last && (
                <span className="rep-col__name" style={i === last && aside ? atTheEnd : undefined}>
                  {names[i]}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** What the colours mean, each with its amount: of the column that was chosen, or of all of them. */
export function Legend({ words, currency, values }) {
  const { t, lang } = words;
  const text = (key) => showValue('money', values[key], { lang, currency });
  return (
    <dl className="rep-legend" style={fitAll(SERIES.map(text))}>
      {SERIES.map((key) => (
        <div key={key}>
          <dt>
            <span className={`rep-key rep-key--${key}`} aria-hidden="true" />
            {t(key === 'costs' ? 'reports.costs' : `dashboard.${key}`)}
          </dt>
          <dd className={`num${values[key] < 0 ? ' num--neg' : ''}`}>
            <bdi>{text(key)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The chart on the page. The mouse, a finger or the arrow keys choose a column, and its amounts show above.
 * They never cover the columns, and nothing moves when they change.
 */
export default function ProfitChart({ report, words, currency }) {
  const { t } = useI18n();
  const { chart, totals } = report;
  const { unit, columns } = chart;
  const [selected, setSelected] = useState(null);
  const column = selected === null ? null : columns[selected];
  const money = (value) => showValue('money', value, { lang: words.lang, currency });

  const under = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const from = getComputedStyle(e.currentTarget).direction === 'rtl' ? box.right - e.clientX : e.clientX - box.left;
    return Math.min(columns.length - 1, Math.max(0, Math.floor((from / box.width) * columns.length)));
  };
  // A finger that moves up or down scrolls the page. Only one that moves sideways goes from column to column.
  const start = useRef(null);
  const pointer = {
    onPointerDown: (e) => {
      start.current = { x: e.clientX, was: selected };
    },
    onPointerMove: (e) => {
      if (e.pointerType === 'mouse' || (start.current && Math.abs(e.clientX - start.current.x) > 8)) setSelected(under(e));
    },
    onPointerLeave: (e) => e.pointerType === 'mouse' && setSelected(null),
    // A tap chooses a column, and a second tap on the same one goes back to all dates.
    onClick: (e) => {
      const i = under(e);
      const again = e.nativeEvent.pointerType !== 'mouse' && start.current?.was === i;
      setSelected(again ? null : i);
    },
  };
  function onKeyDown(e) {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const last = columns.length - 1;
    const now = selected ?? -1;
    const next = {
      [rtl ? 'ArrowLeft' : 'ArrowRight']: Math.min(last, now + 1),
      [rtl ? 'ArrowRight' : 'ArrowLeft']: selected === null ? last : Math.max(0, now - 1),
      Home: 0,
      End: last,
      Escape: null,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setSelected(next);
  }

  return (
    <div className="rep-chart">
      <p className="rep-chart__when">{column ? periodName(column, unit, words.lang) : t('reports.chart.all')}</p>
      <Legend words={words} currency={currency} values={column || totals} />
      <Plot
        chart={chart}
        words={words}
        currency={currency}
        selected={selected}
        tabIndex={0}
        role="slider"
        aria-label={t('reports.chart.label')}
        aria-valuemin={0}
        aria-valuemax={columns.length}
        aria-valuenow={selected === null ? 0 : selected + 1}
        aria-valuetext={[
          column ? periodName(column, unit, words.lang) : t('reports.chart.all'),
          ...SERIES.map((key) => `${t(key === 'costs' ? 'reports.costs' : `dashboard.${key}`)} ${money((column || totals)[key])}`),
        ].join(', ')}
        onKeyDown={onKeyDown}
        onBlur={() => setSelected(null)}
        {...pointer}
      />
    </div>
  );
}
