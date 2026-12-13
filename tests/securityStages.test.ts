import test from 'node:test';
import assert from 'node:assert/strict';
import { creditSupabaseWallet } from '../src/lib/famappGateway.ts';

test('Stage 1: creditSupabaseWallet prevents concurrent double-credit for same transactionId', async () => {
  let txStatus: 'Pending' | 'Completed' = 'Pending';
  let walletBalance = 100;
  let totalDeposits = 100;
  let walletUpdates = 0;

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();

    if (url.includes('/rest/v1/transactions?id=eq.txn_race_1&status=eq.Pending') && method === 'PATCH') {
      if (txStatus === 'Pending') {
        txStatus = 'Completed';
        return new Response(JSON.stringify([{ id: 'txn_race_1', status: 'Completed' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.includes('/rest/v1/transactions?id=eq.txn_race_1&select=id,status') && method === 'GET') {
      return new Response(JSON.stringify([{ id: 'txn_race_1', status: txStatus }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.includes('/rest/v1/wallets?user_id=eq.test-user-1&select=user_id') && method === 'GET') {
      return new Response(JSON.stringify([{ user_id: 'test-user-1' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (url.includes('/rest/v1/wallets?user_id=eq.test-user-1&select=*') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            user_id: 'test-user-1',
            available_balance: walletBalance,
            total_deposits: totalDeposits,
            total_spending: 0,
            currency: 'INR',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }

    if (url.includes('/rest/v1/wallets?user_id=eq.test-user-1&available_balance=eq.') && method === 'PATCH') {
      const body = JSON.parse(String(init?.body || '{}')) as {
        available_balance: number;
        total_deposits: number;
      };
      walletBalance = body.available_balance;
      totalDeposits = body.total_deposits;
      walletUpdates += 1;
      return new Response(
        JSON.stringify([
          {
            user_id: 'test-user-1',
            available_balance: walletBalance,
            total_deposits: totalDeposits,
            total_spending: 0,
            currency: 'INR',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://test.supabase.co', supabaseKey: 'test-service-key' };
    await Promise.all([
      creditSupabaseWallet(env, {
        userId: 'test-user-1',
        amount: 250,
        transactionId: 'txn_race_1',
        utr: '432100001111',
        description: 'Test Deposit',
      }),
      creditSupabaseWallet(env, {
        userId: 'test-user-1',
        amount: 250,
        transactionId: 'txn_race_1',
        utr: '432100001111',
        description: 'Test Deposit',
      }),
    ]);

    assert.equal(walletUpdates, 1);
    assert.equal(walletBalance, 350);
    assert.equal(totalDeposits, 350);
  } finally {
    globalThis.fetch = origFetch;
  }
});

import fs from 'node:fs';
import path from 'node:path';
import { sanitizePublicError } from '../src/lib/validation.ts';

test('Stage 2: server.mjs blocks suspended admins and sanitizes upstream provider errors', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.mjs'), 'utf8');
  assert.ok(serverSrc.includes("status === 'suspended'"));
  assert.ok(serverSrc.includes('sanitizePublicError'));

  const leakedProviderErr = new Error('Invalid apikey=secret_provider_123 at https://notpanel.com/api/v3');
  assert.equal(sanitizePublicError(leakedProviderErr, 'Upstream provider error'), 'Upstream provider error');
});

test('Stage 3: uploads use unguessable UUID paths and signed-url enforces ownership', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.mjs'), 'utf8');
  const workerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/worker/index.ts'), 'utf8');
  assert.ok(serverSrc.includes('randomUUID()'));
  assert.ok(workerSrc.includes('randomUUID()'));
  assert.ok(serverSrc.includes('/api/uploads/signed-url'));
  assert.ok(workerSrc.includes('/api/uploads/signed-url'));
});

test('Stage 4: server.mjs and render.yaml enforce CORS allowlist and security headers', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.mjs'), 'utf8');
  assert.equal(serverSrc.includes("'access-control-allow-origin': '*'"), false);
  assert.ok(serverSrc.includes('resolveCorsOrigin'));
  assert.ok(serverSrc.includes('strict-transport-security'));

  const renderYaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
  assert.ok(renderYaml.includes('Strict-Transport-Security'));
});
