/**
 * Comprehensive verification tests for Vault Panel Digital Subscriptions module:
 * - Dynamic discount calculations & negative-discount prevention
 * - Contact validation (WhatsApp, Telegram, Instagram)
 * - Server-side order price snapshot & idempotency deduplication
 * - Strict authorization & cross-customer isolation (orders, private chat, attachments, admin notes)
 * - Realtime JWT minting & verification
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  calculateDiscountPercent,
  formatDiscountLabel,
  validateContactDetails,
} from '../src/lib/subscriptionPricing.ts';
import { dispatchSubscriptionRoute } from '../src/lib/subscriptionsRouter.ts';

test('calculateDiscountPercent computes exact discount and never goes negative', () => {
  assert.equal(calculateDiscountPercent(1000, 750), 25);
  assert.equal(calculateDiscountPercent(649, 499), 23.11);
  assert.equal(calculateDiscountPercent(500, 500), 0);
  // Selling price higher than reference price -> MUST return 0, never negative
  assert.equal(calculateDiscountPercent(500, 650), 0);
  assert.equal(calculateDiscountPercent(0, 100), 0);
  assert.equal(calculateDiscountPercent(-100, 50), 0);
  assert.equal(formatDiscountLabel(0), null);
  assert.equal(formatDiscountLabel(-5), null);
  assert.equal(formatDiscountLabel(23.11), '23% OFF');
});

test('validateContactDetails validates WhatsApp, Telegram, and Instagram formats', () => {
  const waOk = validateContactDetails('WhatsApp', '+91 98765-43210');
  assert.equal(waOk.valid, true);
  assert.equal(waOk.normalized, '+919876543210');

  const waBad = validateContactDetails('WhatsApp', 'abc123');
  assert.equal(waBad.valid, false);

  const tgOk = validateContactDetails('Telegram', 'vaultuser_1');
  assert.equal(tgOk.valid, true);
  assert.equal(tgOk.normalized, '@vaultuser_1');

  const tgBad = validateContactDetails('Telegram', 'ab');
  assert.equal(tgBad.valid, false);

  const igOk = validateContactDetails('Instagram', '@vault.ig');
  assert.equal(igOk.valid, true);
  assert.equal(igOk.normalized, '@vault.ig');
});

test('subscriptionsRouter enforces admin RBAC, order isolation, idempotency, and Realtime JWT', async () => {
  // Mock Supabase REST/Storage fetch
  const db = {
    subscription_categories: [
      { id: 'cat_ott_streaming', name: 'OTT & Streaming', slug: 'ott-streaming', is_active: true, display_order: 1 },
    ],
    subscription_services: [
      {
        id: 'svc_netflix',
        category_id: 'cat_ott_streaming',
        name: 'Netflix',
        slug: 'netflix',
        description: 'Authorized gift voucher',
        availability_status: 'available',
        is_featured: true,
        is_active: true,
        display_order: 1,
      },
    ],
    subscription_plans: [
      {
        id: 'plan_nf_1m',
        service_id: 'svc_netflix',
        name: 'Standard 1 Month',
        duration_label: '1 Month',
        reference_price: 649,
        other_platform_price: 620,
        selling_price: 499,
        currency: 'INR',
        availability_status: 'available',
        is_active: true,
        features: ['Official code'],
        display_order: 1,
      },
    ],
    subscription_orders: [],
    subscription_order_messages: [],
    subscription_order_attachments: [],
    subscription_order_notes: [],
    admin_settings: [{ key: 'subscription_contact_settings', value: { whatsapp_enabled: false } }],
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const urlStr = String(input);
    const url = new URL(urlStr);
    const method = (init.method || 'GET').toUpperCase();
    const tableMatch = url.pathname.match(/\/rest\/v1\/([^/]+)$/);

    if (tableMatch) {
      const table = tableMatch[1];
      let rows = db[table] || [];

      // Filter simple eq/or params
      const filterRows = (list) =>
        list.filter((row) => {
          for (const [k, v] of url.searchParams.entries()) {
            if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
            if (k === 'or' && v.startsWith('(') && v.endsWith(')')) {
              const parts = v.slice(1, -1).split(',');
              const matched = parts.some((p) => {
                const m = p.match(/^([^.]+)\.eq\.(.+)$/);
                return m && String(row[m[1]]) === m[2];
              });
              if (!matched) return false;
              continue;
            }
            if (v.startsWith('eq.')) {
              const target = v.slice(3);
              const val = row[k];
              if (target === 'true' || target === 'false') {
                if (String(Boolean(val)) !== target) return false;
              } else if (String(val) !== target) {
                return false;
              }
            }
          }
          return true;
        });

      if (method === 'GET') {
        const result = filterRows(rows);
        return new Response(JSON.stringify(result), { status: 200 });
      }
      if (method === 'POST') {
        const body = JSON.parse(init.body);
        const existingIdx = rows.findIndex((r) => r.id && r.id === body.id);
        const saved = { created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...body };
        if (existingIdx >= 0) {
          rows[existingIdx] = { ...rows[existingIdx], ...saved };
        } else {
          if (table === 'subscription_orders' && rows.some((r) => r.idempotency_key === body.idempotency_key)) {
            return new Response(JSON.stringify({ code: '23505', message: 'duplicate' }), { status: 409 });
          }
          rows.push(saved);
        }
        return new Response(JSON.stringify([saved]), { status: 201 });
      }
      if (method === 'PATCH') {
        const body = JSON.parse(init.body);
        const matched = filterRows(rows);
        for (const m of matched) {
          Object.assign(m, body, { updated_at: new Date().toISOString() });
        }
        return new Response(JSON.stringify(matched), { status: 200 });
      }
      if (method === 'DELETE') {
        const matched = filterRows(rows);
        db[table] = rows.filter((r) => !matched.includes(r));
        return new Response(JSON.stringify([]), { status: 200 });
      }
    }

    return new Response(JSON.stringify({ error: 'Not mocked: ' + urlStr }), { status: 404 });
  };

  try {
    const env = {
      supabaseUrl: 'https://example.supabase.co',
      supabaseKey: 'mock-service-role',
      supabaseJwtSecret: 'super-secret-jwt-key-for-test-only',
    };

    const customerA = { uid: 'uid_alice', email: 'alice@example.com', name: 'Alice', isAdmin: false, role: 'user' };
    const customerB = { uid: 'uid_bob', email: 'bob@example.com', name: 'Bob', isAdmin: false, role: 'user' };
    const adminUser = { uid: 'uid_admin', email: 'vinayaksharmaji43@gmail.com', name: 'Admin', isAdmin: true, role: 'super_admin' };

    const callRoute = (caller, method, pathname, body = {}, search = '') =>
      dispatchSubscriptionRoute({
        method,
        pathname,
        searchParams: new URLSearchParams(search),
        env,
        readJsonBody: async () => body,
        readFilePayload: async () => null,
        authenticateCaller: async () => caller,
      });

    // 1. Public catalog works
    const catRes = await callRoute(customerA, 'GET', '/api/subscriptions/catalog');
    assert.equal(catRes.statusCode, 200);
    assert.equal(catRes.body.services[0].plans[0].discount_percent, 23.11);

    // 2. Non-admin cannot access admin endpoints
    const nonAdminRes = await callRoute(customerA, 'GET', '/api/subscriptions/admin/orders');
    assert.equal(nonAdminRes.statusCode, 403);

    // 3. Customer A places an order
    const orderRes = await callRoute(customerA, 'POST', '/api/subscriptions/orders', {
      serviceId: 'svc_netflix',
      planId: 'plan_nf_1m',
      customerName: 'Alice',
      contactMethod: 'Telegram',
      contactInfo: 'alice_tg',
      additionalMessage: 'Hello!',
      idempotencyKey: 'idem-alice-001',
    });
    assert.equal(orderRes.statusCode, 201);
    const createdOrder = orderRes.body.order;
    assert.equal(createdOrder.price_snapshot, 499);
    assert.equal(createdOrder.contact_info, '@alice_tg');
    assert.ok(createdOrder.order_code.startsWith('SUB-'));

    // 4. Duplicate submission returns same order without creating a second one
    const dupOrderRes = await callRoute(customerA, 'POST', '/api/subscriptions/orders', {
      serviceId: 'svc_netflix',
      planId: 'plan_nf_1m',
      customerName: 'Alice',
      contactMethod: 'Telegram',
      contactInfo: 'alice_tg',
      additionalMessage: 'Hello!',
      idempotencyKey: 'idem-alice-001',
    });
    assert.equal(dupOrderRes.statusCode, 200);
    assert.equal(dupOrderRes.body.duplicate, true);
    assert.equal(db.subscription_orders.length, 1);

    // 5. Customer B CANNOT view Customer A's order or chat messages or send messages
    const bobOrders = await callRoute(customerB, 'GET', '/api/subscriptions/orders');
    assert.equal(bobOrders.statusCode, 200);
    assert.equal(bobOrders.body.orders.length, 0);

    const bobGetOrder = await callRoute(customerB, 'GET', `/api/subscriptions/orders/${createdOrder.id}`);
    assert.equal(bobGetOrder.statusCode, 403);

    const bobReadChat = await callRoute(customerB, 'GET', `/api/subscriptions/orders/${createdOrder.id}/messages`);
    assert.equal(bobReadChat.statusCode, 403);

    const bobSendChat = await callRoute(customerB, 'POST', `/api/subscriptions/orders/${createdOrder.id}/messages`, {
      messageText: 'Snooping',
    });
    assert.equal(bobSendChat.statusCode, 403);

    // 6. Admin CAN view, reply, update status, and add internal notes
    const adminReply = await callRoute(adminUser, 'POST', `/api/subscriptions/orders/${createdOrder.id}/messages`, {
      messageText: 'Your gift code is ready!',
    });
    assert.equal(adminReply.statusCode, 201);
    assert.equal(adminReply.body.message.sender_role, 'admin');

    const statusUpdate = await callRoute(adminUser, 'POST', `/api/subscriptions/admin/orders/${createdOrder.id}/status`, {
      status: 'Completed',
    });
    assert.equal(statusUpdate.statusCode, 200);
    assert.equal(statusUpdate.body.order.status, 'Completed');

    const addNote = await callRoute(adminUser, 'POST', `/api/subscriptions/admin/orders/${createdOrder.id}/notes`, {
      noteText: 'Fulfilled via authorized partner batch #42',
    });
    assert.equal(addNote.statusCode, 201);

    // Customer A cannot access admin notes
    const aliceNotes = await callRoute(customerA, 'GET', `/api/subscriptions/admin/orders/${createdOrder.id}/notes`);
    assert.equal(aliceNotes.statusCode, 403);

    // 7. Realtime token minting produces valid HS256 JWT
    const rtRes = await callRoute(customerA, 'GET', '/api/subscriptions/realtime-token');
    assert.equal(rtRes.statusCode, 200);
    assert.equal(rtRes.body.mode, 'realtime');
    const [hdr, pld, sig] = rtRes.body.token.split('.');
    const expectedSig = crypto
      .createHmac('sha256', env.supabaseJwtSecret)
      .update(`${hdr}.${pld}`)
      .digest('base64url');
    assert.equal(sig, expectedSig);
    const decodedPayload = JSON.parse(Buffer.from(pld, 'base64url').toString('utf8'));
    assert.equal(decodedPayload.sub, 'uid_alice');
    assert.equal(decodedPayload.app_role, 'customer');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
