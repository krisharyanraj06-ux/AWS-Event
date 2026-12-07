import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { EventDataProvider } from './context/EventDataContext';
import { PublicLayout } from './layouts/PublicLayout';
import { ProtectedAdminRoute } from './components/ProtectedAdminRoute';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { TeamsPage } from './pages/TeamsPage';
import { WinnersPage } from './pages/WinnersPage';
import { ServicesPage } from './pages/ServicesPage';
import { SuggestionsPage } from './pages/SuggestionsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AdminLoginPage } from './admin/AdminLoginPage';
import { AdminDashboardPage } from './admin/AdminDashboardPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <EventDataProvider>
            <BrowserRouter>
              <ScrollToTop />
              <Routes>
                {/* Public Event Website */}
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/leaderboard" element={<LeaderboardPage />} />
                  <Route path="/teams" element={<TeamsPage />} />
                  <Route path="/winners" element={<WinnersPage />} />
                  <Route path="/services" element={<ServicesPage />} />
                  <Route path="/suggestions" element={<SuggestionsPage />} />
                  <Route path="/feedback" element={<FeedbackPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>

                {/* Protected Admin Routes */}
                <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route
                  path="/admin/dashboard"
                  element={
                    <ProtectedAdminRoute>
                      <AdminDashboardPage />
                    </ProtectedAdminRoute>
                  }
                />
              </Routes>
            </BrowserRouter>
          </EventDataProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
