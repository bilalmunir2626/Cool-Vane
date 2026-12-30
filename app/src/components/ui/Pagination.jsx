// The bar under a long list: "Showing 11–20 of 248", page numbers and rows per page.
// On phones: a "Show 10 more" button instead, which feels natural with a thumb.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { PAGE_SIZES, pageButtons } from '../../lib/paging.js';
import Button from './Button.jsx';

/** paging: what usePaged() returns. Hidden while the list fits in the smallest page (10 rows). Without setSize, every page has the same size. */
export default function Pagination({ paging, label }) {
  const { t } = useI18n();
  const { total, page, pageCount, size, grow, from, to, moreCount, goTo, setSize, loadMore } = paging;
  if (total <= PAGE_SIZES[0]) return null;

  // Keep "11–20" in reading order inside Arabic text.
  const showing = t('paging.showing', { range: `⁦${from}–${to}⁩`, total });

  if (grow) {
    return (
      <div className="pager pager--phone">
        <p className="pager__range" aria-live="polite">
          {showing}
        </p>
        {moreCount > 0 && (
          <Button variant="secondary" block onClick={loadMore}>
            {t('paging.loadMore', { count: moreCount })}
          </Button>
        )}
      </div>
    );
  }

  return (
    <nav className="pager" aria-label={label || t('paging.label')}>
      <p className="pager__range" aria-live="polite">
        {showing}
      </p>
      {pageCount > 1 && (
        <div className="pager__pages">
          <button type="button" className="pager__btn pager__arrow" onClick={() => goTo(page - 1)} disabled={page === 1} aria-label={t('paging.previous')}>
            <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" className="flip-rtl" />
          </button>
          {pageButtons(page, pageCount).map((p, i) =>
            p === 'gap' ? (
              <span key={`gap${i}`} className="pager__gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                className={`pager__btn${p === page ? ' is-active' : ''}`}
                onClick={() => p !== page && goTo(p)}
                aria-current={p === page ? 'page' : undefined}
                aria-label={t('paging.page', { page: p })}
              >
                {p}
              </button>
            ),
          )}
          <button type="button" className="pager__btn pager__arrow" onClick={() => goTo(page + 1)} disabled={page === pageCount} aria-label={t('paging.next')}>
            <ChevronRight size={18} strokeWidth={2} aria-hidden="true" className="flip-rtl" />
          </button>
        </div>
      )}
      {setSize && (
        <label className="pager__size">
          <span>{t('paging.rowsPerPage')}</span>
          <select className="input pager__select" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
    </nav>
  );
}
