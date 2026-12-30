// What is behind a number: the jobs, invoices, salaries or expenses, in a panel from the side.
import { useMemo } from 'react';
import { Drawer } from '../../components/ui/index.js';
import { ListTools, ReportRows } from './ReportTable.jsx';
import { useReport } from './ReportBits.jsx';

function Records({ heading, make }) {
  const { ctx } = useReport();
  const table = useMemo(() => make(ctx), [make, ctx]);
  return (
    <section className="rep-records">
      <header className="rep-records__head">
        {heading && <h3 className="rep-records__title">{heading}</h3>}
        <ListTools table={table} make={make} />
      </header>
      {table.rows.length === 0 ? <p className="rep-card__none">{table.empty}</p> : <ReportRows table={table} asList />}
    </section>
  );
}

/** lists: [{ key, heading, make }]. make(ctx) returns the table with the records. */
export default function RecordsSheet({ open, title, description, lists, onClose }) {
  return (
    <Drawer open={open} onClose={onClose} title={title} description={description}>
      <div className="rep-sheet">
        {lists.map((list) => (
          <Records key={list.key} heading={list.heading} make={list.make} />
        ))}
      </div>
    </Drawer>
  );
}
