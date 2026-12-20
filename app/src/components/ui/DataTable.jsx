// Lists of records. A table on computers, tidy cards on phones.
import { ChevronRight } from 'lucide-react';
import { useMediaQuery } from '../../lib/hooks.js';
import { SkeletonTable } from './Skeleton.jsx';

/**
 * columns: [{ key, header, render?(row), align?: 'start'|'end', width?, primary?: true, hideOnPhone?: true }]
 * rows: array of objects.  rowKey: field name for a unique id (default 'id').
 * loading: show skeleton rows.  empty: what to show when there are no rows.
 * onRowClick(row): makes rows clickable (and keyboard accessible).
 * rowClassName(row): optional extra class for a row (e.g. to highlight a just-added record).
 */
export default function DataTable({ columns, rows, rowKey = 'id', loading = false, empty = null, onRowClick, rowClassName, caption }) {
  const isPhone = useMediaQuery('(max-width: 720px)');

  if (loading) return <SkeletonTable rows={6} columns={Math.min(columns.length, 5)} />;
  if (!rows || rows.length === 0) return empty;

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

  if (isPhone) {
    const primary = columns.find((c) => c.primary) || columns[0];
    const rest = columns.filter((c) => c !== primary && !c.hideOnPhone);
    return (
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
                {rest.map((col) => (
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
  }

  return (
    <div className="table-wrap">
      <table className={`table${clickable ? ' table--clickable' : ''}`}>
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
}
