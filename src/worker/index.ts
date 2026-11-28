export interface AssetFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  ASSETS: AssetFetcher;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  PROVIDER_API_URL?: string;
  PROVIDER_API_KEY?: string;
}

const DEFAULT_PROJECT_ID = 'vault-panel-ca732';
const JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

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
  const pricePer1000 = Number(readFirestoreValue(serviceDoc.fields?.pricePer1000) || 0);
  const serviceName = String(readFirestoreValue(serviceDoc.fields?.name) || 'Service');
  const category = String(readFirestoreValue(serviceDoc.fields?.category) || 'General');

  if (quantity < minQty || quantity > maxQty) {
    return jsonResponse(
      { error: `Quantity must be between ${minQty} and ${maxQty}` },
      400
    );
  }

  // Server-side cost calculation (never trust client price)
  const totalAmount = Math.round(((pricePer1000 / 1000) * quantity) * 100) / 100;
  if (totalAmount <= 0) {
    return jsonResponse({ error: 'Invalid service pricing configuration' }, 400);
  }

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
  const apiUrl = env.PROVIDER_API_URL || 'https://notpanel.com/api/v3';
  const apiKey = env.PROVIDER_API_KEY || 'np_live_43a083ac782905471ac3698900e98a77';

  const url = new URL(request.url);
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
    const body = (await request.json().catch(() => null)) as any;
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

  const data = await upstreamRes.json();
  return jsonResponse(data, upstreamRes.status);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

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
};
