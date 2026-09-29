import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import OnboardingSecretsOverlay from '../features/auth/OnboardingSecretsOverlay';
import { consumeSecrets, peekSecrets, pushSecrets } from '../features/auth/oneTimeCodes';

afterEach(() => {
  consumeSecrets(); // drain between tests
});

describe('OnboardingSecretsOverlay', () => {
  it('renders nothing when no secrets are pending', () => {
    render(<OnboardingSecretsOverlay />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the recovery key and backup codes exactly once over the dashboard', () => {
    pushSecrets({ recoveryKey: 'KEY1-KEY2-KEY3', backupCodes: ['1111-2222', '3333-4444'] });
    render(<OnboardingSecretsOverlay />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('overlay-recovery-key').textContent).toBe('KEY1-KEY2-KEY3');
    expect(screen.getByText('1111-2222')).toBeInTheDocument();
    expect(screen.getByText('3333-4444')).toBeInTheDocument();
  });

  it('refuses to dismiss until the saved box is ticked', async () => {
    pushSecrets({ recoveryKey: 'K', backupCodes: ['1111-2222'] });
    const user = userEvent.setup();
    render(<OnboardingSecretsOverlay />);
    await user.click(screen.getByRole('button', { name: /save & continue/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /save & continue/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('peek is non-destructive: secrets survive mounts until confirmed dismissal', () => {
    pushSecrets({ recoveryKey: 'K', backupCodes: ['1111-2222'] });
    // Simulate StrictMode double-mount.
    const { unmount } = render(<OnboardingSecretsOverlay />);
    unmount();
    render(<OnboardingSecretsOverlay />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(peekSecrets()).not.toBeNull();
  });

  it('dismissal consumes: a second mount never re-shows the secrets', async () => {
    pushSecrets({ recoveryKey: 'K', backupCodes: ['1111-2222'] });
    const user = userEvent.setup();
    const { unmount } = render(<OnboardingSecretsOverlay />);
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /save & continue/i }));
    unmount();
    render(<OnboardingSecretsOverlay />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(peekSecrets()).toBeNull();
  });
});
