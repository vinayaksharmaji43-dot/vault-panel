/**
 * Production Node.js Server for Vault Panel (Optional Web Service runtime)
 * Serves static SPA assets from ./dist AND server-side /api/* endpoints
 * while keeping PROVIDER_API_KEY strictly on the server.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {
  syncAllProviderCatalogs,
  syncFullNotPanelCatalog,
} from './src/lib/notpanelSync.ts';
import {
  checkFamPayHealth,
  createFamPayDeposit,
  getPaymentLedger,
  getPaymentSettings,
  savePaymentSettings,
  verifyFamPayDeposit,
} from './src/lib/famappGateway.ts';
import {
  createOrderWithSupabaseWallet,
  dispatchExistingOrderToProvider,
  refreshOrderStatusFromProvider,
  syncAllDispatchedOrdersStatus,
} from './src/lib/orderEngine.ts';
import {
  deleteAnnouncementForAdmin,
  dismissAnnouncementForUser,
  getActiveAnnouncementsForVisitor,
  listAnnouncementsForAdmin,
  saveAnnouncementForAdmin,
} from './src/lib/announcementEngine.ts';
import {
  buyOtpNumber,
  checkOtpOrderStatus,
  fetchSastaSmsBalance,
  getOtpPricesForUserService,
  listAdminOtpOrders,
  listApprovedOtpServicesForUser,
  listOtpServicesForAdmin,
  performOtpOrderAction,
  setOtpServicesApproval,
  syncSastaSmsCatalog,
} from './src/lib/sastaSmsEngine.ts';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const PROVIDER_API_URL = process.env.PROVIDER_API_URL || 'https://notpanel.com/api/v3';
const PROVIDER_API_KEY = process.env.PROVIDER_API_KEY || '';
const PROVIDER2_API_URL = process.env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2';
const PROVIDER2_API_KEY = process.env.PROVIDER2_API_KEY || '';
const PROVIDER3_API_URL = process.env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2';
const PROVIDER3_API_KEY = process.env.PROVIDER3_API_KEY || '';
const SASTASMS_API_URL =
  process.env.SASTASMS_API_URL || 'https://sastasms.pro/stubs/handler_api.php';
const SASTASMS_API_KEY = process.env.SASTASMS_API_KEY || '';
const FAMPAY_API_URL = process.env.FAMPAY_API_URL || 'https://famapp.nobelots.cv';
const FAMPAY_API_KEY = process.env.FAMPAY_API_KEY || '';
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'vault-panel-ca732';
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET || '';

const JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let cachedJwks = null;

function base64UrlToBytes(b64u) {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Uint8Array.from(Buffer.from(padded + '='.repeat(padLen), 'base64'));
}

async function verifyNodeFirebaseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) throw new Error('Authentication required');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed session token');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(base64UrlToBytes(headerB64)).toString('utf8'));
  const payload = JSON.parse(Buffer.from(base64UrlToBytes(payloadB64)).toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid token algorithm');
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) throw new Error('Authentication token expired');
  if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('Invalid token audience');
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.sub) throw new Error('Missing user subject');

  const now = Date.now();
  if (!cachedJwks || cachedJwks.expiresAt <= now) {
    const res = await fetch(JWK_URL);
    if (!res.ok) throw new Error('Unable to fetch signing keys');
    const data = await res.json();
    cachedJwks = { keys: data.keys || [], expiresAt: now + 3600 * 1000 };
  }
  const jwk = cachedJwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Signing key not found');
  const key = await globalThis.crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const ok = await globalThis.crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    base64UrlToBytes(sigB64),
    new TextEncoder().encode(`${headerB64}.${payloadB64}`)
  );
  if (!ok) throw new Error('Invalid token signature');
  return { uid: payload.sub, email: payload.email, name: payload.name };
}

async function verifyNodeAdminCaller(req) {
  const verified = await verifyNodeFirebaseToken(req);
  if (verified.email && verified.email.toLowerCase() === 'vinayaksharmaji43@gmail.com') {
    return verified;
  }
  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(
    verified.uid
  )}`;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const userRes = await fetch(firestoreUrl, {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (userRes && userRes.ok) {
    const docData = await userRes.json();
    const role = docData?.fields?.role?.stringValue || 'user';
    if (['admin', 'super_admin', 'support'].includes(role)) {
      return verified;
    }
  }
  throw new Error('Administrative privilege required');
}

function getFamPayEnv() {
  return {
    fampayApiUrl: FAMPAY_API_URL,
    fampayApiKey: FAMPAY_API_KEY,
    supabaseUrl: SUPABASE_URL,
    supabaseKey: SUPABASE_KEY,
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function resolveUpstreamProvider(reqUrl, parsedBody) {
  const raw = String(
    reqUrl.searchParams.get('provider') || parsedBody?.provider || 'notpanel'
  )
    .trim()
    .toLowerCase();
  if (raw === 'smmvault' || raw === 'prov_smmvault_v2' || raw === 'provider3' || raw === 'server3') {
    return {
      key: 'smmvault',
      apiUrl: PROVIDER3_API_URL,
      apiKey: PROVIDER3_API_KEY,
      envVarName: 'PROVIDER3_API_KEY',
    };
  }
  if (raw === 'primesmm' || raw === 'prov_primesmm_v2' || raw === 'provider2') {
    return {
      key: 'primesmm',
      apiUrl: PROVIDER2_API_URL,
      apiKey: PROVIDER2_API_KEY,
      envVarName: 'PROVIDER2_API_KEY',
    };
  }
  return {
    key: 'notpanel',
    apiUrl: PROVIDER_API_URL,
    apiKey: PROVIDER_API_KEY,
    envVarName: 'PROVIDER_API_KEY',
  };
}

async function proxyProvider(action, reqUrl, bodyText) {
  const parsed = bodyText ? JSON.parse(bodyText) : {};
  const provider = resolveUpstreamProvider(reqUrl, parsed);
  if (!provider.apiKey) {
    return {
      status: 503,
      data: { error: `${provider.envVarName} is not configured on the server` },
    };
  }

  const params = new URLSearchParams();
  params.set('key', provider.apiKey);
  params.set('action', action);

  if (action === 'services') {
    const lang = reqUrl.searchParams.get('language');
    if (lang) params.set('language', lang);
  } else if (action === 'status') {
    const order = reqUrl.searchParams.get('order') || '';
    if (!order) return { status: 400, data: { error: 'Order ID is required' } };
    params.set('order', order);
  } else if (action === 'add') {
    if (!parsed.service || !parsed.link || !parsed.quantity) {
      return { status: 400, data: { error: 'Missing required order fields: service, link, quantity' } };
    }
    params.set('service', String(parsed.service));
    params.set('link', String(parsed.link));
    params.set('quantity', String(parsed.quantity));
    if (parsed.requestId) params.set('request_id', String(parsed.requestId));
    if (parsed.comments) params.set('comments', String(parsed.comments));
  }

  const upstreamRes = await fetch(provider.apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const data = await upstreamRes.json();
  return { status: upstreamRes.status, data };
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'OPTIONS' && pathname.startsWith('/api/')) {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization',
      });
      return res.end();
    }

    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'healthy',
        service: 'Vault Panel Node Server',
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname.startsWith('/api/payments/')) {
      const famEnv = getFamPayEnv();

      if (pathname === '/api/payments/health' && req.method === 'GET') {
        const health = await checkFamPayHealth(famEnv);
        return sendJson(res, 200, health);
      }

      if (pathname === '/api/payments/settings' && req.method === 'GET') {
        const settings = await getPaymentSettings(famEnv);
        return sendJson(res, 200, { status: 'success', data: settings });
      }

      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, {
          status: 'error',
          error: authErr?.message || 'Authentication required',
        });
      }

      if (pathname === '/api/payments/settings' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const saved = await savePaymentSettings(famEnv, parsed);
        return sendJson(res, 200, { status: 'success', data: saved });
      }

      if (pathname === '/api/payments/list' && req.method === 'GET') {
        const scope = reqUrl.searchParams.get('scope');
        const all = await getPaymentLedger(famEnv);
        const list = scope === 'all' ? all : all.filter((p) => p.userId === verified.uid);
        return sendJson(res, 200, { status: 'success', data: list });
      }

      if (pathname === '/api/payments/create' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await createFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          amount: Number(parsed.amount),
          mode: parsed.mode,
          customerName: parsed.customerName || verified.name,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/verify' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await verifyFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          utr: parsed.utr,
          transactionId: parsed.transactionId,
          invoiceId: parsed.invoiceId,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/status' && req.method === 'GET') {
        const result = await verifyFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          transactionId: reqUrl.searchParams.get('transactionId') || undefined,
          invoiceId: reqUrl.searchParams.get('invoiceId') || undefined,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      return sendJson(res, 404, { status: 'error', error: 'Payment route not found' });
    }

    if (pathname === '/api/orders/create' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      const parsed = JSON.parse((await readBody(req)) || '{}');
      const result = await createOrderWithSupabaseWallet(
        {
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          providerApiUrl: PROVIDER_API_URL,
          providerApiKey: PROVIDER_API_KEY,
          provider2ApiUrl: PROVIDER2_API_URL,
          provider2ApiKey: PROVIDER2_API_KEY,
          provider3ApiUrl: PROVIDER3_API_URL,
          provider3ApiKey: PROVIDER3_API_KEY,
        },
        {
          userId: verified.uid,
          userEmail: verified.email,
          serviceId: String(parsed.serviceId || ''),
          target: String(parsed.target || ''),
          quantity: Number(parsed.quantity || 0),
          idempotencyKey: String(parsed.idempotencyKey || ''),
        }
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (
      (pathname === '/api/admin/orders/dispatch' ||
        pathname === '/api/admin/orders/sync-status' ||
        pathname === '/api/admin/orders/sync-all') &&
      req.method === 'POST'
    ) {
      try {
        await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      const parsed = JSON.parse((await readBody(req)) || '{}');
      const engineEnv = {
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        providerApiUrl: PROVIDER_API_URL,
        providerApiKey: PROVIDER_API_KEY,
        provider2ApiUrl: PROVIDER2_API_URL,
        provider2ApiKey: PROVIDER2_API_KEY,
        provider3ApiUrl: PROVIDER3_API_URL,
        provider3ApiKey: PROVIDER3_API_KEY,
      };
      const result =
        pathname === '/api/admin/orders/dispatch'
          ? await dispatchExistingOrderToProvider(engineEnv, String(parsed.orderId || ''))
          : pathname === '/api/admin/orders/sync-all'
          ? await syncAllDispatchedOrdersStatus(engineEnv, {
              force: Boolean(parsed.force),
              limit: parsed.limit ? Number(parsed.limit) : undefined,
            })
          : await refreshOrderStatusFromProvider(engineEnv, String(parsed.orderId || ''));
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/announcements/active' && req.method === 'GET') {
      let uid = null;
      try {
        const verified = await verifyNodeFirebaseToken(req);
        uid = verified.uid;
      } catch {
        uid = null;
      }
      const result = await getActiveAnnouncementsForVisitor(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        uid
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/announcements/dismiss' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      const parsed = JSON.parse((await readBody(req)) || '{}');
      const result = await dismissAnnouncementForUser(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        verified.uid,
        String(parsed.announcementId || '')
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/admin/announcements') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      const annEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      if (req.method === 'GET') {
        const result = await listAnnouncementsForAdmin(annEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await saveAnnouncementForAdmin(
          annEnv,
          parsed,
          verified.email || verified.uid
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'DELETE') {
        const queryId = reqUrl.searchParams.get('id');
        const body = queryId ? null : JSON.parse((await readBody(req)) || '{}');
        const result = await deleteAnnouncementForAdmin(annEnv, String(queryId || body?.id || ''));
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    if (pathname.startsWith('/api/admin/otp/')) {
      try {
        await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      const otpEnv = {
        sastaSmsApiUrl: SASTASMS_API_URL,
        sastaSmsApiKey: SASTASMS_API_KEY,
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
      };
      if (pathname === '/api/admin/otp/services' && req.method === 'GET') {
        const result = await listOtpServicesForAdmin(otpEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/otp/sync' && req.method === 'POST') {
        const result = await syncSastaSmsCatalog(otpEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/otp/approve' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await setOtpServicesApproval(otpEnv, {
          code: parsed.code,
          codes: parsed.codes,
          approved: Boolean(parsed.approved),
        });
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/otp/balance' && req.method === 'GET') {
        const balance = await fetchSastaSmsBalance(otpEnv);
        return sendJson(res, 200, { success: true, balance, currency: 'INR' });
      }
      if (pathname === '/api/admin/otp/orders' && req.method === 'GET') {
        const result = await listAdminOtpOrders(otpEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 404, { error: 'Admin OTP route not found' });
    }

    if (pathname.startsWith('/api/otp/')) {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      const otpEnv = {
        sastaSmsApiUrl: SASTASMS_API_URL,
        sastaSmsApiKey: SASTASMS_API_KEY,
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
      };
      if (pathname === '/api/otp/services' && req.method === 'GET') {
        const result = await listApprovedOtpServicesForUser(otpEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/prices' && req.method === 'GET') {
        const serviceCode = reqUrl.searchParams.get('service') || '';
        const result = await getOtpPricesForUserService(otpEnv, serviceCode);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/orders' && req.method === 'GET') {
        const result = await listUserOtpOrders(otpEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/buy' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await buyOtpNumber(otpEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          serviceCode: String(parsed.serviceCode || ''),
          countryCode: String(parsed.countryCode || '22'),
        });
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/status' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await checkOtpOrderStatus(
          otpEnv,
          verified.uid,
          String(parsed.orderId || '')
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/action' && req.method === 'POST') {
        const parsed = JSON.parse((await readBody(req)) || '{}');
        const result = await performOtpOrderAction(
          otpEnv,
          verified.uid,
          String(parsed.orderId || ''),
          parsed.action
        );
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 404, { error: 'OTP route not found' });
    }

    if (pathname === '/api/provider/balance') {
      const result = await proxyProvider('balance', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/services') {
      const result = await proxyProvider('services', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/status') {
      const result = await proxyProvider('status', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/order' && req.method === 'POST') {
      const bodyText = await readBody(req);
      const result = await proxyProvider('add', reqUrl, bodyText);
      return sendJson(res, result.status, result.data);
    }

    if (
      (pathname === '/api/catalog/sync' || pathname === '/api/pricing/sync') &&
      req.method === 'POST'
    ) {
      const targetProvider = reqUrl.searchParams.get('provider') || 'all';
      const syncRes =
        targetProvider === 'notpanel'
          ? await syncFullNotPanelCatalog({
              providerApiUrl: PROVIDER_API_URL,
              providerApiKey: PROVIDER_API_KEY,
              supabaseUrl: SUPABASE_URL,
              supabaseKey: SUPABASE_KEY,
            })
          : await syncAllProviderCatalogs({
              providerApiUrl: PROVIDER_API_URL,
              providerApiKey: PROVIDER_API_KEY,
              provider2ApiUrl: PROVIDER2_API_URL,
              provider2ApiKey: PROVIDER2_API_KEY,
              provider3ApiUrl: PROVIDER3_API_URL,
              provider3ApiKey: PROVIDER3_API_KEY,
              supabaseUrl: SUPABASE_URL,
              supabaseKey: SUPABASE_KEY,
              onlyProvider:
                targetProvider === 'primesmm'
                  ? 'primesmm'
                  : targetProvider === 'smmvault'
                  ? 'smmvault'
                  : undefined,
            });
      return sendJson(res, 200, {
        ...syncRes,
        message: `Synchronized ${syncRes.totalFromProvider} services across ${syncRes.totalPlatformsDetected} platforms.`,
      });
    }

    if (pathname === '/api/catalog/diagnostics' && req.method === 'GET') {
      const diagRes = await fetch(
        `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/admin_settings?key=eq.notpanel_sync_diagnostics&select=value`,
        {
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${SUPABASE_KEY}`,
          },
        }
      );
      const rows = await diagRes.json();
      return sendJson(res, 200, rows?.[0]?.value || { syncStatus: 'never_synced' });
    }

    // Serve static assets from ./dist with SPA fallback
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'content-type': MIME_TYPES[ext] || 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
  }
});

server.listen(PORT, () => {
  console.log(`[VaultPanel Server] Listening on port ${PORT}`);
});

// Automatic periodic catalog & rate sync (every 60 minutes) and active order status sync (every 2 minutes)
if ((PROVIDER_API_KEY || PROVIDER2_API_KEY || PROVIDER3_API_KEY) && SUPABASE_URL && SUPABASE_KEY) {
  setInterval(() => {
    syncAllProviderCatalogs({
      providerApiUrl: PROVIDER_API_URL,
      providerApiKey: PROVIDER_API_KEY,
      provider2ApiUrl: PROVIDER2_API_URL,
      provider2ApiKey: PROVIDER2_API_KEY,
      provider3ApiUrl: PROVIDER3_API_URL,
      provider3ApiKey: PROVIDER3_API_KEY,
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
    })
      .then((r) =>
        console.log(
          `[AutoSync] Synced ${r.totalSavedInDb}/${r.totalFromProvider} services (${r.totalPlatformsDetected} platforms)`
        )
      )
      .catch((err) => console.error('[AutoSync] Failed:', err.message));
  }, 60 * 60 * 1000);

  setInterval(() => {
    syncAllDispatchedOrdersStatus({
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
      providerApiUrl: PROVIDER_API_URL,
      providerApiKey: PROVIDER_API_KEY,
      provider2ApiUrl: PROVIDER2_API_URL,
      provider2ApiKey: PROVIDER2_API_KEY,
      provider3ApiUrl: PROVIDER3_API_URL,
      provider3ApiKey: PROVIDER3_API_KEY,
    })
      .then((res) => {
        const body = res.body;
        if (Number(body?.completedOnProviderCount || 0) > 0) {
          console.log(
            `[OrderStatusSync] Checked ${body.checkedCount} orders; ${body.completedOnProviderCount} completed on API (ready for admin approval).`
          );
        }
      })
      .catch((err) => console.error('[OrderStatusSync] Failed:', err.message));
  }, 2 * 60 * 1000);
}
