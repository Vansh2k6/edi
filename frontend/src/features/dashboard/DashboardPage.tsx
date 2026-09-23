import MetricCard from '../../components/MetricCard';
import RiskChip from '../../components/RiskChip';
import { Card } from '../../components/Card';
import {
  MOCK_FILES,
  MOCK_RISK_SUMMARY,
  MOCK_STATS,
} from '../mocks/vault';
import { RiskBars } from './RiskBars';
import './dashboard.css';

function formatSize(bytes: number): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1_024) return `${Math.round(bytes / 1_024)} KB`;
  return `${bytes} B`;
}

function formatDate(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function DashboardPage() {
  return (
    <>
      <h1 className="page-title">Vault Dashboard</h1>
      <div className="metrics">
        <MetricCard label="Total files" value={MOCK_STATS.total_files} />
        <MetricCard label="Storage" value={formatSize(MOCK_STATS.total_size_bytes)} />
        <MetricCard
          label="Active shares"
          value={MOCK_STATS.active_shares}
          hint="Revocable any time"
        />
        <MetricCard
          label="Overall risk"
          value={MOCK_STATS.overall_risk}
          hint="Rule engine v1"
        />
      </div>

      <div className="dash-grid">
        <Card title="Risk distribution">
          <RiskBars summary={MOCK_RISK_SUMMARY} />
        </Card>

        <Card title="Recent files">
          <table className="filelist">
            <thead>
              <tr>
                <th>Name</th>
                <th>Category</th>
                <th>Size</th>
                <th>Risk</th>
                <th>Uploaded</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_FILES.slice(0, 5).map((f) => (
                <tr key={f.data_id}>
                  <td className="file-name">{f.filename}</td>
                  <td>{f.category}</td>
                  <td className="file-size tnum">{formatSize(f.size_bytes)}</td>
                  <td>
                    <RiskChip score={f.risk_score} />
                  </td>
                  <td className="file-date tnum">{formatDate(f.uploaded_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

export default DashboardPage;
