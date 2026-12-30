// The other parts of the report: a few numbers at the top, then the lists. The last one shows what to check.
import { useMemo, useState } from 'react';
import { ChevronRight, CircleCheck, Eye, ListTodo, TriangleAlert } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { EmptyState } from '../../components/ui/index.js';
import { SECTIONS, checkTable, factName, sectionFacts, tablesIn } from '../../lib/reportTables.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import ProfitSection from './ProfitSection.jsx';
import RecordsSheet from './RecordsSheet.jsx';
import ReportCard from './ReportTable.jsx';
import { fitAll, useReport, useValue } from './ReportBits.jsx';

function Facts({ section }) {
  const { t } = useI18n();
  const { ctx } = useReport();
  const show = useShow();
  const value = useValue();
  const facts = sectionFacts(section, ctx.report);
  if (facts.length === 0) return null;
  const text = (f) => (f.type === 'money' && f.value !== null ? show.money(f.value) : value(f.type, f.value)) ?? '—';
  return (
    <dl className="panel rep-facts" style={fitAll(facts.map(text))}>
      {facts.map((f) => (
        <div key={f.key}>
          <dt>{t(factName(f.key))}</dt>
          <dd className={`rep-facts__value num${f.type === 'money' && f.value < 0 ? ' num--neg' : ''}`}>
            <bdi>{text(f)}</bdi>
          </dd>
          {f.of && (
            <dd className="rep-facts__note">
              {t(`reports.counts.${f.of}`, { count: value('count', f.count) })}
              {f.today && ` · ${t('reports.counts.today')}`}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** What customers still owe, by how late it is. */
function Ages() {
  const { t } = useI18n();
  const { ctx } = useReport();
  const value = useValue();
  const { owed } = ctx.report.money;
  if (owed.rows.length === 0) return null;
  return (
    <dl className="rep-ages" style={fitAll(owed.ages.map((age) => value('money', age.amount)))}>
      {owed.ages.map((age) => (
        <div key={age.key} className={age.count === 0 ? 'is-none' : age.key === 'notDue' ? undefined : 'is-late'}>
          <dt>{t(`reports.ages.${age.key}`)}</dt>
          <dd className="num">
            <bdi>{value('money', age.amount)}</bdi>
          </dd>
          <dd className="rep-ages__count">{t('reports.counts.invoices', { count: value('count', age.count) })}</dd>
        </div>
      ))}
    </dl>
  );
}

const LEVELS = [
  { key: 'wrong', icon: TriangleAlert },
  { key: 'look', icon: Eye },
  { key: 'detail', icon: ListTodo },
];

function Checks() {
  const { t } = useI18n();
  const { ctx } = useReport();
  const value = useValue();
  const { checks } = ctx.report;
  const [sheet, setSheet] = useState({ open: false, key: null });

  // The records are looked up again each time: a new price takes a job out of the list.
  const lists = useMemo(() => {
    const none = { id: 'none', title: '', empty: t('reports.checks.allGood'), columns: [], rows: [], total: null };
    const make = (now) => {
      const check = now.report.checks.find((c) => c.key === sheet.key);
      return check ? checkTable(check, now) : none;
    };
    return [{ key: 'records', make }];
  }, [sheet.key, t]);

  if (checks.length === 0) {
    return (
      <section className="panel">
        <EmptyState compact icon={CircleCheck} title={t('reports.checks.allGood')} text={t('reports.checks.allGoodText')} />
      </section>
    );
  }
  return (
    <>
      {LEVELS.map(({ key: level, icon: Icon }) => {
        const own = checks.filter((c) => c.level === level);
        if (own.length === 0) return null;
        return (
          <section className={`panel rep-checks rep-checks--${level}`} key={level}>
            <h2 className="rep-checks__title">
              <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
              {t(`reports.checks.${level}`)}
            </h2>
            <div className="rep-checks__list">
              {own.map((c) => (
                <button key={c.key} type="button" className="rep-check" aria-haspopup="dialog" onClick={() => setSheet({ open: true, key: c.key })}>
                  <span className="rep-check__text">
                    <span className="rep-check__name">{t(`reports.checks.${c.key}.title`)}</span>
                    <span className="rep-check__why">{t(`reports.checks.${c.key}.text`)}</span>
                  </span>
                  <span className="rep-check__count num">{value('count', c.records.length)}</span>
                  <ChevronRight size={17} className="rep-line__chev flip-rtl" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        );
      })}
      <RecordsSheet
        open={sheet.open}
        title={sheet.key ? t(`reports.checks.${sheet.key}.title`) : ''}
        description={sheet.key ? t(`reports.checks.${sheet.key}.text`) : ''}
        lists={lists}
        onClose={() => setSheet((s) => ({ ...s, open: false }))}
      />
    </>
  );
}

/** section: the key of one of SECTIONS. onSection: goes to another one. */
export default function ReportSection({ section, onSection }) {
  const { ctx } = useReport();
  if (section === 'profit') return <ProfitSection onCheck={() => onSection('checks')} />;
  if (section === 'checks') return <Checks />;
  return (
    <>
      <Facts section={section} />
      {tablesIn(
        SECTIONS.find((s) => s.key === section),
        ctx.report,
      ).map((id) => (
        <ReportCard key={id} id={id}>
          {id === 'owed' && <Ages />}
        </ReportCard>
      ))}
    </>
  );
}
