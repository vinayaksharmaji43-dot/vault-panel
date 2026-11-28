import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/admin/ToastProvider';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminProtectedRoute } from './components/AdminProtectedRoute';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { AdminLayout } from './components/admin/AdminLayout';
import { PublicOverviewPage } from './pages/PublicOverviewPage';
import { LoginPage } from './pages/LoginPage';

// User Dashboard Pages (Lazy loaded for fast initial bundle)
const OverviewPage = lazy(() =>
  import('./pages/dashboard/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const AllServicesPage = lazy(() =>
  import('./pages/dashboard/AllServicesPage').then((m) => ({ default: m.AllServicesPage }))
);
const NewOrderPage = lazy(() =>
  import('./pages/dashboard/NewOrderPage').then((m) => ({ default: m.NewOrderPage }))
);
const MyOrdersPage = lazy(() =>
  import('./pages/dashboard/MyOrdersPage').then((m) => ({ default: m.MyOrdersPage }))
);
const WalletPage = lazy(() =>
  import('./pages/dashboard/WalletPage').then((m) => ({ default: m.WalletPage }))
);
const TransactionHistoryPage = lazy(() =>
  import('./pages/dashboard/TransactionHistoryPage').then((m) => ({ default: m.TransactionHistoryPage }))
);
const SupportTicketsPage = lazy(() =>
  import('./pages/dashboard/SupportTicketsPage').then((m) => ({ default: m.SupportTicketsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/dashboard/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/dashboard/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/dashboard/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

// Admin Panel Pages (Lazy loaded)
const AdminOverviewPage = lazy(() =>
  import('./pages/admin/AdminOverviewPage').then((m) => ({ default: m.AdminOverviewPage }))
);
const UserManagementPage = lazy(() =>
  import('./pages/admin/UserManagementPage').then((m) => ({ default: m.UserManagementPage }))
);
const ManualServicesPage = lazy(() =>
  import('./pages/admin/ManualServicesPage').then((m) => ({ default: m.ManualServicesPage }))
);
const ApiProvidersPage = lazy(() =>
  import('./pages/admin/ApiProvidersPage').then((m) => ({ default: m.ApiProvidersPage }))
);
const ImportServicesPage = lazy(() =>
  import('./pages/admin/ImportServicesPage').then((m) => ({ default: m.ImportServicesPage }))
);
const OrderManagementPage = lazy(() =>
  import('./pages/admin/OrderManagementPage').then((m) => ({ default: m.OrderManagementPage }))
);
const WalletManagementPage = lazy(() =>
  import('./pages/admin/WalletManagementPage').then((m) => ({ default: m.WalletManagementPage }))
);
const PaymentManagementPage = lazy(() =>
  import('./pages/admin/PaymentManagementPage').then((m) => ({ default: m.PaymentManagementPage }))
);
const PricingProfitPage = lazy(() =>
  import('./pages/admin/PricingProfitPage').then((m) => ({ default: m.PricingProfitPage }))
);
const SupportTicketManagementPage = lazy(() =>
  import('./pages/admin/SupportTicketManagementPage').then((m) => ({ default: m.SupportTicketManagementPage }))
);
const AdminNotificationsPage = lazy(() =>
  import('./pages/admin/AdminNotificationsPage').then((m) => ({ default: m.AdminNotificationsPage }))
);
const ReportsAnalyticsPage = lazy(() =>
  import('./pages/admin/ReportsAnalyticsPage').then((m) => ({ default: m.ReportsAnalyticsPage }))
);
const BlogComingSoonPage = lazy(() =>
  import('./pages/admin/BlogComingSoonPage').then((m) => ({ default: m.BlogComingSoonPage }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);
const AdminActivityLogsPage = lazy(() =>
  import('./pages/admin/AdminActivityLogsPage').then((m) => ({ default: m.AdminActivityLogsPage }))
);

const ViewFallback = () => (
  <div className="flex items-center justify-center min-h-[50vh] p-8">
    <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-400">
      <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
      <span>Loading view...</span>
    </div>
  </div>
);

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL}>
          <Routes>
            {/* Public Overview Page */}
            <Route path="/" element={<PublicOverviewPage />} />

            {/* Dedicated Login Route */}
            <Route path="/login" element={<LoginPage />} />

            {/* Protected User Dashboard Routes */}
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<DashboardLayout />}>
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
              </Route>
            </Route>

            {/* Protected Admin Panel Routes */}
            <Route element={<AdminProtectedRoute />}>
              <Route path="/admin" element={<AdminLayout />}>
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
                  path="import-services"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <ImportServicesPage />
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
  );
}

export default App;
