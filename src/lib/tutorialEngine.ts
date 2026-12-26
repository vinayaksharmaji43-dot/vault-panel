/**
 * Interactive User Onboarding & Website Guide Engine
 * Pure TypeScript (compatible with Browser, Node.js server.mjs, and Cloudflare Workers).
 */

import { z } from 'zod';
import { containsXssVector } from './validation.ts';

export type TutorialPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface TutorialStep {
  id: string;
  title: string;
  description: string;
  selector: string;
  placement?: TutorialPlacement;
  route?: string;
  enabled?: boolean;
}

export interface TutorialConfig {
  enabled: boolean;
  version: number;
  updatedAt: string;
  steps: TutorialStep[];
}

export interface UserTutorialStatus {
  completed: boolean;
  skipped: boolean;
  completedAt: string | null;
  updatedAt: string | null;
}

export const DEFAULT_TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to SMM Zone! 🚀',
    description:
      'Namaste! SMM Zone dashboard mein aapka swagat hai. Chaliye 1 minute mein dekhte hain ki wallet recharge, services explore, aur order place kaise karte hain.',
    selector: '',
    placement: 'center',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'wallet-balance',
    title: 'Available Wallet Balance 💰',
    description:
      'Yahan upar aapko apna current wallet balance dikhta hai. Koi bhi service order karne ke liye aapke wallet mein balance hona zaroori hai.',
    selector: '[data-tour="wallet-balance"]',
    placement: 'bottom',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'add-funds',
    title: 'Add Funds (UPI / Payment) 💳',
    description:
      'Wallet mein paise add karne ke liye "Add Funds" par click karein. Aap UPI QR ya payment gateway se instant balance top-up kar sakte hain.',
    selector: '[data-tour="add-funds"]',
    placement: 'bottom',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'all-services',
    title: 'All Services Catalog ✨',
    description:
      'Yahan aapko Instagram, YouTube, Telegram, Facebook aur sabhi social media services ki complete list milti hai.',
    selector: '[data-tour="all-services"]',
    placement: 'bottom',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'service-details',
    title: 'Service Details & Pricing 📊',
    description:
      'Har service card par aapko Service Name, Rate per 1K, aur Min – Max quantity dikhti hai, taaki aap order se pehle sab kuch check kar sakein.',
    selector: '[data-tour="service-details"], [data-tour="popular-categories"]',
    placement: 'top',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'new-order',
    title: 'Place a New Order 🚀',
    description:
      '"Order Now" par click karke aap apni pasand ki service select kar sakte hain, target link aur quantity daal kar instant order place kar sakte hain.',
    selector: '[data-tour="new-order"], [data-tour="quick-search"]',
    placement: 'right',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'my-orders',
    title: 'My Orders & Tracking 📦',
    description:
      'Apne sabhi placed orders aur unki live progress check karne ke liye "My Orders" section ka use karein.',
    selector: '[data-tour="my-orders"]',
    placement: 'bottom',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'order-status',
    title: 'Live Order Status Updates 🔄',
    description:
      'Yahan aapko har order ka status dikhta hai: Pending (queue mein), Processing (chal raha hai), Completed (poora hua), Cancelled ya Failed (refunded).',
    selector: '[data-tour="recent-orders"]',
    placement: 'top',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'support-help',
    title: 'Help & Support Center 💬',
    description:
      'Kisi bhi order ya payment mein help chahiye? Yahan se aap Support Ticket open kar sakte hain, FAQ dekh sakte hain, ya Website Guide dubara chala sakte hain.',
    selector: '[data-tour="support-help"]',
    placement: 'top',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'user-profile',
    title: 'Account & Profile Settings 👤',
    description:
      'Yahan click karke aap apni profile details, account info, aur notification settings manage kar sakte hain.',
    selector: '[data-tour="user-profile"]',
    placement: 'bottom',
    route: '/dashboard',
    enabled: true,
  },
  {
    id: 'finish',
    title: "You're All Set! 🎉",
    description:
      'Badhai ho! Ab aap SMM Zone use karne ke liye bilkul ready hain. Zaroorat padne par Help section mein "Website Guide" se is tutorial ko kabhi bhi dubara dekh sakte hain.',
    selector: '',
    placement: 'center',
    route: '/dashboard',
    enabled: true,
  },
];

export function getDefaultTutorialConfig(): TutorialConfig {
  return {
    enabled: true,
    version: 1,
    updatedAt: new Date(0).toISOString(),
    steps: DEFAULT_TUTORIAL_STEPS.map((s) => ({ ...s })),
  };
}

const cleanSafeString = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`)
    .refine((v) => !containsXssVector(v), `${label} contains unsafe content`);

export const TutorialStepSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1, 'Step ID is required')
      .max(64, 'Step ID is too long')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Step ID must be alphanumeric with - or _'),
    title: cleanSafeString(1, 120, 'Step title'),
    description: cleanSafeString(1, 600, 'Step description'),
    selector: z
      .string()
      .trim()
      .max(240, 'Selector is too long')
      .refine((v) => !containsXssVector(v), 'Selector contains unsafe content')
      .default(''),
    placement: z
      .enum(['auto', 'top', 'bottom', 'left', 'right', 'center'])
      .optional()
      .default('auto'),
    route: z
      .string()
      .trim()
      .max(120)
      .refine((v) => !v || v.startsWith('/'), 'Route must start with /')
      .refine((v) => !containsXssVector(v), 'Route contains unsafe content')
      .optional()
      .default('/dashboard'),
    enabled: z.boolean().optional().default(true),
  })
  .strict();

export const TutorialConfigSchema = z
  .object({
    enabled: z.boolean(),
    version: z.number().int().min(1).max(100000).optional().default(1),
    updatedAt: z.string().max(64).optional(),
    steps: z.array(TutorialStepSchema).min(1, 'At least one tutorial step is required').max(40),
  })
  .strict();

export const TutorialStatusUpdateSchema = z
  .object({
    action: z.enum(['complete', 'skip']),
  })
  .strict();

export function normalizeTutorialConfig(raw: unknown): TutorialConfig {
  const parsed = TutorialConfigSchema.safeParse(raw);
  if (!parsed.success) {
    return getDefaultTutorialConfig();
  }
  return {
    enabled: parsed.data.enabled,
    version: parsed.data.version ?? 1,
    updatedAt: parsed.data.updatedAt || new Date().toISOString(),
    steps: parsed.data.steps.map((step) => ({
      ...step,
      placement: step.placement || 'auto',
      route: step.route || '/dashboard',
      enabled: step.enabled !== false,
    })),
  };
}

export interface TutorialDbEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
}

function getBaseAndHeaders(env: TutorialDbEnv): { baseUrl: string; headers: Record<string, string> } | null {
  const baseUrl = (env.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = (env.supabaseKey || '').trim();
  if (!baseUrl || !key) return null;
  const headers: Record<string, string> = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (!key.startsWith('sb_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return { baseUrl, headers };
}

function getUserTutorialKey(uid: string): string {
  return `tutorial_user_${uid}`;
}

export async function getUserTutorialStatus(
  env: TutorialDbEnv,
  callerUid: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const key = getUserTutorialKey(callerUid);
  const res = await fetch(
    `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.${encodeURIComponent(key)}&select=value`,
    { headers: cfg.headers }
  );
  if (!res.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to load tutorial status' } };
  }
  const rows = (await res.json()) as Array<{ value?: Partial<UserTutorialStatus> }>;
  const val = rows?.[0]?.value;
  const status: UserTutorialStatus = {
    completed: val?.completed === true,
    skipped: val?.skipped === true,
    completedAt: typeof val?.completedAt === 'string' ? val.completedAt : null,
    updatedAt: typeof val?.updatedAt === 'string' ? val.updatedAt : null,
  };
  return { statusCode: 200, body: { status: 'success', data: status } };
}

export async function saveUserTutorialStatus(
  env: TutorialDbEnv,
  callerUid: string,
  action: 'complete' | 'skip'
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cfg = getBaseAndHeaders(env);
  if (!cfg) {
    return { statusCode: 503, body: { status: 'error', error: 'Database service unavailable' } };
  }
  const nowIso = new Date().toISOString();
  const key = getUserTutorialKey(callerUid);

  // Preserve original completion timestamp if already completed
  let existingCompletedAt: string | null = null;
  try {
    const existingRes = await fetch(
      `${cfg.baseUrl}/rest/v1/admin_settings?key=eq.${encodeURIComponent(key)}&select=value`,
      { headers: cfg.headers }
    );
    if (existingRes.ok) {
      const rows = (await existingRes.json()) as Array<{ value?: Partial<UserTutorialStatus> }>;
      if (typeof rows?.[0]?.value?.completedAt === 'string') {
        existingCompletedAt = rows[0].value.completedAt;
      }
    }
  } catch {
    // non-fatal
  }

  const nextStatus: UserTutorialStatus = {
    completed: true,
    skipped: action === 'skip',
    completedAt: existingCompletedAt || nowIso,
    updatedAt: nowIso,
  };

  const upsertRes = await fetch(`${cfg.baseUrl}/rest/v1/admin_settings?on_conflict=key`, {
    method: 'POST',
    headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key, value: nextStatus, updated_at: nowIso }]),
  });

  if (!upsertRes.ok) {
    return { statusCode: 502, body: { status: 'error', error: 'Failed to save tutorial status' } };
  }

  return { statusCode: 200, body: { status: 'success', data: nextStatus } };
}
