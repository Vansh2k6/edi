import type { RiskCategory } from '../features/mocks/types';
import { RISK_LABEL, riskBucket } from './risk';
import './chips.css';

export function RiskChip({ score }: { score: number }) {
  const bucket: RiskCategory = riskBucket(score);
  return (
    <span role="status" className={`chip chip-${bucket}`}>
      {RISK_LABEL[bucket]}
    </span>
  );
}

export default RiskChip;
