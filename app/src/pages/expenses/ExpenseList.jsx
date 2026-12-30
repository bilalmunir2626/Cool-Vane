// The expenses of a month like a diary: a calendar page for each day, with what was paid that day next to it.
import { useCallback } from 'react';
import { ChevronRight } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Badge, Skeleton } from '../../components/ui/index.js';
import { prefersReducedMotion } from '../../lib/hooks.js';
import { formatDateKey } from '../../lib/time.js';
import { useShow } from '../payroll/PayrollBits.jsx';
import { CategoryIcon, DayTile, useDayWord, useExpenseCount } from './ExpenseBits.jsx';

/**
 * groups: the days with the rows on screen, see groupByDay. rows: every expense of the list, also those not on screen.
 * names: { category(e), source(e) }. freshId: just saved, it opens up and glows. leavingId: just deleted, it closes.
 */
export default function ExpenseList({ groups, rows, names, today, freshId, leavingId, onOpen }) {
  const { t, lang } = useI18n();
  const show = useShow();
  const countText = useExpenseCount();
  const wordFor = useDayWord(today);
  // The row that was just saved comes into view when it is somewhere else on the page.
  const bringIntoView = useCallback((el) => {
    if (!el) return undefined;
    const timer = setInterval(() => {
      // The page stands still until the form is completely closed.
      if (document.documentElement.classList.contains('scroll-locked')) return;
      clearInterval(timer);
      const { top, bottom } = el.getBoundingClientRect();
      if (top < 80 || bottom > window.innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }, 50);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="exp-days">
      {groups.map((group, i) => {
        const word = wordFor(group.day);
        const date = formatDateKey(group.day, lang, { weekday: 'long', day: 'numeric', month: 'long' });
        const later = group.day > today;
        const count = rows.filter((e) => e.spentOn === group.day).length;
        const single = count === 1;
        // The amount of a day is always for the whole day. When some of it is not on screen, it says for how many.
        const partly = count > group.rows.length && count < rows.length;
        // The last expense of a day takes the whole day with it.
        const closing = single && group.rows[0].id === leavingId;
        return (
          <div className={`exp-fold${closing ? ' is-leaving' : ''}`} key={group.day}>
            <section className={`exp-day${later ? ' is-later' : ''}`} style={{ '--i': Math.min(i, 8) }}>
              <DayTile day={group.day} />
              <h3 className="exp-day__head">
                <span className="exp-day__text">
                  <span className="exp-day__name">{word || date}</span>
                  {word && <span className="exp-day__date">{date}</span>}
                  {later && <Badge tone="amber">{t('expenses.later')}</Badge>}
                </span>
                {!single && (
                  <span className="exp-day__sum">
                    {partly && <span className="exp-day__count">{countText(count)}</span>}
                    <bdi className="exp-day__total num">{show.money(group.total)}</bdi>
                  </span>
                )}
              </h3>
              <ul className="exp-day__rows">
                {group.rows.map((e) => {
                  const more = [names.source(e), e.paidTo, e.note].filter(Boolean).join(' · ');
                  const fresh = e.id === freshId;
                  return (
                    <li key={e.id} className={`exp-fold exp-item${e.id === leavingId ? ' is-leaving' : fresh ? ' is-fresh' : ''}`} ref={fresh ? bringIntoView : undefined}>
                      <div>
                        <button type="button" className="exp-row" onClick={() => onOpen(e)}>
                          <CategoryIcon category={e.category} />
                          <span className="exp-row__text">
                            <span className="exp-row__top">
                              <span className="exp-row__title">{names.category(e)}</span>
                              <bdi className="exp-row__amount num">{show.money(e.amount)}</bdi>
                            </span>
                            {more && <span className="exp-row__more">{more}</span>}
                          </span>
                          <ChevronRight size={17} className="exp-row__chev flip-rtl" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        );
      })}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="exp-days" aria-hidden="true">
      {[2, 1, 2].map((rows, i) => (
        <div className="exp-day" key={i}>
          <span className="day-tile">
            <Skeleton height={70} radius={12} />
          </span>
          <div className="exp-day__head">
            <Skeleton width={150} height={14} />
          </div>
          <div className="exp-day__rows">
            {Array.from({ length: rows }, (_, r) => (
              <div className="exp-row" key={r}>
                <Skeleton width={38} height={38} radius={11} />
                <span className="exp-row__text">
                  <span className="exp-row__top">
                    <Skeleton width={r % 2 ? 90 : 120} height={13} />
                    <Skeleton width={84} height={13} />
                  </span>
                  <Skeleton width="45%" height={11} />
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
