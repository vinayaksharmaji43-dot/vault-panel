import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAdminOverviewDataServer,
  listAdminActivityServer,
  listAdminUsersServer,
  listPaymentMethodsServer,
  savePaymentMethodsServer,
} from '../src/lib/authzEngine.ts';
import { AdminAnnouncementSchema, validateWithSchema } from '../src/lib/validation.ts';

test('getAdminOverviewDataServer computes accurate users, orders, deposits, and wallet liability', async () => {
  const origFetch = globalThis.fetch;
  const nowIso = new Date().toISOString();

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/rest/v1/admin_settings?key=in.')) {
      return new Response(
        JSON.stringify([
          {
            key: 'user_directory',
            value: {
              'test-u1': { uid: 'test-u1', email: 'u1@test.com', displayName: 'User One', registered: true, registeredAt: nowIso },
              'test-u2': { uid: 'test-u2', email: 'u2@test.com', displayName: 'User Two', registered: true, registeredAt: '2024-01-01T00:00:00Z' },
            },
          },
          {
            key: 'payment_gateway_ledger',
            value: {
              payments: [
                { id: 'tx_dep_1', gatewayOrderId: 'tx_dep_1', userId: 'test-u1', amount: 500, status: 'Success' },
                { id: 'tx_dep_fail', gatewayOrderId: 'tx_dep_fail', userId: 'test-u2', amount: 999, status: 'Failed' },
                { id: 'tx_dep_pend', gatewayOrderId: 'tx_dep_pend', userId: 'test-u2', amount: 300, status: 'Pending' },
              ],
            },
          },
          { key: 'activity_logs', value: [] },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/rest/v1/wallets')) {
      return new Response(
        JSON.stringify([
          { user_id: 'test-u1', available_balance: 350, total_deposits: 500, total_spending: 150, updated_at: nowIso },
          { user_id: 'test-u2', available_balance: 100, total_deposits: 100, total_spending: 0, updated_at: nowIso },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/rest/v1/orders')) {
      return new Response(
        JSON.stringify([
          { id: 'o1', user_id: 'test-u1', service_name: 'IG Views', total_amount: 100, status: 'Completed', created_at: nowIso },
          { id: 'o2', user_id: 'test-u1', service_name: 'IG Likes', total_amount: 50, status: 'Pending', created_at: nowIso },
          { id: 'o3', user_id: 'test-u2', service_name: 'TG Members', total_amount: 200, status: 'Processing', created_at: nowIso },
          { id: 'o4', user_id: 'test-u2', service_name: 'YT Views', total_amount: 80, status: 'Failed', created_at: nowIso },
          { id: 'o5', user_id: 'test-u2', service_name: 'YT Likes', total_amount: 40, status: 'Cancelled', created_at: nowIso },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/rest/v1/transactions')) {
      return new Response(
        JSON.stringify([
          // Duplicate of tx_dep_1 in ledger -> must NOT be double counted
          { id: 'tx_dep_1', order_id: 'tx_dep_1', user_id: 'test-u1', type: 'deposit', amount: 500, status: 'Completed', created_at: nowIso },
          { id: 'tx_adj_1', order_id: 'tx_adj_1', user_id: 'test-u2', type: 'adjustment', amount: 100, status: 'Completed', created_at: nowIso },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'sb_secret_test' };
    const overview = await getAdminOverviewDataServer(env, true);
    assert.equal(overview.statusCode, 200);
    const stats = overview.body.stats as Record<string, number>;
    assert.equal(stats.totalUsers, 2);
    assert.equal(stats.activeUsers, 2);
    assert.equal(stats.newUsers, 1);
    assert.equal(stats.totalOrders, 5);
    assert.equal(stats.pendingOrders, 1);
    assert.equal(stats.processingOrders, 1);
    assert.equal(stats.completedOrders, 1);
    assert.equal(stats.failedOrders, 1);
    assert.equal(stats.cancelledOrders, 1);
    assert.equal(stats.totalSales, 350); // 100 + 50 + 200 (excludes Failed 80 & Cancelled 40)
    assert.equal(stats.totalDeposits, 500); // deduplicated; excludes Failed, Pending, and adjustment
    assert.equal(stats.totalWalletBalance, 450); // 350 + 100
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('payment methods filter disabled methods for users and require admin for writes', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify([
        {
          value: [
            { id: 'pm_1', name: 'QR', type: 'upi_qr', minAmount: 10, maxAmount: 5000, enabled: true },
            { id: 'pm_2', name: 'Disabled Bank', type: 'bank_transfer', minAmount: 100, maxAmount: 5000, enabled: false },
          ],
        },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'sb_secret_test' };
    const userView = await listPaymentMethodsServer(env, true);
    assert.equal((userView.body.data as Array<unknown>).length, 1);

    const adminView = await listPaymentMethodsServer(env, false);
    assert.equal((adminView.body.data as Array<unknown>).length, 2);

    const nonAdminWrite = await savePaymentMethodsServer(env, false, 'user@test.com', []);
    assert.equal(nonAdminWrite.statusCode, 403);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('blocks non-admin callers on listAdminUsersServer and listAdminActivityServer', async () => {
  const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'sb_secret_test' };
  const usersRes = await listAdminUsersServer(env, false);
  assert.equal(usersRes.statusCode, 403);
  const actRes = await listAdminActivityServer(env, false);
  assert.equal(actRes.statusCode, 403);
});

test('AdminAnnouncementSchema accepts valid NEW badge, daily frequency, and imageUrl', () => {
  const valid = validateWithSchema(AdminAnnouncementSchema, {
    title: 'Server Upgrade',
    message: 'Fastest delivery is now live.',
    badge: 'NEW',
    popupFrequency: 'daily',
    imageUrl: 'https://example.com/banner.png',
    enabled: true,
  });
  assert.equal(valid.ok, true);
});
