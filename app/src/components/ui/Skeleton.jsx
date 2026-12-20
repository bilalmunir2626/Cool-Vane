// Grey shapes that pulse while data loads, so the page never jumps when it arrives.
import { useI18n } from '../../i18n/I18nProvider.jsx';

export function Skeleton({ width = '100%', height = 14, radius = 6, className = '', style }) {
  return <span className={`skeleton ${className}`} style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

/** A few lines of text. The last line is shorter, like a real paragraph. */
export function SkeletonText({ lines = 3, gap = 10 }) {
  return (
    <span className="skeleton-stack" style={{ gap }} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 && lines > 1 ? '62%' : '100%'} />
      ))}
    </span>
  );
}

const WIDTHS = ['72%', '48%', '60%', '38%', '54%', '66%'];

/** Table placeholder with the same row height as the real table. */
export function SkeletonTable({ rows = 6, columns = 4 }) {
  return (
    <div className="table-wrap" aria-hidden="true">
      <div className="skeleton-table__head">
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} width={c === 0 ? 120 : 80} height={10} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div className="skeleton-table__row" key={r}>
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} width={WIDTHS[(r + c) % WIDTHS.length]} height={c === 0 ? 14 : 12} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Whole-page placeholder: title, toolbar and a list. Used while a page's code or data loads. */
export function PageSkeleton() {
  const { t } = useI18n();
  return (
    <div className="page-skeleton" role="status" aria-live="polite">
      <span className="sr-only">{t('common.loading')}</span>
      <div className="page-head">
        <div style={{ display: 'grid', gap: 10, flex: 1 }}>
          <Skeleton width={220} height={26} radius={8} />
          <Skeleton width="min(420px, 80%)" height={14} />
        </div>
        <Skeleton width={120} height={40} radius={9} />
      </div>
      <SkeletonTable />
    </div>
  );
}

/** First load of the app: sidebar, top bar and page, all as placeholders. */
export function ShellSkeleton() {
  const { t } = useI18n();
  return (
    <div className="shell" role="status" aria-live="polite">
      <span className="sr-only">{t('common.loading')}</span>
      <aside className="sidebar sidebar--skeleton" aria-hidden="true">
        <div className="sidebar__top">
          <Skeleton width={120} height={28} radius={8} />
        </div>
        <div className="nav">
          {Array.from({ length: 11 }, (_, i) => (
            <div className="nav__link" key={i}>
              <Skeleton width={18} height={18} radius={5} />
              <Skeleton width={`${50 + ((i * 17) % 40)}%`} height={12} />
            </div>
          ))}
        </div>
      </aside>
      <div className="shell__main">
        <header className="topbar" aria-hidden="true">
          <Skeleton width={160} height={14} />
          <div className="topbar__end">
            <Skeleton width={72} height={34} radius={999} />
            <Skeleton width={34} height={34} radius={999} />
          </div>
        </header>
        <main className="content">
          <PageSkeleton />
        </main>
      </div>
    </div>
  );
}
