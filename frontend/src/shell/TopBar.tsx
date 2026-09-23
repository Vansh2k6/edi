import type { Session } from '../features/mocks/session';
import './shell.css';

export function TopBar({ session }: { session: Session }) {
  const initials = session.userName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

  return (
    <header className="topbar">
      <span className="topbar-title">Privacy Vault</span>
      <div className="topbar-spacer" />
      <span
        className={`lockstate ${session.unlocked ? 'lockstate-unlocked' : 'lockstate-locked'}`}
        title={
          session.unlocked
            ? 'Vault keys are in memory for this session'
            : 'Locked — enter your passphrase to unlock'
        }
      >
        {session.unlocked ? 'Unlocked' : 'Locked'}
      </span>
      <span className="avatar" title={session.email}>
        {initials}
      </span>
    </header>
  );
}

export default TopBar;
