import type { Timestamp } from 'firebase/firestore';

export type OrderStatus =
  | 'Pending'
  | 'Processing'
  | 'Completed'
  | 'Cancelled'
  | 'Failed'
  | 'Refunded';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: 'user' | 'admin' | 'super_admin' | 'support';
  status: 'active' | 'suspended';
  notificationsEnabled: boolean;
  emailAlerts: boolean;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface ServiceDoc {
  id: string;
  name: string;
  category: string; // Dynamic platform display name (e.g., Telegram, Instagram, Spotify, Discord)
  subCategory?: string; // Provider sub-category (e.g., Views, Followers, Likes)
  platformSlug?: string; // Raw provider platform slug (e.g., telegram, twitter-x, website-traffic)
  description: string;
  pricePer1000: number; // Selling price in INR per 1,000 units (Provider Cost * 1.25)
  minQuantity: number;
  maxQuantity: number;
  approved: boolean;
  active: boolean;
  featured?: boolean;
  providerId?: string;
  providerCost?: number; // Provider cost in INR per 1,000 units
  providerRateUSD?: number; // Raw provider rate in USD per 1,000 units (for USD providers)
  providerCurrency?: 'USD' | 'INR'; // Upstream provider billing currency
  externalServiceId?: string;
  markupPercent?: number; // 25
  lastRateSyncAt?: string;
  refill?: boolean;
  cancel?: boolean;
  dripfeed?: boolean;
  averageTimeMinutes?: number;
}

export interface WalletDoc {
  userId: string;
  availableBalance: number;
  totalDeposits: number;
  totalSpending: number;
  currency: string;
  updatedAt?: Timestamp | string | null;
}

export interface OrderDoc {
  id: string;
  orderId: string;
  userId: string;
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
  status: OrderStatus;
  idempotencyKey?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface TransactionDoc {
  id: string;
  transactionId: string;
  userId: string;
  type: 'Deposit' | 'Order' | 'Refund';
  amount: number;
  status: 'Pending' | 'Completed' | 'Failed';
  description?: string;
  orderId?: string;
  utr?: string;
  gatewayType?: 'qr' | 'invoice';
  paidAt?: string | null;
  verifiedAt?: string | null;
  balanceAfter?: number;
  createdAt?: Timestamp | string | null;
}

export interface NotificationDoc {
  id: string;
  userId: string | null;
  broadcast: boolean;
  type: 'order' | 'payment' | 'announcement' | 'admin';
  title: string;
  message: string;
  read: boolean;
  createdAt?: Timestamp | string | null;
}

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

export interface SupportTicketDoc {
  id: string;
  ticketId?: string;
  userId: string;
  userEmail: string;
  customerName?: string;
  subject: string;
  message: string;
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  adminReply: string | null;
  messages?: TicketMessage[];
  unreadByAdmin?: boolean;
  unreadByUser?: boolean;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}
