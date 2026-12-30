// Reports: what the company earned, what it cost and what is left, for any dates.
// Everything on this page is worked out from the company's own records each time (see lib/reports.js).
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import RunningAmount from '../../components/RunningAmount.jsx';
import { PageHeader } from '../../components/Ui.jsx';
import { Skeleton, useToast } from '../../components/ui/index.js';
import { errorKey } from '../../lib/authErrors.js';
import { periodFromUrl, periodToUrl } from '../../lib/periods.js';
import { isAppleApp } from '../../lib/install.js';
import { listFile, reportFile, saveFile, shareable } from '../../lib/reportFiles.js';
import { SECTIONS, fileName } from '../../lib/reportTables.js';
import { wrongCount } from '../../lib/reports.js';
import { useToday } from '../../lib/useToday.js';
import DownloadMenu from './DownloadMenu.jsx';
import { useShow } from '../payroll/PayrollBits.jsx';
import { Change, OldNumbers, ReportContext, ReportProblem, fitAll, useValue } from './ReportBits.jsx';
import ReportDates from './ReportDates.jsx';
import ReportSection from './ReportSections.jsx';
import { useBuiltReport } from './useBuiltReport.js';

const SECTION_KEYS = SECTIONS.map((s) => s.key);

/** The four numbers that matter most. They stay in sight whatever part of the report is open. */
function Tiles({ report }) {
  const { t } = useI18n();
  const value = useValue();
  const show = useShow();
  const { totals, before } = report || {};
  const tiles = [
    { key: 'profit', label: t('dashboard.profit'), good: 1 },
    { key: 'revenue', label: t('dashboard.revenue'), good: 1 },
    { key: 'costs', label: t('reports.costs'), good: -1 },
    { key: 'jobs', label: t('reports.facts.jobs'), good: 1, type: 'count' },
  ];
  const amounts = report && ['profit', 'revenue', 'costs'].map((key) => [totals[key], before && Math.abs(totals[key] - before.totals[key])]);
  const fit = report && { ...fitAll(amounts.map(([now]) => show.money(now))), ...fitAll(amounts.map(([, diff]) => diff && show.money(diff)), '--wide-change') };
  return (
    <div className="stats rep-stats" style={fit}>
      {tiles.map(({ key, label, good, type = 'money' }) => (
        <div key={key} className={`stat${key === 'profit' ? ' rep-stats__main' : ''}`}>
          <span className="stat__label">{label}</span>
          {report ? (
            <>
              <span className={`stat__value num${totals[key] < 0 ? ' num--neg' : ''}`}>{type === 'money' ? <RunningAmount value={totals[key]} /> : value(type, totals[key])}</span>
              {before && <Change now={totals[key]} before={before.totals[key]} type={type} good={good} />}
            </>
          ) : (
            <>
              <Skeleton width="72%" height={24} radius={7} style={{ marginBlock: 2 }} />
              <Skeleton width="52%" height={12} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/** The parts of the report. On computers all of them are always in sight; on phones they are swiped sideways. */
function SectionTabs({ section, wrong, onChange }) {
  const { t } = useI18n();
  const value = useValue();
  const listRef = useRef(null);
  useEffect(() => {
    const tab = listRef.current?.querySelector('.is-active');
    const list = listRef.current;
    if (!tab || list.scrollWidth <= list.clientWidth) return;
    const box = list.getBoundingClientRect();
    const own = tab.getBoundingClientRect();
    list.scrollBy({ left: own.left + own.width / 2 - (box.left + box.width / 2), behavior: 'smooth' });
  }, [section]);
  return (
    <div className="tabs rep-tabs" role="tablist" aria-label={t('reports.sections.label')} ref={listRef}>
      {SECTION_KEYS.map((key) => (
        <button key={key} type="button" role="tab" aria-selected={key === section} className={`tabs__tab${key === section ? ' is-active' : ''}${key === 'checks' && wrong > 0 ? ' tabs__tab--alert' : ''}`} onClick={() => onChange(key)}>
          {t(`reports.sections.${key}`)}
          {key === 'checks' && wrong > 0 && <span className="tabs__count num">{value('count', wrong)}</span>}
        </button>
      ))}
    </div>
  );
}

function SectionSkeleton() {
  return (
    <div className="rep-two" aria-hidden="true">
      <div className="panel">
        <Skeleton width={90} height={15} />
        {[58, 44, 50, 40, 62, 48].map((w, i) => (
          <div className="rep-loading" key={i}>
            <Skeleton width={`${w}%`} height={13} />
            <Skeleton width={96} height={13} />
          </div>
        ))}
      </div>
      <div className="panel">
        <Skeleton width={110} height={15} />
        <div className="rep-loading rep-loading--chart">
          {[52, 86, 40, 70, 96, 58, 78, 34, 64, 90].map((h, i) => (
            <Skeleton key={i} height={`${h}%`} radius={4} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const { t, lang } = useI18n();
  const { company, timeZone, monthStart } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const today = useToday(timeZone); // left open overnight: the report moves on to the new day

  // The dates and the open part are in the address, so Back returns to them, and a link can open them.
  const [params, setParams] = useSearchParams();
  const { period, from, to } = periodFromUrl(params, { today, startDay: monthStart, country: company.country });
  const section = SECTION_KEYS.includes(params.get('section')) ? params.get('section') : SECTION_KEYS[0];
  const go = (next) => {
    const { section: part, ...dates } = { period, from, to, section, ...next };
    setParams({ ...periodToUrl(dates), ...(part !== SECTION_KEYS[0] && { section: part }) }, { replace: true });
  };

  const built = useBuiltReport({ from, to, today, lang });
  const { ctx, contextFor, latest } = built;
  const rangeKey = `${from}:${to}`;

  // ---------- Files ----------
  const share = useCallback(
    async (file) => {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        // The numbers took a while, and the phone wants a new tap before it opens the menu. (AbortError: the person closed it.)
        if (err.name !== 'AbortError') toast.info(t('install.file.ready'), file.name, { action: { label: t('install.file.save'), onClick: () => navigator.share({ files: [file] }).catch(() => {}) } });
      }
    },
    [toast, t],
  );
  const download = useCallback(
    async (kind, make) => {
      try {
        // Always from the latest numbers, also when they were still on their way.
        const now = contextFor(await latest());
        const table = make?.(now);
        const content = table ? listFile(kind, table, now, company.name) : reportFile(kind, now, company.name);
        const name = fileName(table ? table.id : 'report', now.report);
        // In the app on an iPhone's home screen a download gets stuck. There the file goes to the share menu: Files, WhatsApp, Mail...
        const file = isAppleApp() && shareable(kind, name, content);
        if (file) share(file);
        else toast.success(t('reports.download.done'), saveFile(kind, name, content));
      } catch (err) {
        toast.error(t('reports.download.failed'), t(errorKey(err)));
      }
    },
    [contextFor, latest, company.name, share, toast, t],
  );
  const downloadReport = (kind) => (kind === 'pdf' ? navigate(`/reports/print?${new URLSearchParams({ ...periodToUrl({ period, from, to }), lang })}`) : download(kind));
  const shared = useMemo(() => ({ ctx, rangeKey, download }), [ctx, rangeKey, download]);

  if (built.problem) {
    return (
      <>
        <PageHeader title={t('nav.reports')} subtitle={built.problem === 'private' ? undefined : t('reports.subtitle')} />
        <ReportProblem built={built} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={t('nav.reports')} subtitle={t('reports.subtitle')}>
        <DownloadMenu kinds={['pdf', 'excel', 'csv']} disabled={!ctx} onChoose={downloadReport} />
      </PageHeader>
      <OldNumbers built={built} />
      <ReportDates period={period} from={from} to={to} today={today} compared={ctx?.report.before} onChange={go} />
      <Tiles report={ctx?.report} />
      <SectionTabs section={section} wrong={ctx ? wrongCount(ctx.report) : 0} onChange={(key) => go({ section: key })} />

      {ctx ? (
        <ReportContext.Provider value={shared}>
          <div className="rep-section" role="tabpanel" aria-label={t(`reports.sections.${section}`)} key={section}>
            <ReportSection section={section} onSection={(key) => go({ section: key })} />
          </div>
        </ReportContext.Provider>
      ) : (
        <SectionSkeleton />
      )}
    </>
  );
}
