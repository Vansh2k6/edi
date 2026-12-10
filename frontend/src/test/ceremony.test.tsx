import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import RecoveryKeyScreen from '../features/ceremony/RecoveryKeyScreen';

describe('RecoveryKeyScreen', () => {
  it('shows the grouped key and explains one-time display', () => {
    render(<RecoveryKeyScreen onDone={vi.fn()} />);
    expect(screen.getByText(/shown exactly once/i)).toBeInTheDocument();
    // Placeholder dots, never a fabricated-looking key value.
    expect(screen.getByTestId('recovery-key')).toHaveTextContent('····');
    expect(screen.getByTestId('recovery-key')).not.toHaveTextContent(/[0-9A-F]/);
  });

  it('locks Continue until the confirmation is checked', async () => {
    const onDone = vi.fn();
    render(<RecoveryKeyScreen onDone={onDone} />);
    const btn = screen.getByRole('button', { name: /continue/i });
    expect(btn).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox'));
    expect(btn).toBeEnabled();

    await userEvent.click(btn);
    expect(onDone).toHaveBeenCalledOnce();
  });
});
