import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from '@/components/RequireAuth';
import { AppLayout } from '@/components/layout/AppLayout';
import { DashboardPage } from '@/pages/DashboardPage';
import { ForbiddenPage } from '@/pages/ForbiddenPage';
import { LoginPage } from '@/pages/LoginPage';
import { ConverterPage } from '@/pages/ConverterPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PlantsPage } from '@/pages/PlantsPage';
import { ReadingsPage } from '@/pages/ReadingsPage';

/**
 * Route table.
 *
 * The authenticated branch is wrapped once, so a new page cannot accidentally be
 * public: any route added inside the `AppLayout` parent inherits the guard.
 */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="plants" element={<PlantsPage />} />
        <Route path="readings" element={<ReadingsPage />} />
        <Route path="converter" element={<ConverterPage />} />
        <Route path="forbidden" element={<ForbiddenPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
