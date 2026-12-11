import { useState } from 'react';

export function WireInspector({
  frames,
}: {
  frames: { t: string; type: string; raw: string; violation: boolean }[];
}) {
  const [filter, setFilter] = useState('');
  const [onlyViolations, setOnlyViolations] = useState(false);
  const shown = frames.filter(
    (f) =>
      (!onlyViolations || f.violation) &&
      (filter === '' || f.type.includes(filter) || f.raw.includes(filter)),
  );

  return (
    <section aria-label="Wire inspector">
      <div className="fl-actions">
        <label>
          Filter{' '}
          <input
            className="fl-touch"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="type or text…"
            aria-label="Filter frames"
          />
        </label>
        <label className="fl-check">
          <input
            type="checkbox"
            checked={onlyViolations}
            onChange={(e) => setOnlyViolations(e.target.checked)}
          />{' '}
          Violations only
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="fl-muted">No frames match.</p>
      ) : (
        <ol className="fl-wire" reversed>
          {[...shown].reverse().map((f, i) => (
            <li key={`${f.t}-${i}`} className={f.violation ? 'fl-wire-bad' : undefined}>
              <span className="mono">{f.type}</span>{' '}
              <span className="fl-muted mono">{f.raw.slice(0, 200)}</span>
              {f.violation && <span className="fl-bad"> violation</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
