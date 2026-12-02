export type SubscriptionAvailability =
  | 'available'
  | 'limited'
  | 'out_of_stock'
  | 'coming_soon';

export type PlanAvailability = 'available' | 'limited' | 'out_of_stock';

export type SubscriptionOrderStatus =
  | 'Pending'
  | 'Contacting Customer'
  | 'Processing'
  | 'Completed'
  | 'Cancelled'
  | 'Refunded';

export type SubscriptionContactMethod = 'WhatsApp' | 'Telegram' | 'Instagram';

export interface SubscriptionCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SubscriptionPlan {
  id: string;
  service_id: string;
  name: string;
  duration_label: string;
  duration_days: number | null;
  reference_price: number;
  other_platform_price: number | null;
  selling_price: number;
  discount_percent: number;
  currency: string;
  availability_status: PlanAvailability;
  is_active: boolean;
  features: string[];
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface SubscriptionService {
  id: string;
  category_id: string;
  name: string;
  slug: string;
  description: string;
  logo_url: string | null;
  terms_and_conditions: string;
  availability_status: SubscriptionAvailability;
  is_featured: boolean;
  is_active: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
  category?: SubscriptionCategory | null;
  plans?: SubscriptionPlan[];
}

export interface SubscriptionOrder {
  id: string;
  order_code: string;
  user_id: string;
  user_email: string | null;
  customer_name: string;
  service_id: string | null;
  plan_id: string | null;
  service_name_snapshot: string;
  plan_name_snapshot: string;
  plan_duration_snapshot: string;
  reference_price_snapshot: number;
  price_snapshot: number;
  currency: string;
  contact_method: SubscriptionContactMethod;
  contact_info: string;
  additional_message: string;
  status: SubscriptionOrderStatus;
  idempotency_key: string | null;
  unread_customer_count: number;
  unread_admin_count: number;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionOrderAttachment {
  id: string;
  order_id: string;
  message_id: string;
  uploader_id: string;
  storage_bucket: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface SubscriptionOrderMessage {
  id: string;
  order_id: string;
  sender_id: string;
  sender_role: 'customer' | 'admin';
  sender_name: string;
  message_text: string;
  has_attachment: boolean;
  is_read_by_customer: boolean;
  is_read_by_admin: boolean;
  read_at: string | null;
  retention_until: string | null;
  created_at: string;
  attachments?: SubscriptionOrderAttachment[];
}

export interface SubscriptionOrderNote {
  id: string;
  order_id: string;
  admin_id: string;
  admin_email: string | null;
  note_text: string;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionContactSettings {
  whatsapp_enabled: boolean;
  whatsapp_url: string;
  whatsapp_label: string;
  telegram_enabled: boolean;
  telegram_url: string;
  telegram_label: string;
  instagram_enabled: boolean;
  instagram_url: string;
  instagram_label: string;
  chat_retention_days: number | null;
  primary_channel_notice: string;
}

export interface CreateSubscriptionOrderPayload {
  serviceId: string;
  planId: string;
  customerName: string;
  contactMethod: SubscriptionContactMethod;
  contactInfo: string;
  additionalMessage?: string;
  idempotencyKey: string;
}
