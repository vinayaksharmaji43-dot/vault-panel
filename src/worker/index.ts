import {
  calculateOrderPricing,
  calculateOrderPricingFromINR,
  calculateServicePricing,
  ceilTo2Decimals,
  DEFAULT_USD_INR_RATE,
  MARKUP_PERCENT,
} from '../lib/pricingCore';
import {
  syncAllProviderCatalogs,
  syncFullNotPanelCatalog,
} from '../lib/notpanelSync';
import {
  checkFamPayHealth,
  createFamPayDeposit,
  getPaymentLedger,
  getPaymentSettings,
  savePaymentSettings,
  verifyFamPayDeposit,
  type FamPayEnv,
} from '../lib/famappGateway';
import {
  createOrderWithSupabaseWallet,
  dispatchExistingOrderToProvider,
  refreshOrderStatusFromProvider,
  syncAllDispatchedOrdersStatus,
} from '../lib/orderEngine';
import {
  deleteAnnouncementForAdmin,
  dismissAnnouncementForUser,
  getActiveAnnouncementsForVisitor,
  listAnnouncementsForAdmin,
  saveAnnouncementForAdmin,
  type SaveAnnouncementInput,
} from '../lib/announcementEngine';
import {
  buyOtpNumber,
  checkOtpOrderStatus,
  fetchSastaSmsBalance,
  getOtpPricesForUserService,
  listAdminOtpOrders,
  listApprovedOtpServicesForUser,
  listOtpServicesForAdmin,
  listUserOtpOrders,
  performOtpOrderAction,
  setOtpServicesApproval,
  syncSastaSmsCatalog,
  type SastaSmsEnv,
} from '../lib/sastaSmsEngine';

export interface AssetFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS: AssetFetcher;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  PROVIDER_API_URL?: string;
  PROVIDER_API_KEY?: string;
  PROVIDER2_API_URL?: string;
  PROVIDER2_API_KEY?: string;
  PROVIDER3_API_URL?: string;
  PROVIDER3_API_KEY?: string;
  SASTASMS_API_URL?: string;
  SASTASMS_API_KEY?: string;
  FAMPAY_API_URL?: string;
  FAMPAY_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_JWT_SECRET?: string;
}

const DEFAULT_PROJECT_ID = 'vault-panel-ca732';
const JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const KNOWN_NOTPANEL_RATES: Record<string, number> = {
  '2828': 0.06,
  '2817': 0.04,
  '2829': 0.10,
  '31890': 0.12,
  '21254': 0.90,
  '31918': 0.006,
  '42380': 1.43,
  '42547': 0.13,
  '37341': 1.37,
  '37576': 0.06,
  '32118': 0.31,
  '36886': 0.15,
  '36879': 0.02,
};

interface JwkKey {
  kid: string;
  kty: string;
  alg: string;
  use: string;
  n: string;
  e: string;
}

let cachedJwks: { keys: JwkKey[]; expiresAt: number } | null = null;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
      'access-control-allow-headers': 'Content-Type, Authorization',
    },
  });
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function stringToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return uint8ArrayToBase64Url(bytes);
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getGoogleJwks(): Promise<JwkKey[]> {
  const now = Date.now();
  if (cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  const res = await fetch(JWK_URL);
  if (!res.ok) {
    throw new Error('Failed to fetch Google public keys');
  }
  const data = (await res.json()) as { keys: JwkKey[] };
  cachedJwks = {
    keys: data.keys || [],
    expiresAt: now + 3600 * 1000,
  };
  return cachedJwks.keys;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}

async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<VerifiedFirebaseToken> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(headerB64))) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(payloadB64))) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    name?: string;
    picture?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue time');
  }
  if (payload.aud !== projectId) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing user subject');
  }

  const jwks = await getGoogleJwks();
  const matchingKey = jwks.find((k) => k.kid === header.kid);
  if (!matchingKey) {
    throw new Error('Unable to find matching signing key');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    matchingKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signatureBytes = base64UrlToUint8Array(signatureB64);

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signatureBytes as BufferSource,
    signingInput as BufferSource
  );

  if (!valid) {
    throw new Error('Invalid token signature');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    name: payload.name,
    picture: payload.picture,
  };
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getServiceAccountAccessToken(serviceAccountJson: string): Promise<string> {
  const sa = JSON.parse(serviceAccountJson) as {
    client_email: string;
    private_key: string;
    token_uri?: string;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const header = stringToBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = stringToBase64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: sa.token_uri || 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claimSet}`)
  );

  const jwt = `${header}.${claimSet}.${uint8ArrayToBase64Url(new Uint8Array(signature))}`;

  const tokenRes = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    throw new Error('Failed to obtain Firestore service account token');
  }

  const tokenData = (await tokenRes.json()) as { access_token: string };
  return tokenData.access_token;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null };

function readFirestoreValue(v?: FirestoreValue): string | number | boolean | null {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  return null;
}

async function firestoreRequest(
  projectId: string,
  accessToken: string,
  path: string,
  init: RequestInit = {}
) {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
      ...(init.headers || {}),
    },
  });
}

async function handleAuthVerify(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return jsonResponse({ error: 'Missing Authorization Bearer token' }, 401);
  }

  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  let verified: VerifiedFirebaseToken;
  try {
    verified = await verifyFirebaseIdToken(token, projectId);
  } catch (err) {
    return jsonResponse(
      { error: (err as Error)?.message || 'Invalid or expired session' },
      401
    );
  }

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);

      // Check user status
      const userRes = await firestoreRequest(projectId, saToken, `/users/${verified.uid}`);
      if (userRes.ok) {
        const userDoc = (await userRes.json()) as {
          fields?: Record<string, FirestoreValue>;
        };
        const status = readFirestoreValue(userDoc.fields?.status);
        if (status === 'suspended') {
          return jsonResponse({ error: 'Account is suspended' }, 403);
        }
      }

      // Ensure wallet exists for user
      const walletRes = await firestoreRequest(projectId, saToken, `/wallets/${verified.uid}`);
      if (walletRes.status === 404) {
        const nowIso = new Date().toISOString();
        await firestoreRequest(projectId, saToken, `/wallets?documentId=${verified.uid}`, {
          method: 'POST',
          body: JSON.stringify({
            fields: {
              userId: { stringValue: verified.uid },
              availableBalance: { doubleValue: 0 },
              totalDeposits: { doubleValue: 0 },
              totalSpending: { doubleValue: 0 },
              currency: { stringValue: 'USD' },
              updatedAt: { timestampValue: nowIso },
            },
          }),
        });
      }
    } catch (err) {
      return jsonResponse(
        { error: 'Backend verification error', detail: (err as Error)?.message },
        500
      );
    }
  }

  return jsonResponse({
    verified: true,
    uid: verified.uid,
    email: verified.email,
  });
}

async function handleCreateOrder(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }

  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  let verified: VerifiedFirebaseToken;
  try {
    verified = await verifyFirebaseIdToken(token, projectId);
  } catch (err) {
    return jsonResponse(
      { error: (err as Error)?.message || 'Invalid or expired session' },
      401
    );
  }

  const body = (await request.json().catch(() => null)) as {
    serviceId?: string;
    target?: string;
    quantity?: number;
    idempotencyKey?: string;
  } | null;

  if (!body || !body.serviceId || !body.target || !body.quantity || !body.idempotencyKey) {
    return jsonResponse({ error: 'Missing required order fields' }, 400);
  }

  const target = String(body.target).trim();
  const quantity = Number(body.quantity);
  const idempotencyKey = String(body.idempotencyKey).trim();

  if (target.length < 3 || target.length > 300) {
    return jsonResponse({ error: 'Invalid target details' }, 400);
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return jsonResponse({ error: 'Quantity must be a positive whole number' }, 400);
  }

  // Primary atomic wallet & order processing via Supabase PostgreSQL
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (env.SUPABASE_URL && supabaseKey) {
    const result = await createOrderWithSupabaseWallet(
      {
        supabaseUrl: env.SUPABASE_URL,
        supabaseKey,
        providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
        providerApiKey: env.PROVIDER_API_KEY || '',
        provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
        provider2ApiKey: env.PROVIDER2_API_KEY || '',
        provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
        provider3ApiKey: env.PROVIDER3_API_KEY || '',
      },
      {
        userId: verified.uid,
        userEmail: verified.email,
        serviceId: String(body.serviceId),
        target,
        quantity,
        idempotencyKey,
      }
    );
    return jsonResponse(result.body, result.statusCode);
  }

  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return jsonResponse(
      {
        error:
          'Server-side order processing requires FIREBASE_SERVICE_ACCOUNT_JSON to be configured in Cloudflare Worker Secrets.',
      },
      503
    );
  }

  const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);

  // 1. Check user status
  const userRes = await firestoreRequest(projectId, saToken, `/users/${verified.uid}`);
  if (userRes.ok) {
    const userDoc = (await userRes.json()) as { fields?: Record<string, FirestoreValue> };
    if (readFirestoreValue(userDoc.fields?.status) === 'suspended') {
      return jsonResponse({ error: 'Account is suspended' }, 403);
    }
  }

  // 2. Prevent duplicate order submission using idempotencyKey
  const dupQueryRes = await firestoreRequest(projectId, saToken, ':runQuery', {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'orders' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'userId' },
                  op: 'EQUAL',
                  value: { stringValue: verified.uid },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'idempotencyKey' },
                  op: 'EQUAL',
                  value: { stringValue: idempotencyKey },
                },
              },
            ],
          },
        },
        limit: 1,
      },
    }),
  });

  if (dupQueryRes.ok) {
    const dupRows = (await dupQueryRes.json()) as Array<{ document?: unknown }>;
    if (dupRows.some((r) => Boolean(r.document))) {
      return jsonResponse({ error: 'Duplicate order submission detected' }, 409);
    }
  }

  // 3. Fetch and verify Admin-approved & active service
  const serviceRes = await firestoreRequest(projectId, saToken, `/services/${body.serviceId}`);
  if (!serviceRes.ok) {
    return jsonResponse({ error: 'Selected service not found' }, 404);
  }
  const serviceDoc = (await serviceRes.json()) as { fields?: Record<string, FirestoreValue> };
  const approved = Boolean(readFirestoreValue(serviceDoc.fields?.approved));
  const active = Boolean(readFirestoreValue(serviceDoc.fields?.active));
  if (!approved || !active) {
    return jsonResponse({ error: 'This service is not currently available' }, 400);
  }

  const minQty = Number(readFirestoreValue(serviceDoc.fields?.minQuantity) || 1);
  const maxQty = Number(readFirestoreValue(serviceDoc.fields?.maxQuantity) || 1000000);
  const serviceName = String(readFirestoreValue(serviceDoc.fields?.name) || 'Service');
  const category = String(readFirestoreValue(serviceDoc.fields?.category) || 'General');

  if (quantity < minQty || quantity > maxQty) {
    return jsonResponse(
      { error: `Quantity must be between ${minQty} and ${maxQty}` },
      400
    );
  }

  // Server-side cost calculation (never trust client price)
  // 1. Fetch active pricing settings (USD-INR exchange rate)
  let exchangeRate = DEFAULT_USD_INR_RATE;
  try {
    const pricingSettingsRes = await firestoreRequest(projectId, saToken, '/settings/pricing');
    if (pricingSettingsRes.ok) {
      const pDoc = (await pricingSettingsRes.json()) as { fields?: Record<string, FirestoreValue> };
      const rateVal = Number(readFirestoreValue(pDoc.fields?.usdInrRate));
      if (rateVal > 0) exchangeRate = rateVal;
    }
  } catch (err) {
    console.warn('[Worker] Pricing settings read notice:', err);
  }

  // 2. Validate latest provider cost / rate
  const extId = String(readFirestoreValue(serviceDoc.fields?.externalServiceId) || '');
  let providerRateUSD = Number(readFirestoreValue(serviceDoc.fields?.providerRateUSD) || 0);
  let providerCost = Number(readFirestoreValue(serviceDoc.fields?.providerCost) || 0);

  if (providerRateUSD <= 0 && extId && KNOWN_NOTPANEL_RATES[extId]) {
    providerRateUSD = KNOWN_NOTPANEL_RATES[extId];
  }

  if (providerRateUSD <= 0 && providerCost <= 0) {
    return jsonResponse(
      { error: 'Provider rate or exchange rate is unavailable for this service. Unverified orders cannot be accepted.' },
      400
    );
  }

  // Calculate pricing using centralized 25% profit rule: Selling Price = Provider Cost * 1.25 (rounded UP)
  const pricing = providerRateUSD > 0
    ? calculateOrderPricing(providerRateUSD, quantity, exchangeRate)
    : calculateOrderPricingFromINR(providerCost, quantity, 0, exchangeRate);

  if (pricing.sellingPrice <= 0 || pricing.providerCost <= 0) {
    return jsonResponse({ error: 'Invalid service pricing configuration' }, 400);
  }

  const totalAmount = pricing.sellingPrice;
  const lockedProviderCost = pricing.providerCost;
  const expectedProfit = pricing.expectedProfit;

  // 4. Verify wallet balance
  const walletRes = await firestoreRequest(projectId, saToken, `/wallets/${verified.uid}`);
  if (!walletRes.ok) {
    return jsonResponse({ error: 'Wallet not found or insufficient balance' }, 400);
  }
  const walletDoc = (await walletRes.json()) as { fields?: Record<string, FirestoreValue> };
  const availableBalance = Number(readFirestoreValue(walletDoc.fields?.availableBalance) || 0);
  const totalSpending = Number(readFirestoreValue(walletDoc.fields?.totalSpending) || 0);

  if (availableBalance < totalAmount) {
    return jsonResponse({ error: 'Insufficient wallet balance for this order' }, 402);
  }

  const newBalance = Math.round((availableBalance - totalAmount) * 100) / 100;
  const newSpending = Math.round((totalSpending + totalAmount) * 100) / 100;
  const nowIso = new Date().toISOString();
  const orderId = `VP-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
  const txId = `TX-${Date.now().toString().slice(-6)}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

  // 5. Commit wallet update, order, transaction, and notification
  await firestoreRequest(
    projectId,
    saToken,
    `/wallets/${verified.uid}?updateMask.fieldPaths=availableBalance&updateMask.fieldPaths=totalSpending&updateMask.fieldPaths=updatedAt`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          availableBalance: { doubleValue: newBalance },
          totalSpending: { doubleValue: newSpending },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    }
  );

  await firestoreRequest(projectId, saToken, `/orders?documentId=${orderId}`, {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        orderId: { stringValue: orderId },
        userId: { stringValue: verified.uid },
        serviceId: { stringValue: body.serviceId },
        serviceName: { stringValue: serviceName },
        category: { stringValue: category },
        target: { stringValue: target },
        quantity: { integerValue: String(quantity) },
        totalAmount: { doubleValue: totalAmount },
        providerCost: { doubleValue: lockedProviderCost },
        providerRateUSD: { doubleValue: pricing.providerRateUSD },
        exchangeRate: { doubleValue: exchangeRate },
        markupPercent: { integerValue: '25' },
        expectedProfit: { doubleValue: expectedProfit },
        status: { stringValue: 'Pending' },
        idempotencyKey: { stringValue: idempotencyKey },
        createdAt: { timestampValue: nowIso },
        updatedAt: { timestampValue: nowIso },
      },
    }),
  });

  await firestoreRequest(projectId, saToken, `/transactions?documentId=${txId}`, {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        transactionId: { stringValue: txId },
        userId: { stringValue: verified.uid },
        type: { stringValue: 'Order' },
        amount: { doubleValue: totalAmount },
        status: { stringValue: 'Completed' },
        description: { stringValue: `Order ${orderId} – ${serviceName}` },
        orderId: { stringValue: orderId },
        createdAt: { timestampValue: nowIso },
      },
    }),
  });

  await firestoreRequest(projectId, saToken, `/notifications`, {
    method: 'POST',
    body: JSON.stringify({
      fields: {
        userId: { stringValue: verified.uid },
        broadcast: { booleanValue: false },
        type: { stringValue: 'order' },
        title: { stringValue: `Order ${orderId} Placed` },
        message: {
          stringValue: `Your order for ${quantity.toLocaleString()} × ${serviceName} is now Pending.`,
        },
        read: { booleanValue: false },
        createdAt: { timestampValue: nowIso },
      },
    }),
  });

  return jsonResponse(
    {
      success: true,
      orderId,
      totalAmount,
      providerCost: lockedProviderCost,
      expectedProfit,
      markupPercent: 25,
      remainingBalance: newBalance,
      status: 'Pending',
    },
    201
  );
}

async function verifyAdminCaller(
  request: Request,
  env: Env
): Promise<{ verified: VerifiedFirebaseToken; role: string }> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    throw new Error('Authentication required');
  }

  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  const verified = await verifyFirebaseIdToken(token, projectId);

  if (verified.email?.toLowerCase() === 'vinayaksharmaji43@gmail.com') {
    return { verified, role: 'super_admin' };
  }

  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return { verified, role: 'admin' };
  }

  const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const userRes = await firestoreRequest(projectId, saToken, `/users/${verified.uid}`);
  if (!userRes.ok) {
    throw new Error('User record not found');
  }

  const userDoc = (await userRes.json()) as { fields?: Record<string, FirestoreValue> };
  const role = String(readFirestoreValue(userDoc.fields?.role) || 'user');
  const status = String(readFirestoreValue(userDoc.fields?.status) || 'active');

  if (status === 'suspended') {
    throw new Error('Account is suspended');
  }

  if (!['admin', 'super_admin', 'support'].includes(role)) {
    throw new Error('Administrative privilege required');
  }

  return { verified, role };
}

async function handleAdminVerify(request: Request, env: Env): Promise<Response> {
  try {
    const { verified, role } = await verifyAdminCaller(request, env);
    return jsonResponse({
      authorized: true,
      uid: verified.uid,
      email: verified.email,
      role,
    });
  } catch (err: any) {
    return jsonResponse({ error: err.message || 'Access Denied' }, 403);
  }
}

async function handleProviderProxy(request: Request, env: Env, action: string): Promise<Response> {
  const url = new URL(request.url);
  const body =
    action === 'add' ? ((await request.json().catch(() => null)) as any) : null;
  const rawProvider = String(
    url.searchParams.get('provider') || body?.provider || 'notpanel'
  )
    .trim()
    .toLowerCase();
  const isSmmVault =
    rawProvider === 'smmvault' ||
    rawProvider === 'prov_smmvault_v2' ||
    rawProvider === 'provider3' ||
    rawProvider === 'server3';
  const isPrimeSmm =
    !isSmmVault &&
    (rawProvider === 'primesmm' ||
      rawProvider === 'prov_primesmm_v2' ||
      rawProvider === 'provider2');

  const apiUrl = isSmmVault
    ? env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2'
    : isPrimeSmm
    ? env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2'
    : env.PROVIDER_API_URL || 'https://notpanel.com/api/v3';
  const apiKey = isSmmVault
    ? env.PROVIDER3_API_KEY
    : isPrimeSmm
    ? env.PROVIDER2_API_KEY
    : env.PROVIDER_API_KEY;
  const serverLabel = isSmmVault ? 'Server 3' : isPrimeSmm ? 'Server 2' : 'Server 1';
  if (!apiKey) {
    return jsonResponse(
      {
        error: `${isSmmVault ? 'PROVIDER3_API_KEY' : isPrimeSmm ? 'PROVIDER2_API_KEY' : 'PROVIDER_API_KEY'} secret is not configured on the server`,
      },
      503
    );
  }

  const params = new URLSearchParams();
  params.set('key', apiKey);
  params.set('action', action);

  if (action === 'services') {
    const lang = url.searchParams.get('language');
    if (lang) params.set('language', lang);
  } else if (action === 'status') {
    const orderId = url.searchParams.get('order') || '';
    if (!orderId) return jsonResponse({ error: 'Order ID is required' }, 400);
    params.set('order', orderId);
  } else if (action === 'add') {
    if (request.method !== 'POST') return jsonResponse({ error: 'POST required for add order' }, 405);
    if (!body || !body.service || !body.link || !body.quantity) {
      return jsonResponse({ error: 'Missing required order fields: service, link, quantity' }, 400);
    }
    params.set('service', String(body.service));
    params.set('link', String(body.link));
    params.set('quantity', String(body.quantity));
    if (body.requestId) params.set('request_id', String(body.requestId));
    if (body.comments) params.set('comments', String(body.comments));
  }

  const upstreamRes = await fetch(apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const rawText = await upstreamRes.text();
  try {
    const data = JSON.parse(rawText);
    return jsonResponse(data, upstreamRes.status);
  } catch {
    return jsonResponse(
      {
        error: `Upstream ${serverLabel} returned non-JSON response (HTTP ${upstreamRes.status})`,
        detail: rawText.slice(0, 200),
      },
      upstreamRes.status >= 400 ? upstreamRes.status : 502
    );
  }
}

async function handleAdminOrderDispatch(request: Request, env: Env): Promise<Response> {
  try {
    await verifyAdminCaller(request, env);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Admin authorization required' }, 403);
  }
  const body = (await request.json().catch(() => null)) as { orderId?: string } | null;
  if (!body?.orderId) {
    return jsonResponse({ error: 'orderId is required' }, 400);
  }
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }
  const result = await dispatchExistingOrderToProvider(
    {
      supabaseUrl: env.SUPABASE_URL,
      supabaseKey,
      providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
      providerApiKey: env.PROVIDER_API_KEY || '',
      provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
      provider2ApiKey: env.PROVIDER2_API_KEY || '',
      provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
      provider3ApiKey: env.PROVIDER3_API_KEY || '',
    },
    String(body.orderId)
  );
  return jsonResponse(result.body, result.statusCode);
}

async function handleAdminOrderSyncStatus(request: Request, env: Env): Promise<Response> {
  try {
    await verifyAdminCaller(request, env);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Admin authorization required' }, 403);
  }
  const body = (await request.json().catch(() => null)) as { orderId?: string } | null;
  if (!body?.orderId) {
    return jsonResponse({ error: 'orderId is required' }, 400);
  }
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }
  const result = await refreshOrderStatusFromProvider(
    {
      supabaseUrl: env.SUPABASE_URL,
      supabaseKey,
      providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
      providerApiKey: env.PROVIDER_API_KEY || '',
      provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
      provider2ApiKey: env.PROVIDER2_API_KEY || '',
      provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
      provider3ApiKey: env.PROVIDER3_API_KEY || '',
    },
    String(body.orderId)
  );
  return jsonResponse(result.body, result.statusCode);
}

async function handleAdminOrderSyncAll(request: Request, env: Env): Promise<Response> {
  try {
    await verifyAdminCaller(request, env);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Admin authorization required' }, 403);
  }
  const body = (await request.json().catch(() => ({}))) as { force?: boolean; limit?: number };
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }
  const result = await syncAllDispatchedOrdersStatus(
    {
      supabaseUrl: env.SUPABASE_URL,
      supabaseKey,
      providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
      providerApiKey: env.PROVIDER_API_KEY || '',
      provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
      provider2ApiKey: env.PROVIDER2_API_KEY || '',
      provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
      provider3ApiKey: env.PROVIDER3_API_KEY || '',
    },
    { force: Boolean(body?.force), limit: body?.limit }
  );
  return jsonResponse(result.body, result.statusCode);
}

async function handleActiveAnnouncements(request: Request, env: Env): Promise<Response> {
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ success: true, announcements: [], dismissedMap: {} });
  }

  let uid: string | null = null;
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (token) {
    try {
      const verified = await verifyFirebaseIdToken(
        token,
        env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID
      );
      uid = verified.uid;
    } catch {
      uid = null;
    }
  }

  const result = await getActiveAnnouncementsForVisitor(
    { supabaseUrl: env.SUPABASE_URL, supabaseKey },
    uid
  );
  return jsonResponse(result.body, result.statusCode);
}

async function handleDismissAnnouncement(request: Request, env: Env): Promise<Response> {
  const auth = await authenticateWorkerUser(request, env);
  if (auth.errorResponse || !auth.user) {
    return auth.errorResponse!;
  }
  const body = (await request.json().catch(() => ({}))) as { announcementId?: string };
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }
  const result = await dismissAnnouncementForUser(
    { supabaseUrl: env.SUPABASE_URL, supabaseKey },
    auth.user.uid,
    String(body?.announcementId || '')
  );
  return jsonResponse(result.body, result.statusCode);
}

async function handleAdminAnnouncements(
  request: Request,
  env: Env,
  url: URL
): Promise<Response> {
  let callerEmail = 'admin';
  try {
    const { verified } = await verifyAdminCaller(request, env);
    callerEmail = verified.email || verified.uid;
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Admin authorization required' }, 403);
  }

  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
  if (!env.SUPABASE_URL || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }
  const annEnv = { supabaseUrl: env.SUPABASE_URL, supabaseKey };

  if (request.method === 'GET') {
    const result = await listAnnouncementsForAdmin(annEnv);
    return jsonResponse(result.body, result.statusCode);
  }

  if (request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as SaveAnnouncementInput | null;
    if (!body) {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400);
    }
    const result = await saveAnnouncementForAdmin(annEnv, body, callerEmail);
    return jsonResponse(result.body, result.statusCode);
  }

  if (request.method === 'DELETE') {
    const queryId = url.searchParams.get('id');
    const body = queryId ? null : ((await request.json().catch(() => null)) as { id?: string } | null);
    const id = queryId || body?.id || '';
    const result = await deleteAnnouncementForAdmin(annEnv, String(id));
    return jsonResponse(result.body, result.statusCode);
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

async function handleGetPricingConfig(_request: Request, env: Env): Promise<Response> {
  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  let exchangeRate = DEFAULT_USD_INR_RATE;
  let lastSyncedAt: string | null = null;

  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);
      const res = await firestoreRequest(projectId, saToken, '/settings/pricing');
      if (res.ok) {
        const doc = (await res.json()) as { fields?: Record<string, FirestoreValue> };
        const rate = Number(readFirestoreValue(doc.fields?.usdInrRate));
        if (rate > 0) exchangeRate = rate;
        lastSyncedAt = String(readFirestoreValue(doc.fields?.lastSyncedAt) || '') || null;
      }
    } catch (err) {
      console.warn('[Worker] Get pricing config warning:', err);
    }
  }

  return jsonResponse({
    usdInrRate: exchangeRate,
    markupPercent: MARKUP_PERCENT,
    markupMultiplier: 1.25,
    lastSyncedAt,
  });
}

async function handleCatalogSync(request: Request, env: Env): Promise<Response> {
  if (!request.headers.get('X-Scheduled-Worker')) {
    await verifyAdminCaller(request, env);
  }

  const apiKey = env.PROVIDER_API_KEY;
  const api2Key = env.PROVIDER2_API_KEY;
  const api3Key = env.PROVIDER3_API_KEY;
  if (!apiKey && !api2Key && !api3Key) {
    return jsonResponse({ error: 'No upstream provider API key secret is configured on the server' }, 503);
  }

  const supabaseUrl = env.SUPABASE_URL || '';
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse({ error: 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/ANON_KEY are required' }, 503);
  }

  const url = new URL(request.url);
  const targetProvider = url.searchParams.get('provider') || 'all';
  const result =
    targetProvider === 'notpanel'
      ? await syncFullNotPanelCatalog({
          providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
          providerApiKey: apiKey || '',
          supabaseUrl,
          supabaseKey,
        })
      : await syncAllProviderCatalogs({
          providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
          providerApiKey: apiKey || '',
          provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
          provider2ApiKey: api2Key || '',
          provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
          provider3ApiKey: api3Key || '',
          supabaseUrl,
          supabaseKey,
          onlyProvider:
            targetProvider === 'primesmm'
              ? 'primesmm'
              : targetProvider === 'smmvault'
              ? 'smmvault'
              : undefined,
        });

  return jsonResponse({
    ...result,
    message: `Synchronized ${result.totalSavedInDb} services across ${result.totalPlatformsDetected} platforms from upstream API servers.`,
  });
}

async function handleCatalogDiagnostics(request: Request, env: Env): Promise<Response> {
  await verifyAdminCaller(request, env);
  const supabaseUrl = env.SUPABASE_URL || '';
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '';
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse({ error: 'Supabase configuration missing on server' }, 503);
  }

  const res = await fetch(
    `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/admin_settings?key=eq.notpanel_sync_diagnostics&select=value`,
    {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    }
  );
  const rows = (await res.json()) as Array<{ value?: unknown }>;
  return jsonResponse(rows?.[0]?.value || { syncStatus: 'never_synced' });
}

async function handlePricingSync(request: Request, env: Env): Promise<Response> {
  await verifyAdminCaller(request, env);

  // If Supabase is configured on Worker, run full catalog sync first
  if ((env.PROVIDER_API_KEY || env.PROVIDER2_API_KEY || env.PROVIDER3_API_KEY) && env.SUPABASE_URL && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY)) {
    const syncRes = await syncAllProviderCatalogs({
      providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
      providerApiKey: env.PROVIDER_API_KEY || '',
      provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
      provider2ApiKey: env.PROVIDER2_API_KEY || '',
      provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
      provider3ApiKey: env.PROVIDER3_API_KEY || '',
      supabaseUrl: env.SUPABASE_URL,
      supabaseKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '',
    });
    if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      return jsonResponse({
        ...syncRes,
        message: `Synchronized ${syncRes.totalSavedInDb} services across ${syncRes.totalPlatformsDetected} platforms.`,
      });
    }
  }

  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return jsonResponse({ error: 'Server credentials not configured for pricing sync' }, 503);
  }

  const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);

  // 1. Get current exchange rate
  let exchangeRate = DEFAULT_USD_INR_RATE;
  const pRes = await firestoreRequest(projectId, saToken, '/settings/pricing');
  if (pRes.ok) {
    const pDoc = (await pRes.json()) as { fields?: Record<string, FirestoreValue> };
    const rateVal = Number(readFirestoreValue(pDoc.fields?.usdInrRate));
    if (rateVal > 0) exchangeRate = rateVal;
  }

  // 2. Fetch live services from NotPanel API
  const apiUrl = env.PROVIDER_API_URL || 'https://notpanel.com/api/v3';
  const apiKey = env.PROVIDER_API_KEY || '';

  const remoteMap = new Map<string, number>();
  try {
    const upstreamRes = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ key: apiKey, action: 'services' }).toString(),
    });
    if (upstreamRes.ok) {
      const remoteServices = (await upstreamRes.json()) as any[];
      if (Array.isArray(remoteServices)) {
        for (const s of remoteServices) {
          const r = Number(s.rate);
          if (s.service && !isNaN(r) && r > 0) {
            remoteMap.set(String(s.service), r);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[PricingSync] Direct NotPanel API fetch notice:', err);
  }

  // 3. Query all services from Firestore
  const listRes = await firestoreRequest(projectId, saToken, '/services');
  let updatedCount = 0;
  const nowIso = new Date().toISOString();

  if (listRes.ok) {
    const listData = (await listRes.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    const docs = listData.documents || [];
    for (const doc of docs) {
      const docPath = doc.name.split('/documents')[1];
      const extId = String(readFirestoreValue(doc.fields?.externalServiceId) || '');
      const currentRateUSD = Number(readFirestoreValue(doc.fields?.providerRateUSD) || 0);

      const newRateUSD =
        (extId && remoteMap.has(extId))
          ? remoteMap.get(extId)!
          : (currentRateUSD > 0
              ? currentRateUSD
              : (extId && KNOWN_NOTPANEL_RATES[extId] ? KNOWN_NOTPANEL_RATES[extId] : 0));

      if (newRateUSD > 0) {
        const pricing = calculateServicePricing(newRateUSD, exchangeRate);
        await firestoreRequest(
          projectId,
          saToken,
          `${docPath}?updateMask.fieldPaths=providerRateUSD&updateMask.fieldPaths=providerCost&updateMask.fieldPaths=pricePer1000&updateMask.fieldPaths=markupPercent&updateMask.fieldPaths=lastRateSyncAt&updateMask.fieldPaths=updatedAt`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              fields: {
                providerRateUSD: { doubleValue: newRateUSD },
                providerCost: { doubleValue: pricing.providerCostPer1000INR },
                pricePer1000: { doubleValue: pricing.sellingPricePer1000INR },
                markupPercent: { integerValue: '25' },
                lastRateSyncAt: { timestampValue: nowIso },
                updatedAt: { timestampValue: nowIso },
              },
            }),
          }
        );
        updatedCount++;
      }
    }
  }

  // 4. Update /settings/pricing
  await firestoreRequest(
    projectId,
    saToken,
    '/settings/pricing?updateMask.fieldPaths=lastSyncedAt&updateMask.fieldPaths=usdInrRate&updateMask.fieldPaths=markupPercent&updateMask.fieldPaths=updatedAt',
    {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          usdInrRate: { doubleValue: exchangeRate },
          markupPercent: { integerValue: '25' },
          lastSyncedAt: { timestampValue: nowIso },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    }
  );

  return jsonResponse({
    success: true,
    message: `Synchronized ${updatedCount} services with live NotPanel provider rates at USD/INR ${exchangeRate}.`,
    updatedCount,
    exchangeRate,
    lastSyncedAt: nowIso,
  });
}

async function handlePricingRecalculate(request: Request, env: Env): Promise<Response> {
  await verifyAdminCaller(request, env);
  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return jsonResponse({ error: 'FIREBASE_SERVICE_ACCOUNT_JSON secret required for price recalculation' }, 503);
  }

  const saToken = await getServiceAccountAccessToken(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const body = (await request.json().catch(() => ({}))) as { usdInrRate?: number };
  let exchangeRate = Number(body.usdInrRate) || 0;

  if (exchangeRate <= 0) {
    const pRes = await firestoreRequest(projectId, saToken, '/settings/pricing');
    if (pRes.ok) {
      const pDoc = (await pRes.json()) as { fields?: Record<string, FirestoreValue> };
      exchangeRate = Number(readFirestoreValue(pDoc.fields?.usdInrRate)) || DEFAULT_USD_INR_RATE;
    } else {
      exchangeRate = DEFAULT_USD_INR_RATE;
    }
  }

  const nowIso = new Date().toISOString();

  // Update /settings/pricing
  await firestoreRequest(
    projectId,
    saToken,
    '/settings/pricing?updateMask.fieldPaths=usdInrRate&updateMask.fieldPaths=markupPercent&updateMask.fieldPaths=updatedAt',
    {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          usdInrRate: { doubleValue: exchangeRate },
          markupPercent: { integerValue: '25' },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    }
  );

  // Recalculate all services in Firestore
  const listRes = await firestoreRequest(projectId, saToken, '/services');
  let recalculatedCount = 0;

  if (listRes.ok) {
    const listData = (await listRes.json()) as {
      documents?: Array<{ name: string; fields?: Record<string, FirestoreValue> }>;
    };
    const docs = listData.documents || [];
    for (const doc of docs) {
      const docPath = doc.name.split('/documents')[1];
      const extId = String(readFirestoreValue(doc.fields?.externalServiceId) || '');
      let rateUSD = Number(readFirestoreValue(doc.fields?.providerRateUSD) || 0);
      if (rateUSD <= 0 && extId && KNOWN_NOTPANEL_RATES[extId]) {
        rateUSD = KNOWN_NOTPANEL_RATES[extId];
      }

      let costINR = Number(readFirestoreValue(doc.fields?.providerCost) || 0);
      let newCostINR = costINR;
      let newSellingPriceINR = 0;

      if (rateUSD > 0) {
        const pricing = calculateServicePricing(rateUSD, exchangeRate);
        newCostINR = pricing.providerCostPer1000INR;
        newSellingPriceINR = pricing.sellingPricePer1000INR;
      } else if (costINR > 0) {
        newSellingPriceINR = ceilTo2Decimals(costINR * 1.25);
      }

      if (newSellingPriceINR > 0) {
        await firestoreRequest(
          projectId,
          saToken,
          `${docPath}?updateMask.fieldPaths=pricePer1000&updateMask.fieldPaths=providerCost&updateMask.fieldPaths=providerRateUSD&updateMask.fieldPaths=markupPercent&updateMask.fieldPaths=updatedAt`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              fields: {
                pricePer1000: { doubleValue: newSellingPriceINR },
                providerCost: { doubleValue: newCostINR },
                providerRateUSD: { doubleValue: rateUSD },
                markupPercent: { integerValue: '25' },
                updatedAt: { timestampValue: nowIso },
              },
            }),
          }
        );
        recalculatedCount++;
      }
    }
  }

  return jsonResponse({
    success: true,
    message: `Recalculated prices for ${recalculatedCount} services at USD/INR ${exchangeRate} with 25% profit markup.`,
    recalculatedCount,
    exchangeRate,
  });
}

function getFamPayEnv(env: Env): FamPayEnv {
  return {
    fampayApiUrl: env.FAMPAY_API_URL || 'https://famapp.nobelots.cv',
    fampayApiKey: env.FAMPAY_API_KEY || '',
    supabaseUrl: env.SUPABASE_URL,
    supabaseKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY,
  };
}

function getSastaSmsEnv(env: Env): SastaSmsEnv {
  return {
    sastaSmsApiUrl: env.SASTASMS_API_URL || 'https://sastasms.pro/stubs/handler_api.php',
    sastaSmsApiKey: env.SASTASMS_API_KEY || '',
    supabaseUrl: env.SUPABASE_URL,
    supabaseKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY,
  };
}

async function handleOtpRoutes(
  request: Request,
  env: Env,
  pathname: string,
  url: URL
): Promise<Response> {
  const otpEnv = getSastaSmsEnv(env);

  if (pathname.startsWith('/api/admin/otp/')) {
    try {
      await verifyAdminCaller(request, env);
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'Admin authorization required' }, 403);
    }

    try {
      if (pathname === '/api/admin/otp/services' && request.method === 'GET') {
        const res = await listOtpServicesForAdmin(otpEnv);
        return jsonResponse(res.body, res.statusCode);
      }
      if (pathname === '/api/admin/otp/sync' && request.method === 'POST') {
        const res = await syncSastaSmsCatalog(otpEnv);
        return jsonResponse(res.body, res.statusCode);
      }
      if (pathname === '/api/admin/otp/approve' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          code?: string;
          codes?: string[];
          approved?: boolean;
        };
        const res = await setOtpServicesApproval(otpEnv, {
          code: body.code,
          codes: body.codes,
          approved: Boolean(body.approved),
        });
        return jsonResponse(res.body, res.statusCode);
      }
      if (pathname === '/api/admin/otp/balance' && request.method === 'GET') {
        const balance = await fetchSastaSmsBalance(otpEnv);
        return jsonResponse({ success: true, balance, currency: 'INR' });
      }
      if (pathname === '/api/admin/otp/orders' && request.method === 'GET') {
        const res = await listAdminOtpOrders(otpEnv);
        return jsonResponse(res.body, res.statusCode);
      }
      return jsonResponse({ error: 'Admin OTP route not found' }, 404);
    } catch (err: any) {
      return jsonResponse({ error: err?.message || 'SastaSMS admin error' }, 500);
    }
  }

  const auth = await authenticateWorkerUser(request, env);
  if (auth.errorResponse || !auth.user) {
    return auth.errorResponse!;
  }
  const verified = auth.user;

  try {
    if (pathname === '/api/otp/services' && request.method === 'GET') {
      const res = await listApprovedOtpServicesForUser(otpEnv);
      return jsonResponse(res.body, res.statusCode);
    }
    if (pathname === '/api/otp/prices' && request.method === 'GET') {
      const serviceCode = url.searchParams.get('service') || '';
      const res = await getOtpPricesForUserService(otpEnv, serviceCode);
      return jsonResponse(res.body, res.statusCode);
    }
    if (pathname === '/api/otp/orders' && request.method === 'GET') {
      const res = await listUserOtpOrders(otpEnv, verified.uid);
      return jsonResponse(res.body, res.statusCode);
    }
    if (pathname === '/api/otp/buy' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        serviceCode?: string;
        countryCode?: string;
      };
      const res = await buyOtpNumber(otpEnv, {
        userId: verified.uid,
        userEmail: verified.email,
        serviceCode: String(body.serviceCode || ''),
        countryCode: String(body.countryCode || '22'),
      });
      return jsonResponse(res.body, res.statusCode);
    }
    if (pathname === '/api/otp/status' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { orderId?: string };
      const res = await checkOtpOrderStatus(
        otpEnv,
        verified.uid,
        String(body.orderId || '')
      );
      return jsonResponse(res.body, res.statusCode);
    }
    if (pathname === '/api/otp/action' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        orderId?: string;
        action?: 'cancel' | 'finish' | 'retry';
      };
      const act = body.action;
      if (!act || !['cancel', 'finish', 'retry'].includes(act)) {
        return jsonResponse({ error: 'Invalid OTP action' }, 400);
      }
      const res = await performOtpOrderAction(
        otpEnv,
        verified.uid,
        String(body.orderId || ''),
        act
      );
      return jsonResponse(res.body, res.statusCode);
    }
    return jsonResponse({ error: 'OTP route not found' }, 404);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'APPs OTP request failed' }, 500);
  }
}

async function authenticateWorkerUser(
  request: Request,
  env: Env
): Promise<{ user?: VerifiedFirebaseToken; errorResponse?: Response }> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { errorResponse: jsonResponse({ status: 'error', error: 'Authentication required' }, 401) };
  }
  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID;
  try {
    const verified = await verifyFirebaseIdToken(token, projectId);
    return { user: verified };
  } catch (err) {
    return {
      errorResponse: jsonResponse(
        { status: 'error', error: (err as Error)?.message || 'Invalid session token' },
        401
      ),
    };
  }
}

async function handlePaymentsRoute(
  request: Request,
  env: Env,
  pathname: string,
  url: URL
): Promise<Response> {
  const famEnv = getFamPayEnv(env);

  if (pathname === '/api/payments/health' && request.method === 'GET') {
    const health = await checkFamPayHealth(famEnv);
    return jsonResponse(health);
  }

  if (pathname === '/api/payments/settings' && request.method === 'GET') {
    const settings = await getPaymentSettings(famEnv);
    return jsonResponse({ status: 'success', data: settings });
  }

  const auth = await authenticateWorkerUser(request, env);
  if (auth.errorResponse || !auth.user) {
    return auth.errorResponse!;
  }
  const verified = auth.user;

  if (pathname === '/api/payments/settings' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      addFundsEnabled?: boolean;
      minDepositAmount?: number;
      maxDepositAmount?: number;
    };
    const saved = await savePaymentSettings(famEnv, body);
    return jsonResponse({ status: 'success', data: saved });
  }

  if (pathname === '/api/payments/list' && request.method === 'GET') {
    const scope = url.searchParams.get('scope');
    const allRecords = await getPaymentLedger(famEnv);
    const records =
      scope === 'all' ? allRecords : allRecords.filter((p) => p.userId === verified.uid);
    return jsonResponse({ status: 'success', data: records });
  }

  if (pathname === '/api/payments/create' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      amount?: number;
      mode?: 'qr' | 'invoice';
      customerName?: string;
    };
    const result = await createFamPayDeposit(famEnv, {
      userId: verified.uid,
      userEmail: verified.email,
      amount: Number(body.amount),
      mode: body.mode,
      customerName: body.customerName || verified.name,
    });
    return jsonResponse(result.body, result.statusCode);
  }

  if (pathname === '/api/payments/verify' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as {
      utr?: string;
      transactionId?: string;
      invoiceId?: string;
    };
    const result = await verifyFamPayDeposit(famEnv, {
      userId: verified.uid,
      userEmail: verified.email,
      utr: body.utr,
      transactionId: body.transactionId,
      invoiceId: body.invoiceId,
    });
    return jsonResponse(result.body, result.statusCode);
  }

  if (pathname === '/api/payments/status' && request.method === 'GET') {
    const transactionId = url.searchParams.get('transactionId') || undefined;
    const invoiceId = url.searchParams.get('invoiceId') || undefined;
    const result = await verifyFamPayDeposit(famEnv, {
      userId: verified.uid,
      userEmail: verified.email,
      transactionId,
      invoiceId,
    });
    return jsonResponse(result.body, result.statusCode);
  }

  return jsonResponse({ status: 'error', error: 'Payment route not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, {
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
          'access-control-allow-headers': 'Content-Type, Authorization',
        },
      });
    }

    if (url.pathname.startsWith('/api/payments/')) {
      return handlePaymentsRoute(request, env, url.pathname, url);
    }

    if (url.pathname.startsWith('/api/otp/') || url.pathname.startsWith('/api/admin/otp/')) {
      return handleOtpRoutes(request, env, url.pathname, url);
    }

    if (url.pathname === '/api/health') {
      return jsonResponse({
        status: 'healthy',
        service: 'Vault Panel Edge',
        version: '1.2.0',
        provider: 'Cloudflare Workers with Static Assets',
        timestamp: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/auth/verify' && request.method === 'POST') {
      return handleAuthVerify(request, env);
    }

    if (url.pathname === '/api/admin/verify' && request.method === 'POST') {
      return handleAdminVerify(request, env);
    }

    if (url.pathname === '/api/orders/create' && request.method === 'POST') {
      return handleCreateOrder(request, env);
    }

    if (url.pathname === '/api/admin/orders/dispatch' && request.method === 'POST') {
      return handleAdminOrderDispatch(request, env);
    }

    if (url.pathname === '/api/admin/orders/sync-status' && request.method === 'POST') {
      return handleAdminOrderSyncStatus(request, env);
    }

    if (url.pathname === '/api/admin/orders/sync-all' && request.method === 'POST') {
      return handleAdminOrderSyncAll(request, env);
    }

    if (url.pathname === '/api/announcements/active' && request.method === 'GET') {
      return handleActiveAnnouncements(request, env);
    }

    if (url.pathname === '/api/announcements/dismiss' && request.method === 'POST') {
      return handleDismissAnnouncement(request, env);
    }

    if (url.pathname === '/api/admin/announcements') {
      return handleAdminAnnouncements(request, env, url);
    }

    // Catalog Sync & Diagnostics Endpoints
    if (url.pathname === '/api/catalog/sync' && request.method === 'POST') {
      return handleCatalogSync(request, env);
    }

    if (url.pathname === '/api/catalog/diagnostics' && request.method === 'GET') {
      return handleCatalogDiagnostics(request, env);
    }

    // Centralized Pricing Endpoints
    if (url.pathname === '/api/pricing/config' && request.method === 'GET') {
      return handleGetPricingConfig(request, env);
    }

    if (url.pathname === '/api/pricing/sync' && request.method === 'POST') {
      return handlePricingSync(request, env);
    }

    if (url.pathname === '/api/pricing/recalculate' && request.method === 'POST') {
      return handlePricingRecalculate(request, env);
    }

    // Upstream Provider (NotPanel) Endpoints
    if (url.pathname === '/api/provider/balance') {
      return handleProviderProxy(request, env, 'balance');
    }

    if (url.pathname === '/api/provider/services') {
      return handleProviderProxy(request, env, 'services');
    }

    if (url.pathname === '/api/provider/order' && request.method === 'POST') {
      return handleProviderProxy(request, env, 'add');
    }

    if (url.pathname === '/api/provider/status') {
      return handleProviderProxy(request, env, 'status');
    }

    // Pass all other traffic to static assets handler (SPA routing)
    return env.ASSETS.fetch(request);
  },

  /**
   * Periodic background cron handler: automatically syncs provider rates and recalculates prices
   */
  async scheduled(_controller: any, env: Env, ctx: any): Promise<void> {
    try {
      const mockReq = new Request('https://edge.internal/api/catalog/sync', {
        method: 'POST',
        headers: { 'X-Scheduled-Worker': 'true' },
      });
      if ((env.PROVIDER_API_KEY || env.PROVIDER2_API_KEY || env.PROVIDER3_API_KEY) && env.SUPABASE_URL && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY)) {
        ctx.waitUntil(handleCatalogSync(mockReq, env).catch((err) => console.error('[Cron] Catalog sync error:', err)));
        ctx.waitUntil(
          syncAllDispatchedOrdersStatus({
            supabaseUrl: env.SUPABASE_URL,
            supabaseKey: env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '',
            providerApiUrl: env.PROVIDER_API_URL || 'https://notpanel.com/api/v3',
            providerApiKey: env.PROVIDER_API_KEY || '',
            provider2ApiUrl: env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2',
            provider2ApiKey: env.PROVIDER2_API_KEY || '',
            provider3ApiUrl: env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2',
            provider3ApiKey: env.PROVIDER3_API_KEY || '',
          }).catch((err) => console.error('[Cron] Order status sync error:', err))
        );
      } else if (env.FIREBASE_SERVICE_ACCOUNT_JSON && env.PROVIDER_API_KEY) {
        ctx.waitUntil(handlePricingSync(mockReq, env).catch((err) => console.error('[Cron] Rate sync error:', err)));
      }
    } catch (err) {
      console.error('[Worker Cron] Scheduled event failure:', err);
    }
  },
};
