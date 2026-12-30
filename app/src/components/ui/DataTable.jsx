// Lists of records. A table on computers, tidy cards on phones.
import { useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { useMediaQuery, useTableFit } from '../../lib/hooks.js';
import { SkeletonTable } from './Skeleton.jsx';

/**
 * columns: [{ key, header, render?(row), align?: 'start'|'end', width?, primary?: true, hideOnPhone?: true }]
 * rows: array of objects.  rowKey: field name for a unique id (default 'id').
 * loading: show skeleton rows.  empty: what to show when there are no rows.
 * onRowClick(row): makes rows clickable (and keyboard accessible).
 * rowClassName(row): optional extra class for a row (e.g. to highlight a just-added record).
 *
 * No column is ever cut off. When the window is too narrow for all of them (tablets, small laptops,
 * half a screen) the table gets tighter, then leaves out the hideOnPhone columns one by one in their
 * order, and at last shows cards like on a phone.
 */
export default function DataTable({ columns, rows, loading = false, empty = null, ...rest }) {
  if (loading) return <SkeletonTable rows={6} columns={Math.min(columns.length, 5)} />;
  if (!rows || rows.length === 0) return empty;
  // Other columns make another table, so it is measured again from the start.
  return <Records key={columns.map((c) => c.key).join(' ')} columns={columns} rows={rows} {...rest} />;
}

function Records({ columns: allColumns, rows, rowKey = 'id', onRowClick, rowClassName, caption }) {
  const isPhone = useMediaQuery('(max-width: 720px)');
  const boxRef = useRef(null);
  const step = useTableFit(boxRef, isPhone);

  const extra = allColumns.filter((c) => c.hideOnPhone);
  const asCards = isPhone || step > extra.length + 1; // step 0: normal, 1: tighter, 2: one column less, ...
  const leftOut = asCards ? extra : extra.slice(0, Math.max(0, step - 1));
  const columns = allColumns.filter((c) => !leftOut.includes(c));

  const cell = (col, row) => (col.render ? col.render(row) : row[col.key]);
  const clickable = typeof onRowClick === 'function';
  const rowProps = (row) =>
    clickable
      ? {
          tabIndex: 0,
          onClick: () => onRowClick(row),
          onKeyDown: (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onRowClick(row);
            }
          },
        }
      : {};

  const primary = columns.find((c) => c.primary) || columns[0];
  const cards = () => (
    <ul className="card-list" aria-label={caption}>
      {rows.map((row) => (
        <li
          key={row[rowKey]}
          className={['card-list__item', clickable && 'is-clickable', rowClassName?.(row)].filter(Boolean).join(' ')}
          {...rowProps(row)}
        >
          <div className="card-list__main">
            <div className="card-list__title">{cell(primary, row)}</div>
            <dl className="card-list__meta">
              {columns
                .filter((c) => c !== primary)
                .map((col) => (
                  <div key={col.key}>
                    <dt>{col.header}</dt>
                    <dd className={col.align === 'end' ? 'num' : undefined}>{cell(col, row)}</dd>
                  </div>
                ))}
            </dl>
          </div>
          {clickable && <ChevronRight size={18} className="card-list__chev flip-rtl" aria-hidden="true" />}
        </li>
      ))}
    </ul>
  );

  const table = () => (
    <div className="table-wrap">
      <table className={['table', clickable && 'table--clickable', step > 0 && 'table--tight'].filter(Boolean).join(' ')}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col" style={col.width ? { width: col.width } : undefined} className={col.align === 'end' ? 'is-end' : undefined}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[rowKey]} className={rowClassName?.(row)} {...rowProps(row)}>
              {columns.map((col) => (
                <td key={col.key} className={col.align === 'end' ? 'is-end num' : undefined}>
                  {cell(col, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return <div ref={boxRef}>{asCards ? cards() : table()}</div>;
}
