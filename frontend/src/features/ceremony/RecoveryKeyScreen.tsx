import { useState } from 'react';
import CeremonyScreen from './CeremonyScreen';

/** Placeholder glyph run — NOT a real key. The live signup ceremony mints and
 *  displays a genuine 256-bit Recovery Key client-side (PRD §5.1); a screen
 *  without that value must never render a fabricated-looking one. */
const PLACEHOLDER_KEY =
  '···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ···· ····';

export function RecoveryKeyScreen({ onDone }: { onDone: () => void }) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <CeremonyScreen
      eyebrow="Recovery Key"
      title="Write this down now"
      note="This key is shown exactly once and is never stored on the platform. If you lose your passphrase, this is the only way back into your vault."
    >
      <div className="recovery-key" data-testid="recovery-key">
        {PLACEHOLDER_KEY}
      </div>
      <label className="ceremony-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        I have written down and securely stored my Recovery Key.
      </label>
      <button className="btn btn-primary" disabled={!confirmed} onClick={onDone}>
        Continue
      </button>
    </CeremonyScreen>
  );
}

export default RecoveryKeyScreen;
