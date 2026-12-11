/** Settings page (/settings — DESIGN §18).
 *
 *  Visually ranks secret-changing actions by blast radius and clearly separates
 *  Login Password from Vault Passphrase in every label.
 */
import { useEffect, useState } from 'react';
import { Card } from '../../components/Card';
import { groupBase58 } from '../../crypto/base58';
import { isUnlocked, rewrapForNewPassphrase } from '../../crypto/vault-keys';
import {
  changePassword,
  changeVaultPassphrase,
  clearAuth,
  eraseAccount,
  regenerateBackupCodes,
  updateProfile,
} from '../auth/api';
import { refreshSession, useLiveSession } from '../auth/session';
import { lockVault } from '../auth/unlock';
import '../vault/files.css';
import './settings.css';
import { Link } from 'react-router-dom';

export function SettingsPage() {
  const { me, unlocked } = useLiveSession();

  // Profile
  const [name, setName] = useState(me?.name ?? '');
  const [mobile, setMobile] = useState(me?.mobile ?? '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  useEffect(() => {
    if (me) {
      setName((cur) => cur || me.name || '');
      setMobile((cur) => cur || me.mobile || '');
    }
  }, [me]);

  // Login password
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  // MFA backup codes
  const [codePw, setCodePw] = useState('');
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);

  // Vault passphrase re-wrap
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [freshRecoveryKey, setFreshRecoveryKey] = useState<string | null>(null);
  const [passBusy, setPassBusy] = useState(false);

  // Account erasure
  const [erasePw, setErasePw] = useState('');
  const [eraseConfirm, setEraseConfirm] = useState('');

  const [err, setErr] = useState<string | null>(null);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setProfileMsg(null);
    try {
      await updateProfile({ name: name.trim(), mobile: mobile.trim() });
      refreshSession();
      setProfileMsg('Profile saved.');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not update profile');
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setPwMsg(null);
    if (newPw !== confirmPw) {
      setErr('New login passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(oldPw, newPw);
      setOldPw('');
      setNewPw('');
      setConfirmPw('');
      lockVault();
      clearAuth();
      refreshSession();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not change login password');
    } finally {
      setPwBusy(false);
    }
  }

  async function handleRegenerateCodes(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const res = await regenerateBackupCodes(codePw);
      setCodePw('');
      setNewBackupCodes(res.backup_codes);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not regenerate backup codes');
    }
  }

  async function handlePassphraseChange(e: React.FormEvent) {
    e.preventDefault();
    if (!isUnlocked()) {
      setErr('Unlock your vault first before changing the vault passphrase.');
      return;
    }
    if (newPassphrase.length < 12) {
      setErr('Vault passphrase must be at least 12 characters.');
      return;
    }
    if (newPassphrase !== confirmPassphrase) {
      setErr('Vault passphrases do not match.');
      return;
    }
    setErr(null);
    setPassBusy(true);
    try {
      const blobs = await rewrapForNewPassphrase(newPassphrase);
      await changeVaultPassphrase({
        new_wrapped_kek_b64: blobs.wrapped_kek_b64,
        new_kdf_params: blobs.kdf_params,
        new_salt_b64: blobs.salt_b64,
        new_recovery_wrapped_b64: blobs.recovery_wrapped_kek_b64,
        new_recovery_iv_b64: blobs.recovery_iv_b64,
      });
      setNewPassphrase('');
      setConfirmPassphrase('');
      setFreshRecoveryKey(blobs.recoveryKeyB58 ?? null);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Could not re-wrap vault passphrase');
    } finally {
      setPassBusy(false);
    }
  }

  async function handleEraseAccount(e: React.FormEvent) {
    e.preventDefault();
    if (eraseConfirm.trim() !== 'DELETE') return;
    setErr(null);
    try {
      await eraseAccount(erasePw);
      lockVault();
      clearAuth();
      refreshSession();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Account erasure failed');
    }
  }

  return (
    <div className="settings-page">
      <header>
        <h1 className="page-title">Settings</h1>
        <p className="page-sub">
          Manage your profile, login password, MFA backup codes, vault passphrase, and erasure.
        </p>
      </header>

      {err && (
        <div className="files-error" role="alert">
          {err}
        </div>
      )}

      <div className="settings-grid">
        <Card title="Profile">
          <form className="settings-form" onSubmit={(e) => void handleProfileSave(e)}>
            <div className="settings-row">
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Full name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} required />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Email (read-only)</span>
                <input value={me?.email ?? ''} readOnly disabled />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Mobile</span>
                <input value={mobile} onChange={(e) => setMobile(e.target.value)} />
              </label>
            </div>
            {profileMsg && (
              <p className="page-sub" role="status">
                {profileMsg}
              </p>
            )}
            <div>
              <button type="submit" className="btn btn-primary btn-sm">
                Save profile
              </button>
            </div>
          </form>
        </Card>

        <Card title="Learning and activity">
          <p className="page-sub">Choose whether this device participates in FL, or review account activity.</p>
          <div className="fl-actions">
            <Link className="btn btn-secondary btn-sm" to="/vault/learn">Manage FL consent</Link>
            <Link className="btn btn-secondary btn-sm" to="/audit">Audit trail</Link>
            <Link className="btn btn-secondary btn-sm" to="/alerts">Security alerts</Link>
          </div>
        </Card>

        <Card title="Change login password">
          <p className="page-sub">
            Updates your account authentication password only — does not affect your vault
            passphrase or encrypted files. After changing it, sign in again on all devices.
          </p>
          <form className="settings-form" onSubmit={(e) => void handlePasswordChange(e)}>
            <div className="settings-row">
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Current login password</span>
                <input
                  type="password"
                  value={oldPw}
                  autoComplete="current-password"
                  onChange={(e) => setOldPw(e.target.value)}
                  required
                />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">New login password (min 12 chars)</span>
                <input
                  type="password"
                  minLength={12}
                  value={newPw}
                  autoComplete="new-password"
                  onChange={(e) => setNewPw(e.target.value)}
                  required
                />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Confirm new login password</span>
                <input type="password" value={confirmPw} minLength={12} autoComplete="new-password"
                  onChange={(e) => setConfirmPw(e.target.value)} required />
              </label>
            </div>
            {pwMsg && (
              <p className="page-sub" role="status">
                {pwMsg}
              </p>
            )}
            <div>
              <button type="submit" className="btn btn-secondary btn-sm" disabled={pwBusy}>
                {pwBusy ? 'Updating…' : 'Update login password'}
              </button>
            </div>
          </form>
        </Card>

        <Card title="MFA & Backup Codes">
          <p className="page-sub">
            TOTP MFA status: <strong>{me?.mfa_status ?? 'active'}</strong>. Regenerating backup
            codes invalidates any previous unused codes.
          </p>
          <form className="settings-form" onSubmit={(e) => void handleRegenerateCodes(e)}>
            <div className="settings-row">
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Confirm login password</span>
                <input
                  type="password"
                  value={codePw}
                  onChange={(e) => setCodePw(e.target.value)}
                  required
                />
              </label>
            </div>
            <div>
              <button type="submit" className="btn btn-secondary btn-sm">
                Regenerate 10 backup codes
              </button>
            </div>
          </form>
          {newBackupCodes && (
            <div className="settings-ceremony-box" role="status">
              <p>
                <strong>New MFA backup codes (shown once — save now):</strong>
              </p>
              <div className="settings-codes-grid">
                {newBackupCodes.map((c) => (
                  <span key={c} className="settings-code-pill mono">
                    {c}
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card title="Change vault passphrase">
          <p className="page-sub">
            Re-wraps your in-memory vault KEK locally with Argon2id and issues a fresh Recovery Key
            (your old Recovery Key becomes void).
          </p>
          <form className="settings-form" onSubmit={(e) => void handlePassphraseChange(e)}>
            <div className="settings-row">
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">New vault passphrase (min 12 chars)</span>
                <input
                  type="password"
                  minLength={12}
                  disabled={!unlocked}
                  value={newPassphrase}
                  onChange={(e) => setNewPassphrase(e.target.value)}
                  required
                />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Confirm vault passphrase</span>
                <input
                  type="password"
                  minLength={12}
                  disabled={!unlocked}
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  required
                />
              </label>
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-secondary btn-sm"
                disabled={!unlocked || passBusy}
              >
                {passBusy ? 'Deriving & re-wrapping locally…' : 'Change vault passphrase'}
              </button>
            </div>
          </form>
          {freshRecoveryKey && (
            <div className="settings-ceremony-box" role="status">
              <p>
                <strong>New Recovery Key (shown once — old key is void):</strong>
              </p>
              <p className="mono" style={{ marginTop: 'var(--space-2)' }}>
                {groupBase58(freshRecoveryKey)}
              </p>
            </div>
          )}
        </Card>

        <Card title="Delete account (best-effort cryptographic erasure)" className="settings-danger">
          <p className="page-sub">
            Destroys your encrypted blobs, wrapped keys, shares, and account record. An anonymized
            stub remains in the audit hash chain.
          </p>
          <form className="settings-form" onSubmit={(e) => void handleEraseAccount(e)}>
            <div className="settings-row">
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Login password</span>
                <input
                  type="password"
                  value={erasePw}
                  onChange={(e) => setErasePw(e.target.value)}
                  required
                />
              </label>
              <label className="field" style={{ marginTop: 0 }}>
                <span className="field-label">Type DELETE to confirm</span>
                <input
                  value={eraseConfirm}
                  placeholder="DELETE"
                  onChange={(e) => setEraseConfirm(e.target.value)}
                  required
                />
              </label>
            </div>
            <div>
              <button
                type="submit"
                className="btn btn-danger btn-sm"
                disabled={eraseConfirm.trim() !== 'DELETE' || !erasePw}
              >
                Erase account
              </button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}

export default SettingsPage;
