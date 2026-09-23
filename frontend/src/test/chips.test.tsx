import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import RiskChip from '../components/RiskChip';
import StatusChip from '../components/StatusChip';

describe('RiskChip', () => {
  it('renders the human label for a score', () => {
    render(<RiskChip score={65} />);
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('maps scores to the four buckets at the boundaries', () => {
    const renderAt = (n: number) => {
      const { unmount } = render(<RiskChip score={n} />);
      const label = screen.getByRole('status').textContent;
      unmount();
      return label;
    };
    expect(renderAt(0)).toBe('Low');
    expect(renderAt(29)).toBe('Low');
    expect(renderAt(30)).toBe('Medium');
    expect(renderAt(60)).toBe('High');
    expect(renderAt(80)).toBe('Critical');
    expect(renderAt(100)).toBe('Critical');
  });

  it('colors by bucket, not by decoration', () => {
    render(<RiskChip score={90} />);
    expect(screen.getByRole('status').className).toContain('critical');
  });
});

describe('StatusChip', () => {
  it('renders known statuses', () => {
    render(<StatusChip status="shared" />);
    expect(screen.getByText('Shared')).toBeInTheDocument();
  });
});
