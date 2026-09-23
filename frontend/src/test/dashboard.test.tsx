import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DashboardPage from '../features/dashboard/DashboardPage';

describe('DashboardPage', () => {
  it('renders the four metric cards', () => {
    render(<DashboardPage />);
    expect(screen.getByText('Total files')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
    expect(screen.getByText('Active shares')).toBeInTheDocument();
    expect(screen.getByText('Overall risk')).toBeInTheDocument();
  });

  it('shows recent files with risk chips', () => {
    render(<DashboardPage />);
    expect(screen.getByText('passport_scan.pdf')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByText('High').length).toBeGreaterThan(0);
  });

  it('renders the risk distribution with all four buckets', () => {
    render(<DashboardPage />);
    for (const label of ['Low', 'Medium', 'High', 'Critical']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });
});
