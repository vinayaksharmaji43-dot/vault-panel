/**
 * Server-Side Order Creation & Atomic Wallet Deduction Engine
 * Pure TypeScript (safe for Cloudflare Workers and Node.js server.mjs).
 *
 * SECURITY & RELIABILITY:
 * - Never trusts client-submitted prices or balances.
 * - Recomputes authoritative selling price on the server from Supabase services + pricing_config.
 * - Uses idempotency_key deduplication and optimistic-locked conditional balance updates
 *   to prevent duplicate deductions or negative wallet balances.
 */

import {
  calculateOrderPricing,
  calculateOrderPricingFromINR,
  ceilTo2Decimals,
  DEFAULT_USD_INR_RATE,
  MARKUP_MULTIPLIER,
  MARKUP_PERCENT,
  roundTo2Decimals,
  SERVER2_MARKUP_MULTIPLIER,
  SERVER2_MARKUP_PERCENT,
} from './pricingCore.ts';

export interface OrderEngineEnv {
  supabaseUrl?: string;
  supabaseKey?: string;
  providerApiUrl?: string;
  providerApiKey?: string;
  provider2ApiUrl?: string;
  provider2ApiKey?: string;
}

export interface CreateOrderInput {
  userId: string;
  userEmail?: string;
  serviceId: string;
  target: string;
  quantity: number;
  idempotencyKey: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export interface OrderProviderMeta {
  providerKey: 'notpanel' | 'primesmm' | 'manual';
  providerName: string;
  providerOrderId?: string;
  providerStatus?: string;
  providerError?: string;
  startCount?: string;
  remains?: string;
  providerCharge?: string;
  providerCost?: number;
  expectedProfit?: number;
  markupPercent?: number;
  providerRateUSD?: number;
  exchangeRate?: number;
  dispatchedAt?: string;
  lastCheckedAt?: string;
}

function resolveOrderProviderConfig(env: OrderEngineEnv, serviceId: string) {
  const isPrimeSmmService = serviceId.startsWith('primesmm-');
  const isNotPanelService =
    serviceId.startsWith('notpanel-') || serviceId.startsWith('np_');
  const extServiceId = isPrimeSmmService
    ? serviceId.slice('primesmm-'.length)
    : serviceId.startsWith('notpanel-')
    ? serviceId.slice('notpanel-'.length)
    : serviceId.startsWith('np_')
    ? serviceId.slice(3)
    : serviceId;

  const providerKey: 'notpanel' | 'primesmm' | 'manual' = isPrimeSmmService
    ? 'primesmm'
    : isNotPanelService
    ? 'notpanel'
    : 'manual';

  const providerName =
    providerKey === 'primesmm'
      ? 'Server 2 (PrimeSMM)'
      : providerKey === 'notpanel'
      ? 'Server 1 (NotPanel)'
      : 'Manual / Internal';

  const apiUrl = isPrimeSmmService
    ? env.provider2ApiUrl || 'https://primesmm.org/api/v2'
    : env.providerApiUrl || 'https://notpanel.com/api/v3';

  const apiKey = isPrimeSmmService
    ? env.provider2ApiKey || ''
    : isNotPanelService
    ? env.providerApiKey || ''
    : '';

  return {
    providerKey,
    providerName,
    apiUrl,
    apiKey,
    extServiceId,
    isPrimeSmmService,
    isNotPanelService,
  };
}

async function readOrderProviderMetaMap(
  env: OrderEngineEnv
): Promise<Record<string, OrderProviderMeta>> {
  try {
    const res = await supabaseRest(
      env,
      'admin_settings?key=eq.order_provider_meta&select=value'
    );
    if (!res.ok) return {};
    const rows = (await res.json()) as Array<{ value?: Record<string, OrderProviderMeta> }>;
    return rows?.[0]?.value && typeof rows[0].value === 'object' ? rows[0].value : {};
  } catch {
    return {};
  }
}

async function upsertOrderProviderMeta(
  env: OrderEngineEnv,
  orderId: string,
  patch: Partial<OrderProviderMeta>
): Promise<OrderProviderMeta> {
  const map = await readOrderProviderMetaMap(env);
  const current = map[orderId] || {
    providerKey: 'manual',
    providerName: 'Manual / Internal',
  };
  const nextEntry: OrderProviderMeta = { ...current, ...patch };
  map[orderId] = nextEntry;

  await supabaseRest(env, 'admin_settings?on_conflict=key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key: 'order_provider_meta',
      value: map,
      updated_at: new Date().toISOString(),
    }),
  });
  return nextEntry;
}

async function submitOrderToUpstreamProvider(
  cfg: ReturnType<typeof resolveOrderProviderConfig>,
  target: string,
  quantity: number,
  idempotencyKey?: string
): Promise<{ ok: boolean; providerOrderId?: string; error?: string }> {
  if (!cfg.apiKey) {
    return {
      ok: false,
      error: `${cfg.providerName} API key is not configured on the backend server.`,
    };
  }
  if (!cfg.extServiceId || cfg.providerKey === 'manual') {
    return {
      ok: false,
      error: 'Order service is not mapped to an automated upstream API service ID.',
    };
  }

  try {
    const params = new URLSearchParams();
    params.set('key', cfg.apiKey);
    params.set('action', 'add');
    params.set('service', cfg.extServiceId);
    params.set('link', target);
    params.set('quantity', String(quantity));
    if (idempotencyKey && !cfg.isPrimeSmmService) {
      params.set('request_id', idempotencyKey);
    }

    const upstreamRes = await fetch(cfg.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const rawText = await upstreamRes.text();
    let parsed: { order?: number | string; error?: string } = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { error: rawText.slice(0, 180) || `HTTP ${upstreamRes.status}` };
    }

    if (upstreamRes.ok && parsed?.order !== undefined && parsed?.order !== null) {
      return { ok: true, providerOrderId: String(parsed.order) };
    }

    return {
      ok: false,
      error: parsed?.error || `Upstream API returned HTTP ${upstreamRes.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Network failure contacting upstream API provider.',
    };
  }
}

async function supabaseRest(
  env: OrderEngineEnv,
  path: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!env.supabaseUrl || !env.supabaseKey) {
    throw new Error('Supabase database is not configured on the server.');
  }
  const baseUrl = env.supabaseUrl.replace(/\/+$/, '');
  const headers = new Headers(init.headers || {});
  headers.set('apikey', env.supabaseKey);
  headers.set('Authorization', `Bearer ${env.supabaseKey}`);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${baseUrl}/rest/v1/${path}`, { ...init, headers });
}

export async function createOrderWithSupabaseWallet(
  env: OrderEngineEnv,
  input: CreateOrderInput
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const target = String(input.target || '').trim();
  const quantity = Number(input.quantity);
  const serviceId = String(input.serviceId || '').trim();
  const idempotencyKey = String(input.idempotencyKey || '').trim();

  if (!serviceId || !target || !idempotencyKey) {
    return { statusCode: 400, body: { error: 'Missing required order fields.' } };
  }
  if (target.length < 3 || target.length > 300) {
    return { statusCode: 400, body: { error: 'Invalid target link or details.' } };
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { statusCode: 400, body: { error: 'Quantity must be a positive whole number.' } };
  }

  // 1. Idempotency check (prevent duplicate deductions on retry/double-click)
  const dupRes = await supabaseRest(
    env,
    `orders?idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&select=id,total_amount,status`
  );
  if (dupRes.ok) {
    const dupRows = (await dupRes.json()) as Array<{
      id: string;
      total_amount: number;
      status: string;
    }>;
    if (dupRows.length > 0) {
      return {
        statusCode: 409,
        body: {
          error: 'Duplicate order submission detected.',
          orderId: dupRows[0].id,
        },
      };
    }
  }

  // 2. Fetch and verify Admin-approved & active service
  const svcRes = await supabaseRest(
    env,
    `services?id=eq.${encodeURIComponent(serviceId)}&select=*`
  );
  if (!svcRes.ok) {
    return { statusCode: 500, body: { error: 'Failed reading service catalog.' } };
  }
  const svcRows = (await svcRes.json()) as Array<{
    id: string;
    name: string;
    category: string;
    price_per_1000: number;
    min_quantity: number;
    max_quantity: number;
    approved: boolean;
    active: boolean;
  }>;

  if (!svcRows || svcRows.length === 0) {
    return { statusCode: 404, body: { error: 'Selected service not found.' } };
  }

  const service = svcRows[0];
  if (!service.approved || !service.active) {
    return { statusCode: 400, body: { error: 'This service is not currently available.' } };
  }
  if (quantity < service.min_quantity || quantity > service.max_quantity) {
    return {
      statusCode: 400,
      body: {
        error: `Quantity must be between ${service.min_quantity} and ${service.max_quantity}.`,
      },
    };
  }

  // 3. Server-side authoritative pricing calculation
  const isPrimeSmmService = serviceId.startsWith('primesmm-');
  const extServiceId = isPrimeSmmService
    ? serviceId.slice('primesmm-'.length)
    : serviceId.startsWith('notpanel-')
    ? serviceId.slice('notpanel-'.length)
    : serviceId.startsWith('np_')
    ? serviceId.slice(3)
    : serviceId;

  let exchangeRate = DEFAULT_USD_INR_RATE;
  let metaRateUSD = 0;
  let metaRateINR = 0;

  try {
    const settingsRes = await supabaseRest(
      env,
      `admin_settings?key=in.(pricing,pricing_config,notpanel_service_meta,primesmm_service_meta)&select=key,value`
    );
    if (settingsRes.ok) {
      const rows = (await settingsRes.json()) as Array<{ key: string; value: any }>;
      const pricingRow =
        rows.find((r) => r.key === 'pricing')?.value ||
        rows.find((r) => r.key === 'pricing_config')?.value;
      const npMetaRow = rows.find((r) => r.key === 'notpanel_service_meta')?.value;
      const psMetaRow = rows.find((r) => r.key === 'primesmm_service_meta')?.value;

      if (pricingRow?.usdInrRate > 0) {
        exchangeRate = Number(pricingRow.usdInrRate);
      }

      if (isPrimeSmmService) {
        const metaTuple = psMetaRow?.[extServiceId];
        if (Array.isArray(metaTuple) && Number(metaTuple[0]) > 0) {
          metaRateINR = Number(metaTuple[0]);
        }
      } else {
        const metaTuple = npMetaRow?.[extServiceId];
        if (Array.isArray(metaTuple) && Number(metaTuple[0]) > 0) {
          metaRateUSD = Number(metaTuple[0]);
        }
      }
    }
  } catch {
    // Fall back safely to stored service.price_per_1000
  }

  const pricing =
    metaRateINR > 0
      ? calculateOrderPricingFromINR(
          metaRateINR,
          quantity,
          0,
          exchangeRate,
          SERVER2_MARKUP_PERCENT
        )
      : metaRateUSD > 0
      ? calculateOrderPricing(metaRateUSD, quantity, exchangeRate)
      : (() => {
          const activeMultiplier = isPrimeSmmService
            ? SERVER2_MARKUP_MULTIPLIER
            : MARKUP_MULTIPLIER;
          const activePercent = isPrimeSmmService
            ? SERVER2_MARKUP_PERCENT
            : MARKUP_PERCENT;
          const sellingPrice = ceilTo2Decimals(
            (Math.max(0, Number(service.price_per_1000 || 0)) / 1000) * quantity
          );
          const providerCost = roundTo2Decimals(sellingPrice / activeMultiplier);
          return {
            quantity,
            providerRateUSD: 0,
            exchangeRate,
            providerCostPer1000INR: roundTo2Decimals(
              Number(service.price_per_1000 || 0) / activeMultiplier
            ),
            sellingPricePer1000INR: Number(service.price_per_1000 || 0),
            providerCost,
            sellingPrice,
            expectedProfit: roundTo2Decimals(sellingPrice - providerCost),
            markupPercent: activePercent,
          };
        })();

  const totalAmount = round2(pricing.sellingPrice);
  if (totalAmount <= 0) {
    return { statusCode: 400, body: { error: 'Invalid service pricing configuration.' } };
  }

  // 4. Atomic optimistic-locked wallet balance deduction (prevents race conditions & negative balances)
  let updatedBalance = 0;
  let deducted = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    const walletRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(input.userId)}&select=*`
    );
    if (!walletRes.ok) {
      return { statusCode: 500, body: { error: 'Unable to verify wallet balance.' } };
    }

    const walletRows = (await walletRes.json()) as Array<{
      user_id: string;
      available_balance: number | string;
      total_deposits: number | string;
      total_spending: number | string;
    }>;

    const currentWallet = walletRows[0];
    const currentAvailable = Number(currentWallet?.available_balance || 0);
    const currentSpending = Number(currentWallet?.total_spending || 0);

    if (!currentWallet || currentAvailable < totalAmount) {
      return {
        statusCode: 402,
        body: {
          error: 'Insufficient wallet balance. Please add funds.',
          requiredAmount: totalAmount,
          availableBalance: round2(currentAvailable),
        },
      };
    }

    const nextBalance = round2(currentAvailable - totalAmount);
    const nextSpending = round2(currentSpending + totalAmount);
    if (nextBalance < 0) {
      return {
        statusCode: 402,
        body: { error: 'Insufficient wallet balance. Please add funds.' },
      };
    }

    const nowIso = new Date().toISOString();
    const rawAvailableMatch = encodeURIComponent(String(currentWallet.available_balance));
    const patchRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(input.userId)}&available_balance=eq.${rawAvailableMatch}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          available_balance: nextBalance,
          total_spending: nextSpending,
          updated_at: nowIso,
        }),
      }
    );

    if (patchRes.ok) {
      const patched = (await patchRes.json()) as Array<{ available_balance: number }>;
      if (patched && patched.length > 0) {
        updatedBalance = round2(Number(patched[0].available_balance));
        deducted = true;
        break;
      }
    }
  }

  if (!deducted) {
    return {
      statusCode: 409,
      body: { error: 'Wallet balance changed during checkout. Please try placing the order again.' },
    };
  }

  const nowIso = new Date().toISOString();
  const orderId = `VP-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const txId = `TX-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  // 5. Submit to matching upstream API provider (NotPanel or PrimeSMM)
  const providerCfg = resolveOrderProviderConfig(env, serviceId);
  const dispatchRes = await submitOrderToUpstreamProvider(
    providerCfg,
    target,
    quantity,
    idempotencyKey
  );
  const finalStatus: 'Pending' | 'Processing' = dispatchRes.ok ? 'Processing' : 'Pending';
  const providerOrderId = dispatchRes.providerOrderId;
  const providerError = dispatchRes.ok ? undefined : dispatchRes.error;

  // 6. Persist Order in Supabase orders table
  const orderRes = await supabaseRest(env, 'orders', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([
      {
        id: orderId,
        user_id: input.userId,
        service_id: serviceId,
        service_name: service.name,
        category: service.category || 'General',
        target,
        quantity,
        total_amount: totalAmount,
        status: finalStatus,
        idempotency_key: idempotencyKey,
        created_at: nowIso,
        updated_at: nowIso,
      },
    ]),
  });

  if (!orderRes.ok) {
    // Compensate / restore wallet deduction if order insertion failed
    const restoreRes = await supabaseRest(
      env,
      `wallets?user_id=eq.${encodeURIComponent(input.userId)}&select=*`
    );
    if (restoreRes.ok) {
      const rows = (await restoreRes.json()) as Array<{
        available_balance: number;
        total_spending: number;
      }>;
      if (rows?.[0]) {
        await supabaseRest(
          env,
          `wallets?user_id=eq.${encodeURIComponent(input.userId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              available_balance: round2(Number(rows[0].available_balance) + totalAmount),
              total_spending: Math.max(0, round2(Number(rows[0].total_spending) - totalAmount)),
              updated_at: new Date().toISOString(),
            }),
          }
        );
      }
    }
    const errTxt = await orderRes.text().catch(() => 'Order save failed');
    return { statusCode: 500, body: { error: `Order creation failed: ${errTxt}` } };
  }

  // 7. Record immutable Order Payment transaction in Supabase transactions
  await Promise.all([
    supabaseRest(env, 'transactions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify([
        {
          id: txId,
          user_id: input.userId,
          type: 'order',
          amount: totalAmount,
          status: 'Completed',
          description: `Order ${orderId} – ${service.name} (${quantity.toLocaleString()} qty) • Updated Balance: ₹${updatedBalance.toFixed(2)}`,
          order_id: orderId,
          created_at: nowIso,
        },
      ]),
    }),
    upsertOrderProviderMeta(env, orderId, {
      providerKey: providerCfg.providerKey,
      providerName: providerCfg.providerName,
      providerOrderId,
      providerStatus: dispatchRes.ok ? 'In progress' : undefined,
      providerError,
      providerCost: roundTo2Decimals(pricing.providerCost),
      expectedProfit: roundTo2Decimals(pricing.expectedProfit),
      markupPercent: pricing.markupPercent,
      providerRateUSD: pricing.providerRateUSD || undefined,
      exchangeRate: pricing.exchangeRate,
      dispatchedAt: dispatchRes.ok ? nowIso : undefined,
    }).catch(() => undefined),
  ]);

  return {
    statusCode: 201,
    body: {
      success: true,
      orderId,
      transactionId: txId,
      totalAmount,
      providerCost: roundTo2Decimals(pricing.providerCost),
      expectedProfit: roundTo2Decimals(pricing.expectedProfit),
      markupPercent: pricing.markupPercent,
      remainingBalance: updatedBalance,
      status: finalStatus,
      providerOrderId,
      providerName: providerCfg.providerName,
      providerError,
    },
  };
}

/**
 * Admin Action: Approve / Dispatch an existing Pending or Failed order to the upstream API.
 */
export async function dispatchExistingOrderToProvider(
  env: OrderEngineEnv,
  orderId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanId = String(orderId || '').trim();
  if (!cleanId) {
    return { statusCode: 400, body: { error: 'Order ID is required.' } };
  }

  const orderRes = await supabaseRest(
    env,
    `orders?id=eq.${encodeURIComponent(cleanId)}&select=*`
  );
  if (!orderRes.ok) {
    return { statusCode: 500, body: { error: 'Unable to load order from database.' } };
  }
  const rows = (await orderRes.json()) as Array<{
    id: string;
    service_id: string;
    target: string;
    quantity: number;
    status: string;
    idempotency_key?: string;
  }>;
  const order = rows?.[0];
  if (!order) {
    return { statusCode: 404, body: { error: `Order #${cleanId} not found.` } };
  }

  const metaMap = await readOrderProviderMetaMap(env);
  const existingMeta = metaMap[cleanId];
  const cfg = resolveOrderProviderConfig(env, order.service_id || '');

  if (existingMeta?.providerOrderId) {
    return {
      statusCode: 200,
      body: {
        success: true,
        alreadyDispatched: true,
        orderId: cleanId,
        providerOrderId: existingMeta.providerOrderId,
        providerKey: cfg.providerKey,
        providerName: cfg.providerName,
        status: order.status === 'Pending' ? 'Processing' : order.status,
      },
    };
  }

  const dispatchRes = await submitOrderToUpstreamProvider(
    cfg,
    order.target,
    Number(order.quantity || 0),
    order.idempotency_key || cleanId
  );
  const nowIso = new Date().toISOString();

  if (!dispatchRes.ok || !dispatchRes.providerOrderId) {
    await upsertOrderProviderMeta(env, cleanId, {
      providerKey: cfg.providerKey,
      providerName: cfg.providerName,
      providerError: dispatchRes.error || 'Upstream dispatch failed.',
      lastCheckedAt: nowIso,
    }).catch(() => undefined);

    return {
      statusCode: 400,
      body: {
        success: false,
        error: dispatchRes.error || 'Upstream provider rejected the order.',
        providerName: cfg.providerName,
      },
    };
  }

  await Promise.all([
    supabaseRest(env, `orders?id=eq.${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'Processing',
        updated_at: nowIso,
      }),
    }),
    upsertOrderProviderMeta(env, cleanId, {
      providerKey: cfg.providerKey,
      providerName: cfg.providerName,
      providerOrderId: dispatchRes.providerOrderId,
      providerStatus: 'In progress',
      providerError: '',
      dispatchedAt: nowIso,
      lastCheckedAt: nowIso,
    }),
  ]);

  return {
    statusCode: 200,
    body: {
      success: true,
      orderId: cleanId,
      providerOrderId: dispatchRes.providerOrderId,
      providerKey: cfg.providerKey,
      providerName: cfg.providerName,
      providerStatus: 'In progress',
      status: 'Processing',
    },
  };
}

/**
 * Admin Action: Fetch live fulfillment status (start_count, remains, status) from upstream API.
 */
export async function refreshOrderStatusFromProvider(
  env: OrderEngineEnv,
  orderId: string
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const cleanId = String(orderId || '').trim();
  if (!cleanId) {
    return { statusCode: 400, body: { error: 'Order ID is required.' } };
  }

  const [orderRes, metaMap] = await Promise.all([
    supabaseRest(env, `orders?id=eq.${encodeURIComponent(cleanId)}&select=*`),
    readOrderProviderMetaMap(env),
  ]);
  if (!orderRes.ok) {
    return { statusCode: 500, body: { error: 'Unable to load order from database.' } };
  }
  const rows = (await orderRes.json()) as Array<{
    id: string;
    service_id: string;
    status: string;
  }>;
  const order = rows?.[0];
  if (!order) {
    return { statusCode: 404, body: { error: `Order #${cleanId} not found.` } };
  }

  const meta = metaMap[cleanId];
  if (!meta?.providerOrderId) {
    return {
      statusCode: 400,
      body: {
        error: 'Order has not been dispatched to upstream API yet. Click "Approve & Send to API" first.',
      },
    };
  }

  const cfg = resolveOrderProviderConfig(env, order.service_id || '');
  if (!cfg.apiKey) {
    return {
      statusCode: 503,
      body: { error: `${cfg.providerName} API key is not configured on backend server.` },
    };
  }

  const params = new URLSearchParams();
  params.set('key', cfg.apiKey);
  params.set('action', 'status');
  params.set('order', meta.providerOrderId);

  const upRes = await fetch(cfg.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const rawText = await upRes.text();
  let parsed: {
    status?: string;
    start_count?: string;
    remains?: string;
    charge?: string;
    error?: string;
  } = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      statusCode: 502,
      body: { error: `Invalid upstream response: ${rawText.slice(0, 150)}` },
    };
  }

  if (!upRes.ok || parsed.error) {
    return {
      statusCode: 400,
      body: { error: parsed.error || `Upstream API returned HTTP ${upRes.status}` },
    };
  }

  const remoteStatus = String(parsed.status || '').trim();
  const normalized = remoteStatus.toLowerCase();
  let mappedStatus = order.status;
  if (normalized === 'completed' || normalized === 'complete') {
    mappedStatus = 'Completed';
  } else if (normalized === 'canceled' || normalized === 'cancelled') {
    mappedStatus = 'Cancelled';
  } else if (normalized === 'fail' || normalized === 'failed' || normalized === 'error') {
    mappedStatus = 'Failed';
  } else if (
    normalized === 'pending' ||
    normalized === 'processing' ||
    normalized === 'in progress' ||
    normalized === 'partial'
  ) {
    mappedStatus = 'Processing';
  }

  const nowIso = new Date().toISOString();
  await Promise.all([
    supabaseRest(env, `orders?id=eq.${encodeURIComponent(cleanId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: mappedStatus,
        updated_at: nowIso,
      }),
    }),
    upsertOrderProviderMeta(env, cleanId, {
      providerKey: cfg.providerKey,
      providerName: cfg.providerName,
      providerStatus: remoteStatus || meta.providerStatus,
      startCount: parsed.start_count !== undefined ? String(parsed.start_count) : meta.startCount,
      remains: parsed.remains !== undefined ? String(parsed.remains) : meta.remains,
      providerCharge: parsed.charge !== undefined ? String(parsed.charge) : meta.providerCharge,
      providerError: '',
      lastCheckedAt: nowIso,
    }),
  ]);

  return {
    statusCode: 200,
    body: {
      success: true,
      orderId: cleanId,
      providerOrderId: meta.providerOrderId,
      providerStatus: remoteStatus,
      startCount: parsed.start_count,
      remains: parsed.remains,
      providerCharge: parsed.charge,
      status: mappedStatus,
    },
  };
}
