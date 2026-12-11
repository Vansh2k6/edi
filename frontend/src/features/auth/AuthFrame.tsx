import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

// Auth pages render fully bare (no shell), so the shared button styles must
// be imported here — nothing else on these routes brings them in.
import '../../components/button.css';
import './auth.css';

/** Light full-screen frame for the auth ceremonies — BACK top-left,
 *  Log in / Sign up top-right, centered card (reference design).
 */
export function AuthFrame({
  title,
  subtitle,
  backTo,
  onBack,
  link,
  progress,
  progressLabel,
  wide,
  children,
}: {
  title: string;
  subtitle?: string;
  backTo?: string;
  onBack?: () => void;
  link?: { to: string; label: string };
  /** 0..1 — shown as a thin progress bar under the subtitle. */
  progress?: number;
  progressLabel?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="auth">
      <div className="auth-top">
        {onBack ? (
          <button type="button" onClick={onBack} className="auth-corner auth-linklike">
            <ChevronLeft /> Back
          </button>
        ) : backTo ? (
          <Link to={backTo} className="auth-corner">
            <ChevronLeft /> Back
          </Link>
        ) : (
          <span />
        )}
        {link && (
          <Link to={link.to} className="auth-corner">
            {link.label}
          </Link>
        )}
      </div>

      <div className={`auth-card${wide ? ' is-wide' : ''}`}>
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        {progress !== undefined && (
          <>
            <div className="auth-progress" aria-hidden>
              <div className="auth-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            {progressLabel && <span className="auth-progress-label">{progressLabel}</span>}
          </>
        )}
        {children}
      </div>
    </div>
  );
}

function ChevronLeft() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export default AuthFrame;
