// The report of two dates, for the Reports page and for its PDF: reads everything, and works it out again when
// anything in it changes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthProvider.jsx';
import { buildReport, hasRecords } from '../../lib/reports.js';
import { useCompanyOptions } from '../../lib/useCompanyOptions.js';
import { useReportData } from '../../lib/useReportData.js';
import { reportWords } from './reportWords.js';

/**
 * lang: the language of the report, which can be another one than the app's.
 * ctx: the report and everything its tables need (see reportTables.js), null until it is here.
 * contextFor(books): the same for other books, for a file with the latest numbers.
 * problem: why there is no report: 'private', 'missing' (a database step), 'failed' (see error) or 'empty'.
 * old: the latest numbers could not be read, so the ones on screen can be old.
 */
export function useBuiltReport({ from, to, today, lang }) {
  const { company, timeZone, monthStart } = useAuth();
  const { currency, country } = company;
  const { books, error, missing, loading, allowed, reload, latest } = useReportData();
  const options = useCompanyOptions();
  const { items, ready: named, reload: reloadOptions } = options;

  // The names are read once and then kept, so one that was added on another device a moment ago is not here yet.
  useEffect(() => {
    if (allowed) reloadOptions();
  }, [allowed, reloadOptions]);

  const contextFor = useCallback(
    (latestBooks) => ({
      report: buildReport(latestBooks, { from, to }, { startDay: monthStart, today, timeZone }),
      books: latestBooks,
      words: reportWords(lang, { options: items, country }),
      currency,
      startDay: monthStart,
    }),
    [from, to, monthStart, today, timeZone, lang, items, country, currency],
  );
  const ready = Boolean(books) && named;
  const ctx = useMemo(() => (ready ? contextFor(books) : null), [ready, contextFor, books]);

  const [retrying, setRetrying] = useState(false);
  const retry = useCallback(async () => {
    setRetrying(true);
    await Promise.all([reload(), reloadOptions()]);
    setRetrying(false);
  }, [reload, reloadOptions]);

  const failure = error || options.error;
  let problem = null;
  if (!allowed) problem = 'private';
  else if (missing) problem = 'missing';
  else if (!ready && failure) problem = 'failed';
  else if (ready && !hasRecords(books)) problem = 'empty';

  return { ctx, contextFor, latest, loading, problem, error: failure, old: Boolean(ctx && error), retry, retrying };
}
