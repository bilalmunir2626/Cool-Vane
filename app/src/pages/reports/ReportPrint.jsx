// The report as clean A4 pages: print it, or save it as PDF in the print window of the browser, like an invoice.
// It can be in English or Arabic, whatever language the app is in. A small screen shows the same page smaller,
// so what you see is always what comes out on paper.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { InLanguage, useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import PrintButton from '../../components/PrintButton.jsx';
import { Segmented, Skeleton } from '../../components/ui/index.js';
import { fetchInvoiceSettings, logoUrl } from '../../lib/invoicesApi.js';
import { periodFromUrl, periodToUrl } from '../../lib/periods.js';
import { SECTIONS, datesText, factName, makeTable, sectionFacts, staysWhole, tablesIn, totalPlace } from '../../lib/reportTables.js';
import { useToday } from '../../lib/useToday.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import { Legend, Plot } from './ProfitChart.jsx';
import { Change, OldNumbers, ReportProblem, fitAll, useValue } from './ReportBits.jsx';
import { useBuiltReport } from './useBuiltReport.js';

const PAPER = 794; // an A4 page is this many pixels wide
const PLOT = 632; // the columns of the chart on it
const FEW = 10; // rows of a list, unless all of them are asked for

const isLong = (table) => table.rows.length > FEW + 1; // one row more is better than "And 1 more"
const isNumber = (column) => ['money', 'count', 'percent', 'qty'].includes(column.type);

/** How much smaller the page must be to fit between the edges of the screen. */
function useFit() {
  const ref = useRef(null);
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setFit(Math.min(1, entry.contentRect.width / PAPER)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, fit];
}

/** The logo that is on the invoices too: { src, ready }. ready: it is on the page, or there is none. */
function useLogo(companyId, allowed) {
  const [logo, setLogo] = useState({ src: null, ready: false });
  useEffect(() => {
    if (!allowed) return undefined;
    let alive = true;
    fetchInvoiceSettings(companyId)
      .then((s) => logoUrl(s?.invoice_logo))
      .catch(() => null) // a report without the logo is better than no report
      .then((src) => alive && setLogo({ src, ready: !src }));
    return () => {
      alive = false;
    };
  }, [companyId, allowed]);
  const onLoad = useCallback(() => setLogo((l) => ({ ...l, ready: true })), []);
  const onError = useCallback(() => setLogo({ src: null, ready: true }), []);
  return { ...logo, onLoad, onError };
}

// ---------- The parts of the paper ----------

/** The narrowest a column with words may get: its longest word. Only a very long one, like a link, is broken. */
function narrowest(column, rows) {
  const words = [column.label, ...rows.map((r) => r[column.key])].flatMap((text) => String(text ?? '').split(/\s+/));
  const letters = Math.min(11, Math.max(...words.map((word) => word.length)));
  return `calc(${(letters * 1.08).toFixed(1)}ch + 14px)`; // the head has slightly smaller letters than the rows; 14px is the room around them
}

/**
 * A list. The row "And 12 more" holds the sum of the rows that are not shown, so every column adds up to its total.
 * children: what goes between its title and its rows.
 */
function PaperTable({ table, all, title, children }) {
  const { t } = useI18n();
  const value = useValue();
  const { columns, rows, total } = table;
  const shown = all || !isLong(table) ? rows : rows.slice(0, FEW);
  const hidden = rows.slice(shown.length);
  const sums = hidden.length > 0 && Object.fromEntries(Object.keys(total || {}).map((key) => [key, hidden.reduce((sum, r) => sum + (r[key] || 0), 0)]));
  const place = totalPlace(table);

  const cell = (column, row, empty) => {
    const text = value(column.type, row[column.key], row.unit);
    if (text === null) return empty;
    return <bdi>{column.key === 'change' && row.change > 0 ? `+${text}` : text}</bdi>;
  };
  const look = (column, row) => {
    if (!isNumber(column)) return staysWhole(column) ? 'num' : undefined;
    const isLoss = ['left', 'profit'].includes(column.key) && row[column.key] < 0;
    return `is-end num${column.main ? ' is-main' : ''}${isLoss ? ' num--neg' : ''}`;
  };
  // A row that stands for others: its words, with the room of all columns before the first number, and the sums it has.
  const lead = place ? columns.findIndex(isNumber) : 0;
  const sumRow = (key, className, words, row) => (
    <tr key={key} className={className}>
      {lead > 0 && <td colSpan={lead}>{words}</td>}
      {columns.slice(lead).map((c) => (
        <td key={c.key} className={look(c, row)}>
          {cell(c, row, null)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className={`paper-block${shown.length <= FEW + 1 ? ' paper-block--whole' : ''}`}>
      {title && <h3 className="paper-block__title">{title}</h3>}
      {table.hint && <p className="paper-block__hint">{table.hint}</p>}
      {children}
      <table className={`paper-table${columns.length > 6 ? ' paper-table--tight' : ''}`}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={isNumber(c) ? 'is-end' : undefined} style={c.type === 'text' ? { minWidth: narrowest(c, shown) } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        {/* The total is a row like the others: in a <tfoot> it would come back at the end of every page */}
        <tbody>
          {shown.map((row) => (
            <tr key={row.id} className={row.muted ? 'is-muted' : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={look(c, row)}>
                  {cell(c, row, '—')}
                </td>
              ))}
            </tr>
          ))}
          {hidden.length > 0 && sumRow('more', 'is-more', t('reports.print.more', { count: value('count', hidden.length) }), sums)}
          {total && (rows.length > 1 || !place) && sumRow('total', 'is-total', t('reports.total'), total)}
        </tbody>
      </table>
    </div>
  );
}

/** A few numbers next to each other: [{ key, name, text, note, bad, main }]. */
function PaperNumbers({ numbers, small = false }) {
  return (
    <dl className={`paper-numbers${small ? ' paper-numbers--small' : ''}`} style={fitAll(numbers.map((n) => n.text))}>
      {numbers.map((n) => (
        <div key={n.key} className={n.main ? 'is-main' : undefined}>
          <dt>{n.name}</dt>
          <dd className={`paper-numbers__value num${n.bad ? ' num--neg' : ''}`}>
            <bdi>{n.text}</bdi>
          </dd>
          {n.note && <dd className="paper-numbers__note">{n.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** The first page: the numbers that matter most, the profit line by line, and the chart. */
function Summary({ ctx, logo }) {
  const { t, lang } = useI18n();
  const { company } = useAuth();
  const show = useShow();
  const value = useValue();
  const { report, words, currency } = ctx;
  const { totals, before, salariesOutside, chart } = report;
  const profit = useMemo(() => makeTable('profit', ctx), [ctx]);
  const numbers = [
    { key: 'profit', name: t('dashboard.profit'), good: 1, main: true },
    { key: 'revenue', name: t('dashboard.revenue'), good: 1 },
    { key: 'costs', name: t('reports.costs'), good: -1 },
    { key: 'jobs', name: t('reports.facts.jobs'), good: 1, type: 'count' },
  ].map(({ good, type = 'money', ...n }) => ({
    ...n,
    text: type === 'money' ? show.money(totals[n.key]) : value(type, totals[n.key]),
    bad: totals[n.key] < 0,
    note: before && <Change now={totals[n.key]} before={before.totals[n.key]} type={type} good={good} />,
  }));
  const hasChart = chart.unit && chart.columns.some((c) => c.revenue !== 0 || c.costs !== 0);

  return (
    <section className="paper-part">
      <header className="paper-head">
        <div className="paper-head__company">
          {logo.src && <img className="doc-logo" src={logo.src} alt={company.name} onLoad={logo.onLoad} onError={logo.onError} />}
          <p className="paper-head__name">{company.name}</p>
        </div>
        <div className="paper-head__report">
          <h1 className="paper-head__title">{t('reports.title')}</h1>
          <p className="paper-head__dates">{datesText(report, lang)}</p>
          {before && <p>{t('reports.dates.compared', { dates: datesText(before, lang) })}</p>}
          <p>{t('reports.currency', { currency })}</p>
          <p>{t('reports.print.made', { date: show.day(report.today) })}</p>
        </div>
      </header>
      <PaperNumbers numbers={numbers} />
      <PaperTable table={profit} all />
      {totals.coming > 0 && <p className="paper-note">{t('reports.after', { value: show.money(totals.after).replace('-', '-\u2060') })}</p>}
      {salariesOutside.map(({ month, amount, nextOn, lastOn }) => (
        <p className="paper-note" key={month}>
          {t(nextOn === lastOn ? 'reports.outsideOn' : 'reports.outsideDays', { value: show.money(amount), month: show.month(month), date: show.shortDay(nextOn), from: show.shortDay(nextOn), to: show.shortDay(lastOn) })}
        </p>
      ))}
      {hasChart && (
        <div className="paper-block paper-block--whole">
          <h3 className="paper-block__title">{t(`reports.chart.${chart.unit}`)}</h3>
          <div className="paper-chart" role="img" aria-label={t(`reports.chart.${chart.unit}`)}>
            <Legend words={words} currency={currency} values={totals} />
            <Plot chart={chart} words={words} currency={currency} width={PLOT} />
          </div>
        </div>
      )}
      <p className="paper-note paper-note--small">{t('reports.note')}</p>
    </section>
  );
}

function SectionNumbers({ section, report }) {
  const { t } = useI18n();
  const show = useShow();
  const value = useValue();
  const facts = sectionFacts(section, report);
  if (facts.length === 0) return null;
  const numbers = facts.map((f) => ({
    key: f.key,
    name: t(factName(f.key)),
    text: (f.type === 'money' && f.value !== null ? show.money(f.value) : value(f.type, f.value)) ?? '—',
    bad: f.type === 'money' && f.value < 0,
    note: f.of && `${t(`reports.counts.${f.of}`, { count: value('count', f.count) })}${f.today ? ` · ${t('reports.counts.today')}` : ''}`,
  }));
  return <PaperNumbers numbers={numbers} />;
}

/** What customers still owe, by how late it is. */
function Ages({ ages }) {
  const { t } = useI18n();
  const value = useValue();
  return <PaperNumbers small numbers={ages.map((a) => ({ key: a.key, name: t(`reports.ages.${a.key}`), text: value('money', a.amount), note: t('reports.counts.invoices', { count: value('count', a.count) }) }))} />;
}

/** The whole report on paper, in the language around it. */
function Paper({ ctx, parts, all, logo, fit }) {
  const { t, lang, dir } = useI18n();
  const { report } = ctx;
  return (
    <article className="paper" lang={lang} dir={dir} style={{ '--fit': fit }}>
      <Summary ctx={ctx} logo={logo} />
      {parts.map(({ key, tables }) => {
        const title = t(`reports.sections.${key}`);
        return (
          <section className="paper-part" key={key}>
            <div className="paper-part__head">
              <h2 className="paper-part__title">{title}</h2>
              <SectionNumbers section={key} report={report} />
            </div>
            {tables.map((table) => (
              <PaperTable key={table.id} table={table} all={all || table.id === 'chart'} title={table.title === title ? null : table.title}>
                {table.id === 'owed' && <Ages ages={report.money.owed.ages} />}
              </PaperTable>
            ))}
          </section>
        );
      })}
    </article>
  );
}

/** The lists of every part that has something in it. The chart as a list too: always the months, the days only with all rows. */
function partsOf(ctx, all) {
  const wanted = (id) => id !== 'profit' && (id !== 'chart' || all || ctx.report.chart.unit !== 'day');
  return SECTIONS.map((section) => ({ key: section.key, tables: tablesIn(section, ctx.report).filter(wanted).map((id) => makeTable(id, ctx)) }))
    .map((part) => ({ ...part, tables: part.tables.filter((table) => table.rows.length > 0) }))
    .filter((part) => part.tables.length > 0);
}

function PaperSkeleton({ fit }) {
  return (
    <div className="paper paper--loading" style={{ '--fit': fit }} aria-hidden="true">
      <div className="paper-head">
        <Skeleton width={210} height={26} />
        <div style={{ display: 'grid', gap: 10, justifyItems: 'end' }}>
          <Skeleton width={170} height={26} />
          <Skeleton width={190} height={13} />
          <Skeleton width={120} height={13} />
        </div>
      </div>
      <Skeleton height={84} radius={8} />
      <Skeleton height={230} radius={8} />
      <Skeleton height={300} radius={8} />
    </div>
  );
}

// ---------- The page ----------

export default function ReportPrint() {
  const { t, lang } = useI18n();
  const { company, timeZone, monthStart } = useAuth();
  const today = useToday(timeZone);
  const [params, setParams] = useSearchParams();
  const dates = periodFromUrl(params, { today, startDay: monthStart, country: company.country });
  const paperLang = ['en', 'ar'].includes(params.get('lang')) ? params.get('lang') : lang;
  const [boxRef, fit] = useFit();

  const built = useBuiltReport({ from: dates.from, to: dates.to, today, lang: paperLang });
  const { ctx, problem } = built;
  const logo = useLogo(company.id, problem !== 'private');

  // A year of jobs is a lot to draw. The switch moves at once, and the rows follow when they are ready.
  const [allRows, setAllRows] = useState(false);
  const all = useDeferredValue(allRows);
  const parts = useMemo(() => ctx && partsOf(ctx, all), [ctx, all]);
  const hasMore = Boolean(ctx) && (ctx.report.chart.unit === 'day' || parts.some((part) => part.tables.some(isLong)));
  // Printing waits for the latest numbers, the logo and all rows, so nothing is missing on paper.
  const ready = Boolean(ctx) && !built.loading && logo.ready && all === allRows;

  // The name of the PDF: "Profit report 1 Dec – 31 Dec 2026, Al Noor Air Conditioning".
  const name = ctx && `${ctx.words.t('reports.title')} ${datesText(ctx.report, paperLang)}${paperLang === 'ar' ? '،' : ','} ${company.name}`;
  useEffect(() => {
    if (!name) return undefined;
    const before = document.title;
    document.title = name;
    return () => {
      document.title = before;
    };
  }, [name]);

  return (
    <div className="print-page print-page--report">
      <div className="print-bar">
        <Link className="btn btn--ghost btn--md" to={{ pathname: '/reports', search: new URLSearchParams(periodToUrl(dates)).toString() }}>
          <ArrowLeft size={18} strokeWidth={1.9} aria-hidden="true" className="btn__icon flip-rtl" />
          <span className="btn__label">{t('reports.print.back')}</span>
        </Link>
        {!problem && (
          <div className="print-bar__end">
            <Segmented
              size="sm"
              label={t('reports.print.language')}
              value={paperLang}
              onChange={(value) => setParams({ ...periodToUrl(dates), lang: value }, { replace: true })}
              options={[
                { value: 'en', label: 'English', lang: 'en' },
                { value: 'ar', label: 'العربية', lang: 'ar' },
              ]}
            />
            <PrintButton loading={!ready} />
          </div>
        )}
        {!problem && (
          <div className="print-bar__more">
            <p>{t('invoices.details.pdfTip')}</p>
            {hasMore && (
              <label className="print-bar__rows">
                <span>{t('reports.print.allRows')}</span>
                <span className="switch">
                  <input type="checkbox" role="switch" checked={allRows} onChange={(e) => setAllRows(e.target.checked)} />
                  <span className="switch__track" aria-hidden="true">
                    <span className="switch__thumb" />
                  </span>
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      <div className="paper-box" ref={boxRef}>
        <OldNumbers built={built} />
        {problem && <ReportProblem built={built} />}
        {!problem && !ctx && (
          <div role="status" aria-live="polite">
            <span className="sr-only">{t('common.loading')}</span>
            <PaperSkeleton fit={fit} />
          </div>
        )}
        {!problem && ctx && (
          <InLanguage lang={paperLang}>
            <Paper ctx={ctx} parts={parts} all={all} logo={logo} fit={fit} />
          </InLanguage>
        )}
      </div>
    </div>
  );
}
