import './chips.css';

const LABELS: Record<string, string> = {
  active: 'Active',
  shared: 'Shared',
  archived: 'Archived',
  pending: 'Pending',
  expired: 'Expired',
  revoked: 'Revoked',
  consumed: 'Consumed',
};

export function StatusChip({ status }: { status: string }) {
  const known = status in LABELS;
  const cls = ['active', 'archived'].includes(status)
    ? `chip-${status}`
    : 'chip-status';
  return (
    <span role="status" className={`chip ${cls}`}>
      {known ? LABELS[status] : status}
    </span>
  );
}

export default StatusChip;
