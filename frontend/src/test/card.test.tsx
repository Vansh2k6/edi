import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Card } from '../components/Card';
import { MetricCard } from '../components/MetricCard';

describe('Card', () => {
  it('renders children inside a card surface', () => {
    render(
      <Card title="Risk assessment">
        <p>Body content</p>
      </Card>,
    );
    expect(screen.getByText('Risk assessment')).toBeInTheDocument();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });
});

describe('MetricCard', () => {
  it('renders label, value and hint', () => {
    render(<MetricCard label="Total files" value={6} hint="2 shared" />);
    expect(screen.getByText('Total files')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('2 shared')).toBeInTheDocument();
  });

  it('renders string values (e.g. formatted sizes)', () => {
    render(<MetricCard label="Storage" value="4.1 MB" />);
    expect(screen.getByText('4.1 MB')).toBeInTheDocument();
  });
});
