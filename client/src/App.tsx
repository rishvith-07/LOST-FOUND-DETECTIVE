import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { FoundItemsPage } from './pages/FoundItemsPage';
import { AboutPage, HowItWorksPage } from './pages/InfoPages';
import { LandingPage } from './pages/LandingPage';
import { LostItemsPage } from './pages/LostItemsPage';
import { MatchCenterPage } from './pages/MatchCenterPage';
import { NotificationsPage, ProfileSettingsPage } from './pages/NotificationsAndSettingsPages';
import { PublicFoundPage } from './pages/PublicFoundPage';
import { RecoveryCenterPage } from './pages/RecoveryCenterPage';
import { ReportFoundPage } from './pages/ReportFoundPage';
import { ReportLostPage } from './pages/ReportLostPage';
import { VerificationCenterPage } from './pages/VerificationCenterPage';

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/found-browse" element={<PublicFoundPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />

            {/* Protected User & Finder Routes */}
            <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
            <Route path="/report-lost" element={<ProtectedRoute><ReportLostPage /></ProtectedRoute>} />
            <Route path="/report-found" element={<ProtectedRoute><ReportFoundPage /></ProtectedRoute>} />
            <Route path="/lost-items" element={<ProtectedRoute><LostItemsPage /></ProtectedRoute>} />
            <Route path="/found-items" element={<ProtectedRoute><FoundItemsPage /></ProtectedRoute>} />
            <Route path="/matches" element={<ProtectedRoute><MatchCenterPage /></ProtectedRoute>} />
            <Route path="/verification" element={<ProtectedRoute><VerificationCenterPage /></ProtectedRoute>} />
            <Route path="/recovery" element={<ProtectedRoute><RecoveryCenterPage /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><ProfileSettingsPage /></ProtectedRoute>} />

            {/* Admin & Super Admin Routes */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute roles={['admin', 'super_admin']}>
                  <AdminDashboardPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
