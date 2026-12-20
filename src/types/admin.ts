import type { Timestamp } from 'firebase/firestore';
import type { OrderStatus } from './dashboard';

/* ───── Roles & Auth ───── */
export type AdminRole = 'super_admin' | 'admin' | 'support';

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  permissions: string[];
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
  lastLogin?: Timestamp | string | null;
}

/* ───── Service Providers ───── */
export interface ServiceProvider {
  id: string;
  name: string;
  apiEndpoint: string;
  apiKeyConfigured: boolean; // never expose actual key to frontend
  enabled: boolean;
  status: 'connected' | 'disconnected' | 'error';
  lastChecked?: Timestamp | string | null;
  errorMessage?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

/* ───── Imported Services ───── */
export interface ImportedService {
  id: string;
  providerId: string;
  providerName: string;
  externalServiceId: string;
  name: string;
  category: string;
  description: string;
  providerCost: number;
  sellingPrice: number;
  minQuantity: number;
  maxQuantity: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  active: boolean;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

/* ───── Extended Order for Admin ───── */
export interface AdminOrderDoc {
  id: string;
  orderId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  serviceId: string;
  serviceName: string;
  category: string;
  target: string;
  quantity: number;
  totalAmount: number;
  providerCost?: number;
  providerRateUSD?: number;
  exchangeRate?: number;
  expectedProfit?: number;
  markupPercent?: number;
  providerOrderId?: string;
  providerKey?: 'notpanel' | 'primesmm' | 'smmvault' | 'manual';
  providerName?: string;
  status: OrderStatus;
  providerStatus?: string;
  providerError?: string;
  startCount?: string;
  remains?: string;
  dispatchedAt?: string;
  lastCheckedAt?: string;
  providerCompletedAt?: string;
  idempotencyKey?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

/* ───── Payments ───── */
export interface PaymentDoc {
  id: string;
  userId: string;
  userEmail?: string;
  amount: number;
  currency: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  gatewaySignature?: string;
  status: 'Pending' | 'Success' | 'Failed';
  failureReason?: string;
  webhookProcessed: boolean;
  webhookId?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

/* ───── Wallet Transactions (extended) ───── */
export interface AdminWalletTransaction {
  id: string;
  transactionId: string;
  userId: string;
  userEmail?: string;
  type: 'Deposit' | 'Order' | 'Refund' | 'Manual Credit' | 'Manual Debit';
  amount: number;
  status: 'Pending' | 'Completed' | 'Failed';
  description?: string;
  orderId?: string;
  paymentId?: string;
  adjustedBy?: string;    // admin UID who made manual adjustment
  adjustmentReason?: string;
  createdAt?: Timestamp | string | null;
}

/* ───── Support Tickets (extended) ───── */
export type TicketStatus = 'Open' | 'In Progress' | 'Resolved' | 'Closed';

export interface TicketMessage {
  id: string;
  senderRole: 'user' | 'admin';
  senderEmail?: string;
  senderName?: string;
  message: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  createdAt: string;
}

export interface AdminSupportTicket {
  id: string;
  ticketId?: string;
  userId: string;
  userEmail: string;
  customerName?: string;
  subject: string;
  message: string;
  status: TicketStatus;
  assignedTo?: string;
  assignedToName?: string;
  adminReply: string | null;
  internalNotes?: string;
  messages?: TicketMessage[];
  unreadByAdmin?: boolean;
  unreadByUser?: boolean;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

/* ───── Admin Notification Center & Push Settings ───── */
export type AdminNotificationEventType =
  | 'new_order'
  | 'new_ticket'
  | 'ticket_reply'
  | 'new_deposit'
  | 'order_completed'
  | 'order_cancelled'
  | 'order_failed'
  | 'system_alert';

export type AdminNotificationCategory = 'orders' | 'tickets' | 'deposits' | 'system';

export interface AdminNotificationItem {
  id: string;
  eventKey: string;
  type: AdminNotificationEventType;
  category: AdminNotificationCategory;
  title: string;
  message: string;
  targetRoute: string;
  entityId?: string;
  read: boolean;
  createdAt: string;
}

export interface AdminNotificationChannelPref {
  inApp: boolean;
  push: boolean;
}

export interface AdminNotificationSettings {
  newOrders: AdminNotificationChannelPref;
  newTickets: AdminNotificationChannelPref;
  ticketReplies: AdminNotificationChannelPref;
  newDeposits: AdminNotificationChannelPref;
  orderCompleted: AdminNotificationChannelPref;
  orderCancelled: AdminNotificationChannelPref;
  orderFailed: AdminNotificationChannelPref;
  systemAlerts: AdminNotificationChannelPref;
  updatedAt?: string;
}

/* ───── Announcements ───── */
export interface AnnouncementDoc {
  id: string;
  title: string;
  message: string;
  targetType: 'all' | 'selected';
  targetUserIds?: string[];
  sentBy: string;
  sentByName?: string;
  createdAt?: Timestamp | string | null;
}

/* ───── Admin Activity Log ───── */
export interface AdminActivityLog {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  details: string;
  targetCollection?: string;
  targetDocId?: string;
  createdAt?: Timestamp | string | null;
}

/* ───── Settings ───── */
export interface SiteSettings {
  siteName: string;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
  minDepositAmount: number;
  maxDepositAmount: number;
  addFundsEnabled: boolean;
  serviceVisibility: 'all' | 'approved_only';
  orderEnabled: boolean;
  notificationsEnabled: boolean;
  updatedAt?: Timestamp | string | null;
  updatedBy?: string;
}

/* ───── Dashboard Stats ───── */
export interface AdminDashboardStats {
  totalUsers: number;
  activeUsers: number;
  newUsers?: number;
  totalOrders: number;
  pendingOrders: number;
  processingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  failedOrders?: number;
  totalDeposits: number;
  totalWalletBalance: number;
  totalSales: number;
}

/* ───── Pricing & Profit ───── */
export interface PricingEntry {
  serviceId: string;
  serviceName: string;
  category: string;
  providerCost: number;
  sellingPrice: number;
  grossMargin: number;
  grossMarginPercent: number;
}

export interface ProfitSummary {
  totalRevenue: number;
  totalProviderCosts: number;
  totalRefunds: number;
  estimatedGrossMargin: number;
}

/* ───── NotPanel Integration Diagnostics ───── */
export interface NotPanelSyncDiagnostics {
  totalFromProvider: number;
  totalSavedInDb: number;
  totalDisplayedOnWebsite: number;
  totalPlatformsDetected: number;
  totalSubCategoriesDetected: number;
  platformCounts: Record<string, number>;
  missingServicesCount: number;
  missingServiceIds: string[];
  missingCategories: string[];
  apiErrors: string[];
  syncStatus: 'healthy' | 'warning' | 'error' | 'never_synced';
  lastSyncedAt: string | null;
  exchangeRateUsed?: number;
}
