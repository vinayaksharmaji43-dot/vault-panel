import { Suspense } from 'react';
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
import { CompleteRegistrationPage } from './pages/CompleteRegistrationPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { lazyWithRetry } from './lib/lazyWithRetry';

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

// Digital Subscriptions Pages (Lazy loaded with auto-retry)
const DigitalSubscriptionsPage = lazyWithRetry(() =>
  import('./pages/subscriptions/DigitalSubscriptionsPage').then((m) => ({
    default: m.DigitalSubscriptionsPage,
  }))
);
const SubscriptionServiceDetailPage = lazyWithRetry(() =>
  import('./pages/subscriptions/SubscriptionServiceDetailPage').then((m) => ({
    default: m.SubscriptionServiceDetailPage,
  }))
);
const MySubscriptionOrdersPage = lazyWithRetry(() =>
  import('./pages/subscriptions/MySubscriptionOrdersPage').then((m) => ({
    default: m.MySubscriptionOrdersPage,
  }))
);
const AdminSubscriptionsPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSubscriptionsPage').then((m) => ({
    default: m.AdminSubscriptionsPage,
  }))
);
const AdminSubscriptionOrdersPage = lazyWithRetry(() =>
  import('./pages/admin/AdminSubscriptionOrdersPage').then((m) => ({
    default: m.AdminSubscriptionOrdersPage,
  }))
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
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Routes>
            {/* Public Overview Page */}
            <Route path="/" element={<PublicOverviewPage />} />

            {/* Public Digital Subscriptions Marketplace */}
            <Route
              path="/subscriptions"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <DigitalSubscriptionsPage />
                </Suspense>
              }
            />
            <Route
              path="/subscriptions/:slugOrId"
              element={
                <Suspense fallback={<ViewFallback />}>
                  <SubscriptionServiceDetailPage />
                </Suspense>
              }
            />

            {/* Dedicated Login & Google Registration Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/complete-registration" element={<CompleteRegistrationPage />} />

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
                  path="subscriptions"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <DigitalSubscriptionsPage embedded />
                    </Suspense>
                  }
                />
                <Route
                  path="subscriptions/:slugOrId"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <SubscriptionServiceDetailPage embedded />
                    </Suspense>
                  }
                />
                <Route
                  path="subscription-orders"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <MySubscriptionOrdersPage />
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
                  path="subscriptions"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminSubscriptionsPage />
                    </Suspense>
                  }
                />
                <Route
                  path="subscription-orders"
                  element={
                    <Suspense fallback={<ViewFallback />}>
                      <AdminSubscriptionOrdersPage />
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
    </ErrorBoundary>
  );
}

export default App;
