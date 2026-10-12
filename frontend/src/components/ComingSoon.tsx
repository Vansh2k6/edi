import { Card } from './Card';
import { Skeleton, SkeletonText } from './Skeleton';
import './coming-soon.css';

/** Roadmap note for a section that has no implementation yet. Neutral and
 *  informative — describes what WILL live here, no dummy data, no fake UI.
 *  The preview uses STATIC shape blocks (no shimmer): a shimmering skeleton
 *  means "data is loading" — here nothing ever loads, so animating would
 *  read as stuck. Shimmer is reserved for real fetch states (dashboard,
 *  files list, session resolve). */
export function ComingSoon({
  title,
  phase,
  children,
  skeleton,
}: {
  title: string;
  /** Roadmap anchor, e.g. "Phase 4" or "Phase 5 — T5.4". */
  phase: string;
  /** One short sentence: what this page will do when it ships. */
  children: React.ReactNode;
  /** Which layout shape to preview under the note. */
  skeleton: 'table' | 'metrics' | 'text' | 'list';
}) {
  return (
    <div className="coming-soon" aria-busy="false">
      <h1 className="page-title">{title}</h1>

      <div className="card coming-soon-card">
        <span className="chip chip-status">Planned — {phase}</span>
        <p className="coming-soon-note">{children}</p>
      </div>

      {/* Static shape preview — same geometry as the loading skeletons but
          frozen (`.is-static` kills the shimmer in coming-soon.css). */}
      <div className="coming-soon-preview is-static" aria-hidden="true">
        {skeleton === 'metrics' && (
          <div className="metrics">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="card metric-card">
                <Skeleton className="skeleton-metric-value" />
                <Skeleton className="skeleton-metric-label" />
              </div>
            ))}
          </div>
        )}
        {skeleton === 'table' && (
          <Card>
            <Skeleton className="skeleton-line" style={{ width: '30%' }} />
            <div className="coming-soon-preview-rows">
              {Array.from({ length: 5 }, (_, r) => (
                <div key={r} className="skeleton-table-row">
                  <Skeleton className="skeleton-table-cell" style={{ width: '40%' }} />
                  <Skeleton className="skeleton-table-cell" style={{ width: '20%' }} />
                  <Skeleton className="skeleton-table-cell" style={{ width: '16%' }} />
                  <Skeleton className="skeleton-table-cell" style={{ width: '24%' }} />
                </div>
              ))}
            </div>
          </Card>
        )}
        {skeleton === 'list' && (
          <Card>
            <div className="coming-soon-preview-rows">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="coming-soon-list-row">
                  <Skeleton className="skeleton-line" style={{ width: '28%' }} />
                  <SkeletonText lines={1} />
                </div>
              ))}
            </div>
          </Card>
        )}
        {skeleton === 'text' && (
          <Card>
            <SkeletonText lines={4} />
          </Card>
        )}
      </div>
    </div>
  );
}

export default ComingSoon;
