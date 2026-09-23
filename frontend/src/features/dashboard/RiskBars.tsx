import { RISK_LABEL } from '../../components/risk';
import type { RiskCategory, RiskSummary } from '../mocks/types';

const ORDER: RiskCategory[] = ['low', 'medium', 'high', 'critical'];

/** Minimal distribution bars. Thin lines, restrained labels — DESIGN.md chart rule. */
export function RiskBars({ summary }: { summary: RiskSummary }) {
  const total = ORDER.reduce((a, k) => a + summary[k], 0) || 1;
  return (
    <div className="riskbars">
      {ORDER.map((k) => (
        <div key={k} className="riskbar-row">
          <span className="riskbar-label">{RISK_LABEL[k]}</span>
          <div className="riskbar-track">
            <div
              className={`riskbar-fill riskbar-${k}`}
              style={{ transform: `scaleX(${summary[k] / total})` }}
            />
          </div>
          <span className="riskbar-count tnum">{summary[k]}</span>
        </div>
      ))}
    </div>
  );
}

export default RiskBars;
