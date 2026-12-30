// The first part of the report: the profit line by line, and how it went over time.
import { useMemo, useState } from 'react';
import { ChartColumn, ChevronRight, Table2, TriangleAlert } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Button } from '../../components/ui/index.js';
import { COST_LINES, LINES, entriesOf, percentOf, wrongCount } from '../../lib/reports.js';
import { datesText, lineTable, makeTable } from '../../lib/reportTables.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import ProfitChart from './ProfitChart.jsx';
import RecordsSheet from './RecordsSheet.jsx';
import ReportCard, { ListTools, ReportRows } from './ReportTable.jsx';
import { Change, useReport, useValue } from './ReportBits.jsx';

/** The lists behind one line: what is still to come first, then what is in the profit. */
function listsOf(line, hasLater, t) {
  const make = (part) => (ctx) => lineTable(line, entriesOf(ctx.report.entries, line)[part], ctx, { counted: part === 'counted' });
  return [
    ...(hasLater ? [{ key: 'later', heading: t('reports.facts.coming'), make: make('later') }] : []),
    { key: 'counted', heading: hasLater ? t('reports.lines.counted') : null, make: make('counted') },
  ];
}

function ProfitTable() {
  const { t, lang } = useI18n();
  const { ctx } = useReport();
  const { report } = ctx;
  const { totals, before, salariesOutside } = report;
  const show = useShow();
  const value = useValue();
  const [sheet, setSheet] = useState({ open: false, line: 'revenue' });

  const hint = (line) => {
    const { coming, nextOn, lastOn } = totals.later[line] || {};
    if (!coming) return null;
    return t(nextOn === lastOn ? 'dashboard.moreOn' : 'dashboard.moreBy', { value: show.money(coming), date: show.shortDay(lastOn) });
  };
  const lists = useMemo(() => listsOf(sheet.line, Boolean(report.totals.later[sheet.line]?.coming), t), [sheet.line, report, t]);
  const share = percentOf(totals.profit, totals.revenue);

  return (
    <section className="panel rep-profit">
      <header className="rep-card__head">
        <div className="rep-card__titles">
          <h2 className="panel__title">{t('reports.tables.profit.title')}</h2>
          <p className="rep-card__hint">{t('reports.tapLine')}</p>
        </div>
      </header>
      <div className="rep-ledger">
        {LINES.map((line) => {
          const isCost = COST_LINES.includes(line);
          const later = hint(line);
          const percent = isCost ? percentOf(totals[line], totals.revenue) : null;
          return (
            <button key={line} type="button" className="rep-line" aria-haspopup="dialog" onClick={() => setSheet({ open: true, line })}>
              <span className="rep-line__body">
                <span className="rep-line__row">
                  <span className="rep-line__name">{t(`dashboard.${line}`)}</span>
                  <span className="rep-line__amount num">
                    {isCost && totals[line] > 0 && <span className="ledger__sign">−</span>}
                    <bdi>{show.money(totals[line])}</bdi>
                  </span>
                </span>
                <span className="rep-line__row">
                  {percent !== null && <span className="rep-line__more">{t('reports.ofRevenue', { value: value('percent', percent) })}</span>}
                  {before && <Change now={totals[line]} before={before.totals[line]} good={isCost ? -1 : 1} />}
                </span>
                {later && <span className="rep-line__later">{later}</span>}
              </span>
              <ChevronRight size={17} className="rep-line__chev flip-rtl" aria-hidden="true" />
            </button>
          );
        })}
        <div className="rep-line rep-line--total">
          <span className="rep-line__body">
            <span className="rep-line__row">
              <span className="rep-line__name">{t('dashboard.profit')}</span>
              <span className={`rep-line__amount num${totals.profit < 0 ? ' num--neg' : ''}`}>
                <bdi>{show.money(totals.profit)}</bdi>
              </span>
            </span>
            <span className="rep-line__row">
              {share !== null && <span className="rep-line__more">{t('reports.ofRevenue', { value: value('percent', share) })}</span>}
              {before && <Change now={totals.profit} before={before.totals.profit} />}
            </span>
          </span>
        </div>
      </div>

      {/* U+2060 keeps the minus of a loss and its amount on one line */}
      {totals.coming > 0 && <p className="rep-note rep-note--strong">{t('reports.after', { value: show.money(totals.after).replace('-', '-\u2060') })}</p>}
      {salariesOutside.map(({ month, amount, nextOn, lastOn }) => (
        <p className="rep-note rep-note--strong" key={month}>
          {t(nextOn === lastOn ? 'reports.outsideOn' : 'reports.outsideDays', { value: show.money(amount), month: show.month(month), date: show.shortDay(nextOn), from: show.shortDay(nextOn), to: show.shortDay(lastOn) })}
        </p>
      ))}

      <RecordsSheet open={sheet.open} title={t(`dashboard.${sheet.line}`)} description={datesText(report, lang)} lists={lists} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </section>
  );
}

const makeChart = (ctx) => makeTable('chart', ctx);

function ChartCard() {
  const { t } = useI18n();
  const { ctx, rangeKey } = useReport();
  const { report, words, currency } = ctx;
  const [asTable, setAsTable] = useState(false);
  const table = useMemo(() => makeChart(ctx), [ctx]);
  const other = t(asTable ? 'reports.chart.asChart' : 'reports.chart.asTable');
  return (
    <section className="panel rep-card rep-card--chart">
      <header className="rep-card__head">
        <div className="rep-card__titles">
          <h2 className="panel__title">{table.title}</h2>
        </div>
        <ListTools table={table} make={makeChart}>
          <Button variant="ghost" size="sm" icon={asTable ? ChartColumn : Table2} aria-label={other} title={other} onClick={() => setAsTable((v) => !v)} />
        </ListTools>
      </header>
      {asTable ? <ReportRows table={table} /> : <ProfitChart key={rangeKey} report={report} words={words} currency={currency} />}
    </section>
  );
}

/** onCheck: opens the part with the records that can make the profit wrong. */
export default function ProfitSection({ onCheck }) {
  const { t } = useI18n();
  const { ctx } = useReport();
  const value = useValue();
  const { report } = ctx;
  const { unit, columns } = report.chart;
  const wrong = wrongCount(report);
  return (
    <>
      {wrong > 0 && (
        <div className="rep-warn">
          <TriangleAlert size={18} strokeWidth={1.9} aria-hidden="true" />
          <p>{t('reports.warn.text', { count: value('count', wrong) })}</p>
          <Button variant="secondary" size="sm" onClick={onCheck}>
            {t('reports.warn.open')}
          </Button>
        </div>
      )}
      <div className="rep-two">
        <ProfitTable />
        {/* One single day has nothing to compare: then everything of that day is listed instead of a chart. */}
        {unit && columns.some((c) => c.revenue !== 0 || c.costs !== 0) ? <ChartCard /> : <ReportCard id="ledger" />}
      </div>
      <p className="pay-foot">{t('reports.note')}</p>
    </>
  );
}
