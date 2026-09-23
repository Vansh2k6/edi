import { Outlet } from 'react-router-dom';
import { AmbientBackground } from '../components/AmbientBackground';
import { MOCK_SESSION } from '../features/mocks/session';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import './shell.css';

export default function AppShell() {
  return (
    <>
      <AmbientBackground intensity={0.6} />
      <div className="shell">
        <Sidebar isAdmin={MOCK_SESSION.role === 'admin'} />
        <div className="main">
          <TopBar session={MOCK_SESSION} />
          <main className="content">
            <Outlet />
          </main>
        </div>
      </div>
    </>
  );
}
