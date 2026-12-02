/**
 * Shared HTTP Route Dispatcher for Digital Subscriptions API (/api/subscriptions/*)
 * Used by both Cloudflare Workers (src/worker/index.ts) and Node.js (server.mjs).
 */

import {
  addOrderNote,
  createSubscriptionOrder,
  deleteOrderNote,
  deleteSubscriptionPlan,
  deleteSubscriptionService,
  getAdminSubscriptionCatalog,
  getOrderAttachmentSignedUrl,
  getPublicSubscriptionCatalog,
  getSubscriptionContactSettings,
  getSubscriptionOrderDetail,
  getSubscriptionServiceDetail,
  listAdminSubscriptionOrders,
  listCustomerSubscriptionOrders,
  listOrderMessages,
  listOrderNotes,
  markOrderMessagesRead,
  mintRealtimeToken,
  saveSubscriptionContactSettings,
  sendOrderMessage,
  updateSubscriptionOrderStatus,
  uploadOrderAttachment,
  uploadServiceLogo,
  upsertSubscriptionPlan,
  upsertSubscriptionService,
  type EngineResult,
  type SubscriptionCaller,
  type SubscriptionEnv,
} from './subscriptionsEngine.ts';
import type { SubscriptionOrderStatus } from '../types/subscriptions.ts';

export interface SubscriptionRouteContext {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  env: SubscriptionEnv;
  readJsonBody: () => Promise<Record<string, unknown>>;
  readFilePayload: () => Promise<{ bytes: Uint8Array; fileName: string; mimeType: string } | null>;
  authenticateCaller: () => Promise<SubscriptionCaller>;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.split(',').pop() || '' : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function parseFileFromRequest(request: Request): Promise<{
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
} | null> {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (file && typeof file === 'object' && 'arrayBuffer' in file) {
      const f = file as File;
      return {
        bytes: new Uint8Array(await f.arrayBuffer()),
        fileName: f.name || 'upload',
        mimeType: f.type || 'application/octet-stream',
      };
    }
    return null;
  }

  const json = (await request.json().catch(() => null)) as {
    base64?: string;
    fileName?: string;
    mimeType?: string;
  } | null;
  if (json?.base64) {
    return {
      bytes: base64ToBytes(json.base64),
      fileName: json.fileName || 'upload',
      mimeType: json.mimeType || 'application/octet-stream',
    };
  }
  return null;
}

export async function parseFileFromJsonOrBody(bodyText: string): Promise<{
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
} | null> {
  if (!bodyText) return null;
  try {
    const json = JSON.parse(bodyText) as {
      base64?: string;
      fileName?: string;
      mimeType?: string;
    };
    if (json?.base64) {
      return {
        bytes: base64ToBytes(json.base64),
        fileName: json.fileName || 'upload',
        mimeType: json.mimeType || 'application/octet-stream',
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function dispatchSubscriptionRoute(
  ctx: SubscriptionRouteContext
): Promise<EngineResult> {
  const { method, pathname, searchParams, env } = ctx;

  // 1. Public Catalog & Service Detail Routes
  if (pathname === '/api/subscriptions/catalog' && method === 'GET') {
    const featuredOnly = searchParams.get('featured') === 'true';
    return getPublicSubscriptionCatalog(env, { featuredOnly });
  }

  if (pathname === '/api/subscriptions/contact-settings' && method === 'GET') {
    return getSubscriptionContactSettings(env);
  }

  const serviceDetailMatch = pathname.match(/^\/api\/subscriptions\/services\/([^/]+)$/);
  if (serviceDetailMatch && method === 'GET') {
    return getSubscriptionServiceDetail(env, decodeURIComponent(serviceDetailMatch[1]));
  }

  // 2. Authenticated Caller Routes
  let caller: SubscriptionCaller;
  try {
    caller = await ctx.authenticateCaller();
  } catch (err: unknown) {
    return {
      statusCode: 401,
      body: { error: (err as Error)?.message || 'Authentication required' },
    };
  }

  if (pathname === '/api/subscriptions/realtime-token' && method === 'GET') {
    return mintRealtimeToken(env, caller);
  }

  // Customer Order Creation & History
  if (pathname === '/api/subscriptions/orders' && method === 'POST') {
    const body = await ctx.readJsonBody();
    return createSubscriptionOrder(env, caller, body as unknown as Parameters<typeof createSubscriptionOrder>[2]);
  }

  if (pathname === '/api/subscriptions/orders' && method === 'GET') {
    return listCustomerSubscriptionOrders(env, caller.uid);
  }

  // Single Order Detail (Owner or Admin)
  const orderMatch = pathname.match(/^\/api\/subscriptions\/orders\/([^/]+)$/);
  if (orderMatch && method === 'GET') {
    return getSubscriptionOrderDetail(env, caller, decodeURIComponent(orderMatch[1]));
  }

  // Order Messages (Owner or Admin)
  const msgMatch = pathname.match(/^\/api\/subscriptions\/orders\/([^/]+)\/messages$/);
  if (msgMatch) {
    const orderId = decodeURIComponent(msgMatch[1]);
    if (method === 'GET') {
      return listOrderMessages(env, caller, orderId);
    }
    if (method === 'POST') {
      const body = await ctx.readJsonBody();
      return sendOrderMessage(env, caller, orderId, body as unknown as Parameters<typeof sendOrderMessage>[3]);
    }
  }

  // Mark Order Messages Read
  const readMatch = pathname.match(/^\/api\/subscriptions\/orders\/([^/]+)\/read$/);
  if (readMatch && method === 'POST') {
    const body = await ctx.readJsonBody();
    const pref = body?.readerRole === 'customer' ? 'customer' : body?.readerRole === 'admin' ? 'admin' : undefined;
    return markOrderMessagesRead(env, caller, decodeURIComponent(readMatch[1]), pref);
  }

  // Upload Order Chat Attachment (Private Bucket)
  const attUploadMatch = pathname.match(/^\/api\/subscriptions\/orders\/([^/]+)\/attachments$/);
  if (attUploadMatch && method === 'POST') {
    const filePayload = await ctx.readFilePayload();
    if (!filePayload) {
      return { statusCode: 400, body: { error: 'Attachment file payload is required.' } };
    }
    return uploadOrderAttachment(
      env,
      caller,
      decodeURIComponent(attUploadMatch[1]),
      filePayload.bytes,
      filePayload.fileName,
      filePayload.mimeType
    );
  }

  // Get Signed URL for Private Order Attachment
  const attUrlMatch = pathname.match(
    /^\/api\/subscriptions\/orders\/([^/]+)\/attachments\/([^/]+)\/url$/
  );
  if (attUrlMatch && method === 'GET') {
    return getOrderAttachmentSignedUrl(
      env,
      caller,
      decodeURIComponent(attUrlMatch[1]),
      decodeURIComponent(attUrlMatch[2])
    );
  }

  // 3. Admin-Only Routes
  if (pathname.startsWith('/api/subscriptions/admin/')) {
    if (!caller.isAdmin) {
      return { statusCode: 403, body: { error: 'Administrative privilege required.' } };
    }

    if (pathname === '/api/subscriptions/admin/catalog' && method === 'GET') {
      return getAdminSubscriptionCatalog(env);
    }

    if (pathname === '/api/subscriptions/admin/services' && method === 'POST') {
      const body = await ctx.readJsonBody();
      return upsertSubscriptionService(env, body as unknown as Parameters<typeof upsertSubscriptionService>[1]);
    }

    const delSvcMatch = pathname.match(/^\/api\/subscriptions\/admin\/services\/([^/]+)$/);
    if (delSvcMatch && method === 'DELETE') {
      return deleteSubscriptionService(env, decodeURIComponent(delSvcMatch[1]));
    }

    if (pathname === '/api/subscriptions/admin/plans' && method === 'POST') {
      const body = await ctx.readJsonBody();
      return upsertSubscriptionPlan(env, body as unknown as Parameters<typeof upsertSubscriptionPlan>[1]);
    }

    const delPlanMatch = pathname.match(/^\/api\/subscriptions\/admin\/plans\/([^/]+)$/);
    if (delPlanMatch && method === 'DELETE') {
      return deleteSubscriptionPlan(env, decodeURIComponent(delPlanMatch[1]));
    }

    if (pathname === '/api/subscriptions/admin/upload-logo' && method === 'POST') {
      const filePayload = await ctx.readFilePayload();
      if (!filePayload) {
        return { statusCode: 400, body: { error: 'Logo image payload is required.' } };
      }
      return uploadServiceLogo(
        env,
        filePayload.bytes,
        filePayload.fileName,
        filePayload.mimeType
      );
    }

    if (pathname === '/api/subscriptions/admin/orders' && method === 'GET') {
      return listAdminSubscriptionOrders(env, {
        status: searchParams.get('status') || undefined,
        serviceId: searchParams.get('serviceId') || undefined,
        search: searchParams.get('search') || undefined,
      });
    }

    const statusMatch = pathname.match(/^\/api\/subscriptions\/admin\/orders\/([^/]+)\/status$/);
    if (statusMatch && method === 'POST') {
      const body = await ctx.readJsonBody();
      return updateSubscriptionOrderStatus(
        env,
        decodeURIComponent(statusMatch[1]),
        String(body.status || '') as SubscriptionOrderStatus
      );
    }

    const notesMatch = pathname.match(/^\/api\/subscriptions\/admin\/orders\/([^/]+)\/notes$/);
    if (notesMatch) {
      const orderId = decodeURIComponent(notesMatch[1]);
      if (method === 'GET') {
        return listOrderNotes(env, orderId);
      }
      if (method === 'POST') {
        const body = await ctx.readJsonBody();
        return addOrderNote(env, caller, orderId, String(body.noteText || ''));
      }
    }

    const delNoteMatch = pathname.match(/^\/api\/subscriptions\/admin\/notes\/([^/]+)$/);
    if (delNoteMatch && method === 'DELETE') {
      return deleteOrderNote(env, decodeURIComponent(delNoteMatch[1]));
    }

    if (pathname === '/api/subscriptions/admin/contact-settings' && method === 'POST') {
      const body = await ctx.readJsonBody();
      return saveSubscriptionContactSettings(env, body as unknown as Parameters<typeof saveSubscriptionContactSettings>[1]);
    }
  }

  return { statusCode: 404, body: { error: 'Digital subscriptions route not found.' } };
}
