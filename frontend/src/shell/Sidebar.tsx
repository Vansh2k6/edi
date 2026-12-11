import { NavLink } from 'react-router-dom';

const PRIMARY = [
  { to: '/vault', label: 'Dashboard', glyph: '◎' },
  { to: '/vault/files', label: 'Files', glyph: '▤' },
  { to: '/sharing', label: 'Sharing', glyph: '⇄' },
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

const MOBILE = [
  { to: '/vault', label: 'Home', glyph: '◎' },
  { to: '/vault/files', label: 'Files', glyph: '▤' },
  { to: '/sharing', label: 'Sharing', glyph: '⇄' },
  { to: '/risk', label: 'Risk', glyph: '◔' },
  { to: '/settings', label: 'More', glyph: '⚙' },
];

/** Bottom tab bar for narrow screens (<720 px, FL_ARCHITECTURE 12.2).
 *  Rendered by the shell only inside the sidebar layout; CSS hides it on
 *  wide viewports and hides the side rail on narrow ones. */
export function MobileTabBar({ isAdmin }: { isAdmin: boolean }) {
  const items = isAdmin
    ? [...MOBILE.slice(0, 4), { to: '/admin/fl', label: 'FL Lab', glyph: '⁂' }]
    : MOBILE;
  return (
    <nav className="tabbar" aria-label="Primary">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => (isActive ? 'tabbar-item active' : 'tabbar-item')}
        >
          <span aria-hidden="true">{item.glyph}</span>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export default Sidebar;
