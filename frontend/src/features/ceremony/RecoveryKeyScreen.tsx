import { useState } from 'react';
import CeremonyScreen from './CeremonyScreen';

/** Demo key. Real flow generates a 256-bit key client-side (PRD §5.1). */
const DEMO_KEY =
  '3F9A K7C2 B1E8 44D0 9C6F 27B5 E8A1 5D34 90FE 6B2C 71AD C803 4E92 5F17 B36A D0E8';

export function RecoveryKeyScreen({ onDone }: { onDone: () => void }) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <CeremonyScreen
      eyebrow="Recovery Key"
      title="Write this down now"
      note="This key is shown exactly once and is never stored on the platform. If you lose your passphrase, this is the only way back into your vault."
    >
      <div className="recovery-key" data-testid="recovery-key">
        {DEMO_KEY}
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
