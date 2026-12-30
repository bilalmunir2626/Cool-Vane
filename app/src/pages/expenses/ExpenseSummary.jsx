// Above the list: what the month cost, the last months next to each other, and where the money went.
import { useRef, useState } from 'react';
import { CalendarClock, Equal, TrendingDown, TrendingUp } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import RunningAmount from '../../components/RunningAmount.jsx';
import ShowAll from '../../components/ShowAll.jsx';
import { Skeleton } from '../../components/ui/index.js';
import { SHORT, shortList } from '../../lib/shortList.js';
import { formatDateKey } from '../../lib/time.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import { CategoryIcon } from './ExpenseBits.jsx';

/** A few months as columns. The month on screen is in colour; tap another one to go there. */
function Trend({ totals, month, onMonth }) {
  const { t, lang } = useI18n();
  const show = useShow();
  const most = Math.max(...totals.map((m) => m.total));
  if (most === 0) return null;
  // A small month still shows as a thin line. A month without expenses shows nothing.
  const part = (total) => (total === 0 ? 0 : Math.max(0.03, total / most));
  return (
    <div className="exp-trend" role="group" aria-label={t('expenses.trend')}>
      {totals.map((m, i) => (
        <button
          key={m.month}
          type="button"
          className={`exp-trend__col${m.month === month ? ' is-on' : ''}`}
          style={{ '--part': part(m.total), '--i': i }}
          aria-pressed={m.month === month}
          aria-label={`${show.month(m.month)}: ${show.money(m.total)}`}
          onClick={() => onMonth(m.month)}
        >
          <span className="exp-trend__tip" aria-hidden="true">
            <span>{show.month(m.month)}</span>
            <bdi>{show.money(m.total)}</bdi>
          </span>
          <span className="exp-trend__plot" aria-hidden="true">
            <span className="exp-trend__bar" />
          </span>
          <span className="exp-trend__name" aria-hidden="true">
            {formatDateKey(`${m.month}-01`, lang, { month: 'short' })}
          </span>
        </button>
      ))}
    </div>
  );
}

function Compared({ compared, previous }) {
  const { t } = useI18n();
  const show = useShow();
  const { diff, running } = compared;
  const Icon = diff === 0 ? Equal : diff > 0 ? TrendingUp : TrendingDown;
  const words = diff === 0 ? 'same' : diff > 0 ? 'more' : 'less';
  return (
    <p className={`exp-total__line exp-total__line--${words}`}>
      <Icon size={17} strokeWidth={2} aria-hidden="true" />
      <span>{t(`expenses.compared.${words}${running ? 'SoFar' : ''}`, { value: show.money(Math.abs(diff)), month: show.month(previous) })}</span>
    </p>
  );
}

/**
 * totals: the months of the small chart. compared: see compareWithLast. categories: see byCategory.
 * category: the one the list is filtered by, or ''.
 */
export function ExpenseSummary({ month, previous, summary, totals, compared, categories, names, category, onMonth, onCategory }) {
  const { t } = useI18n();
  const show = useShow();
  const totalRef = useRef(null);
  // The month whose categories are all on screen, and how high the panel next to them was at that moment.
  const [opened, setOpened] = useState({ month: null, height: 0 });
  const all = opened.month === month;
  const { total, coming, nextOn, lastOn } = summary;
  const shown = all ? categories : shortList(categories, (c) => c.category === category);

  return (
    <div className={`exp-summary fade-in${all ? ' is-open' : ''}`}>
      <section className="panel exp-total" ref={totalRef} style={all ? { minHeight: opened.height } : undefined}>
        <h2 className="exp-total__label">{t('expenses.total', { month: show.month(month) })}</h2>
        <p className="exp-total__value num">
          <RunningAmount value={total} />
        </p>
        {compared && <Compared compared={compared} previous={previous} />}
        {coming > 0 && (
          <p className="exp-total__line exp-total__line--later">
            <CalendarClock size={17} strokeWidth={2} aria-hidden="true" />
            <span>{t(nextOn === lastOn ? 'expenses.comingOn' : 'expenses.comingBy', { value: show.money(coming), date: show.shortDay(lastOn) })}</span>
          </p>
        )}
        <Trend totals={totals} month={month} onMonth={onMonth} />
      </section>

      <section className="panel exp-cats">
        <h2 className="panel__title">{t('expenses.where')}</h2>
        {categories.length === 0 ? (
          <p className="exp-cats__none">{t('expenses.whereNone')}</p>
        ) : (
          <ul className="exp-cats__list">
            {shown.map((c, i) => {
              const on = c.category === category;
              const percent = Math.round(c.share * 100);
              return (
                <li key={c.category} className={`exp-fold${i >= SHORT ? ' is-opening' : ''}`}>
                  <div>
                    <button
                      type="button"
                      className={`exp-cat${on ? ' is-on' : category ? ' is-off' : ''}`}
                      style={{ '--part': c.share, '--i': i }}
                      aria-pressed={on}
                      title={t(on ? 'expenses.showAll' : 'expenses.showOnly', { name: names(c.category) })}
                      onClick={() => onCategory(on ? '' : c.category)}
                    >
                      <CategoryIcon category={c.category} size={17} />
                      <span className="exp-cat__top">
                        <span className="exp-cat__name">{names(c.category)}</span>
                        <bdi className="exp-cat__amount num">{show.money(c.amount)}</bdi>
                      </span>
                      <span className="exp-cat__meter">
                        <span className="exp-cat__track" aria-hidden="true">
                          <span className="exp-cat__bar" />
                        </span>
                        <bdi className="exp-cat__share num">{percent < 1 ? '<1%' : `${percent}%`}</bdi>
                      </span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <ShowAll
          total={categories.length}
          open={all}
          onChange={(open) => setOpened({ month: open ? month : null, height: totalRef.current.offsetHeight })}
          className="exp-cats__more"
        />
      </section>
    </div>
  );
}

export function SummarySkeleton() {
  return (
    <div className="exp-summary" aria-hidden="true">
      <div className="panel exp-total">
        <Skeleton width={170} height={13} />
        <Skeleton width={210} height={34} radius={9} style={{ marginTop: 8 }} />
        <Skeleton width={230} height={13} style={{ marginTop: 8 }} />
        <div className="exp-trend exp-trend--loading">
          {[46, 74, 58, 90, 66, 38].map((h, i) => (
            <Skeleton key={i} height={h} radius={5} />
          ))}
        </div>
      </div>
      <div className="panel exp-cats">
        <Skeleton width={150} height={15} />
        {[62, 44, 30, 18].map((w) => (
          <div className="exp-cats__loading" key={w}>
            <Skeleton width={34} height={34} radius={10} />
            <Skeleton width={`${w}%`} height={12} />
          </div>
        ))}
      </div>
    </div>
  );
}
