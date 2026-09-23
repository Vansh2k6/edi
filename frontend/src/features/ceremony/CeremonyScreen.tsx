import type { ReactNode } from 'react';
import './ceremony.css';

/** Full-attention ceremony frame: nothing else on screen competes (DESIGN.md). */
export function CeremonyScreen({
  eyebrow,
  title,
  note,
  children,
}: {
  eyebrow: string;
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="ceremony" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ceremony-card">
        <div className="ceremony-eyebrow">{eyebrow}</div>
        <h1 className="ceremony-title">{title}</h1>
        {note && <p className="ceremony-note">{note}</p>}
        {children}
      </div>
    </div>
  );
}

export default CeremonyScreen;
