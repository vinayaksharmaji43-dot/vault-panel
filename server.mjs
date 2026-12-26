/**
 * Production Node.js Server for Vault Panel (Optional Web Service runtime)
 * Serves static SPA assets from ./dist AND server-side /api/* endpoints
 * while keeping PROVIDER_API_KEY strictly on the server.
 */

import dns from 'node:dns';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}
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
  adminActionBinanceDeposit,
  checkBinanceHealth,
  getBinanceSettings,
  saveBinanceSettings,
  verifyBinanceDeposit,
} from './src/lib/binanceGateway.ts';
import {
  getAdminSettingKv,
  getPublicSettingKv,
  saveAdminSettingKv,
} from './src/lib/adminSettingsServer.ts';
import {
  getAdminNotificationSettings,
  getAdminPushConfig,
  listAdminNotifications,
  markAdminNotificationsRead,
  removeAdminPushSubscription,
  saveAdminNotificationSettings,
  saveAdminPushSubscription,
  sendTestAdminPush,
} from './src/lib/adminNotificationEngine.ts';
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
  recordAnnouncementViewForUser,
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
import {
  RateLimiter,
  buildRateLimitHeaders,
  extractClientIp,
  resolveRateLimitStore,
} from './src/lib/rateLimiter.ts';
import {
  adjustAdminApiWallet,
  generateOrRegenerateUserApiKey,
  getAdminApiAnalytics,
  getAdminApiClientDetails,
  getUserApiAccessDashboard,
  handlePublicSmmApiRequest,
  listAdminApiClients,
  listAdminApiOrders,
  listAdminApiServices,
  revokeUserApiKey,
  updateAdminApiClientStatus,
  updateUserApiClientProfile,
  upsertAdminApiServiceSetting,
} from './src/lib/apiProviderEngine.ts';
import {
  AdminAnnouncementDeleteSchema,
  AdminAnnouncementSchema,
  AdminBinanceActionSchema,
  AdminBinanceSettingsSchema,
  AdminCatalogSyncQuerySchema,
  AdminNotificationReadSchema,
  AdminNotificationSettingsSchema,
  AdminOrderIdSchema,
  AdminOrderStatusUpdateSchema,
  AdminOrderSyncAllSchema,
  AdminOtpApproveSchema,
  AdminPaymentSettingsSchema,
  AdminPushSubscribeSchema,
  AdminPushUnsubscribeSchema,
  AdminSavePaymentMethodsSchema,
  AdminTicketMarkReadSchema,
  AdminWalletAdjustSchema,
  AdminApiClientStatusSchema,
  AdminApiServiceSettingSchema,
  AdminApiWalletAdjustSchema,
  BinanceVerifySchema,
  UserApiGenerateKeySchema,
  UserApiProfileUpdateSchema,
  CompleteRegistrationSchema,
  CreateOrderSchema,
  CreateSupportTicketSchema,
  ReplySupportTicketSchema,
  CreatePaymentSchema,
  DismissAnnouncementSchema,
  OtpActionSchema,
  OtpBuySchema,
  OtpPricesQuerySchema,
  OtpStatusSchema,
  PaymentListQuerySchema,
  PaymentStatusQuerySchema,
  PaymentWebhookPayloadSchema,
  ProviderOrderSchema,
  ProviderQuerySchema,
  VerifyPaymentSchema,
  parseSafeJson,
  queryParamsToObject,
  sanitizePublicError,
  validateUploadedFileContent,
  validateWithSchema,
  verifyWebhookSignature,
} from './src/lib/validation.ts';
import {
  completeUserRegistration,
  createAuthorizedUserTicket,
  executeAdminWalletAdjustmentServer,
  getAdminOverviewDataServer,
  getAuthorizedUserWallet,
  getUserRegistrationStatus,
  listAdminAllOrders,
  listAdminAllWallets,
  listAdminActivityServer,
  listAdminUsersServer,
  listAuthorizedUserNotifications,
  listAuthorizedUserOrders,
  markTicketReadByAdmin,
  replyToAuthorizedUserTicket,
  listAuthorizedUserTickets,
  listAuthorizedUserTransactions,
  listPaymentMethodsServer,
  savePaymentMethodsServer,
  updateAdminOrderStatusServer,
} from './src/lib/authzEngine.ts';
import {
  TutorialStatusUpdateSchema,
  getUserTutorialStatus,
  saveUserTutorialStatus,
} from './src/lib/tutorialEngine.ts';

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
const BINANCE_API_KEY = process.env.BINANCE_API_KEY || '';
const BINANCE_API_SECRET = process.env.BINANCE_API_SECRET || '';
const FIREBASE_PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'vault-panel-ca732';
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const SUPABASE_JWT_SECRET = process.env.SUPABASE_JWT_SECRET || '';
const UPSTASH_REDIS_REST_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const UPSTASH_REDIS_REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const TRUST_PROXY_HOPS = Number(
  process.env.TRUST_PROXY_HOPS ??
    (process.env.RENDER === 'true' || process.env.TRUST_PROXY === 'true' ? 1 : 0)
);

const useDistributedRateLimit =
  process.env.RATE_LIMIT_STORE === 'supabase' ||
  process.env.NODE_ENV === 'production' ||
  process.env.RENDER === 'true';

const rateLimitStore = resolveRateLimitStore({
  nodeEnv: process.env.NODE_ENV,
  isRender: process.env.RENDER === 'true',
  trustProxyHops: TRUST_PROXY_HOPS,
  upstashRedisRestUrl: UPSTASH_REDIS_REST_URL,
  upstashRedisRestToken: UPSTASH_REDIS_REST_TOKEN,
  supabaseUrl: useDistributedRateLimit ? SUPABASE_URL : undefined,
  supabaseKey: useDistributedRateLimit ? SUPABASE_KEY : undefined,
});
const rateLimiter = new RateLimiter(rateLimitStore);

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
    const status = docData?.fields?.status?.stringValue || 'active';
    if (status === 'suspended') {
      throw new Error('Account is suspended');
    }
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

function getBinanceEnv() {
  return {
    ...getFamPayEnv(),
    binanceApiKey: BINANCE_API_KEY,
    binanceApiSecret: BINANCE_API_SECRET,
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

function resolveCorsOrigin(originHeader) {
  if (!originHeader) return '';
  const raw = String(originHeader).trim();
  const explicit = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (explicit.includes(raw)) return raw;
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (
      (u.protocol === 'https:' &&
        (host.endsWith('.onrender.com') ||
          host.endsWith('.pages.dev') ||
          host.endsWith('.workers.dev'))) ||
      (process.env.NODE_ENV !== 'production' &&
        (host === 'localhost' || host === '127.0.0.1'))
    ) {
      return raw;
    }
  } catch {
    return '';
  }
  return '';
}

function buildSecurityHeaders(req) {
  const corsOrigin = resolveCorsOrigin(req?.headers?.origin);
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const headers = {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    vary: 'Origin',
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'Content-Type, Authorization',
    'access-control-expose-headers':
      'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, RateLimit-Policy, Retry-After',
  };
  if (corsOrigin) {
    headers['access-control-allow-origin'] = corsOrigin;
  }
  if (proto === 'https' || process.env.RENDER === 'true') {
    headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains';
  }
  return headers;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...buildSecurityHeaders(res.__req),
    ...(res.__rateLimitHeaders || {}),
  });
  res.end(JSON.stringify(data));
}

async function applyAuthRateLimit(req, res, pathname, clientIp, verified, isAdmin = false) {
  const result = await rateLimiter.checkAuthorized({
    pathname,
    method: req.method || 'GET',
    clientIp,
    tier: isAdmin ? 'admin' : 'user',
    uid: verified?.uid,
  });
  res.__rateLimitHeaders = buildRateLimitHeaders(result);
  if (!result.allowed) {
    sendJson(res, 429, {
      status: 'error',
      error: 'Too many requests. Please try again later.',
      retryAfter: result.retryAfterSeconds,
    });
    return false;
  }
  return true;
}

async function isCallerAdmin(verified, req) {
  if (verified.email && verified.email.toLowerCase() === 'vinayaksharmaji43@gmail.com') {
    return true;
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
    const status = docData?.fields?.status?.stringValue || 'active';
    if (status === 'suspended') {
      return false;
    }
    const role = docData?.fields?.role?.stringValue || 'user';
    if (['admin', 'super_admin', 'support'].includes(role)) {
      return true;
    }
  }
  return false;
}

async function readRawBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new Error('Request payload exceeds maximum allowed size');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readBody(req) {
  const buf = await readRawBody(req, 256 * 1024);
  return buf.toString('utf8');
}

async function readSafeJsonBody(req, res) {
  let rawText = '';
  try {
    rawText = await readBody(req);
  } catch (err) {
    sendJson(res, 413, { status: 'error', error: sanitizePublicError(err, 'Payload too large') });
    return null;
  }
  const parsed = parseSafeJson(rawText);
  if (!parsed.ok) {
    sendJson(res, 400, { status: 'error', error: parsed.error });
    return null;
  }
  return parsed.data;
}

function validateInput(schema, input, res) {
  const checked = validateWithSchema(schema, input);
  if (!checked.ok) {
    sendJson(res, checked.statusCode, checked.body);
    return null;
  }
  return checked.data;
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
  if (!upstreamRes.ok || (data && typeof data === 'object' && 'error' in data && data.error)) {
    const safeMsg = sanitizePublicError(
      new Error(String((data && data.error) || 'Upstream provider error')),
      'Upstream provider error'
    );
    return { status: upstreamRes.ok ? 200 : upstreamRes.status, data: { error: safeMsg } };
  }
  return { status: upstreamRes.status, data };
}

const server = http.createServer(async (req, res) => {
  res.__req = req;
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'OPTIONS' && pathname.startsWith('/api/')) {
      res.writeHead(204, buildSecurityHeaders(req));
      return res.end();
    }

    let clientIp = 'unknown';
    if (pathname.startsWith('/api/')) {
      clientIp = extractClientIp({
        headers: req.headers,
        remoteAddress: req.socket?.remoteAddress,
        trustProxyHops: TRUST_PROXY_HOPS,
      });
      const hasAuthHeader = Boolean(req.headers.authorization?.startsWith('Bearer '));
      const rlGate = hasAuthHeader
        ? await rateLimiter.checkPreAuth({
            pathname,
            method: req.method || 'GET',
            clientIp,
          })
        : await rateLimiter.checkAuthorized({
            pathname,
            method: req.method || 'GET',
            clientIp,
            tier: 'anon',
          });
      res.__rateLimitHeaders = buildRateLimitHeaders(rlGate);
      if (!rlGate.allowed) {
        return sendJson(res, 429, {
          status: 'error',
          error: 'Too many requests. Please try again later.',
          retryAfter: rlGate.retryAfterSeconds,
        });
      }
    }

    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'healthy',
        service: 'Vault Panel Node Server',
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === '/api/v2' && (req.method === 'POST' || req.method === 'GET')) {
      const preRl = await rateLimiter.check({
        key: `smm_api_v2:ip:${clientIp}`,
        limit: 120,
        windowSeconds: 60,
        route: '/api/v2',
        tier: 'public',
        limitType: 'ip',
        group: 'smm_api_v2',
        clientIp,
      });
      if (!preRl.allowed) {
        return sendJson(
          res,
          429,
          { error: 'Rate limit exceeded. Please slow down.', code: 'RATE_LIMITED' },
          buildRateLimitHeaders(preRl)
        );
      }

      let params = {};
      if (req.method === 'POST') {
        let rawText = '';
        try {
          rawText = await readRawBody(req, 32 * 1024);
        } catch {
          return sendJson(res, 413, { error: 'Request payload too large', code: 'PAYLOAD_TOO_LARGE' });
        }
        const ct = String(req.headers['content-type'] || '').toLowerCase();
        if (ct.includes('application/json')) {
          const parsed = parseSafeJson(rawText);
          if (!parsed.ok || typeof parsed.data !== 'object' || parsed.data === null || Array.isArray(parsed.data)) {
            return sendJson(res, 400, { error: 'Invalid JSON payload', code: 'INVALID_JSON' });
          }
          for (const [k, v] of Object.entries(parsed.data)) {
            if (v !== undefined && v !== null) params[k] = String(v);
          }
        } else {
          const sp = new URLSearchParams(rawText);
          params = queryParamsToObject(sp);
        }
      } else {
        params = queryParamsToObject(url.searchParams);
      }

      const authHeader = String(req.headers.authorization || '').trim();
      const xApiKey = String(req.headers['x-api-key'] || '').trim();
      const bearerKey = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      const rawKey = bearerKey || xApiKey || String(params.key || '').trim();
      const action = String(params.action || '').trim();

      const result = await handlePublicSmmApiRequest(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        {
          method: req.method,
          endpoint: pathname,
          clientIp,
          rawKey,
          action,
          params,
        }
      );
      return sendJson(res, result.statusCode, result.body, buildRateLimitHeaders(preRl));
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

      if (pathname === '/api/payments/binance/health' && req.method === 'GET') {
        const health = await checkBinanceHealth(getBinanceEnv());
        return sendJson(res, 200, health);
      }

      if (pathname === '/api/payments/binance/settings' && req.method === 'GET') {
        const bnEnv = getBinanceEnv();
        const settings = await getBinanceSettings(bnEnv);
        return sendJson(res, 200, {
          status: 'success',
          data: {
            ...settings,
            configured: Boolean(BINANCE_API_KEY && BINANCE_API_SECRET),
          },
        });
      }

      if (pathname === '/api/payments/webhook' && req.method === 'POST') {
        const rawBuf = await readRawBody(req, 64 * 1024).catch(() => null);
        if (!rawBuf) {
          return sendJson(res, 413, { status: 'error', error: 'Webhook payload too large' });
        }
        const rawText = rawBuf.toString('utf8');
        const sigCheck = await verifyWebhookSignature({
          rawBody: rawText,
          signatureHeader:
            req.headers['x-fampay-signature'] || req.headers['x-webhook-signature'],
          secret: process.env.FAMPAY_WEBHOOK_SECRET || FAMPAY_API_KEY,
          timestampHeader: req.headers['x-webhook-timestamp'],
        });
        if (!sigCheck.ok) {
          return sendJson(res, 401, { status: 'error', error: sigCheck.error });
        }
        const parsedJson = parseSafeJson(rawText);
        if (!parsedJson.ok) {
          return sendJson(res, 400, { status: 'error', error: parsedJson.error });
        }
        const webhookData = validateInput(PaymentWebhookPayloadSchema, parsedJson.data, res);
        if (!webhookData) return;
        return sendJson(res, 200, { status: 'success', received: true });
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
      const isAdmin = await isCallerAdmin(verified, req);
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, isAdmin))) return;

      if (pathname === '/api/payments/settings' && req.method === 'POST') {
        if (!isAdmin) {
          return sendJson(res, 403, { status: 'error', error: 'Administrative privilege required' });
        }
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminPaymentSettingsSchema, rawBody, res);
        if (!validated) return;
        const saved = await savePaymentSettings(famEnv, validated);
        return sendJson(res, 200, { status: 'success', data: saved });
      }

      if (pathname === '/api/payments/list' && req.method === 'GET') {
        const query = validateInput(
          PaymentListQuerySchema,
          queryParamsToObject(reqUrl.searchParams),
          res
        );
        if (!query) return;
        if (query.scope === 'all' && !isAdmin) {
          return sendJson(res, 403, { status: 'error', error: 'Administrative privilege required' });
        }
        const all = await getPaymentLedger(famEnv);
        const list = query.scope === 'all' ? all : all.filter((p) => p.userId === verified.uid);
        return sendJson(res, 200, { status: 'success', data: list });
      }

      if (pathname === '/api/payments/create' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(CreatePaymentSchema, rawBody, res);
        if (!validated) return;
        const result = await createFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          amount: validated.amount,
          mode: validated.mode,
          customerName: validated.customerName || verified.name,
          walletScope: validated.walletScope,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/verify' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(VerifyPaymentSchema, rawBody, res);
        if (!validated) return;
        const result = await verifyFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          utr: validated.utr,
          transactionId: validated.transactionId,
          invoiceId: validated.invoiceId,
          walletScope: validated.walletScope,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/binance/settings' && req.method === 'POST') {
        if (!isAdmin) {
          return sendJson(res, 403, { status: 'error', error: 'Administrative privilege required' });
        }
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminBinanceSettingsSchema, rawBody, res);
        if (!validated) return;
        const saved = await saveBinanceSettings(getBinanceEnv(), validated);
        return sendJson(res, 200, { status: 'success', data: saved });
      }

      if (pathname === '/api/payments/binance/verify' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(BinanceVerifySchema, rawBody, res);
        if (!validated) return;
        const result = await verifyBinanceDeposit(getBinanceEnv(), {
          userId: verified.uid,
          userEmail: verified.email,
          mode: validated.mode,
          referenceId: validated.referenceId,
          amountUsdt: validated.amountUsdt,
          walletScope: validated.walletScope,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/binance/admin-action' && req.method === 'POST') {
        if (!isAdmin) {
          return sendJson(res, 403, { status: 'error', error: 'Administrative privilege required' });
        }
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminBinanceActionSchema, rawBody, res);
        if (!validated) return;
        const result = await adminActionBinanceDeposit(getBinanceEnv(), {
          id: validated.id,
          action: validated.action,
          adminEmail: verified.email || verified.uid,
          amountUsdt: validated.amountUsdt,
          reason: validated.reason,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/payments/status' && req.method === 'GET') {
        const query = validateInput(
          PaymentStatusQuerySchema,
          queryParamsToObject(reqUrl.searchParams),
          res
        );
        if (!query) return;
        const result = await verifyFamPayDeposit(famEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          transactionId: query.transactionId,
          invoiceId: query.invoiceId,
        });
        return sendJson(res, result.statusCode, result.body);
      }

      return sendJson(res, 404, { status: 'error', error: 'Payment route not found' });
    }

    if (pathname === '/api/uploads' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
      if (!SUPABASE_URL || !SUPABASE_KEY) {
        return sendJson(res, 503, { status: 'error', error: 'Storage service unavailable' });
      }
      const rawBuf = await readRawBody(req, 11 * 1024 * 1024).catch(() => null);
      if (!rawBuf) {
        return sendJson(res, 413, { status: 'error', error: 'Uploaded file exceeds maximum size' });
      }
      const formReq = new Request('http://internal/upload', {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] || '' },
        body: rawBuf,
      });
      const formData = await formReq.formData().catch(() => null);
      const fileEntry = formData?.get('file');
      if (!fileEntry || typeof fileEntry === 'string') {
        return sendJson(res, 400, { status: 'error', error: 'Missing file in form data' });
      }
      const bytes = new Uint8Array(await fileEntry.arrayBuffer());
      const folderField = String(formData?.get('folder') || 'uploads');
      const checked = validateUploadedFileContent({
        bytes,
        fileName: fileEntry.name || 'upload',
        declaredMimeType: fileEntry.type || undefined,
        folder: folderField,
      });
      if (!checked.ok) {
        return sendJson(res, 400, { status: 'error', error: checked.error });
      }
      const objectPath = `${checked.safeFolder}/${verified.uid}/${globalThis.crypto.randomUUID()}_${checked.safeFileName}`;
      const baseSupa = SUPABASE_URL.replace(/\/+$/, '');
      const uploadHeaders = {
        apikey: SUPABASE_KEY,
        'Content-Type': checked.detectedMime,
        'x-upsert': 'false',
      };
      if (!SUPABASE_KEY.startsWith('sb_')) {
        uploadHeaders.Authorization = `Bearer ${SUPABASE_KEY}`;
      }
      const uploadRes = await fetch(
        `${baseSupa}/storage/v1/object/vault-assets/${objectPath}`,
        {
          method: 'POST',
          headers: uploadHeaders,
          body: bytes,
        }
      );
      if (!uploadRes.ok) {
        return sendJson(res, 502, { status: 'error', error: 'Failed to store uploaded file' });
      }
      return sendJson(res, 200, {
        status: 'success',
        url: `${baseSupa}/storage/v1/object/public/vault-assets/${objectPath}`,
        path: objectPath,
        fileName: checked.safeFileName,
        fileSize: bytes.byteLength,
        mimeType: checked.detectedMime,
      });
    }

    if (pathname === '/api/uploads/signed-url' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      const isAdmin = await isCallerAdmin(verified, req);
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, isAdmin))) return;
      if (!SUPABASE_URL || !SUPABASE_KEY) {
        return sendJson(res, 503, { status: 'error', error: 'Storage service unavailable' });
      }
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const objectPath = String(rawBody?.path || '').trim().replace(/^\/+/, '');
      if (!objectPath || objectPath.includes('..') || objectPath.length > 260) {
        return sendJson(res, 400, { status: 'error', error: 'Invalid file path' });
      }
      if (!isAdmin && !objectPath.includes(`/${verified.uid}/`)) {
        return sendJson(res, 403, { status: 'error', error: 'Forbidden: cannot access another user file' });
      }
      const baseSupa = SUPABASE_URL.replace(/\/+$/, '');
      const signHeaders = {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
      };
      if (!SUPABASE_KEY.startsWith('sb_')) {
        signHeaders.Authorization = `Bearer ${SUPABASE_KEY}`;
      }
      const signRes = await fetch(`${baseSupa}/storage/v1/object/sign/vault-assets/${objectPath}`, {
        method: 'POST',
        headers: signHeaders,
        body: JSON.stringify({ expiresIn: 300 }),
      });
      if (!signRes.ok) {
        return sendJson(res, 502, { status: 'error', error: 'Failed to generate signed URL' });
      }
      const signData = await signRes.json();
      const signedPath = signData?.signedURL || '';
      return sendJson(res, 200, {
        status: 'success',
        signedUrl: signedPath.startsWith('http') ? signedPath : `${baseSupa}/storage/v1${signedPath}`,
        expiresIn: 300,
      });
    }

    if (pathname === '/api/orders/create' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(CreateOrderSchema, rawBody, res);
      if (!validated) return;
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
          serviceId: validated.serviceId,
          target: validated.target,
          quantity: validated.quantity,
          idempotencyKey: validated.idempotencyKey || '',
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
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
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
      if (pathname === '/api/admin/orders/sync-all') {
        const validated = validateInput(AdminOrderSyncAllSchema, rawBody, res);
        if (!validated) return;
        const result = await syncAllDispatchedOrdersStatus(engineEnv, {
          force: Boolean(validated.force),
          limit: validated.limit,
        });
        return sendJson(res, result.statusCode, result.body);
      }
      const validated = validateInput(AdminOrderIdSchema, rawBody, res);
      if (!validated) return;
      const result =
        pathname === '/api/admin/orders/dispatch'
          ? await dispatchExistingOrderToProvider(engineEnv, validated.orderId)
          : await refreshOrderStatusFromProvider(engineEnv, validated.orderId);
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/announcements/active' && req.method === 'GET') {
      let uid = null;
      try {
        const verified = await verifyNodeFirebaseToken(req);
        uid = verified.uid;
        if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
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
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(DismissAnnouncementSchema, rawBody, res);
      if (!validated) return;
      const result = await dismissAnnouncementForUser(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        verified.uid,
        validated.announcementId
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/announcements/view' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { error: authErr?.message || 'Authentication required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(DismissAnnouncementSchema, rawBody, res);
      if (!validated) return;
      const result = await recordAnnouncementViewForUser(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        verified.uid,
        validated.announcementId
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/public/settings-kv' && req.method === 'GET') {
      const key = String(reqUrl.searchParams.get('key') || '').trim();
      const result = await getPublicSettingKv(getFamPayEnv(), key);
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/admin/settings-kv') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      if (req.method === 'GET') {
        const key = String(reqUrl.searchParams.get('key') || '').trim();
        const result = await getAdminSettingKv(getFamPayEnv(), key);
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const key = typeof rawBody?.key === 'string' ? rawBody.key.trim() : '';
        const result = await saveAdminSettingKv(getFamPayEnv(), key, rawBody?.value);
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    if (pathname === '/api/admin/announcements') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const annEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      if (req.method === 'GET') {
        const result = await listAnnouncementsForAdmin(annEnv);
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminAnnouncementSchema, rawBody, res);
        if (!validated) return;
        const result = await saveAnnouncementForAdmin(
          annEnv,
          validated,
          verified.email || verified.uid
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'DELETE') {
        const queryId = reqUrl.searchParams.get('id');
        const rawBody = queryId ? { id: queryId } : await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminAnnouncementDeleteSchema, rawBody, res);
        if (!validated) return;
        const result = await deleteAnnouncementForAdmin(annEnv, validated.id);
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    if (pathname.startsWith('/api/admin/otp/')) {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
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
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminOtpApproveSchema, rawBody, res);
        if (!validated) return;
        const result = await setOtpServicesApproval(otpEnv, {
          code: validated.code,
          codes: validated.codes,
          approved: validated.approved,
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
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, false))) return;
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
        const query = validateInput(
          OtpPricesQuerySchema,
          queryParamsToObject(reqUrl.searchParams),
          res
        );
        if (!query) return;
        const result = await getOtpPricesForUserService(otpEnv, query.service || '');
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/orders' && req.method === 'GET') {
        const result = await listUserOtpOrders(otpEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/buy' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(OtpBuySchema, rawBody, res);
        if (!validated) return;
        const result = await buyOtpNumber(otpEnv, {
          userId: verified.uid,
          userEmail: verified.email,
          serviceCode: validated.serviceCode,
          countryCode: validated.countryCode,
        });
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/status' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(OtpStatusSchema, rawBody, res);
        if (!validated) return;
        const result = await checkOtpOrderStatus(
          otpEnv,
          verified.uid,
          validated.orderId
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/otp/action' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(OtpActionSchema, rawBody, res);
        if (!validated) return;
        const result = await performOtpOrderAction(
          otpEnv,
          verified.uid,
          validated.orderId,
          validated.action
        );
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 404, { error: 'OTP route not found' });
    }

    if (pathname.startsWith('/api/me/')) {
      let verified;
      try {
        verified = await verifyNodeFirebaseToken(req);
      } catch (authErr) {
        return sendJson(res, 401, { status: 'error', error: authErr?.message || 'Authentication required' });
      }
      const isAdmin = await isCallerAdmin(verified, req);
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, isAdmin))) return;
      const authzEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      if (pathname === '/api/me/registration-status' && req.method === 'GET') {
        const result = await getUserRegistrationStatus(authzEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/register' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(CompleteRegistrationSchema, rawBody, res);
        if (!validated) return;
        const result = await completeUserRegistration(
          authzEnv,
          verified.uid,
          verified.email || '',
          validated.displayName
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/tickets' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(CreateSupportTicketSchema, rawBody, res);
        if (!validated) return;
        const result = await createAuthorizedUserTicket(
          authzEnv,
          verified.uid,
          verified.email || '',
          validated
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/tickets/reply' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(ReplySupportTicketSchema, rawBody, res);
        if (!validated) return;
        const result = await replyToAuthorizedUserTicket(
          authzEnv,
          verified.uid,
          verified.email || '',
          validated
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/tutorial-status' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(TutorialStatusUpdateSchema, rawBody, res);
        if (!validated) return;
        const result = await saveUserTutorialStatus(authzEnv, verified.uid, validated.action);
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method !== 'GET') {
        return sendJson(res, 405, { status: 'error', error: 'Method not allowed' });
      }
      if (pathname === '/api/me/tutorial-status') {
        const result = await getUserTutorialStatus(authzEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/wallet') {
        const result = await getAuthorizedUserWallet(authzEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/orders') {
        const result = await listAuthorizedUserOrders(authzEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/transactions') {
        const result = await listAuthorizedUserTransactions(authzEnv, verified.uid);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/tickets') {
        const result = await listAuthorizedUserTickets(authzEnv, verified.uid, isAdmin);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/notifications') {
        const result = await listAuthorizedUserNotifications(authzEnv, verified.uid, isAdmin);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/api-access' && req.method === 'GET') {
        const result = await getUserApiAccessDashboard(
          { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
          { uid: verified.uid, email: verified.email || '', name: verified.name }
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/api-access/profile' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(UserApiProfileUpdateSchema, rawBody, res);
        if (!validated) return;
        const result = await updateUserApiClientProfile(
          { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
          { uid: verified.uid, email: verified.email || '' },
          validated
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/api-access/key/generate' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(UserApiGenerateKeySchema, rawBody, res);
        if (!validated) return;
        const result = await generateOrRegenerateUserApiKey(
          { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
          { uid: verified.uid, email: verified.email || '', name: verified.name },
          validated.websiteDomain
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/me/api-access/key/revoke' && req.method === 'POST') {
        const result = await revokeUserApiKey(
          { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
          verified.uid
        );
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 404, { status: 'error', error: 'User data route not found' });
    }

    if (
      (pathname === '/api/admin/data/orders' ||
        pathname === '/api/admin/data/wallets' ||
        pathname === '/api/admin/data/users' ||
        pathname === '/api/admin/data/overview') &&
      req.method === 'GET'
    ) {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const authzEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      const result =
        pathname === '/api/admin/data/overview'
          ? await getAdminOverviewDataServer(authzEnv, true)
          : pathname === '/api/admin/data/users'
          ? await listAdminUsersServer(authzEnv, true)
          : pathname === '/api/admin/data/orders'
          ? await listAdminAllOrders(authzEnv, true)
          : await listAdminAllWallets(authzEnv, true);
      return sendJson(res, result.statusCode, result.body);
    }

    if (
      pathname === '/api/admin/tickets/mark-read' ||
      pathname === '/api/admin/notifications' ||
      pathname === '/api/admin/notifications/read' ||
      pathname === '/api/admin/notifications/settings' ||
      pathname === '/api/admin/notifications/push-config' ||
      pathname === '/api/admin/notifications/subscribe' ||
      pathname === '/api/admin/notifications/unsubscribe' ||
      pathname === '/api/admin/notifications/test-push'
    ) {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, {
          status: 'error',
          error: authErr?.message || 'Admin authorization required',
        });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const notifEnv = {
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
        vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
        vapidSubject: process.env.VAPID_SUBJECT,
      };

      if (pathname === '/api/admin/tickets/mark-read' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminTicketMarkReadSchema, rawBody, res);
        if (!validated) return;
        const result = await markTicketReadByAdmin(notifEnv, true, validated.ticketId);
        return sendJson(res, result.statusCode, result.body);
      }

      if (pathname === '/api/admin/notifications' && req.method === 'GET') {
        const data = await listAdminNotifications(notifEnv, 100);
        return sendJson(res, 200, { status: 'success', ...data });
      }

      if (pathname === '/api/admin/notifications/read' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminNotificationReadSchema, rawBody, res);
        if (!validated) return;
        const data = await markAdminNotificationsRead(notifEnv, validated);
        return sendJson(res, 200, { status: 'success', ...data });
      }

      if (pathname === '/api/admin/notifications/settings') {
        if (req.method === 'GET') {
          const settings = await getAdminNotificationSettings(notifEnv);
          return sendJson(res, 200, { status: 'success', data: settings });
        }
        if (req.method === 'POST') {
          const rawBody = await readSafeJsonBody(req, res);
          if (rawBody === null) return;
          const validated = validateInput(AdminNotificationSettingsSchema, rawBody, res);
          if (!validated) return;
          const saved = await saveAdminNotificationSettings(notifEnv, validated);
          return sendJson(res, 200, { status: 'success', data: saved });
        }
      }

      if (pathname === '/api/admin/notifications/push-config' && req.method === 'GET') {
        const cfg = await getAdminPushConfig(notifEnv, verified.uid);
        return sendJson(res, 200, { status: 'success', data: cfg });
      }

      if (pathname === '/api/admin/notifications/subscribe' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminPushSubscribeSchema, rawBody, res);
        if (!validated) return;
        const data = await saveAdminPushSubscription(
          notifEnv,
          verified.uid,
          verified.email || verified.uid,
          validated
        );
        return sendJson(res, 200, { status: 'success', data });
      }

      if (pathname === '/api/admin/notifications/unsubscribe' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminPushUnsubscribeSchema, rawBody, res);
        if (!validated) return;
        const data = await removeAdminPushSubscription(notifEnv, verified.uid, validated.endpoint);
        return sendJson(res, 200, { status: 'success', data });
      }

      if (pathname === '/api/admin/notifications/test-push' && req.method === 'POST') {
        const data = await sendTestAdminPush(notifEnv, verified.uid);
        return sendJson(res, 200, { status: 'success', data });
      }

      return sendJson(res, 405, { status: 'error', error: 'Method not allowed' });
    }

    if (pathname === '/api/payment-methods' && req.method === 'GET') {
      const result = await listPaymentMethodsServer(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        true
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/admin/payment-methods') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const authzEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      if (req.method === 'GET') {
        const result = await listPaymentMethodsServer(authzEnv, false);
        return sendJson(res, result.statusCode, result.body);
      }
      if (req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminSavePaymentMethodsSchema, rawBody, res);
        if (!validated) return;
        const result = await savePaymentMethodsServer(
          authzEnv,
          true,
          verified.email || verified.uid,
          validated.methods
        );
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 405, { status: 'error', error: 'Method not allowed' });
    }

    if (pathname === '/api/admin/activity' && req.method === 'GET') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const result = await listAdminActivityServer(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        true
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/admin/wallets/adjust' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(AdminWalletAdjustSchema, rawBody, res);
      if (!validated) return;
      const result = await executeAdminWalletAdjustmentServer(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        true,
        verified.email || verified.uid,
        validated
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname.startsWith('/api/admin/api-')) {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const apiEnv = { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY };
      const adminActor = verified.email || verified.uid;

      if (pathname === '/api/admin/api-clients' && req.method === 'GET') {
        const result = await listAdminApiClients(apiEnv, true);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-clients/details' && req.method === 'GET') {
        const clientId = String(url.searchParams.get('clientId') || '').trim();
        if (!clientId) return sendJson(res, 400, { status: 'error', error: 'Missing clientId' });
        const result = await getAdminApiClientDetails(apiEnv, true, clientId);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-clients/status' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminApiClientStatusSchema, rawBody, res);
        if (!validated) return;
        const result = await updateAdminApiClientStatus(
          apiEnv,
          true,
          adminActor,
          validated.clientId,
          validated.status,
          validated.reason
        );
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-wallets/adjust' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminApiWalletAdjustSchema, rawBody, res);
        if (!validated) return;
        const result = await adjustAdminApiWallet(apiEnv, true, adminActor, validated);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-orders' && req.method === 'GET') {
        const result = await listAdminApiOrders(apiEnv, true);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-services' && req.method === 'GET') {
        const result = await listAdminApiServices(apiEnv, true);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-services' && req.method === 'POST') {
        const rawBody = await readSafeJsonBody(req, res);
        if (rawBody === null) return;
        const validated = validateInput(AdminApiServiceSettingSchema, rawBody, res);
        if (!validated) return;
        const result = await upsertAdminApiServiceSetting(apiEnv, true, adminActor, validated);
        return sendJson(res, result.statusCode, result.body);
      }
      if (pathname === '/api/admin/api-analytics' && req.method === 'GET') {
        const result = await getAdminApiAnalytics(apiEnv, true);
        return sendJson(res, result.statusCode, result.body);
      }
      return sendJson(res, 404, { status: 'error', error: 'Admin API route not found' });
    }

    if (pathname === '/api/admin/orders/status' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { status: 'error', error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(AdminOrderStatusUpdateSchema, rawBody, res);
      if (!validated) return;
      const result = await updateAdminOrderStatusServer(
        { supabaseUrl: SUPABASE_URL, supabaseKey: SUPABASE_KEY },
        true,
        verified.email || verified.uid,
        validated.orderId,
        validated.status
      );
      return sendJson(res, result.statusCode, result.body);
    }

    if (pathname === '/api/provider/balance') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const query = validateInput(ProviderQuerySchema, queryParamsToObject(reqUrl.searchParams), res);
      if (!query) return;
      const result = await proxyProvider('balance', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/services') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const query = validateInput(ProviderQuerySchema, queryParamsToObject(reqUrl.searchParams), res);
      if (!query) return;
      const result = await proxyProvider('services', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/status') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const query = validateInput(ProviderQuerySchema, queryParamsToObject(reqUrl.searchParams), res);
      if (!query) return;
      const result = await proxyProvider('status', reqUrl, '');
      return sendJson(res, result.status, result.data);
    }

    if (pathname === '/api/provider/order' && req.method === 'POST') {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const rawBody = await readSafeJsonBody(req, res);
      if (rawBody === null) return;
      const validated = validateInput(ProviderOrderSchema, rawBody, res);
      if (!validated) return;
      const result = await proxyProvider('add', reqUrl, JSON.stringify(validated));
      return sendJson(res, result.status, result.data);
    }

    if (
      (pathname === '/api/catalog/sync' || pathname === '/api/pricing/sync') &&
      req.method === 'POST'
    ) {
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const query = validateInput(
        AdminCatalogSyncQuerySchema,
        queryParamsToObject(reqUrl.searchParams),
        res
      );
      if (!query) return;
      const targetProvider = query.provider || 'all';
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
      let verified;
      try {
        verified = await verifyNodeAdminCaller(req);
      } catch (authErr) {
        return sendJson(res, 403, { error: authErr?.message || 'Admin authorization required' });
      }
      if (!(await applyAuthRateLimit(req, res, pathname, clientIp, verified, true))) return;
      const diagHeaders = {
        apikey: SUPABASE_KEY,
      };
      if (!SUPABASE_KEY.startsWith('sb_')) {
        diagHeaders.Authorization = `Bearer ${SUPABASE_KEY}`;
      }
      const diagRes = await fetch(
        `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/admin_settings?key=eq.notpanel_sync_diagnostics&select=value`,
        {
          headers: diagHeaders,
        }
      );
      const rows = await diagRes.json();
      return sendJson(res, 200, rows?.[0]?.value || { syncStatus: 'never_synced' });
    }

    // Catch-all for any unlisted /api/* route
    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    // Serve static assets from ./dist with SPA fallback, compression, and Cache-Control
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isHashedAsset = filePath.includes(`${path.sep}assets${path.sep}`);
    const isHtmlOrSw = ext === '.html' || safePath === '/sw.js' || safePath === '/manifest.json';
    const cacheControl = isHashedAsset
      ? 'public, max-age=31536000, immutable'
      : isHtmlOrSw
        ? 'no-cache, must-revalidate'
        : 'public, max-age=86400';

    const compressible =
      ext === '.html' ||
      ext === '.js' ||
      ext === '.mjs' ||
      ext === '.css' ||
      ext === '.json' ||
      ext === '.svg' ||
      ext === '.txt' ||
      ext === '.xml';

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    let encoding = 'identity';
    if (compressible) {
      if (acceptEncoding.includes('br')) encoding = 'br';
      else if (acceptEncoding.includes('gzip')) encoding = 'gzip';
    }

    const stat = fs.statSync(filePath);
    const cacheKey = `${filePath}:${stat.mtimeMs}:${encoding}`;
    if (!globalThis.__vpStaticCache) {
      globalThis.__vpStaticCache = new Map();
    }
    const staticCache = globalThis.__vpStaticCache;
    let payload = staticCache.get(cacheKey);
    if (!payload) {
      const raw = fs.readFileSync(filePath);
      if (encoding === 'br') {
        payload = zlib.brotliCompressSync(raw, {
          params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
        });
      } else if (encoding === 'gzip') {
        payload = zlib.gzipSync(raw, { level: 6 });
      } else {
        payload = raw;
      }
      // Keep cache bounded
      if (staticCache.size > 150) {
        staticCache.clear();
      }
      staticCache.set(cacheKey, payload);
    }

    const headers = {
      'content-type': contentType,
      'cache-control': cacheControl,
      'content-length': String(payload.length),
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    };
    if (compressible) {
      headers['vary'] = 'Accept-Encoding';
    }
    if (encoding !== 'identity') {
      headers['content-encoding'] = encoding;
    }

    res.writeHead(200, headers);
    res.end(payload);
  } catch (err) {
    console.error('[VaultPanel Server] Unhandled error:', err instanceof Error ? err.message : 'Unknown error');
    sendJson(res, 500, { status: 'error', error: sanitizePublicError(err) });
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
