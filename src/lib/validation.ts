/**
 * Centralized Server-Side Validation, Sanitization, File Magic-Byte & Webhook Security
 * Pure TypeScript using Zod (compatible with Node.js server.mjs and Cloudflare Workers).
 */

import { z, type ZodType } from 'zod';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_JSON_BYTES = 256 * 1024; // 256 KB
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function containsXssVector(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes('\0')) return true;
  if (/<script\b/i.test(value)) return true;
  if (/javascript\s*:/i.test(value)) return true;
  if (/vbscript\s*:/i.test(value)) return true;
  if (/data\s*:\s*text\/html/i.test(value)) return true;
  if (/<iframe\b|<object\b|<embed\b/i.test(value)) return true;
  if (/\bon[a-z]{2,20}\s*=/i.test(value)) return true;
  return false;
}

function assertNoDangerousKeys(obj: unknown, depth = 0): void {
  if (depth > 12 || obj === null || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      assertNoDangerousKeys(item, depth + 1);
    }
    return;
  }
  const keys = Object.getOwnPropertyNames(obj);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key)) {
      throw new Error(`Forbidden property key "${key}"`);
    }
    assertNoDangerousKeys((obj as Record<string, unknown>)[key], depth + 1);
  }
}

/**
 * Parses JSON safely while blocking oversized payloads and prototype pollution keys.
 */
export function parseSafeJson(rawText: string): { ok: true; data: unknown } | { ok: false; error: string } {
  if (!rawText || !rawText.trim()) {
    return { ok: true, data: {} };
  }
  if (rawText.length > MAX_JSON_BYTES) {
    return { ok: false, error: 'Request payload exceeds maximum allowed size' };
  }
  // Quick pre-check for literal __proto__ key in raw JSON before parsing
  if (/"__proto__"\s*:/.test(rawText) || /"constructor"\s*:/.test(rawText) || /"prototype"\s*:/.test(rawText)) {
    return { ok: false, error: 'Forbidden property key in JSON payload' };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    assertNoDangerousKeys(parsed);
    return { ok: true, data: parsed };
  } catch (err) {
    const msg = err instanceof Error && err.message.startsWith('Forbidden property')
      ? err.message
      : 'Malformed JSON payload';
    return { ok: false, error: msg };
  }
}

// ==============================================================================
// REUSABLE PRIMITIVES
// ==============================================================================

export const safeId = z
  .string()
  .trim()
  .min(1, 'Identifier is required')
  .max(128, 'Identifier is too long')
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Identifier contains invalid characters');

export function safeText(min = 1, max = 500) {
  return z
    .string()
    .trim()
    .min(min, `Must be at least ${min} character(s)`)
    .max(max, `Must be at most ${max} characters`)
    .refine((val) => !containsXssVector(val), 'Input contains disallowed script or HTML content');
}

export const safeHttpUrl = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .url('Must be a valid URL')
  .refine((val) => {
    try {
      const u = new URL(val);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Only http:// and https:// URLs are allowed');

export function positiveInt(max = 10_000_000) {
  return z
    .number({ message: 'Must be a number' })
    .int('Must be an integer')
    .min(1, 'Must be at least 1')
    .max(max, `Must not exceed ${max}`);
}

export function boundedAmount(min = 1, max = 500_000) {
  return z
    .number({ message: 'Must be a number' })
    .finite('Must be a finite number')
    .min(min, `Amount must be at least ${min}`)
    .max(max, `Amount must not exceed ${max}`);
}

export const providerAliasSchema = z.enum([
  'notpanel',
  'primesmm',
  'smmvault',
  'prov_primesmm_v2',
  'prov_smmvault_v2',
  'provider2',
  'provider3',
  'server3',
  'all',
]);

// ==============================================================================
// USER & PUBLIC ROUTE SCHEMAS (.strict() blocks mass assignment)
// ==============================================================================

export const CreateOrderSchema = z
  .object({
    serviceId: safeId,
    target: safeText(3, 500),
    quantity: positiveInt(10_000_000),
    idempotencyKey: safeId.optional(),
  })
  .strict();

export const CreatePaymentSchema = z
  .object({
    amount: boundedAmount(1, 500_000),
    mode: z.enum(['qr', 'invoice']).optional(),
    customerName: safeText(1, 120).optional(),
    walletScope: z.enum(['user', 'api']).optional(),
  })
  .strict();

export const VerifyPaymentSchema = z
  .object({
    utr: safeId.optional(),
    transactionId: safeId.optional(),
    invoiceId: safeId.optional(),
    walletScope: z.enum(['user', 'api']).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.utr || v.transactionId || v.invoiceId), {
    message: 'At least one of utr, transactionId, or invoiceId is required',
  });

export const PaymentStatusQuerySchema = z
  .object({
    transactionId: safeId.optional(),
    invoiceId: safeId.optional(),
  })
  .strict();

export const PaymentListQuerySchema = z
  .object({
    scope: z.enum(['own', 'all']).optional(),
  })
  .strict();

export const BinanceVerifySchema = z
  .object({
    mode: z.enum(['pay', 'deposit']),
    referenceId: safeText(6, 160),
    amountUsdt: boundedAmount(0.1, 100_000).optional(),
    walletScope: z.enum(['user', 'api']).optional(),
  })
  .strict();

export const AdminBinanceActionSchema = z
  .object({
    id: safeText(3, 120),
    action: z.enum(['approve', 'reject']),
    amountUsdt: boundedAmount(0.1, 100_000).optional(),
    reason: safeText(1, 240).optional(),
  })
  .strict();

export const AdminBinanceSettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    payId: z.string().trim().max(120).optional(),
    usdtTrc20Address: z.string().trim().max(160).optional(),
    usdtBep20Address: z.string().trim().max(160).optional(),
    usdtInrRate: boundedAmount(1, 1000).optional(),
    minUsdtAmount: boundedAmount(0.1, 10000).optional(),
    instructions: z.string().trim().max(500).optional(),
  })
  .strict();

export const OtpPricesQuerySchema = z
  .object({
    service: safeId.optional(),
  })
  .strict();

export const OtpBuySchema = z
  .object({
    serviceCode: safeId,
    countryCode: z
      .string()
      .trim()
      .regex(/^\d{1,5}$/, 'Invalid country code')
      .default('22'),
  })
  .strict();

export const OtpStatusSchema = z
  .object({
    orderId: safeId,
  })
  .strict();

export const OtpActionSchema = z
  .object({
    orderId: safeId,
    action: z.enum(['cancel', 'finish', 'retry']),
  })
  .strict();

export const DismissAnnouncementSchema = z
  .object({
    announcementId: safeId,
  })
  .strict();

export const CompleteRegistrationSchema = z
  .object({
    displayName: safeText(1, 120),
  })
  .strict();

const safeTicketAttachmentUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => {
    if (!val) return true;
    try {
      const u = new URL(val);
      return u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'blob:';
    } catch {
      return false;
    }
  }, 'Invalid attachment URL');

export const CreateSupportTicketSchema = z
  .object({
    subject: safeText(2, 160),
    message: safeText(5, 3000),
    attachmentUrl: safeTicketAttachmentUrl.nullable().optional(),
    attachmentName: safeText(1, 200).nullable().optional(),
  })
  .strict();

export const ReplySupportTicketSchema = z
  .object({
    ticketId: safeId,
    message: safeText(1, 3000),
    attachmentUrl: safeTicketAttachmentUrl.nullable().optional(),
    attachmentName: safeText(1, 200).nullable().optional(),
  })
  .strict();

export const AdminTicketMarkReadSchema = z
  .object({
    ticketId: safeId,
  })
  .strict();

export const AdminNotificationReadSchema = z
  .object({
    id: safeId.optional(),
    markAll: z.boolean().optional(),
  })
  .strict();

const ChannelPrefSchema = z
  .object({
    inApp: z.boolean(),
    push: z.boolean(),
  })
  .strict();

export const AdminNotificationSettingsSchema = z
  .object({
    newOrders: ChannelPrefSchema,
    newTickets: ChannelPrefSchema,
    ticketReplies: ChannelPrefSchema,
    newDeposits: ChannelPrefSchema,
    orderCompleted: ChannelPrefSchema,
    orderCancelled: ChannelPrefSchema,
    orderFailed: ChannelPrefSchema,
    systemAlerts: ChannelPrefSchema,
  })
  .strict();

export const AdminPushSubscribeSchema = z
  .object({
    endpoint: safeHttpUrl,
    keys: z
      .object({
        p256dh: safeText(10, 512),
        auth: safeText(6, 256),
      })
      .strict(),
    deviceLabel: safeText(1, 120).optional(),
  })
  .strict();

export const AdminPushUnsubscribeSchema = z
  .object({
    endpoint: safeHttpUrl,
  })
  .strict();

export const ProviderQuerySchema = z
  .object({
    provider: providerAliasSchema.optional(),
    language: z.enum(['en', 'hi']).optional(),
    order: safeId.optional(),
  })
  .strict();

export const ProviderOrderSchema = z
  .object({
    provider: providerAliasSchema.optional(),
    service: safeId,
    link: safeText(3, 500),
    quantity: positiveInt(10_000_000),
    requestId: safeId.optional(),
    comments: safeText(1, 2000).optional(),
  })
  .strict();

// ==============================================================================
// ADMIN-ONLY SCHEMAS (validated after server-side admin verification)
// ==============================================================================

export const AdminPaymentSettingsSchema = z
  .object({
    addFundsEnabled: z.boolean(),
    minDepositAmount: boundedAmount(1, 100_000),
    maxDepositAmount: boundedAmount(1, 1_000_000),
    gatewayName: safeText(1, 80),
  })
  .strict()
  .refine((v) => v.maxDepositAmount >= v.minDepositAmount, {
    message: 'maxDepositAmount must be >= minDepositAmount',
  });

export const AdminOrderIdSchema = z
  .object({
    orderId: safeId,
  })
  .strict();

export const AdminOrderSyncAllSchema = z
  .object({
    force: z.boolean().optional(),
    limit: positiveInt(500).optional(),
  })
  .strict();

export const AdminWalletAdjustSchema = z
  .object({
    userId: safeText(1, 160),
    adjustType: z.enum(['credit', 'debit']),
    amount: boundedAmount(0.01, 500_000),
    reason: safeText(0, 300).optional(),
  })
  .strict();

export const AdminOrderStatusUpdateSchema = z
  .object({
    orderId: safeId,
    status: z.enum([
      'Pending',
      'Processing',
      'In Progress',
      'Completed',
      'Cancelled',
      'Failed',
      'Refunded',
    ]),
  })
  .strict();

export const PaymentMethodItemSchema = z
  .object({
    id: safeId,
    name: safeText(1, 80),
    type: z.enum(['upi_qr', 'upi_invoice', 'bank_transfer', 'manual_upi', 'other']),
    details: safeText(0, 300).optional(),
    minAmount: boundedAmount(1, 500_000),
    maxAmount: boundedAmount(1, 1_000_000),
    enabled: z.boolean(),
  })
  .strict()
  .refine((v) => v.maxAmount >= v.minAmount, {
    message: 'maxAmount must be >= minAmount',
  });

export const AdminSavePaymentMethodsSchema = z
  .object({
    methods: z.array(PaymentMethodItemSchema).max(30),
  })
  .strict();

export const AdminAnnouncementSchema = z
  .object({
    id: safeId.optional(),
    title: safeText(1, 200),
    message: safeText(1, 2000),
    imageUrl: z.union([safeHttpUrl, z.literal('')]).optional(),
    badge: z.enum(['NONE', 'NEW', 'IMPORTANT', 'URGENT']).optional(),
    ctaText: safeText(0, 80).optional(),
    ctaUrl: z.union([safeHttpUrl, z.literal('')]).optional(),
    showInSlider: z.boolean().optional(),
    showInPopup: z.boolean().optional(),
    popupFrequency: z.enum(['once', 'daily', 'every_session', 'always']).optional(),
    priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    displayOrder: z.number().int().min(0).max(10_000).optional(),
    targetType: z.enum(['all', 'selected']).optional(),
    targetUserIds: z.array(safeId).max(1000).optional(),
    startsAt: z.string().trim().max(64).nullable().optional(),
    expiresAt: z.string().trim().max(64).nullable().optional(),
    enabled: z.boolean().optional(),
  })
  .strict();

export const AdminAnnouncementDeleteSchema = z
  .object({
    id: safeId,
  })
  .strict();

export const AdminOtpApproveSchema = z
  .object({
    code: safeId.optional(),
    codes: z.array(safeId).max(500).optional(),
    approved: z.boolean(),
  })
  .strict()
  .refine((v) => Boolean(v.code || (v.codes && v.codes.length > 0)), {
    message: 'Either code or codes array is required',
  });

export const AdminCatalogSyncQuerySchema = z
  .object({
    provider: z.enum(['all', 'notpanel', 'primesmm', 'smmvault']).optional(),
  })
  .strict();

export const AdminPricingRecalculateSchema = z
  .object({
    usdInrRate: boundedAmount(1, 1000).optional(),
  })
  .strict();

export const UserApiProfileUpdateSchema = z
  .object({
    clientName: safeText(2, 80).optional(),
    websiteDomain: safeText(0, 120).optional(),
  })
  .strict();

export const UserApiGenerateKeySchema = z
  .object({
    websiteDomain: safeText(0, 120).optional(),
  })
  .strict();

export const AdminApiClientStatusSchema = z
  .object({
    clientId: safeId,
    status: z.enum(['active', 'suspended', 'revoked']),
    reason: safeText(0, 250).optional(),
  })
  .strict();

export const AdminApiWalletAdjustSchema = z
  .object({
    apiClientId: safeId,
    amount: boundedAmount(0.01, 500_000),
    direction: z.enum(['add', 'deduct']),
    reason: safeText(3, 250),
  })
  .strict();

export const AdminApiServiceSettingSchema = z
  .object({
    serviceId: safeId,
    apiEnabled: z.boolean(),
    apiRatePer1000: z.number().finite().min(0).max(1_000_000),
    apiMinQuantity: positiveInt(10_000_000),
    apiMaxQuantity: positiveInt(100_000_000),
    apiAvailable: z.boolean(),
    refillSupported: z.boolean().optional(),
    cancelSupported: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.apiMaxQuantity >= v.apiMinQuantity, {
    message: 'apiMaxQuantity must be >= apiMinQuantity',
  });

// ==============================================================================
// VALIDATION HELPER & SAFE ERROR FORMATTER
// ==============================================================================

export interface ValidationIssue {
  path: string;
  message: string;
}

export function validateWithSchema<T>(
  schema: ZodType<T>,
  input: unknown
):
  | { ok: true; data: T }
  | { ok: false; statusCode: 400; body: { status: 'error'; error: string; issues: ValidationIssue[] } } {
  const result = schema.safeParse(input);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
  return {
    ok: false,
    statusCode: 400,
    body: {
      status: 'error',
      error: 'Validation failed',
      issues,
    },
  };
}

export function queryParamsToObject(searchParams: URLSearchParams): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (DANGEROUS_KEYS.has(key)) continue;
    obj[key] = value;
  }
  return obj;
}

/**
 * Strips internal stack traces, SQL/Supabase errors, and secrets from HTTP 500 responses.
 */
export function sanitizePublicError(err: unknown, fallback = 'Internal server error'): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message || '';
  const sensitivePatterns = [
    /supabase/i,
    /postgres/i,
    /sql/i,
    /relation\s+"/i,
    /column\s+"/i,
    /apikey/i,
    /bearer\s+/i,
    /secret/i,
    /token/i,
    /password/i,
    /ECONNREFUSED/i,
    /ENOTFOUND/i,
    /at\s+\S+\s+\(/i,
  ];
  if (sensitivePatterns.some((re) => re.test(msg))) {
    return fallback;
  }
  return msg.slice(0, 160) || fallback;
}

// ==============================================================================
// FILE UPLOAD MAGIC-BYTE VALIDATION
// ==============================================================================

export type AllowedUploadMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'application/pdf';

const ALLOWED_EXTENSION_MAP: Record<AllowedUploadMime, string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/webp': ['webp'],
  'image/gif': ['gif'],
  'application/pdf': ['pdf'],
};

export function detectFileMimeFromBytes(bytes: Uint8Array): AllowedUploadMime | null {
  if (bytes.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // PDF: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

export function validateUploadedFileContent(params: {
  bytes: Uint8Array;
  fileName: string;
  declaredMimeType?: string;
  folder?: string;
  maxSizeBytes?: number;
}):
  | { ok: true; detectedMime: AllowedUploadMime; safeFileName: string; safeFolder: string }
  | { ok: false; error: string } {
  const maxBytes = params.maxSizeBytes ?? MAX_UPLOAD_BYTES;
  if (params.bytes.byteLength === 0) {
    return { ok: false, error: 'Uploaded file is empty' };
  }
  if (params.bytes.byteLength > maxBytes) {
    return { ok: false, error: `File exceeds maximum allowed size of ${Math.floor(maxBytes / (1024 * 1024))} MB` };
  }

  const detectedMime = detectFileMimeFromBytes(params.bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: 'Unsupported or invalid file content. Only PNG, JPEG, WEBP, GIF, and PDF files are allowed.',
    };
  }

  const ext = params.fileName.split('.').pop()?.toLowerCase() || '';
  if (ext && !ALLOWED_EXTENSION_MAP[detectedMime].includes(ext)) {
    return {
      ok: false,
      error: `File extension ".${ext}" does not match actual file content (${detectedMime})`,
    };
  }

  if (
    params.declaredMimeType &&
    params.declaredMimeType !== 'application/octet-stream' &&
    params.declaredMimeType !== detectedMime
  ) {
    return {
      ok: false,
      error: `Declared MIME type "${params.declaredMimeType}" does not match actual file content`,
    };
  }

  const folder = params.folder && /^[a-zA-Z0-9_-]{1,40}$/.test(params.folder)
    ? params.folder
    : 'uploads';
  const baseName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'file';

  return {
    ok: true,
    detectedMime,
    safeFileName: baseName,
    safeFolder: folder,
  };
}

// ==============================================================================
// WEBHOOK SIGNATURE VERIFICATION (HMAC-SHA256 + CONSTANT-TIME COMPARE)
// ==============================================================================

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase().replace(/^sha256=/, '');
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function verifyWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret: string | null | undefined;
  timestampHeader?: string | null;
  maxAgeSeconds?: number;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!params.secret) {
    return { ok: false, error: 'Webhook verification secret is not configured' };
  }
  if (!params.signatureHeader) {
    return { ok: false, error: 'Missing webhook signature header' };
  }

  if (params.timestampHeader) {
    const ts = Number(params.timestampHeader);
    const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
    const maxAge = params.maxAgeSeconds ?? 300;
    if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > maxAge) {
      return { ok: false, error: 'Webhook timestamp expired or invalid' };
    }
  }

  const providedBytes = hexToBytes(params.signatureHeader);
  if (!providedBytes) {
    return { ok: false, error: 'Malformed webhook signature format' };
  }

  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(params.secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSig = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(params.rawBody))
  );

  if (!timingSafeEqualBytes(providedBytes, expectedSig)) {
    return { ok: false, error: 'Invalid webhook signature' };
  }

  return { ok: true };
}

export const PaymentWebhookPayloadSchema = z
  .object({
    event: z.enum(['payment.completed', 'payment.failed', 'invoice.paid']),
    transactionId: safeId.optional(),
    invoiceId: safeId.optional(),
    utr: safeId.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.transactionId || v.invoiceId), {
    message: 'transactionId or invoiceId is required',
  });
