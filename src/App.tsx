import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SquareMorphLoader } from './components/SquareMorphLoader';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/admin/ToastProvider';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminProtectedRoute } from './components/AdminProtectedRoute';
import { PublicOverviewPage } from './pages/PublicOverviewPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { lazyWithRetry } from './lib/lazyWithRetry';

const LoginPage = lazyWithRetry(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const CompleteRegistrationPage = lazyWithRetry(() =>
  import('./pages/CompleteRegistrationPage').then((m) => ({ default: m.CompleteRegistrationPage }))
);
const DashboardLayout = lazyWithRetry(() =>
  import('./components/dashboard/DashboardLayout').then((m) => ({ default: m.DashboardLayout }))
);
const AdminLayout = lazyWithRetry(() =>
  import('./components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);

// User Dashboard Pages (Lazy loaded with auto-retry on stale chunks)
const OverviewPage = lazyWithRetry(() =>
  import('./pages/dashboard/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const AllServicesPage = lazyWithRetry(() =>
  import('./pages/dashboard/AllServicesPage').then((m) => ({ default: m.AllServicesPage }))
);
const NewOrderPage = lazyWithRetry(() =>
  import('./pages/dashboard/NewOrderPage').then((m) => ({ default: m.NewOrderPage }))
);
const AppsOtpPage = lazyWithRetry(() =>
  import('./pages/dashboard/AppsOtpPage').then((m) => ({ default: m.AppsOtpPage }))
);
const MyOrdersPage = lazyWithRetry(() =>
  import('./pages/dashboard/MyOrdersPage').then((m) => ({ default: m.MyOrdersPage }))
);
const WalletPage = lazyWithRetry(() =>
  import('./pages/dashboard/WalletPage').then((m) => ({ default: m.WalletPage }))
);
const TransactionHistoryPage = lazyWithRetry(() =>
  import('./pages/dashboard/TransactionHistoryPage').then((m) => ({ default: m.TransactionHistoryPage }))
);
const SupportTicketsPage = lazyWithRetry(() =>
  import('./pages/dashboard/SupportTicketsPage').then((m) => ({ default: m.SupportTicketsPage }))
);
const NotificationsPage = lazyWithRetry(() =>
  import('./pages/dashboard/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazyWithRetry(() =>
  import('./pages/dashboard/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazyWithRetry(() =>
  import('./pages/dashboard/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const ApiAccessPage = lazyWithRetry(() =>
  import('./pages/dashboard/ApiAccessPage').then((m) => ({ default: m.ApiAccessPage }))
);

// Admin Panel Pages (Lazy loaded with auto-retry)
const AdminOverviewPage = lazyWithRetry(() =>
  import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const UserManagementPage = lazyWithRetry(() =>
  import('./pages/admin/UserManagementPage').then((m) => ({ default: m.UserManagementPage }))
);
const ManualServicesPage = lazyWithRetry(() =>
  import('./pages/admin/ManualServicesPage').then((m) => ({ default: m.ManualServicesPage }))
);
const ApiProvidersPage = lazyWithRetry(() =>
  import('./pages/admin/ApiProvidersPage').then((m) => ({ default: m.ApiProvidersPage }))
);
const ImportServicesPage = lazyWithRetry(() =>
  import('./pages/admin/ImportServicesPage').then((m) => ({ default: m.ImportServicesPage }))
);
const AdminAppsOtpPage = lazyWithRetry(() =>
  import('./pages/admin/AdminAppsOtpPage').then((m) => ({ default: m.AdminAppsOtpPage }))
);
const OrderManagementPage = lazyWithRetry(() =>
  import('./pages/admin/OrderManagementPage').then((m) => ({ default: m.OrderManagementPage }))
);
const WalletManagementPage = lazyWithRetry(() =>
  import('./pages/admin/WalletManagementPage').then((m) => ({ default: m.WalletManagementPage }))
);
const PaymentManagementPage = lazyWithRetry(() =>
  import('./pages/admin/PaymentManagementPage').then((m) => ({ default: m.PaymentManagementPage }))
);
const PricingProfitPage = lazyWithRetry(() =>
  import('./pages/admin/PricingProfitPage').then((m) => ({ default: m.PricingProfitPage }))
);
const SupportTicketManagementPage = lazyWithRetry(() =>
  import('./pages/admin/SupportTicketManagementPage').then((m) => ({ default: m.SupportTicketManagementPage }))
);
const AdminNotificationsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminNotificationsPage').then((m) => ({ default: m.AdminNotificationsPage }))
);
const AdminAnnouncementsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminAnnouncementsPage').then((m) => ({ default: m.AdminAnnouncementsPage }))
);
const ReportsAnalyticsPage = lazyWithRetry(() =>
  import('./pages/admin/ReportsAnalyticsPage').then((m) => ({ default: m.ReportsAnalyticsPage }))
);
const BlogComingSoonPage = lazyWithRetry(() =>
  import('./pages/admin/BlogComingSoonPage').then((m) => ({ default: m.BlogComingSoonPage }))
);
const AdminSettingsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminActivityLogsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminActivityLogsPage').then((m) => ({ default: m.AdminActivityLogsPage }))
);
const TutorialManagementPage = lazyWithRetry(() =>
  import('./pages/admin/TutorialManagementPage').then((m) => ({ default: m.TutorialManagementPage }))
);
const AdminApiClientsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminApiClientsPage').then((m) => ({ default: m.AdminApiClientsPage }))
);
const AdminApiOrdersPage = lazyWithRetry(() =>
  import('./pages/admin/AdminApiOrdersPage').then((m) => ({ default: m.AdminApiOrdersPage }))
);
const AdminApiServicesPage = lazyWithRetry(() =>
  import('./pages/admin/AdminApiServicesPage').then((m) => ({ default: m.AdminApiServicesPage }))
);
const AdminApiAnalyticsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminApiAnalyticsPage').then((m) => ({ default: m.AdminApiAnalyticsPage }))
);
const LegalPage = lazyWithRetry(() =>
  import('./pages/LegalPage').then((m) => ({ default: m.LegalPage }))
);

const ViewFallback = () => (
  <div className="flex items-center justify-center min-h-[50vh] p-8">
    <div className="flex flex-col items-center gap-3 text-xs font-semibold text-slate-400">
      <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading view" />
      <span>Loading view...</span>
    </div>
  </div>
);

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Routes>
            {/* Public Overview Page */}
            <Route path="/" element={<PublicOverviewPage />} />

            {/* Public Legal & Policy Pages */}
            <Route
              path="/terms"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="terms" />
                </Suspense>
              }
            />
            <Route
              path="/tos"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="terms" />
                </Suspense>
              }
            />
            <Route
              path="/privacy"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="privacy" />
                </Suspense>
              }
            />
            <Route
              path="/refund"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="refund" />
                </Suspense>
              }
            />
            <Route
              path="/refund-policy"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="refund" />
                </Suspense>
              }
            />
            <Route
              path="/policy"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LegalPage policy="refund" />
                </Suspense>
              }
            />

            {/* Dedicated Login & Google Registration Routes */}
            <Route
              path="/login"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <LoginPage />
                </Suspense>
              }
            />
            <Route
              path="/complete-registration"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <CompleteRegistrationPage />
                </Suspense>
              }
            />

            {/* Protected User Dashboard Routes */}
            <Route element={<ProtectedRoute />}>
              <Route
                path="/dashboard"
                element={
                  <Suspense fallback={<ViewFallback />}>
                    <DashboardLayout />
                  </Suspense>
                }
              >
                <Route
                  index
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <OverviewPage />
                    </Suspense>
                  }
                />
                <Route
                  path="services"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AllServicesPage />
                    </Suspense>
                  }
                />
                <Route
                  path="new-order"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <NewOrderPage />
                    </Suspense>
                  }
                />
                <Route
                  path="apps-otp"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AppsOtpPage />
                    </Suspense>
                  }
                />
                <Route
                  path="orders"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <MyOrdersPage />
                    </Suspense>
                  }
                />
                <Route
                  path="wallet"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <WalletPage />
                    </Suspense>
                  }
                />
                <Route
                  path="transactions"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <TransactionHistoryPage />
                    </Suspense>
                  }
                />
                <Route
                  path="support"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <SupportTicketsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="notifications"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <NotificationsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="profile"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ProfilePage />
                    </Suspense>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <SettingsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="api-access"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ApiAccessPage />
                    </Suspense>
                  }
                />
              </Route>
            </Route>

            {/* Protected Admin Panel Routes */}
            <Route element={<AdminProtectedRoute />}>
              <Route
                path="/admin"
                element={
                  <Suspense fallback={<ViewFallback />}>
                    <AdminLayout />
                  </Suspense>
                }
              >
                <Route
                  index
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminOverviewPage />
                    </Suspense>
                  }
                />
                <Route
                  path="users"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <UserManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="services"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ManualServicesPage />
                    </Suspense>
                  }
                />
                <Route
                  path="providers"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ApiProvidersPage />
                    </Suspense>
                  }
                />
                <Route
                  path="api-clients"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminApiClientsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="api-orders"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminApiOrdersPage />
                    </Suspense>
                  }
                />
                <Route
                  path="api-services"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminApiServicesPage />
                    </Suspense>
                  }
                />
                <Route
                  path="api-analytics"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminApiAnalyticsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="import-services"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ImportServicesPage />
                    </Suspense>
                  }
                />
                <Route
                  path="apps-otp"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminAppsOtpPage />
                    </Suspense>
                  }
                />
                <Route
                  path="orders"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <OrderManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="wallets"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <WalletManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="payments"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <PaymentManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="pricing"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <PricingProfitPage />
                    </Suspense>
                  }
                />
                <Route
                  path="support"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <SupportTicketManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="announcements"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminAnnouncementsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="tutorial"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <TutorialManagementPage />
                    </Suspense>
                  }
                />
                <Route
                  path="notifications"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminNotificationsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="reports"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ReportsAnalyticsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="blog"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <BlogComingSoonPage />
                    </Suspense>
                  }
                />
                <Route
                  path="settings"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminSettingsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="activity-logs"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminActivityLogsPage />
                    </Suspense>
                  }
                />
              </Route>
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
