/**
 * SastaSMS APPs OTP Engine
 * Pure TypeScript (safe for Cloudflare Workers & Node.js server.mjs).
 *
 * - Fetches virtual number services & countries from SastaSMS (`handler_api.php`)
 * - Applies 80% commission markup (`Selling Price = Provider Cost * 1.80`)
 * - Enforces Admin Approval: Admin sees ALL services; users see ONLY approved services
 * - Performs atomic optimistic-locked wallet deductions & automatic refunds in Supabase
 */

import {
  ceilTo2Decimals,
  roundTo2Decimals,
  SASTASMS_MARKUP_MULTIPLIER,
  SASTASMS_MARKUP_PERCENT,
} from './pricingCore.ts';

export const DEFAULT_SASTASMS_API_URL = 'https://sastasms.pro/stubs/handler_api.php';
export const OTP_CATALOG_SETTING_KEY = 'sastasms_otp_catalog';
export const OTP_ORDERS_SETTING_KEY = 'sastasms_otp_orders';
const MAX_STORED_OTP_ORDERS = 500;

export interface SastaSmsEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
  sastaSmsApiUrl?: string;
  sastaSmsApiKey?: string;
}

export interface OtpCountryItem {
  code: string;
  name: string;
  flag: string;
}

export interface OtpServiceCatalogItem {
  code: string;
  name: string;
  providerCost: number;
  sellingPrice: number;
  available: number;
  multiSms: boolean;
  expiresIn: number;
  approved: boolean;
  updatedAt: string;
}

export interface OtpCatalogStore {
  services: OtpServiceCatalogItem[];
  countries: OtpCountryItem[];
  lastSyncedAt: string | null;
  providerBalance?: number;
}

export interface OtpOrderRecord {
  id: string;
  activationId: string;
  userId: string;
  userEmail: string;
  serviceCode: string;
  serviceName: string;
  countryCode: string;
  countryName: string;
  countryFlag?: string;
  phoneNumber: string;
  providerCost: number;
  sellingPrice: number;
  profit: number;
  markupPercent: number;
  status: 'waiting' | 'received' | 'completed' | 'cancelled' | 'expired';
  smsCode: string | null;
  smsText: string | null;
  cancelLockSeconds: number;
  expiresAt: string;
  refunded: boolean;
  createdAt: string;
  updatedAt: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function calculateOtpSellingPrice(providerCostINR: number): number {
  const safeCost = Math.max(0, Number(providerCostINR) || 0);
  return ceilTo2Decimals(safeCost * SASTASMS_MARKUP_MULTIPLIER);
}

async function supabaseRest(
  env: SastaSmsEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase database is not configured on the server.');
  }
  const baseUrl = env.supabaseUrl.replace(/\/+$/, '');
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.supabaseKey);
  if (!env.supabaseKey.startsWith('sb_')) {
    headers.set('Authorization', `Bearer ${env.supabaseKey}`);
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
}

async function readSetting<T>(env: SastaSmsEnv, key: string, fallback: T): Promise<T> {
  try {
    const res = await supabaseRest(
      env,
      `admin_settings?key=eq.${encodeURIComponent(key)}&select=value`
    );
    if (!res.ok) return fallback;
    const rows = (await res.json()) as Array<{ value?: T }>;
    return rows?.[0]?.value ?? fallback;
  } catch {
    return fallback;
  }
}

async function writeSetting(env: SastaSmsEnv, key: string, value: unknown): Promise<void> {
  const res = await supabaseRest(env, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key,
      value,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(txt || `Failed saving ${key} to Supabase.`);
  }
}

async function callSastaSms(
  env: SastaSmsEnv,
  action: string,
  params: Record<string, string | number | undefined> = {}
): Promise<{ rawText: string; json: Record<string, any> | null }> {
  if (!env.sastaSmsApiKey) {
    throw new Error('SastaSMS API key is not configured on the backend server.');
  }
  const baseUrl = (env.sastaSmsApiUrl || DEFAULT_SASTASMS_API_URL).trim();
  const qs = new URLSearchParams();
  qs.set('api_key', env.sastaSmsApiKey);
  qs.set('action', action);
  qs.set('format', 'json');
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  }

  const res = await fetch(`${baseUrl}?${qs.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${env.sastaSmsApiKey}`,
      'X-API-Key': env.sastaSmsApiKey,
    },
  });

  const rawText = (await res.text()).trim();
  let json: Record<string, any> | null = null;
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && typeof parsed === 'object') {
      json = parsed;
    }
  } catch {
    json = null;
  }

  if (!res.ok && !json) {
    throw new Error(rawText || `SastaSMS API returned HTTP ${res.status}`);
  }

  return { rawText, json };
}

function mapSastaSmsError(codeOrMsg: string, waitSeconds?: number): string {
  const upper = String(codeOrMsg || '').toUpperCase();
  if (upper.includes('NO_NUMBERS')) {
    return 'No virtual numbers currently available for this app & country. Please try another country.';
  }
  if (upper.includes('NO_BALANCE')) {
    return 'OTP provider balance is currently low. Please contact Admin.';
  }
  if (upper.includes('MAX_PRICE_EXCEEDED')) {
    return 'Provider price changed during checkout. Please refresh and try again.';
  }
  if (upper.includes('EARLY_CANCEL_DENIED')) {
    return waitSeconds
      ? `Please wait ${waitSeconds} seconds before cancelling this number.`
      : 'Cannot cancel yet — please wait a few seconds and try again.';
  }
  if (upper.includes('ALREADY_FINISHED') || upper.includes('ALREADY_CANCELLED')) {
    return 'This activation has already been finalized.';
  }
  if (upper.includes('RATE_LIMIT')) {
    return 'Provider rate limit reached. Please wait a moment and retry.';
  }
  if (upper.includes('BAD_KEY') || upper.includes('UNAUTHORIZED')) {
    return 'SastaSMS API key authentication failed on server.';
  }
  return codeOrMsg || 'SastaSMS provider request failed.';
}

export async function readOtpCatalog(env: SastaSmsEnv): Promise<OtpCatalogStore> {
  const stored = await readSetting<Partial<OtpCatalogStore>>(env, OTP_CATALOG_SETTING_KEY, {});
  const rawServices = Array.isArray(stored?.services) ? stored.services : [];
  return {
    services: rawServices.map((s) => ({
      ...s,
      sellingPrice: calculateOtpSellingPrice(s.providerCost),
    })),
    countries: Array.isArray(stored?.countries) ? stored.countries : [],
    lastSyncedAt: stored?.lastSyncedAt || null,
    providerBalance:
      typeof stored?.providerBalance === 'number' ? stored.providerBalance : undefined,
  };
}

export async function fetchSastaSmsBalance(env: SastaSmsEnv): Promise<number> {
  const { rawText, json } = await callSastaSms(env, 'getBalance');
  if (json && typeof json.balance !== 'undefined') {
    return round2(Number(json.balance));
  }
  if (rawText.startsWith('ACCESS_BALANCE:')) {
    return round2(Number(rawText.split(':')[1] || 0));
  }
  throw new Error(mapSastaSmsError(json?.message || json?.error || rawText));
}

/**
 * Admin Action: Sync ALL services & countries from SastaSMS into Supabase,
 * applying +80% commission markup while preserving existing `approved` flags.
 */
export async function syncSastaSmsCatalog(
  env: SastaSmsEnv
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const [existingCatalog, servicesRes, countriesRes, balance] = await Promise.all([
    readOtpCatalog(env),
    callSastaSms(env, 'getServicesList'),
    callSastaSms(env, 'getCountries'),
    fetchSastaSmsBalance(env).catch(() => undefined),
  ]);

  const approvedMap = new Map<string, boolean>();
  for (const prev of existingCatalog.services) {
    approvedMap.set(prev.code, Boolean(prev.approved));
  }

  const rawServicesObj =
    servicesRes.json?.services && typeof servicesRes.json.services === 'object'
      ? servicesRes.json.services
      : {};

  const nowIso = new Date().toISOString();
  const nextServices: OtpServiceCatalogItem[] = [];

  for (const [key, val] of Object.entries(rawServicesObj)) {
    const entry = val as Record<string, any>;
    const code = String(entry?.code || key).trim();
    if (!code) continue;
    const providerCost = round2(Number(entry?.price || 0));
    const sellingPrice = calculateOtpSellingPrice(providerCost);

    nextServices.push({
      code,
      name: String(entry?.name || code).trim(),
      providerCost,
      sellingPrice,
      available: Math.max(0, Number(entry?.available ?? 0) || 0),
      multiSms: Boolean(entry?.multi_sms),
      expiresIn: Number(entry?.expires_in || 1200) || 1200,
      approved: approvedMap.get(code) ?? false, // ONLY admin-approved services appear to users
      updatedAt: nowIso,
    });
  }

  nextServices.sort((a, b) => a.name.localeCompare(b.name));

  const rawCountriesObj =
    countriesRes.json?.countries && typeof countriesRes.json.countries === 'object'
      ? countriesRes.json.countries
      : {};

  const nextCountries: OtpCountryItem[] = Object.entries(rawCountriesObj)
    .map(([key, val]) => {
      const c = val as Record<string, any>;
      return {
        code: String(c?.code || key).trim(),
        name: String(c?.name || key).replace(/_/g, ' ').trim(),
        flag: String(c?.flag || '🌍'),
      };
    })
    .filter((c) => c.code && c.name)
    .sort((a, b) => {
      if (a.code === '22') return -1;
      if (b.code === '22') return 1;
      return a.name.localeCompare(b.name);
    });

  const store: OtpCatalogStore = {
    services: nextServices,
    countries: nextCountries,
    lastSyncedAt: nowIso,
    providerBalance:
      typeof balance === 'number' ? balance : existingCatalog.providerBalance,
  };

  await writeSetting(env, OTP_CATALOG_SETTING_KEY, store);

  const approvedCount = nextServices.filter((s) => s.approved).length;
  return {
    statusCode: 200,
    body: {
      success: true,
      services: nextServices,
      countries: nextCountries,
      lastSyncedAt: nowIso,
      providerBalance: store.providerBalance,
      totalServices: nextServices.length,
      approvedCount,
      markupPercent: SASTASMS_MARKUP_PERCENT,
    },
  };
}

export async function listOtpServicesForAdmin(
  env: SastaSmsEnv
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const catalog = await readOtpCatalog(env);
  if (catalog.services.length === 0 && env.sastaSmsApiKey) {
    return syncSastaSmsCatalog(env);
  }
  const approvedCount = catalog.services.filter((s) => s.approved).length;
  return {
    statusCode: 200,
    body: {
      success: true,
      services: catalog.services,
      countries: catalog.countries,
      lastSyncedAt: catalog.lastSyncedAt,
      providerBalance: catalog.providerBalance,
      totalServices: catalog.services.length,
      approvedCount,
      markupPercent: SASTASMS_MARKUP_PERCENT,
    },
  };
}

export async function setOtpServicesApproval(
  env: SastaSmsEnv,
  input: { code?: string; codes?: string[]; approved: boolean }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const targets = new Set<string>();
  if (input.code) targets.add(String(input.code).trim());
  if (Array.isArray(input.codes)) {
    for (const c of input.codes) {
      if (c) targets.add(String(c).trim());
    }
  }
  if (targets.size === 0) {
    return { statusCode: 400, body: { error: 'At least one service code is required.' } };
  }

  const catalog = await readOtpCatalog(env);
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  const nextServices = catalog.services.map((s) => {
    if (targets.has(s.code)) {
      updatedCount++;
      return { ...s, approved: Boolean(input.approved), updatedAt: nowIso };
    }
    return s;
  });

  if (updatedCount === 0) {
    return { statusCode: 404, body: { error: 'Matching OTP service(s) not found.' } };
  }

  await writeSetting(env, OTP_CATALOG_SETTING_KEY, {
    ...catalog,
    services: nextServices,
  });

  const approvedCount = nextServices.filter((s) => s.approved).length;
  return {
    statusCode: 200,
    body: {
      success: true,
      updatedCount,
      approvedCount,
      services: nextServices,
    },
  };
}

/**
 * User Action: List ONLY Admin-approved OTP services (+80% selling price, no providerCost leaked).
 */
export async function listApprovedOtpServicesForUser(
  env: SastaSmsEnv
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  let catalog = await readOtpCatalog(env);
  if (catalog.services.length === 0 && env.sastaSmsApiKey) {
    await syncSastaSmsCatalog(env).catch(() => undefined);
    catalog = await readOtpCatalog(env);
  }

  const approvedServices = catalog.services
    .filter((s) => s.approved === true)
    .map((s) => ({
      code: s.code,
      name: s.name,
      sellingPrice: s.sellingPrice,
      available: s.available,
      multiSms: s.multiSms,
      expiresIn: s.expiresIn,
    }));

  return {
    statusCode: 200,
    body: {
      success: true,
      services: approvedServices,
      countries: catalog.countries,
      markupPercent: SASTASMS_MARKUP_PERCENT,
    },
  };
}

/**
 * User Action: Fetch live country pricing & stock for an approved service (+80% markup).
 */
export async function getOtpPricesForUserService(
  env: SastaSmsEnv,
  serviceCode: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanCode = String(serviceCode || '').trim();
  if (!cleanCode) {
    return { statusCode: 400, body: { error: 'Service code is required.' } };
  }

  const catalog = await readOtpCatalog(env);
  const service = catalog.services.find((s) => s.code === cleanCode);
  if (!service || !service.approved) {
    return { statusCode: 403, body: { error: 'This OTP service is not available.' } };
  }

  const countryMap = new Map<string, OtpCountryItem>();
  for (const c of catalog.countries) {
    countryMap.set(c.code, c);
  }

  const { json } = await callSastaSms(env, 'getPrices', { service: cleanCode });
  const dataObj = json?.data && typeof json.data === 'object' ? json.data : {};

  const options: Array<{
    countryCode: string;
    countryName: string;
    flag: string;
    sellingPrice: number;
    count: number;
  }> = [];

  for (const [countryCode, servicePrices] of Object.entries(dataObj)) {
    const svcInfo = (servicePrices as Record<string, any>)?.[cleanCode];
    if (!svcInfo) continue;
    const cost = Number(svcInfo.cost ?? svcInfo.price ?? 0);
    const count = Number(svcInfo.count ?? 0);
    if (!Number.isFinite(cost) || cost <= 0 || count <= 0) continue;

    const cMeta = countryMap.get(countryCode);
    const isWildcard = countryCode === '*' || countryCode === '999999' || countryCode.toLowerCase() === 'any';
    options.push({
      countryCode,
      countryName: isWildcard
        ? 'Any Country (Auto)'
        : cMeta?.name || `Country ${countryCode}`,
      flag: isWildcard ? '🌍' : cMeta?.flag || '🌍',
      sellingPrice: calculateOtpSellingPrice(cost),
      count,
    });
  }

  options.sort((a, b) => {
    if (a.countryCode === '22') return -1;
    if (b.countryCode === '22') return 1;
    return a.sellingPrice - b.sellingPrice;
  });

  return {
    statusCode: 200,
    body: {
      success: true,
      serviceCode: cleanCode,
      serviceName: service.name,
      options,
    },
  };
}

async function readOtpOrders(env: SastaSmsEnv): Promise<OtpOrderRecord[]> {
  const stored = await readSetting<{ items?: OtpOrderRecord[] }>(
    env,
    OTP_ORDERS_SETTING_KEY,
    { items: [] }
  );
  return Array.isArray(stored?.items) ? stored.items : [];
}

async function writeOtpOrders(env: SastaSmsEnv, items: OtpOrderRecord[]): Promise<void> {
  await writeSetting(env, OTP_ORDERS_SETTING_KEY, {
    items: items.slice(0, MAX_STORED_OTP_ORDERS),
  });
}

async function deductWalletOptimistic(
  env: SastaSmsEnv,
  userId: string,
  amount: number
): Promise<{ ok: true; newBalance: number } | { ok: false; statusCode: number; error: string }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const walletRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(userId)}&select=*`
    );
    if (!walletRes.ok) {
      return { ok: false, statusCode: 500, error: 'Unable to verify wallet balance.' };
    }
    const rows = (await walletRes.json()) as Array<{
      available_balance: number | string;
      total_spending: number | string;
    }>;
    const current = rows?.[0];
    const currentAvailable = Number(current?.available_balance || 0);
    const currentSpending = Number(current?.total_spending || 0);

    if (!current || currentAvailable < amount) {
      return {
        ok: false,
        statusCode: 402,
        error: `Insufficient wallet balance. Need ₹${amount.toFixed(2)}, available ₹${currentAvailable.toFixed(2)}.`,
      };
    }

    const nextBalance = round2(currentAvailable - amount);
    const nextSpending = round2(currentSpending + amount);
    const rawMatch = encodeURIComponent(String(current.available_balance));
    const patchRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(userId)}&available_balance=eq.${rawMatch}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          available_balance: nextBalance,
          total_spending: nextSpending,
          updated_at: new Date().toISOString(),
        }),
      }
    );

    if (patchRes.ok) {
      const patched = (await patchRes.json()) as Array<{ available_balance: number }>;
      if (patched && patched.length > 0) {
        return { ok: true, newBalance: round2(Number(patched[0].available_balance)) };
      }
    }
  }
  return {
    ok: false,
    statusCode: 409,
    error: 'Wallet balance changed during checkout. Please try again.',
  };
}

async function refundWallet(
  env: SastaSmsEnv,
  userId: string,
  amount: number,
  description: string,
  orderId: string
): Promise<number> {
  let newBalance = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const walletRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(userId)}&select=*`
    );
    if (!walletRes.ok) break;
    const rows = (await walletRes.json()) as Array<{
      available_balance: number | string;
      total_spending: number | string;
    }>;
    const current = rows?.[0];
    if (!current) break;

    const currentAvailable = Number(current.available_balance || 0);
    const currentSpending = Number(current.total_spending || 0);
    const nextBalance = round2(currentAvailable + amount);
    const nextSpending = Math.max(0, round2(currentSpending - amount));
    const rawMatch = encodeURIComponent(String(current.available_balance));

    const patchRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(userId)}&available_balance=eq.${rawMatch}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          available_balance: nextBalance,
          total_spending: nextSpending,
          updated_at: new Date().toISOString(),
        }),
      }
    );
    if (patchRes.ok) {
      const patched = (await patchRes.json()) as Array<{ available_balance: number }>;
      if (patched && patched.length > 0) {
        newBalance = round2(Number(patched[0].available_balance));
        break;
      }
    }
  }

  const txId = `TX-OTP-RF-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  await supabaseRest(env, 'transactions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([
      {
        id: txId,
        user_id: userId,
        type: 'refund',
        amount,
        status: 'Completed',
        description: `${description} • Updated Balance: ₹${newBalance.toFixed(2)}`,
        order_id: orderId,
        created_at: new Date().toISOString(),
      },
    ]),
  }).catch(() => undefined);

  return newBalance;
}

async function updateOtpOrderTransactionStatus(
  env: SastaSmsEnv,
  orderId: string,
  status: 'Pending' | 'Completed' | 'Failed'
): Promise<void> {
  await supabaseRest(
    env,
    `transactions?order_id=eq.${encodeURIComponent(orderId)}&type=eq.order`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status }),
    }
  ).catch(() => undefined);
}

/**
 * User Action: Purchase a virtual number for an approved service & country (+45% commission).
 */
export async function buyOtpNumber(
  env: SastaSmsEnv,
  input: {
    userId: string;
    userEmail?: string;
    serviceCode: string;
    countryCode: string;
  }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const serviceCode = String(input.serviceCode || '').trim();
  const countryCode = String(input.countryCode || '22').trim();
  if (!serviceCode) {
    return { statusCode: 400, body: { error: 'Please select an app service.' } };
  }

  const catalog = await readOtpCatalog(env);
  const service = catalog.services.find((s) => s.code === serviceCode);
  if (!service || !service.approved) {
    return { statusCode: 403, body: { error: 'Selected OTP service is not approved.' } };
  }

  const countryInfo = catalog.countries.find((c) => c.code === countryCode);

  // Check authoritative live price for chosen country when possible
  let authoritativeCost = service.providerCost;
  try {
    const priceRes = await callSastaSms(env, 'getPrices', {
      service: serviceCode,
      country: countryCode,
    });
    const liveEntry = priceRes.json?.data?.[countryCode]?.[serviceCode];
    const liveCost = Number(liveEntry?.cost ?? liveEntry?.price ?? 0);
    if (Number.isFinite(liveCost) && liveCost > 0) {
      authoritativeCost = round2(liveCost);
    }
  } catch {
    // Fallback to catalog baseline price
  }

  const sellingPrice = calculateOtpSellingPrice(authoritativeCost);
  if (sellingPrice <= 0) {
    return { statusCode: 400, body: { error: 'Invalid service pricing.' } };
  }

  // 1. Deduct selling price atomically before calling SastaSMS
  const debit = await deductWalletOptimistic(env, input.userId, sellingPrice);
  if (!debit.ok) {
    return { statusCode: debit.statusCode, body: { error: debit.error } };
  }

  const orderId = `OTP-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  // 2. Request number from SastaSMS
  let activationId = '';
  let phoneNumber = '';
  let cancelLockSeconds = 0;
  let expiresIn = service.expiresIn || 1200;
  let actualProviderCost = authoritativeCost;

  try {
    const maxPrice = ceilTo2Decimals(authoritativeCost * 1.15);
    const { rawText, json } = await callSastaSms(env, 'getNumber', {
      service: serviceCode,
      country: countryCode,
      maxPrice,
    });

    if (
      json &&
      (json.status === 'OK' ||
        json.activation_id ||
        json.activationId ||
        json.id ||
        json.phone_number ||
        json.phoneNumber ||
        json.phone)
    ) {
      activationId = String(
        json.activation_id ?? json.activationId ?? json.id ?? json.order_id ?? ''
      ).trim();
      phoneNumber = String(
        json.phone_number ?? json.phoneNumber ?? json.phone ?? json.number ?? ''
      ).trim();
      const rawLock =
        json.cancel_lock ??
        json.cancelLock ??
        json.cancel_lock_seconds ??
        json.lock_seconds ??
        json.can_cancel_in;
      const parsedLock = rawLock !== undefined && rawLock !== null ? Number(rawLock) : NaN;
      cancelLockSeconds =
        Number.isFinite(parsedLock) && parsedLock > 0 ? Math.ceil(parsedLock) : 120;
      expiresIn = Number(json.expires_in ?? json.expiresIn ?? expiresIn) || 1200;
      if (Number(json.cost ?? json.price ?? 0) > 0) {
        actualProviderCost = round2(Number(json.cost ?? json.price));
      }
    } else if (rawText.startsWith('ACCESS_NUMBER:')) {
      const parts = rawText.split(':');
      activationId = String(parts[1] || '').trim();
      phoneNumber = String(parts[2] || '').trim();
      cancelLockSeconds = 120;
    } else {
      const errMsg = mapSastaSmsError(
        String(json?.error || json?.message || json?.status || rawText),
        Number(json?.wait_seconds || 0) || undefined
      );
      throw new Error(errMsg);
    }

    if (!activationId || !phoneNumber) {
      throw new Error('Provider did not return a valid phone number.');
    }
  } catch (err: any) {
    // Compensate immediately if number allocation failed
    const restoredBalance = await refundWallet(
      env,
      input.userId,
      sellingPrice,
      `OTP Allocation Reversal (${service.name})`,
      orderId
    );
    return {
      statusCode: 400,
      body: {
        error: err?.message || 'Unable to allocate virtual number.',
        remainingBalance: restoredBalance,
      },
    };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + expiresIn * 1000).toISOString();
  const profit = roundTo2Decimals(sellingPrice - actualProviderCost);

  const record: OtpOrderRecord = {
    id: orderId,
    activationId,
    userId: input.userId,
    userEmail: input.userEmail || '',
    serviceCode,
    serviceName: service.name,
    countryCode,
    countryName: countryInfo?.name || `Country ${countryCode}`,
    countryFlag: countryInfo?.flag || '🌍',
    phoneNumber,
    providerCost: actualProviderCost,
    sellingPrice,
    profit,
    markupPercent: SASTASMS_MARKUP_PERCENT,
    status: 'waiting',
    smsCode: null,
    smsText: null,
    cancelLockSeconds,
    expiresAt,
    refunded: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const existingOrders = await readOtpOrders(env);
  await writeOtpOrders(env, [record, ...existingOrders]);

  const txId = `TX-OTP-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  await supabaseRest(env, 'transactions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([
      {
        id: txId,
        user_id: input.userId,
        type: 'order',
        amount: sellingPrice,
        status: 'Pending',
        description: `APPs OTP: ${service.name} (${phoneNumber}) • Updated Balance: ₹${debit.newBalance.toFixed(2)}`,
        order_id: orderId,
        created_at: nowIso,
      },
    ]),
  }).catch(() => undefined);

  return {
    statusCode: 201,
    body: {
      success: true,
      order: sanitizeUserOtpOrder(record),
      remainingBalance: debit.newBalance,
    },
  };
}

function sanitizeUserOtpOrder(o: OtpOrderRecord) {
  const effectiveLockSec =
    typeof o.cancelLockSeconds === 'number' && o.cancelLockSeconds > 0
      ? o.cancelLockSeconds
      : 120;
  const createdMs = Date.parse(o.createdAt);
  const expiresMs = Date.parse(o.expiresAt);
  const now = Date.now();
  const remainingCancelLockSeconds =
    o.status === 'waiting' && Number.isFinite(createdMs)
      ? Math.max(0, Math.ceil((createdMs + effectiveLockSec * 1000 - now) / 1000))
      : 0;
  const remainingExpirySeconds =
    (o.status === 'waiting' || o.status === 'received') && Number.isFinite(expiresMs)
      ? Math.max(0, Math.floor((expiresMs - now) / 1000))
      : 0;

  return {
    id: o.id,
    activationId: o.activationId,
    serviceCode: o.serviceCode,
    serviceName: o.serviceName,
    countryCode: o.countryCode,
    countryName: o.countryName,
    countryFlag: o.countryFlag || '🌍',
    phoneNumber: o.phoneNumber,
    sellingPrice: o.sellingPrice,
    status: o.status,
    smsCode: o.smsCode,
    smsText: o.smsText,
    cancelLockSeconds: effectiveLockSec,
    remainingCancelLockSeconds,
    remainingExpirySeconds,
    expiresAt: o.expiresAt,
    refunded: o.refunded,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

export async function listUserOtpOrders(
  env: SastaSmsEnv,
  userId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const all = await readOtpOrders(env);
  const mine = all.filter((o) => o.userId === userId).map(sanitizeUserOtpOrder);
  return {
    statusCode: 200,
    body: { success: true, orders: mine },
  };
}

export async function listAdminOtpOrders(
  env: SastaSmsEnv
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const all = await readOtpOrders(env);
  return {
    statusCode: 200,
    body: { success: true, orders: all.slice(0, 100) },
  };
}

/**
 * User Action: Poll SastaSMS `getStatus` for incoming SMS code (auto-refunds on expiry/cancel).
 */
export async function checkOtpOrderStatus(
  env: SastaSmsEnv,
  userId: string,
  orderId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const orders = await readOtpOrders(env);
  const idx = orders.findIndex((o) => o.id === orderId && o.userId === userId);
  if (idx === -1) {
    return { statusCode: 404, body: { error: 'OTP order not found.' } };
  }

  const order = orders[idx];
  if (['completed', 'cancelled', 'expired'].includes(order.status)) {
    return { statusCode: 200, body: { success: true, order: sanitizeUserOtpOrder(order) } };
  }

  const { rawText, json } = await callSastaSms(env, 'getStatus', {
    id: order.activationId,
  });

  const nowIso = new Date().toISOString();
  let nextOrder: OtpOrderRecord = { ...order, updatedAt: nowIso };
  let remainingBalance: number | undefined;

  const jsonStatus = String(json?.status || '').toLowerCase();
  const errUpper = String(json?.error || json?.message || rawText || '').toUpperCase();
  const isNoActivation = errUpper.includes('NO_ACTIVATION') || errUpper.includes('ORDER NOT FOUND');
  const extractedCode =
    json?.code || json?.sms?.code || (rawText.startsWith('STATUS_OK:') ? rawText.split(':').slice(1).join(':') : null);
  const extractedText = json?.sms?.text || json?.text || (extractedCode ? `OTP Code: ${extractedCode}` : null);

  if (extractedCode || jsonStatus === 'completed' || rawText.startsWith('STATUS_OK:')) {
    nextOrder.status = 'received';
    nextOrder.smsCode = extractedCode ? String(extractedCode).trim() : nextOrder.smsCode;
    nextOrder.smsText = extractedText ? String(extractedText).trim() : nextOrder.smsText;
    await updateOtpOrderTransactionStatus(env, nextOrder.id, 'Completed');
  } else if (jsonStatus === 'cancelled' || rawText === 'STATUS_CANCEL') {
    nextOrder.status = 'cancelled';
  } else if (jsonStatus === 'expired' || Date.now() > Date.parse(order.expiresAt)) {
    nextOrder.status = 'expired';
  } else if (isNoActivation) {
    // Double-check via getOrders before cancelling in case activation_id vs order_id differed or propagation lagged
    try {
      const ordersRes = await callSastaSms(env, 'getOrders');
      const list = Array.isArray(ordersRes.json?.orders) ? ordersRes.json.orders : [];
      const match = list.find(
        (o: any) =>
          String(o.activation_id || '') === String(order.activationId) ||
          String(o.order_id || '') === String(order.activationId) ||
          (String(o.phone_number || o.number || '') === String(order.phoneNumber) &&
            o.service_code === order.serviceCode)
      );
      if (match) {
        if (match.activation_id) {
          nextOrder.activationId = String(match.activation_id).trim();
        }
        const mStatus = String(match.status || '').toLowerCase();
        const mCode = match.code || match.sms_code;
        if (mCode) {
          nextOrder.status = 'received';
          nextOrder.smsCode = String(mCode).trim();
          nextOrder.smsText = match.text ? String(match.text).trim() : `OTP Code: ${mCode}`;
          await updateOtpOrderTransactionStatus(env, nextOrder.id, 'Completed');
        } else if (mStatus === 'cancelled') {
          nextOrder.status = 'cancelled';
        } else if (mStatus === 'expired') {
          nextOrder.status = 'expired';
        }
      } else if (Date.now() - Date.parse(order.createdAt) > 30_000) {
        nextOrder.status = 'cancelled';
      }
    } catch {
      if (Date.now() - Date.parse(order.createdAt) > 30_000) {
        nextOrder.status = 'cancelled';
      }
    }
  }

  // Auto-refund if cancelled or expired without receiving an SMS
  if (
    (nextOrder.status === 'cancelled' || nextOrder.status === 'expired') &&
    !nextOrder.refunded &&
    !nextOrder.smsCode
  ) {
    remainingBalance = await refundWallet(
      env,
      userId,
      nextOrder.sellingPrice,
      `OTP ${nextOrder.status === 'expired' ? 'Expired' : 'Cancelled'} Refund (${nextOrder.serviceName})`,
      nextOrder.id
    );
    nextOrder.refunded = true;
    await updateOtpOrderTransactionStatus(env, nextOrder.id, 'Failed');
  }

  orders[idx] = nextOrder;
  await writeOtpOrders(env, orders);

  return {
    statusCode: 200,
    body: {
      success: true,
      order: sanitizeUserOtpOrder(nextOrder),
      ...(typeof remainingBalance === 'number' ? { remainingBalance } : {}),
    },
  };
}

/**
 * User Action: Cancel (refund), Finish, or Request Next SMS on an active number.
 */
export async function performOtpOrderAction(
  env: SastaSmsEnv,
  userId: string,
  orderId: string,
  action: 'cancel' | 'finish' | 'retry'
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const orders = await readOtpOrders(env);
  const idx = orders.findIndex((o) => o.id === orderId && o.userId === userId);
  if (idx === -1) {
    return { statusCode: 404, body: { error: 'OTP order not found.' } };
  }

  const order = orders[idx];
  if (action === 'cancel' && (order.smsCode || order.status === 'received' || order.status === 'completed')) {
    return {
      statusCode: 400,
      body: { error: 'Cannot cancel or refund after an OTP code has already been received.' },
    };
  }
  if (order.status === 'cancelled' || order.status === 'expired') {
    if (!order.refunded && !order.smsCode) {
      const remainingBalance = await refundWallet(
        env,
        userId,
        order.sellingPrice,
        `OTP ${order.status === 'expired' ? 'Expired' : 'Cancelled'} Refund (${order.serviceName})`,
        order.id
      );
      orders[idx] = { ...order, refunded: true, updatedAt: new Date().toISOString() };
      await writeOtpOrders(env, orders);
      await updateOtpOrderTransactionStatus(env, order.id, 'Failed');
      return {
        statusCode: 200,
        body: { success: true, order: sanitizeUserOtpOrder(orders[idx]), remainingBalance },
      };
    }
    return { statusCode: 200, body: { success: true, order: sanitizeUserOtpOrder(order) } };
  }

  const statusCodeMap: Record<'cancel' | 'finish' | 'retry', string> = {
    cancel: '8',
    finish: '6',
    retry: '3',
  };

  let effectiveActivationId = order.activationId;
  let { rawText, json } = await callSastaSms(env, 'setStatus', {
    id: effectiveActivationId,
    status: statusCodeMap[action],
  });

  let jsonStatus = String(json?.status || '').toUpperCase();
  let errCode = String(json?.error || json?.message || rawText || '').toUpperCase();

  if (errCode.includes('NO_ACTIVATION') || errCode.includes('ORDER NOT FOUND')) {
    try {
      const ordersRes = await callSastaSms(env, 'getOrders');
      const list = Array.isArray(ordersRes.json?.orders) ? ordersRes.json.orders : [];
      const match = list.find(
        (o: any) =>
          String(o.activation_id || '') === String(order.activationId) ||
          String(o.order_id || '') === String(order.activationId) ||
          (String(o.phone_number || o.number || '') === String(order.phoneNumber) &&
            o.service_code === order.serviceCode)
      );
      if (match?.activation_id && String(match.activation_id) !== String(effectiveActivationId)) {
        effectiveActivationId = String(match.activation_id).trim();
        const retryRes = await callSastaSms(env, 'setStatus', {
          id: effectiveActivationId,
          status: statusCodeMap[action],
        });
        rawText = retryRes.rawText;
        json = retryRes.json;
        jsonStatus = String(json?.status || '').toUpperCase();
        errCode = String(json?.error || json?.message || rawText || '').toUpperCase();
      }
    } catch {
      // continue to normal handling below
    }
  }

  if (errCode.includes('EARLY_CANCEL_DENIED')) {
    const elapsedSec = Math.floor((Date.now() - Date.parse(order.createdAt)) / 1000);
    const effectiveLock = order.cancelLockSeconds > 0 ? order.cancelLockSeconds : 120;
    const lockFallback = Math.max(0, effectiveLock - elapsedSec);
    const waitSec = Number(json?.wait_seconds || 0) || (lockFallback > 0 ? lockFallback : undefined);
    return {
      statusCode: 400,
      body: { error: mapSastaSmsError('EARLY_CANCEL_DENIED', waitSec), waitSeconds: waitSec },
    };
  }

  const isNoActivation =
    errCode.includes('NO_ACTIVATION') || errCode.includes('ORDER NOT FOUND');

  // If SastaSMS says NO_ACTIVATION during cancel, verify via getStatus first; if no SMS arrived,
  // treat as already cancelled/expired on SastaSMS and refund the user cleanly.
  let treatNoActivationAsCancelled = false;
  if (action === 'cancel' && isNoActivation) {
    try {
      const statusCheck = await callSastaSms(env, 'getStatus', { id: effectiveActivationId });
      const receivedCode =
        statusCheck.json?.code ||
        statusCheck.json?.sms?.code ||
        (statusCheck.rawText.startsWith('STATUS_OK:')
          ? statusCheck.rawText.split(':').slice(1).join(':')
          : null);
      if (receivedCode) {
        const nowIso = new Date().toISOString();
        const completedOrder: OtpOrderRecord = {
          ...order,
          activationId: effectiveActivationId,
          status: 'received',
          smsCode: String(receivedCode).trim(),
          smsText: statusCheck.json?.sms?.text || statusCheck.json?.text || `OTP Code: ${receivedCode}`,
          updatedAt: nowIso,
        };
        orders[idx] = completedOrder;
        await writeOtpOrders(env, orders);
        await updateOtpOrderTransactionStatus(env, order.id, 'Completed');
        return {
          statusCode: 400,
          body: {
            error: 'OTP code already arrived for this number; cannot cancel.',
            order: sanitizeUserOtpOrder(completedOrder),
          },
        };
      }
      treatNoActivationAsCancelled = true;
    } catch {
      treatNoActivationAsCancelled = true;
    }
  }

  const isExplicitError =
    !treatNoActivationAsCancelled &&
    ((json && jsonStatus === 'ERROR') ||
      errCode.includes('BAD_') ||
      errCode.includes('NO_ACTIVATION') ||
      errCode.includes('ALREADY_FINISHED'));

  if (isExplicitError && !(action === 'finish' && errCode.includes('ALREADY_FINISHED'))) {
    return {
      statusCode: 400,
      body: { error: mapSastaSmsError(String(json?.message || json?.error || rawText)) },
    };
  }

  const nowIso = new Date().toISOString();
  let nextOrder: OtpOrderRecord = {
    ...order,
    activationId: effectiveActivationId,
    updatedAt: nowIso,
  };
  let remainingBalance: number | undefined;

  if (action === 'cancel') {
    nextOrder.status = 'cancelled';
    if (!nextOrder.refunded && !nextOrder.smsCode) {
      remainingBalance = await refundWallet(
        env,
        userId,
        nextOrder.sellingPrice,
        `OTP Cancelled Refund (${nextOrder.serviceName} • ${nextOrder.phoneNumber})`,
        nextOrder.id
      );
      nextOrder.refunded = true;
      await updateOtpOrderTransactionStatus(env, nextOrder.id, 'Failed');
    }
  } else if (action === 'finish') {
    nextOrder.status = 'completed';
    await updateOtpOrderTransactionStatus(env, nextOrder.id, 'Completed');
  } else if (action === 'retry') {
    nextOrder.status = 'waiting';
  }

  orders[idx] = nextOrder;
  await writeOtpOrders(env, orders);

  return {
    statusCode: 200,
    body: {
      success: true,
      order: sanitizeUserOtpOrder(nextOrder),
      ...(typeof remainingBalance === 'number' ? { remainingBalance } : {}),
    },
  };
}
