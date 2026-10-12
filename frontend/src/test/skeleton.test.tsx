import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import ComingSoon from '../components/ComingSoon';
import { Skeleton, SkeletonMetrics, SkeletonTable, SkeletonText } from '../components/Skeleton';

describe('Skeleton primitives', () => {
  it('renders shimmer blocks hidden from assistive tech', () => {
    const { container } = render(<Skeleton className="skeleton-line" />);
    const el = container.querySelector('.skeleton');
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute('aria-hidden', 'true');
  });

  it('SkeletonMetrics composes the metric-grid shape (4 cards)', () => {
    const { container } = render(<SkeletonMetrics />);
    expect(container.querySelectorAll('.metric-card')).toHaveLength(4);
  });

  it('SkeletonTable renders the requested row/column grid', () => {
    const { container } = render(<SkeletonTable rows={3} cols={5} />);
    expect(container.querySelectorAll('.skeleton-table-row')).toHaveLength(3);
    expect(container.querySelectorAll('.skeleton-table-cell')).toHaveLength(15);
  });

  it('SkeletonText renders lines with varying widths', () => {
    const { container } = render(<SkeletonText lines={3} />);
    const lines = container.querySelectorAll('.skeleton-line');
    expect(lines).toHaveLength(3);
    const widths = [...lines].map((l) => (l as HTMLElement).style.width);
    expect(new Set(widths).size).toBeGreaterThan(1); // not uniform — reads as text
  });
});

describe('ComingSoon placeholder pages', () => {
  it('shows title, planned phase chip, and the explainer note', () => {
    render(
      <ComingSoon title="Audit Trail" phase="Phase 5" skeleton="table">
        A tamper-evident record of every access to your vault.
      </ComingSoon>,
    );
    expect(screen.getByRole('heading', { name: 'Audit Trail' })).toBeInTheDocument();
    expect(screen.getByText('Planned — Phase 5')).toBeInTheDocument();
    expect(
      screen.getByText('A tamper-evident record of every access to your vault.'),
    ).toBeInTheDocument();
  });

  it('previews the layout shape with STATIC blocks — shimmer is for loading only', () => {
    const { container } = render(
      <ComingSoon title="Privacy Risk" phase="Phase 6" skeleton="metrics">
        Live risk scoring.
      </ComingSoon>,
    );
    // Metric-shaped preview cards, no fabricated numbers anywhere.
    expect(container.querySelectorAll('.metric-card')).toHaveLength(4);
    expect(container.textContent).not.toMatch(/\d{2,}%|\d+ files/);
    // Shape blocks present but FROZEN: nothing here ever loads, so the
    // placeholder must not shimmer (that would read as a stuck fetch).
    expect(container.querySelector('.skeleton')).not.toBeNull();
    expect(container.querySelector('.coming-soon-preview.is-static')).not.toBeNull();
  });

  it('renders inside the shell for unimplemented routes', () => {
    render(
      <MemoryRouter initialEntries={['/sharing']}>
        <Routes>
          <Route
            path="/sharing"
            element={
              <ComingSoon title="Sharing" phase="Phase 4" skeleton="table">
                Create expiring, revocable share links.
              </ComingSoon>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Sharing' })).toBeInTheDocument();
    expect(screen.getByText('Planned — Phase 4')).toBeInTheDocument();
  });
});
