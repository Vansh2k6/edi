import './skeleton.css';

/** Base shimmer block — every skeleton is composed from these. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={`skeleton ${className ?? ''}`} style={style} aria-hidden="true" />;
}

/** Shimmer block matching a metric card (big value + label). */
export function SkeletonMetric() {
  return (
    <div className="card metric-card" aria-hidden="true">
      <Skeleton className="skeleton-metric-value" />
      <Skeleton className="skeleton-metric-label" />
    </div>
  );
}

/** Shimmer block matching the dashboard metric grid. */
export function SkeletonMetrics() {
  return (
    <div className="metrics">
      {[0, 1, 2, 3].map((i) => (
        <SkeletonMetric key={i} />
      ))}
    </div>
  );
}

/** Shimmer rows matching the dashboard recent-files mini-table shape. */
export function SkeletonTable({ rows = 4, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="skeleton-table" aria-hidden="true">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="skeleton-table-row">
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton
              key={c}
              className="skeleton-table-cell"
              style={{ width: `${[38, 20, 16, 26][c % 4]}%` }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Shimmer lines matching a paragraph of text. */
export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton-text" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className="skeleton-line" style={{ width: `${100 - (i % 3) * 12}%` }} />
      ))}
    </div>
  );
}

/** Full-page loading state composed from the primitives above. */
export function SkeletonPage({ withMetrics = false }: { withMetrics?: boolean }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <Skeleton className="skeleton-page-title" />
      {withMetrics && <SkeletonMetrics />}
      <Skeleton className="skeleton-panel" style={{ height: 220 }} />
    </div>
  );
}
