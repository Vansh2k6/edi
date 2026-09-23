import { Route, Routes } from 'react-router-dom';
import DashboardPage from './features/dashboard/DashboardPage';
import FilesPage from './features/vault/FilesPage';
import AppShell from './shell/AppShell';

function Placeholder({ title }: { title: string }) {
  return <h1 style={{ fontSize: 'var(--text-2xl)' }}>{title}</h1>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/vault" element={<DashboardPage />} />
        <Route path="/vault/files" element={<FilesPage />} />
        <Route path="/sharing" element={<Placeholder title="Sharing" />} />
        <Route path="/consent" element={<Placeholder title="Consent" />} />
        <Route path="/risk" element={<Placeholder title="Risk" />} />
        <Route path="/audit" element={<Placeholder title="Audit" />} />
        <Route path="/alerts" element={<Placeholder title="Alerts" />} />
        <Route path="/settings" element={<Placeholder title="Settings" />} />
        <Route path="/admin" element={<Placeholder title="Admin Overview" />} />
        <Route path="*" element={<Placeholder title="Not Found" />} />
      </Route>
    </Routes>
  );
}
