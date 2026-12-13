import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertOwnerOrAdmin,
  getAuthorizedUserWallet,
  listAdminAllOrders,
  listAdminAllWallets,
  listAuthorizedUserNotifications,
  listAuthorizedUserOrders,
  listAuthorizedUserTickets,
  listAuthorizedUserTransactions,
} from '../src/lib/authzEngine.ts';

test('assertOwnerOrAdmin blocks cross-user access and allows owner or admin', () => {
  const crossUser = assertOwnerOrAdmin('test-user-b', 'test-user-a', false);
  assert.equal(crossUser.ok, false);
  if (!crossUser.ok) {
    assert.equal(crossUser.statusCode, 403);
  }

  const missingOwner = assertOwnerOrAdmin(undefined, 'test-user-a', false);
  assert.equal(missingOwner.ok, false);

  const sameUser = assertOwnerOrAdmin('test-user-a', 'test-user-a', false);
  assert.equal(sameUser.ok, true);

  const adminOverride = assertOwnerOrAdmin('test-user-b', 'test-admin-1', true);
  assert.equal(adminOverride.ok, true);
});

test('scopes wallet, orders, and transactions strictly to verified caller UID', async () => {
  const requestedUrls: string[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrls.push(String(input));
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'test-service-key' };
    await getAuthorizedUserWallet(env, 'test-user-a');
    await listAuthorizedUserOrders(env, 'test-user-a');
    await listAuthorizedUserTransactions(env, 'test-user-a');

    assert.equal(requestedUrls.length, 3);
    assert.ok(requestedUrls[0].includes('/rest/v1/wallets?user_id=eq.test-user-a'));
    assert.ok(requestedUrls[1].includes('/rest/v1/orders?user_id=eq.test-user-a'));
    assert.ok(requestedUrls[2].includes('/rest/v1/transactions?user_id=eq.test-user-a'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('filters support tickets and notifications against cross-user IDOR reads', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('key=eq.support_tickets')) {
      return new Response(
        JSON.stringify([
          {
            value: [
              { id: 't1', userId: 'test-user-a', subject: 'User A ticket' },
              { id: 't2', userId: 'test-user-b', subject: 'User B private ticket' },
            ],
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify([
        {
          value: [
            { id: 'n1', userId: 'test-user-a', broadcast: false, title: 'For A' },
            { id: 'n2', userId: 'test-user-b', broadcast: false, title: 'Private for B' },
            { id: 'n3', userId: null, broadcast: true, title: 'Global Broadcast' },
          ],
        },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'test-service-key' };
    const ticketsUserA = await listAuthorizedUserTickets(env, 'test-user-a', false);
    assert.equal(ticketsUserA.statusCode, 200);
    const ticketList = ticketsUserA.body.data as Array<{ id: string }>;
    assert.deepEqual(
      ticketList.map((t) => t.id),
      ['t1']
    );

    const notifsUserA = await listAuthorizedUserNotifications(env, 'test-user-a', false);
    assert.equal(notifsUserA.statusCode, 200);
    const notifList = notifsUserA.body.data as Array<{ id: string }>;
    assert.deepEqual(
      notifList.map((n) => n.id),
      ['n1', 'n3']
    );

    // Admin explicitly sees all tickets
    const ticketsAdmin = await listAuthorizedUserTickets(env, 'test-admin-1', true);
    assert.equal((ticketsAdmin.body.data as Array<unknown>).length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('blocks non-admin callers from admin-only order and wallet endpoints', async () => {
  const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'test-service-key' };
  const nonAdminOrders = await listAdminAllOrders(env, false);
  assert.equal(nonAdminOrders.statusCode, 403);

  const nonAdminWallets = await listAdminAllWallets(env, false);
  assert.equal(nonAdminWallets.statusCode, 403);
});

test('verifies X-Scheduled-Worker bypass is removed and RLS policies are locked down', () => {
  const workerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/worker/index.ts'), 'utf8');
  assert.equal(workerSrc.includes('X-Scheduled-Worker'), false);

  const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/schema.sql'), 'utf8');
  assert.equal(schemaSql.includes('CREATE POLICY "Allow all for'), false);
  assert.equal(schemaSql.includes('CREATE POLICY "Allow public uploads on vault-assets"'), false);
  assert.equal(schemaSql.includes('TO anon, authenticated\n    USING (true)'), false);
  assert.ok(schemaSql.includes('CREATE POLICY "Service role full access on wallets"'));
  assert.ok(schemaSql.includes('CREATE POLICY "Service role manage vault-assets"'));
});
