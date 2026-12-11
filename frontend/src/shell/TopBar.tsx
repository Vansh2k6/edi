import './shell.css';

/** Top bar driven by LIVE session state: real identity (email in the
 *  tooltip), real lock indicator (in-memory KEK holder), real actions. */
export function TopBar({
  userName,
  email,
  unlocked,
  onLockToggle,
  onSignOut,
  learningRound,
}: {
  userName: string;
  email: string;
  unlocked: boolean;
  onLockToggle: () => void;
  onSignOut: () => void;
  learningRound?: number | null;
}) {
  const initials = userName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);

  return (
    <header className="topbar">
      <span className="topbar-title">Privacy Vault</span>
      {learningRound != null && (
        <span className="chip chip-status" role="status">
          Learning · round {learningRound}
        </span>
      )}
      <div className="topbar-spacer" />
      <button
        type="button"
        className={`lockstate ${unlocked ? 'lockstate-unlocked' : 'lockstate-locked'}`}
        onClick={onLockToggle}
        title={
          unlocked
            ? 'Vault keys are in memory for this session'
            : 'Locked — enter your passphrase to unlock'
        }
      >
        {unlocked ? 'Unlocked' : 'Locked'}
      </button>
      <span className="avatar" title={email}>
        {initials}
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
        Sign out
      </button>
    </header>
  );
}

export default TopBar;
