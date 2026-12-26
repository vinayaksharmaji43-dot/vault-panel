import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  adjustAdminApiWallet,
  creditApiWalletFromVerifiedPayment,
  generateApiKeyPair,
  generateOrRegenerateUserApiKey,
  getAdminApiAnalytics,
  handlePublicSmmApiRequest,
  hashApiKey,
  revokeUserApiKey,
  updateAdminApiClientStatus,
} from '../src/lib/apiProviderEngine.ts';
import {
  AdminApiClientStatusSchema,
  AdminApiServiceSettingSchema,
  AdminApiWalletAdjustSchema,
  validateWithSchema,
} from '../src/lib/validation.ts';

const TEST_ENV = {
  supabaseUrl: 'https://test-api.supabase.co',
  supabaseKey: 'test-service-role-key',
};

function createMockSupabaseFetch() {
  const state = {
    clients: [] as any[],
    credentials: [] as any[],
    wallets: [] as any[],
    transactions: [] as any[],
    orders: [] as any[],
    services: [
      {
        id: 'svc_ig_1',
        name: 'Instagram Followers HQ',
        category: 'Instagram',
        description: 'Fast HQ',
        price_per_1000: 100,
        min_quantity: 100,
        max_quantity: 10000,
        active: true,
        approved: true,
        provider_id: 'secret_provider_1',
      },
      {
        id: 'svc_disabled_api',
        name: 'Web Only Service',
        category: 'YouTube',
        description: 'Not for API',
        price_per_1000: 200,
        min_quantity: 100,
        max_quantity: 5000,
        active: true,
        approved: true,
      },
    ],
    apiServiceSettings: [
      {
        service_id: 'svc_ig_1',
        api_enabled: true,
        api_available: true,
        api_rate_per_1000: 80, // Independent from web price 100
        api_min_quantity: 100,
        api_max_quantity: 5000,
        refill_supported: false,
        cancel_supported: true,
      },
      {
        service_id: 'svc_disabled_api',
        api_enabled: false,
        api_available: true,
        api_rate_per_1000: 180,
        api_min_quantity: 100,
        api_max_quantity: 5000,
        refill_supported: false,
        cancel_supported: true,
      },
    ],
    requestLogs: [] as any[],
    auditLogs: [] as any[],
    recharges: [] as any[],
  };

  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}_${idSeq++}`;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = String(input);
    const u = new URL(urlStr);
    const method = (init?.method || 'GET').toUpperCase();
    const restPath = u.pathname.replace(/^\/rest\/v1\//, '');
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const bodyJson = bodyText ? JSON.parse(bodyText) : null;

    // RPC handlers (atomic semantics)
    if (restPath.startsWith('rpc/')) {
      const fn = restPath.slice(4);
      if (fn === 'api_wallet_place_order') {
        const client = state.clients.find((c) => c.id === bodyJson.p_api_client_id);
        if (!client || client.status !== 'active') {
          return new Response(
            JSON.stringify([{ ok: false, error_code: 'CLIENT_INACTIVE', error_message: 'API client is not active.' }]),
            { status: 200 }
          );
        }
        const dup = state.orders.find(
          (o) =>
            o.idempotency_key === bodyJson.p_idempotency_key ||
            (bodyJson.p_client_order_id &&
              o.api_client_id === bodyJson.p_api_client_id &&
              o.client_order_id === bodyJson.p_client_order_id)
        );
        if (dup) {
          return new Response(
            JSON.stringify([
              { ok: false, error_code: 'DUPLICATE_ORDER', error_message: 'Duplicate order request.', order_id: dup.id },
            ]),
            { status: 200 }
          );
        }
        const wallet = state.wallets.find((w) => w.api_client_id === bodyJson.p_api_client_id);
        const amt = Number(bodyJson.p_total_amount);
        if (!wallet || wallet.available_balance < amt) {
          return new Response(
            JSON.stringify([
              { ok: false, error_code: 'INSUFFICIENT_BALANCE', error_message: 'Insufficient API wallet balance.' },
            ]),
            { status: 200 }
          );
        }
        const balBefore = wallet.available_balance;
        wallet.available_balance = Math.round((wallet.available_balance - amt) * 100) / 100;
        wallet.total_spending = Math.round((wallet.total_spending + amt) * 100) / 100;
        const orderId = nextId('ord');
        state.orders.push({
          id: orderId,
          user_id: bodyJson.p_user_id,
          service_id: bodyJson.p_service_id,
          service_name: bodyJson.p_service_name,
          category: bodyJson.p_category,
          target: bodyJson.p_target,
          quantity: bodyJson.p_quantity,
          total_amount: amt,
          status: 'Pending',
          idempotency_key: bodyJson.p_idempotency_key,
          order_source: 'api',
          api_client_id: bodyJson.p_api_client_id,
          client_order_id: bodyJson.p_client_order_id,
          api_refunded: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        state.transactions.push({
          id: nextId('tx'),
          api_client_id: bodyJson.p_api_client_id,
          user_id: bodyJson.p_user_id,
          reference_id: `api_order:${orderId}`,
          type: 'order_deduction',
          amount: amt,
          balance_before: balBefore,
          balance_after: wallet.available_balance,
          status: 'Completed',
          order_id: orderId,
          created_at: new Date().toISOString(),
        });
        return new Response(
          JSON.stringify([{ ok: true, order_id: orderId, balance_after: wallet.available_balance }]),
          { status: 200 }
        );
      }

      if (fn === 'api_wallet_credit') {
        const dup = state.transactions.find((t) => t.reference_id === bodyJson.p_reference_id);
        const wallet = state.wallets.find((w) => w.api_client_id === bodyJson.p_api_client_id);
        if (dup) {
          return new Response(
            JSON.stringify([{ ok: true, already_processed: true, balance_after: wallet?.available_balance || 0 }]),
            { status: 200 }
          );
        }
        const amt = Number(bodyJson.p_amount);
        const balBefore = wallet.available_balance;
        wallet.available_balance = Math.round((wallet.available_balance + amt) * 100) / 100;
        if (bodyJson.p_type === 'deposit') {
          wallet.total_deposits = Math.round((wallet.total_deposits + amt) * 100) / 100;
        }
        state.transactions.push({
          id: nextId('tx'),
          api_client_id: bodyJson.p_api_client_id,
          user_id: bodyJson.p_user_id,
          reference_id: bodyJson.p_reference_id,
          type: bodyJson.p_type,
          amount: amt,
          balance_before: balBefore,
          balance_after: wallet.available_balance,
          status: 'Completed',
          created_at: new Date().toISOString(),
        });
        return new Response(
          JSON.stringify([{ ok: true, already_processed: false, balance_after: wallet.available_balance }]),
          { status: 200 }
        );
      }

      if (fn === 'api_wallet_refund_order') {
        const order = state.orders.find((o) => o.id === bodyJson.p_order_id);
        if (!order) return new Response(JSON.stringify([{ ok: false, error_message: 'Order not found' }]), { status: 200 });
        const wallet = state.wallets.find((w) => w.api_client_id === order.api_client_id);
        if (order.api_refunded) {
          return new Response(
            JSON.stringify([{ ok: true, already_refunded: true, refunded_amount: order.total_amount, balance_after: wallet.available_balance }]),
            { status: 200 }
          );
        }
        const balBefore = wallet.available_balance;
        wallet.available_balance = Math.round((wallet.available_balance + order.total_amount) * 100) / 100;
        wallet.total_refunds = Math.round((wallet.total_refunds + order.total_amount) * 100) / 100;
        order.api_refunded = true;
        state.transactions.push({
          id: nextId('tx'),
          api_client_id: order.api_client_id,
          user_id: order.user_id,
          reference_id: `api_refund:${order.id}`,
          type: 'refund',
          amount: order.total_amount,
          balance_before: balBefore,
          balance_after: wallet.available_balance,
          status: 'Completed',
          order_id: order.id,
          created_at: new Date().toISOString(),
        });
        return new Response(
          JSON.stringify([{ ok: true, already_refunded: false, refunded_amount: order.total_amount, balance_after: wallet.available_balance }]),
          { status: 200 }
        );
      }

      if (fn === 'api_wallet_admin_adjust') {
        const wallet = state.wallets.find((w) => w.api_client_id === bodyJson.p_api_client_id);
        if (!wallet) return new Response(JSON.stringify([{ ok: false, error_message: 'Wallet not found' }]), { status: 200 });
        const amt = Number(bodyJson.p_amount);
        const balBefore = wallet.available_balance;
        if (bodyJson.p_direction === 'deduct' && balBefore < amt) {
          return new Response(JSON.stringify([{ ok: false, error_message: 'Cannot deduct more than available balance' }]), { status: 200 });
        }
        const balAfter =
          bodyJson.p_direction === 'deduct'
            ? Math.round((balBefore - amt) * 100) / 100
            : Math.round((balBefore + amt) * 100) / 100;
        wallet.available_balance = balAfter;
        state.auditLogs.push({
          id: nextId('aud'),
          api_client_id: bodyJson.p_api_client_id,
          admin_actor: bodyJson.p_admin_actor,
          action: `wallet_${bodyJson.p_direction}`,
          reason: bodyJson.p_reason,
          created_at: new Date().toISOString(),
        });
        return new Response(
          JSON.stringify([{ ok: true, balance_before: balBefore, balance_after: balAfter }]),
          { status: 200 }
        );
      }
    }

    // Table REST handlers
    const table = restPath.split('?')[0];
    const eqFilter = (field: string) => {
      const v = u.searchParams.get(field);
      return v && v.startsWith('eq.') ? v.slice(3) : null;
    };

    if (table === 'api_clients') {
      if (method === 'GET') {
        const uid = eqFilter('user_id');
        const id = eqFilter('id');
        const rows = state.clients.filter((c) => (!uid || c.user_id === uid) && (!id || c.id === id));
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const item = { id: nextId('client'), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...bodyJson[0] };
        state.clients.push(item);
        return new Response(JSON.stringify([item]), { status: 201 });
      }
      if (method === 'PATCH') {
        const id = eqFilter('id');
        const updated: any[] = [];
        for (const c of state.clients) {
          if (!id || c.id === id) {
            Object.assign(c, bodyJson);
            updated.push(c);
          }
        }
        return new Response(JSON.stringify(updated), { status: 200 });
      }
    }

    if (table === 'api_wallets') {
      if (method === 'GET') {
        const cid = eqFilter('api_client_id');
        const rows = state.wallets.filter((w) => !cid || w.api_client_id === cid);
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const row = bodyJson[0];
        let existing = state.wallets.find((w) => w.api_client_id === row.api_client_id);
        if (!existing) {
          existing = { updated_at: new Date().toISOString(), ...row };
          state.wallets.push(existing);
        }
        return new Response(JSON.stringify([existing]), { status: 201 });
      }
    }

    if (table === 'api_credentials') {
      if (method === 'GET') {
        const kh = eqFilter('key_hash');
        const cid = eqFilter('api_client_id');
        const rows = state.credentials.filter((c) => (!kh || c.key_hash === kh) && (!cid || c.api_client_id === cid));
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const item = { id: nextId('cred'), created_at: new Date().toISOString(), ...bodyJson[0] };
        state.credentials.push(item);
        return new Response(JSON.stringify([item]), { status: 201 });
      }
      if (method === 'PATCH') {
        const cid = eqFilter('api_client_id');
        const st = eqFilter('status');
        const id = eqFilter('id');
        for (const c of state.credentials) {
          if ((!cid || c.api_client_id === cid) && (!st || c.status === st) && (!id || c.id === id)) {
            Object.assign(c, bodyJson);
          }
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
    }

    if (table === 'api_service_settings') {
      const sid = eqFilter('service_id');
      const en = eqFilter('api_enabled');
      const av = eqFilter('api_available');
      const rows = state.apiServiceSettings.filter(
        (s) =>
          (!sid || s.service_id === sid) &&
          (!en || String(s.api_enabled) === en) &&
          (!av || String(s.api_available) === av)
      );
      return new Response(JSON.stringify(rows), { status: 200 });
    }

    if (table === 'services') {
      const sid = eqFilter('id');
      const rows = state.services.filter((s) => !sid || s.id === sid);
      return new Response(JSON.stringify(rows), { status: 200 });
    }

    if (table === 'orders') {
      if (method === 'GET') {
        const idEq = eqFilter('id');
        const cid = eqFilter('api_client_id');
        const src = eqFilter('order_source');
        const idIn = u.searchParams.get('id')?.startsWith('in.(')
          ? u.searchParams
              .get('id')!
              .slice(4, -1)
              .split(',')
              .map((x) => x.replace(/"/g, '').trim())
          : null;
        const rows = state.orders.filter(
          (o) =>
            (!idEq || o.id === idEq) &&
            (!idIn || idIn.includes(o.id)) &&
            (!cid || o.api_client_id === cid) &&
            (!src || o.order_source === src)
        );
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'PATCH') {
        const idEq = eqFilter('id');
        for (const o of state.orders) {
          if (o.id === idEq) Object.assign(o, bodyJson);
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }
    }

    if (table === 'api_wallet_transactions') {
      return new Response(JSON.stringify(state.transactions), { status: 200 });
    }
    if (table === 'api_request_logs') {
      if (method === 'POST') {
        state.requestLogs.push(bodyJson[0]);
        return new Response(JSON.stringify([]), { status: 201 });
      }
      return new Response(JSON.stringify(state.requestLogs), { status: 200 });
    }
    if (table === 'api_audit_logs') {
      if (method === 'POST') {
        state.auditLogs.push(bodyJson[0]);
        return new Response(JSON.stringify([]), { status: 201 });
      }
      return new Response(JSON.stringify(state.auditLogs), { status: 200 });
    }
    if (table === 'api_wallet_recharges') {
      if (method === 'POST') {
        state.recharges.push(bodyJson[0]);
        return new Response(JSON.stringify([]), { status: 201 });
      }
      return new Response(JSON.stringify(state.recharges), { status: 200 });
    }

    return new Response(JSON.stringify([]), { status: 200 });
  }) as typeof fetch;

  return { state, mockFetch };
}

test('API key generation uses secure randomness and stores only SHA-256 hash', async () => {
  const pair1 = await generateApiKeyPair();
  const pair2 = await generateApiKeyPair();
  assert.ok(pair1.rawKey.startsWith('smmz_live_'));
  assert.notEqual(pair1.rawKey, pair2.rawKey);
  assert.equal(pair1.keyHash, await hashApiKey(pair1.rawKey));
  assert.ok(pair1.keyPrefix.includes('...'));
});

test('Full API Provider lifecycle: keys, services, wallet, orders, IDOR, cancel/refund, suspension, analytics', async () => {
  const origFetch = globalThis.fetch;
  const { state, mockFetch } = createMockSupabaseFetch();
  globalThis.fetch = mockFetch;

  try {
    // 1. Register Client A & generate key
    const genA = await generateOrRegenerateUserApiKey(
      TEST_ENV,
      { uid: 'user_a', email: 'a@panel.com', name: 'Panel A' },
      'https://panela.com'
    );
    assert.equal(genA.statusCode, 200);
    const keyA = (genA.body as any).data.apiKey as string;
    const clientAId = (genA.body as any).data.clientId as string;
    assert.ok(keyA.startsWith('smmz_live_'));
    assert.equal(state.credentials[0].key_hash, await hashApiKey(keyA));

    // Register Client B (separate wallet)
    const genB = await generateOrRegenerateUserApiKey(TEST_ENV, {
      uid: 'user_b',
      email: 'b@panel.com',
      name: 'Panel B',
    });
    const keyB = (genB.body as any).data.apiKey as string;

    // 2. Unauthorized API access rejection
    const unauth = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: 'smmz_live_invalid_key_123456',
      action: 'balance',
      params: {},
    });
    assert.equal(unauth.statusCode, 401);

    // 3. Get Services API (only API-enabled services, no provider_id exposed)
    const svcs = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'services',
      params: {},
    });
    assert.equal(svcs.statusCode, 200);
    assert.ok(Array.isArray(svcs.body));
    assert.equal(svcs.body.length, 1);
    assert.equal((svcs.body[0] as any).service, 'svc_ig_1');
    assert.equal((svcs.body[0] as any).rate, '80.00');
    assert.equal((svcs.body[0] as any).provider_id, undefined);

    // 4. Insufficient wallet balance rejection
    const insuff = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'add',
      params: { service: 'svc_ig_1', link: 'https://instagram.com/test', quantity: '1000' },
    });
    assert.equal(insuff.statusCode, 402);

    // 5. Verified API Wallet Recharge (idempotent)
    const credit1 = await creditApiWalletFromVerifiedPayment(TEST_ENV, {
      userId: 'user_a',
      userEmail: 'a@panel.com',
      amount: 200,
      gateway: 'fampay_qr',
      gatewayOrderId: 'txn_100',
      paymentReference: 'UTR123456789012',
    });
    assert.equal(credit1.ok, true);
    assert.equal(credit1.balanceAfter, 200);

    // Duplicate credit prevented
    const creditDup = await creditApiWalletFromVerifiedPayment(TEST_ENV, {
      userId: 'user_a',
      userEmail: 'a@panel.com',
      amount: 200,
      gateway: 'fampay_qr',
      gatewayOrderId: 'txn_100',
      paymentReference: 'UTR123456789012',
    });
    assert.equal(creditDup.alreadyProcessed, true);
    assert.equal(creditDup.balanceAfter, 200);

    // 6. Add Order API + Balance deduction + Duplicate client_order_id prevention
    const orderRes = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'add',
      params: {
        service: 'svc_ig_1',
        link: 'https://instagram.com/test',
        quantity: '1000',
        client_order_id: 'cli_ord_1',
      },
    });
    assert.equal(orderRes.statusCode, 200);
    const orderId = (orderRes.body as any).order as string;
    assert.equal((orderRes.body as any).charge, '80.00');

    // Duplicate client_order_id blocked
    const dupOrder = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'add',
      params: {
        service: 'svc_ig_1',
        link: 'https://instagram.com/test',
        quantity: '1000',
        client_order_id: 'cli_ord_1',
      },
    });
    assert.equal(dupOrder.statusCode, 409);

    // 7. Check Balance (200 - 80 = 120) & Client B still 0
    const balA = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'balance',
      params: {},
    });
    assert.equal((balA.body as any).balance, '120.00');

    const balB = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.5',
      rawKey: keyB,
      action: 'balance',
      params: {},
    });
    assert.equal((balB.body as any).balance, '0.00');

    // 8. Order Status & Cross-Client IDOR Protection
    const stA = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'status',
      params: { order: orderId },
    });
    assert.equal(stA.statusCode, 200);
    assert.equal((stA.body as any).status, 'Pending');

    const stB = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.5',
      rawKey: keyB,
      action: 'status',
      params: { order: orderId },
    });
    assert.equal(stB.statusCode, 404);

    // Multiple order status
    const multi = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'orders',
      params: { orders: `${orderId},non_existent_id` },
    });
    assert.equal(multi.statusCode, 200);
    assert.equal((multi.body as any)[orderId].status, 'Pending');
    assert.equal((multi.body as any).non_existent_id.error, 'Incorrect order ID');

    // 9. Cancel & Refund (once)
    const cancelRes = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'cancel',
      params: { order: orderId },
    });
    assert.equal(cancelRes.statusCode, 200);
    assert.equal(state.wallets[0].available_balance, 200);

    // 10. Concurrent order burst consistency (balance 200, each order 80 -> max 2 succeed, 3rd fails)
    const burst = await Promise.all([
      handlePublicSmmApiRequest(TEST_ENV, {
        method: 'POST',
        endpoint: '/api/v2',
        clientIp: '1.2.3.4',
        rawKey: keyA,
        action: 'add',
        params: { service: 'svc_ig_1', link: 'https://instagram.com/b1', quantity: '1000' },
      }),
      handlePublicSmmApiRequest(TEST_ENV, {
        method: 'POST',
        endpoint: '/api/v2',
        clientIp: '1.2.3.4',
        rawKey: keyA,
        action: 'add',
        params: { service: 'svc_ig_1', link: 'https://instagram.com/b2', quantity: '1000' },
      }),
      handlePublicSmmApiRequest(TEST_ENV, {
        method: 'POST',
        endpoint: '/api/v2',
        clientIp: '1.2.3.4',
        rawKey: keyA,
        action: 'add',
        params: { service: 'svc_ig_1', link: 'https://instagram.com/b3', quantity: '1000' },
      }),
    ]);
    const okCount = burst.filter((r) => r.statusCode === 200).length;
    const failCount = burst.filter((r) => r.statusCode === 402).length;
    assert.equal(okCount, 2);
    assert.equal(failCount, 1);
    assert.equal(state.wallets[0].available_balance, 40);

    // 11. Admin manual wallet adjustment + mandatory reason
    const badAdj = await adjustAdminApiWallet(TEST_ENV, true, 'admin@smmzone', {
      apiClientId: clientAId,
      amount: 50,
      direction: 'add',
      reason: 'x',
    });
    assert.equal(badAdj.statusCode, 400);

    const goodAdj = await adjustAdminApiWallet(TEST_ENV, true, 'admin@smmzone', {
      apiClientId: clientAId,
      amount: 60,
      direction: 'add',
      reason: 'Promo bonus credit',
    });
    assert.equal(goodAdj.statusCode, 200);
    assert.equal(state.wallets[0].available_balance, 100);

    // 12. Analytics distinguishes earned revenue (160) from deposits (200) & liability (100)
    const analytics = await getAdminApiAnalytics(TEST_ENV, true);
    assert.equal(analytics.statusCode, 200);
    assert.equal((analytics.body as any).data.totalApiRevenue, 160);
    assert.equal((analytics.body as any).data.totalWalletDeposits, 200);
    assert.equal((analytics.body as any).data.totalWalletLiability, 100);

    // 13. API Client Suspension blocks further API calls
    await updateAdminApiClientStatus(TEST_ENV, true, 'admin@smmzone', clientAId, 'suspended', 'Abuse');
    const blocked = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.4',
      rawKey: keyA,
      action: 'balance',
      params: {},
    });
    assert.equal(blocked.statusCode, 403);

    // 14. Key revocation invalidates key
    await revokeUserApiKey(TEST_ENV, 'user_b');
    const revokedRes = await handlePublicSmmApiRequest(TEST_ENV, {
      method: 'POST',
      endpoint: '/api/v2',
      clientIp: '1.2.3.5',
      rawKey: keyB,
      action: 'balance',
      params: {},
    });
    assert.equal(revokedRes.statusCode, 401);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Zod schemas validate API provider admin inputs and block invalid payloads', () => {
  assert.equal(
    validateWithSchema(AdminApiWalletAdjustSchema, {
      apiClientId: 'client_1',
      amount: 100,
      direction: 'add',
      reason: 'Manual topup',
    }).ok,
    true
  );
  assert.equal(
    validateWithSchema(AdminApiWalletAdjustSchema, {
      apiClientId: 'client_1',
      amount: 100,
      direction: 'add',
      reason: 'no',
    }).ok,
    false
  );
  assert.equal(
    validateWithSchema(AdminApiServiceSettingSchema, {
      serviceId: 'svc_1',
      apiEnabled: true,
      apiRatePer1000: 50,
      apiMinQuantity: 100,
      apiMaxQuantity: 50,
      apiAvailable: true,
    }).ok,
    false
  );
  assert.equal(
    validateWithSchema(AdminApiClientStatusSchema, {
      clientId: 'client_1',
      status: 'suspended',
    }).ok,
    true
  );
});

test('Migration SQL, server.mjs, and worker/index.ts expose required security and routes', () => {
  const migrationSql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261226_api_provider_system.sql'),
    'utf8'
  );
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public.api_clients'));
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public.api_wallets'));
  assert.ok(migrationSql.includes('CREATE OR REPLACE FUNCTION public.api_wallet_place_order'));
  assert.ok(migrationSql.includes('CREATE OR REPLACE FUNCTION public.api_wallet_refund_order'));
  assert.ok(migrationSql.includes('ENABLE ROW LEVEL SECURITY'));

  const serverJs = fs.readFileSync(path.join(process.cwd(), 'server.mjs'), 'utf8');
  assert.ok(serverJs.includes("pathname === '/api/v2'"));
  assert.ok(serverJs.includes("pathname === '/api/me/api-access'"));
  assert.ok(serverJs.includes("pathname.startsWith('/api/admin/api-')"));

  const workerTs = fs.readFileSync(path.join(process.cwd(), 'src/worker/index.ts'), 'utf8');
  assert.ok(workerTs.includes("url.pathname === '/api/v2'"));
  assert.ok(workerTs.includes("url.pathname === '/api/me/api-access'"));
  assert.ok(workerTs.includes("url.pathname.startsWith('/api/admin/api-')"));
});
