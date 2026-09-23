import { NavLink } from 'react-router-dom';

const PRIMARY = [
  { to: '/vault', label: 'Dashboard', glyph: '◎' },
  { to: '/vault/files', label: 'Files', glyph: '▤' },
  { to: '/sharing', label: 'Sharing', glyph: '⇄' },
  { to: '/consent', label: 'Consent', glyph: '✓' },
  { to: '/risk', label: 'Risk', glyph: '◔' },
  { to: '/audit', label: 'Audit', glyph: '≡' },
  { to: '/alerts', label: 'Alerts', glyph: '!' },
  { to: '/settings', label: 'Settings', glyph: '⚙' },
];

const ADMIN = [
  { to: '/admin', label: 'Overview', glyph: '▦' },
  { to: '/admin/users', label: 'Users', glyph: '◉' },
  { to: '/admin/fl', label: 'Federated Learning', glyph: '⁂' },
  { to: '/admin/audit', label: 'Admin Audit', glyph: '⛓' },
];

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  return (
    <nav className="sidebar" aria-label="Primary">
      {PRIMARY.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          aria-label={item.label}
          title={item.label}
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          {item.glyph}
        </NavLink>
      ))}
      <div className="sidebar-spacer" />
      {isAdmin &&
        ADMIN.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            aria-label={item.label}
            title={item.label}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            {item.glyph}
          </NavLink>
        ))}
    </nav>
  );
}

export default Sidebar;
