import { Route, Routes } from 'react-router-dom';
import { HomePage } from '@/pages/HomePage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route
        path="*"
        element={
          <div className="mx-auto max-w-xl px-6 py-24 text-center">
            <p className="font-mono text-sm text-ink-500">404</p>
            <h1 className="mt-2 text-xl font-semibold">Page not found</h1>
            <p className="mt-2 text-sm text-ink-500">
              The page you requested does not exist.
            </p>
          </div>
        }
      />
    </Routes>
  );
}
