/** Admin Users page (/admin/users — DESIGN §20, metadata-only). */
import { useCallback, useEffect, useState } from 'react';
import { StatusChip } from '../../components/StatusChip';
import { getAdminUsers, updateAdminUser, type AdminUserRow } from './api';
import '../vault/files.css';

export function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await getAdminUsers(search.trim() || undefined);
      setUsers(res.users);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load users');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleSuspend(u: AdminUserRow) {
    setErr(null);
    try {
      const next = u.identity_status === 'suspended' ? 'verified' : 'suspended';
      await updateAdminUser(u.user_id, { identity_status: next });
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update user');
    }
  }

  return (
    <div className="files-page">
      <header className="files-head">
        <div>
          <h1 className="page-title">Admin Users</h1>
          <p className="page-sub">
            Metadata-only directory. Admins can verify or suspend accounts, never inspect vault
            contents.
          </p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name or email…"
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            padding: '6px 12px',
            background: 'var(--color-surface)',
          }}
        />
      </header>

      {err && (
        <div className="files-error" role="alert">
          {err}
        </div>
      )}

      {loading ? (
        <div className="files-empty">Loading users…</div>
      ) : users.length === 0 ? (
        <div className="files-empty">
          <p className="files-empty-title">No users found</p>
        </div>
      ) : (
        <div className="card files-card">
          <table className="files-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>MFA</th>
                <th>Files</th>
                <th aria-label="actions" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.user_id}>
                  <td className="files-name">{u.name ?? '—'}</td>
                  <td>{u.email}</td>
                  <td>{u.role}</td>
                  <td>
                    <StatusChip status={u.identity_status} />
                  </td>
                  <td>{u.mfa_status}</td>
                  <td className="tnum">{u.file_count}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void toggleSuspend(u)}
                    >
                      {u.identity_status === 'suspended' ? 'Activate' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminUsersPage;
