// The lists of the report: a table when there is room, tidy rows on phones and in narrow places.
// Every list starts with five rows, like all lists in the app. "Show all" opens the rest, a hundred at a time.
import { memo, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../auth/AuthProvider.jsx';
import ShowAll from '../../components/ShowAll.jsx';
import { canOpen } from '../../components/nav.js';
import { Badge, Pagination } from '../../components/ui/index.js';
import { useMediaQuery, useTableFit } from '../../lib/hooks.js';
import { clampPage, pageCount, shownRange, visibleRows } from '../../lib/paging.js';
import { makeTable, staysWhole, totalPlace } from '../../lib/reportTables.js';
import { SHORT } from '../../lib/shortList.js';
import { TechAvatar } from '../dispatch/DispatchBits.jsx';
import { CategoryIcon } from '../expenses/ExpenseBits.jsx';
import DownloadMenu from './DownloadMenu.jsx';
import { useReport, useValue } from './ReportBits.jsx';

const PHONE = '(max-width: 720px)'; // the same width where the other lists of the app turn into cards
const NUMBERS = ['money', 'count', 'percent', 'qty'];
const isNumber = (column) => NUMBERS.includes(column.type);
/** What was left over: red when it is a loss. A cost with a minus in front is not a loss. */
const isResult = (column) => column.key === 'left' || column.key === 'profit';
const numberClass = (column, value) => `num${isResult(column) && value < 0 ? ' num--neg' : ''}`;

const PAGE = 100;
/**
 * The rows to draw: the first five, and after "Show all" the whole list, a hundred rows at a time so that it stays quick
 * with thousands of jobs. Computers get page numbers, phones a button that adds the next hundred below.
 */
function useRows(rows, topRef) {
  const { rangeKey } = useReport();
  const grow = useMediaQuery(PHONE);
  const [opened, setOpened] = useState(null); // { dates, page }. Other dates start with the short list again.
  const open = opened?.dates === rangeKey;
  const total = rows.length;
  const page = open ? clampPage(opened.page, total, PAGE) : 1;
  const { from, to } = shownRange(total, page, PAGE, { grow });

  const show = (next) => setOpened({ dates: rangeKey, page: next });
  const goTo = (next) => {
    show(next);
    // The new page starts at its first row. Only move when that one would be above the screen or under the top bar.
    requestAnimationFrame(() => {
      const top = topRef.current;
      if (top?.getBoundingClientRect().top < 80) top.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  };
  return {
    open,
    setOpen: (value) => (value ? show(1) : setOpened(null)),
    shown: open ? visibleRows(rows, page, PAGE, { grow }) : rows.slice(0, SHORT),
    first: open ? from - 1 : 0, // where the rows on screen start in the whole list
    paging: open && total > PAGE ? { total, page, pageCount: pageCount(total, PAGE), size: PAGE, grow, from, to, moreCount: Math.min(PAGE, total - to), goTo, loadMore: () => show(page + 1) } : null,
  };
}

function Text({ column, row, value }) {
  const text = value(column.type, row[column.key], row.unit);
  if (text === null) return <span className="rep-none">—</span>;
  return column.tag ? <Badge tone={row[`${column.key}Tone`]}>{text}</Badge> : <bdi>{text}</bdi>;
}

/** What all rows of a list have in common: whether names have a picture in front, and the biggest bar. */
function looksOf({ rows, bars }) {
  const picture = rows.some((r) => r.icon) ? 'icon' : rows.some((r) => r.staff !== undefined) ? 'staff' : null;
  return { picture, most: bars ? rows.reduce((most, r) => Math.max(most, r[bars] || 0), 0) : 0 };
}

/** The person or the category in front of a name. A row without one leaves the room free, so all names start at the same place. */
function Picture({ kind, row }) {
  if (kind === 'icon') return <CategoryIcon category={row.icon} size={16} />;
  if (kind === 'staff') return row.staff === undefined ? <span className="rep-lead__space" /> : <TechAvatar staff={row.staff} size={30} />;
  return null;
}

/** How big a row is next to the biggest one. */
function Bar({ value, most }) {
  if (most === 0) return null;
  return (
    <span className="rep-bar" aria-hidden="true">
      {value > 0 && <span className="rep-bar__fill" style={{ '--part': value / most }} />}
    </span>
  );
}

const Name = ({ row, children }) =>
  row.to ? (
    <Link className="rep-lead__link" to={row.to}>
      {children}
    </Link>
  ) : (
    children
  );

const TableRow = memo(function TableRow({ table, row, looks, isNew, value, onOpen }) {
  return (
    <tr
      className={[row.to && 'is-link', row.muted && 'is-muted', isNew && 'is-new'].filter(Boolean).join(' ') || undefined}
      onClick={row.to ? (e) => !e.target.closest('a') && !e.metaKey && !e.ctrlKey && onOpen(row.to) : undefined}
    >
      {table.columns.map((column) =>
        column.lead ? (
          <td key={column.key} className={staysWhole(column) ? 'num' : undefined}>
            <span className="rep-lead">
              <Picture kind={looks.picture} row={row} />
              <span className="rep-lead__text">
                <Name row={row}>
                  <Text column={column} row={row} value={value} />
                </Name>
                <Bar value={row[table.bars]} most={looks.most} />
              </span>
            </span>
          </td>
        ) : (
          <td key={column.key} className={isNumber(column) ? `is-end ${numberClass(column, row[column.key])}${column.main ? ' is-main' : ''}` : staysWhole(column) ? 'num' : undefined}>
            <Text column={column} row={row} value={value} />
          </td>
        ),
      )}
    </tr>
  );
});

const ListRow = memo(function ListRow({ table, row, looks, isNew, value }) {
  const { columns } = table;
  const has = (column) => row[column.key] !== null && row[column.key] !== undefined && row[column.key] !== '';
  const lead = columns.find((c) => c.lead) || columns[0];
  const main = columns.find((c) => c.main);
  const tags = columns.filter((c) => c.tag && has(c));
  const plain = columns.filter((c) => c.plain && has(c));
  const pairs = columns.filter((c) => c !== lead && c !== main && !c.plain && !c.tag && has(c) && !(c.quiet && row[c.key] === 0));
  return (
    <li className={['rep-row', row.to && 'is-link', row.muted && 'is-muted', isNew && 'is-new'].filter(Boolean).join(' ')}>
      <Picture kind={looks.picture} row={row} />
      <div className="rep-row__body">
        <div className="rep-row__top">
          <span className="rep-row__name">
            <Name row={row}>
              <Text column={lead} row={row} value={value} />
            </Name>
          </span>
          {main && (
            <span className={`rep-row__main ${numberClass(main, row[main.key])}`}>
              <Text column={main} row={row} value={value} />
            </span>
          )}
        </div>
        <Bar value={row[table.bars]} most={looks.most} />
        {tags.length + plain.length > 0 && (
          <p className="rep-row__plain">
            {[...tags, ...plain].map((c) => (
              <span key={c.key}>
                <Text column={c} row={row} value={value} />
              </span>
            ))}
          </p>
        )}
        {pairs.length > 0 && (
          <dl className="rep-row__pairs">
            {pairs.map((c) => (
              <div key={c.key}>
                <dt>{c.label}</dt>
                <dd className={numberClass(c, row[c.key])}>
                  <Text column={c} row={row} value={value} />
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {row.to && <ChevronRight size={17} className="rep-row__chev flip-rtl" aria-hidden="true" />}
    </li>
  );
});

/** The rows of one list. asList: never as a table (in a narrow panel). */
export function ReportRows({ table, asList = false }) {
  const { t } = useI18n();
  const { access } = useAuth();
  const navigate = useNavigate();
  const value = useValue();
  const boxRef = useRef(null);
  const isList = useMediaQuery(PHONE) || asList;
  const step = useTableFit(boxRef, isList); // 0: the normal table, 1: tighter, more: no room for a table

  const { columns, total } = table;
  // A name is a link only when this person can open the page it goes to.
  const rows = useMemo(() => table.rows.map((r) => (r.to && !canOpen(access, r.to) ? { ...r, to: null } : r)), [table, access]);
  const { open, setOpen, shown, first, paging } = useRows(rows, boxRef);
  const looks = useMemo(() => looksOf(table), [table]);

  const pages = paging && <Pagination paging={paging} label={`${t('paging.label')}: ${table.title}`} />;
  const more = <ShowAll total={rows.length} open={open} onChange={setOpen} />;
  // With one row, the total would only say the same again.
  const sum = rows.length > 1 ? total : null;
  const place = totalPlace(table);
  const main = columns.find((c) => c.main);

  if (isList || step > 1) {
    const lead = columns.find((c) => c.lead) || columns[0];
    return (
      <div className="rep-list list-top" ref={boxRef}>
        <div className="rep-list__head" aria-hidden="true">
          <span>{lead.label}</span>
          {main && <span>{main.label}</span>}
        </div>
        <ul className="rep-list__rows" aria-label={table.title}>
          {shown.map((row, i) => (
            <ListRow key={row.id} table={table} row={row} looks={looks} isNew={first + i >= SHORT} value={value} />
          ))}
        </ul>
        {pages}
        {more}
        {sum && main && (
          <p className="rep-list__total">
            <span>{t('reports.total')}</span>
            <span className={numberClass(main, sum[main.key])}>
              <Text column={main} row={sum} value={value} />
            </span>
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="rep-table list-top" ref={boxRef}>
      <table className={`table${step > 0 ? ' table--tight' : ''}`}>
        <caption className="sr-only">{table.title}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={isNumber(c) ? 'is-end' : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, i) => (
            <TableRow key={row.id} table={table} row={row} looks={looks} isNew={first + i >= SHORT} value={value} onOpen={navigate} />
          ))}
        </tbody>
        <tfoot>
          {rows.length > SHORT && (
            <tr className="rep-table__more">
              <td colSpan={columns.length}>
                {pages}
                {more}
              </td>
            </tr>
          )}
          {sum && (
            <tr className="rep-table__total">
              {columns.map((c) => (
                <td key={c.key} className={isNumber(c) ? `is-end ${numberClass(c, sum[c.key])}` : undefined}>
                  {c.key === place ? t('reports.total') : isNumber(c) && sum[c.key] !== undefined ? <Text column={c} row={sum} value={value} /> : null}
                </td>
              ))}
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  );
}

/** "Amounts in KWD", once above a list, and the button to save only this list. children: other buttons. */
export function ListTools({ table, make, children }) {
  const { t } = useI18n();
  const { ctx, download } = useReport();
  if (table.rows.length === 0) return null;
  return (
    <div className="rep-tools">
      {table.columns.some((c) => c.type === 'money') && <span className="rep-tools__unit">{t('reports.currency', { currency: ctx.currency })}</span>}
      {children}
      <DownloadMenu kinds={['excel', 'csv']} list={table.title} onChoose={(kind) => download(kind, make)} />
    </div>
  );
}

/** One list of the report in a card of its own. children: goes between the title and the rows. */
export default function ReportCard({ id, children }) {
  const { ctx } = useReport();
  const titleId = useId();
  const table = useMemo(() => makeTable(id, ctx), [id, ctx]);
  return (
    <section className="panel rep-card" aria-labelledby={titleId}>
      <header className="rep-card__head">
        <div className="rep-card__titles">
          <h2 className="panel__title" id={titleId}>
            {table.title}
          </h2>
          {table.hint && <p className="rep-card__hint">{table.hint}</p>}
        </div>
        <ListTools table={table} make={(now) => makeTable(id, now)} />
      </header>
      {children}
      {table.rows.length === 0 ? <p className="rep-card__none">{table.empty}</p> : <ReportRows table={table} />}
    </section>
  );
}
