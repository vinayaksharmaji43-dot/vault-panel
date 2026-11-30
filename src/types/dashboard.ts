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
  category: string;
  description: string;
  pricePer1000: number;
  minQuantity: number;
  maxQuantity: number;
  approved: boolean;
  active: boolean;
  providerId?: string;
  providerCost?: number;
  externalServiceId?: string;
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

export interface SupportTicketDoc {
  id: string;
  userId: string;
  userEmail: string;
  subject: string;
  message: string;
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  adminReply: string | null;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}
