import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/admin/ToastProvider';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AdminProtectedRoute } from './components/AdminProtectedRoute';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { AdminLayout } from './components/admin/AdminLayout';
import { PublicOverviewPage } from './pages/PublicOverviewPage';
import { LoginPage } from './pages/LoginPage';

// User Dashboard Pages
import { OverviewPage } from './pages/dashboard/OverviewPage';
import { AllServicesPage } from './pages/dashboard/AllServicesPage';
import { NewOrderPage } from './pages/dashboard/NewOrderPage';
import { MyOrdersPage } from './pages/dashboard/MyOrdersPage';
import { WalletPage } from './pages/dashboard/WalletPage';
import { TransactionHistoryPage } from './pages/dashboard/TransactionHistoryPage';
import { SupportTicketsPage } from './pages/dashboard/SupportTicketsPage';
import { NotificationsPage } from './pages/dashboard/NotificationsPage';
import { ProfilePage } from './pages/dashboard/ProfilePage';
import { SettingsPage } from './pages/dashboard/SettingsPage';

// Admin Panel Pages
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { UserManagementPage } from './pages/admin/UserManagementPage';
import { ManualServicesPage } from './pages/admin/ManualServicesPage';
import { ApiProvidersPage } from './pages/admin/ApiProvidersPage';
import { ImportServicesPage } from './pages/admin/ImportServicesPage';
import { OrderManagementPage } from './pages/admin/OrderManagementPage';
import { WalletManagementPage } from './pages/admin/WalletManagementPage';
import { PaymentManagementPage } from './pages/admin/PaymentManagementPage';
import { PricingProfitPage } from './pages/admin/PricingProfitPage';
import { SupportTicketManagementPage } from './pages/admin/SupportTicketManagementPage';
import { AdminNotificationsPage } from './pages/admin/AdminNotificationsPage';
import { ReportsAnalyticsPage } from './pages/admin/ReportsAnalyticsPage';
import { BlogComingSoonPage } from './pages/admin/BlogComingSoonPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminActivityLogsPage } from './pages/admin/AdminActivityLogsPage';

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
                <Route index element={<OverviewPage />} />
                <Route path="services" element={<AllServicesPage />} />
                <Route path="new-order" element={<NewOrderPage />} />
                <Route path="orders" element={<MyOrdersPage />} />
                <Route path="wallet" element={<WalletPage />} />
                <Route path="transactions" element={<TransactionHistoryPage />} />
                <Route path="support" element={<SupportTicketsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
            </Route>

            {/* Protected Admin Panel Routes */}
            <Route element={<AdminProtectedRoute />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="users" element={<UserManagementPage />} />
                <Route path="services" element={<ManualServicesPage />} />
                <Route path="providers" element={<ApiProvidersPage />} />
                <Route path="import-services" element={<ImportServicesPage />} />
                <Route path="orders" element={<OrderManagementPage />} />
                <Route path="wallets" element={<WalletManagementPage />} />
                <Route path="payments" element={<PaymentManagementPage />} />
                <Route path="pricing" element={<PricingProfitPage />} />
                <Route path="support" element={<SupportTicketManagementPage />} />
                <Route path="notifications" element={<AdminNotificationsPage />} />
                <Route path="reports" element={<ReportsAnalyticsPage />} />
                <Route path="blog" element={<BlogComingSoonPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
                <Route path="activity-logs" element={<AdminActivityLogsPage />} />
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
