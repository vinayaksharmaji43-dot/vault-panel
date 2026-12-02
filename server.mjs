/**
 * Production Node.js Server for Vault Panel (Optional Web Service runtime)
 * Serves static SPA assets from ./dist AND server-side /api/* endpoints
 * while keeping PROVIDER_API_KEY strictly on the server.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { syncFullNotPanelCatalog } from './src/lib/notpanelSync.ts';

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
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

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

async function proxyProvider(action, reqUrl, bodyText) {
  if (!PROVIDER_API_KEY) {
    return { status: 503, data: { error: 'PROVIDER_API_KEY is not configured on the server' } };
  }

  const params = new URLSearchParams();
  params.set('key', PROVIDER_API_KEY);
  params.set('action', action);

  if (action === 'services') {
    const lang = reqUrl.searchParams.get('language');
    if (lang) params.set('language', lang);
  } else if (action === 'status') {
    const order = reqUrl.searchParams.get('order') || '';
    if (!order) return { status: 400, data: { error: 'Order ID is required' } };
    params.set('order', order);
  } else if (action === 'add') {
    const parsed = JSON.parse(bodyText || '{}');
    if (!parsed.service || !parsed.link || !parsed.quantity) {
      return { status: 400, data: { error: 'Missing required order fields: service, link, quantity' } };
    }
    params.set('service', String(parsed.service));
    params.set('link', String(parsed.link));
    params.set('quantity', String(parsed.quantity));
    if (parsed.requestId) params.set('request_id', String(parsed.requestId));
    if (parsed.comments) params.set('comments', String(parsed.comments));
  }

  const upstreamRes = await fetch(PROVIDER_API_URL, {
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

    if (pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'healthy',
        service: 'Vault Panel Node Server',
        timestamp: new Date().toISOString(),
      });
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
      const syncRes = await syncFullNotPanelCatalog({
        providerApiUrl: PROVIDER_API_URL,
        providerApiKey: PROVIDER_API_KEY,
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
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
    res.writeHead(200, { 'content-type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
  }
});

server.listen(PORT, () => {
  console.log(`[VaultPanel Server] Listening on port ${PORT}`);
});

// Automatic periodic catalog & rate sync (every 60 minutes)
if (PROVIDER_API_KEY && SUPABASE_URL && SUPABASE_KEY) {
  setInterval(() => {
    syncFullNotPanelCatalog({
      providerApiUrl: PROVIDER_API_URL,
      providerApiKey: PROVIDER_API_KEY,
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
}
