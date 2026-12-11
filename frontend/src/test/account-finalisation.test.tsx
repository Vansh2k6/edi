import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import QrCode from '../components/QrCode';
import Login from '../features/auth/Login';

vi.mock('../features/auth/api', () => ({
  forgotPassword: vi.fn().mockResolvedValue({ message: 'Check email' }),
  resetPassword: vi.fn().mockResolvedValue({ reset: true }),
  login: vi.fn(), loginMfa: vi.fn(),
}));

describe('account finalisation', () => {
  it('renders a local QR image with a quiet border and no remote image', () => {
    const { container, rerender } = render(<QrCode value="otpauth://totp/PrivacyVault:test?secret=JBSWY3DPEHPK3PXP&issuer=PrivacyVault" label="Authenticator QR" />);
    expect(screen.getByRole('img', { name: 'Authenticator QR' })).toBeInTheDocument();
    const before = container.querySelector('path')?.getAttribute('d');
    expect(before?.length).toBeGreaterThan(100);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).not.toContain('secret=');
    rerender(<QrCode value="otpauth://totp/PrivacyVault:another?secret=GEZDGNBVGY3TQOJQ&issuer=PrivacyVault" label="Authenticator QR" />);
    expect(container.querySelector('path')?.getAttribute('d')).not.toBe(before);
  });

  it('recovers with an emailed OTP and a backup code, without displaying a dev OTP', async () => {
    const api = await import('../features/auth/api');
    const user = userEvent.setup();
    render(<MemoryRouter><Login /></MemoryRouter>);
    await user.type(screen.getByLabelText('Email address'), 'recovery@example.com');
    await user.click(screen.getByRole('button', { name: 'Forgot login password?' }));
    await user.click(screen.getByRole('button', { name: 'Send reset OTP' }));
    await user.type(await screen.findByLabelText('6-digit OTP'), '123456');
    await user.type(screen.getByLabelText('Backup/recovery code (if MFA enabled)'), 'saved-backup-code');
    await user.type(screen.getByLabelText('New login password (min 12 chars)'), 'new-password-for-test');
    await user.click(screen.getByRole('button', { name: 'Reset login password' }));
    expect(api.resetPassword).toHaveBeenCalledWith('recovery@example.com', '123456', 'new-password-for-test', 'saved-backup-code');
    expect(screen.queryByText(/Dev OTP/)).not.toBeInTheDocument();
  });
});
