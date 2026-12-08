import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../components/ProtectedRoute.jsx';
import { PublicOnlyRoute } from '../components/PublicOnlyRoute.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { RegisterPage } from '../features/auth/RegisterPage.jsx';
import { CompaniesListPage } from '../features/companies/CompaniesListPage.jsx';
import { CompanyDetailPage } from '../features/companies/CompanyDetailPage.jsx';
import { ContactDetailPage } from '../features/contacts/ContactDetailPage.jsx';
import { ContactsListPage } from '../features/contacts/ContactsListPage.jsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.jsx';
import { LeadDetailPage } from '../features/leads/LeadDetailPage.jsx';
import { LeadsListPage } from '../features/leads/LeadsListPage.jsx';
import { MilestonePlaceholderPage } from '../features/placeholder/MilestonePlaceholderPage.jsx';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { ROLES } from '../utils/navigation.js';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/companies" element={<CompaniesListPage />} />
          <Route path="/companies/:id" element={<CompanyDetailPage />} />
          <Route path="/contacts" element={<ContactsListPage />} />
          <Route path="/contacts/:id" element={<ContactDetailPage />} />
          <Route
            path="/campaigns"
            element={<MilestonePlaceholderPage title="Campaigns" />}
          />
          <Route
            path="/analytics"
            element={<MilestonePlaceholderPage title="Analytics" />}
          />

          <Route
            element={
              <ProtectedRoute
                allowedRoles={[ROLES.ADMIN, ROLES.SALES_MANAGER, ROLES.SALES_REP]}
              />
            }
          >
            <Route path="/leads" element={<LeadsListPage />} />
            <Route path="/leads/:id" element={<LeadDetailPage />} />
            <Route path="/tasks" element={<MilestonePlaceholderPage title="Tasks" />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]} />}>
            <Route
              path="/users"
              element={<MilestonePlaceholderPage title="User Approvals" />}
            />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
