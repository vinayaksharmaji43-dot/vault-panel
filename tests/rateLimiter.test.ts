import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemoryRateLimitStore,
  RateLimiter,
  buildRateLimitHeaders,
  extractClientIp,
  resolveRateLimitStore,
  resolveRoutePolicy,
  type RateLimitStore,
} from '../src/lib/rateLimiter.ts';

test('enforces limits, emits standard headers, and resets after window', async () => {
  let now = 1_700_000_000_000;
  const store = new InMemoryRateLimitStore();
  const limiter = new RateLimiter(store, () => now);

  // /api/payments/create has user limit = 10 / 60s
  for (let i = 1; i <= 10; i++) {
    const res = await limiter.checkAuthorized({
      pathname: '/api/payments/create',
      method: 'POST',
      clientIp: '198.51.100.10',
      tier: 'user',
      uid: 'user-1',
    });
    assert.equal(res.allowed, true);
    assert.equal(res.limit, 10);
    assert.equal(res.remaining, 10 - i);
  }

  const blocked = await limiter.checkAuthorized({
    pathname: '/api/payments/create',
    method: 'POST',
    clientIp: '198.51.100.10',
    tier: 'user',
    uid: 'user-1',
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);

  const headers = buildRateLimitHeaders(blocked);
  assert.equal(headers['x-ratelimit-limit'], '10');
  assert.equal(headers['x-ratelimit-remaining'], '0');
  assert.ok(Number(headers['retry-after']) >= 1);
  assert.equal(headers['ratelimit-policy'], '10;w=60');

  // Advance clock past 60s window
  now += 61_000;
  const afterReset = await limiter.checkAuthorized({
    pathname: '/api/payments/create',
    method: 'POST',
    clientIp: '198.51.100.10',
    tier: 'user',
    uid: 'user-1',
  });
  assert.equal(afterReset.allowed, true);
  assert.equal(afterReset.remaining, 9);
});

test('enforces exact limit under concurrent Promise.all burst', async () => {
  const store = new InMemoryRateLimitStore();
  const limiter = new RateLimiter(store, () => 1_700_000_000_000);

  const burst = Array.from({ length: 25 }, () =>
    limiter.checkAuthorized({
      pathname: '/api/payments/create',
      method: 'POST',
      clientIp: '198.51.100.20',
      tier: 'user',
      uid: 'concurrent-user',
    })
  );

  const results = await Promise.all(burst);
  const allowedCount = results.filter((r) => r.allowed).length;
  const blockedCount = results.filter((r) => !r.allowed).length;

  assert.equal(allowedCount, 10);
  assert.equal(blockedCount, 15);
});

test('Render proxy IP extraction ignores spoofed leftmost X-Forwarded-For', () => {
  // Attacker sends X-Forwarded-For: 1.2.3.4; Render appends real IP 203.0.113.50
  const ip = extractClientIp({
    headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.50' },
    remoteAddress: '10.0.0.1',
    trustProxyHops: 1,
  });
  assert.equal(ip, '203.0.113.50');

  // Direct Node (trustProxyHops=0) ignores X-Forwarded-For completely
  const directIp = extractClientIp({
    headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.50' },
    remoteAddress: '::ffff:10.0.0.5',
    trustProxyHops: 0,
  });
  assert.equal(directIp, '10.0.0.5');

  // Garbage header values are ignored
  const sanitized = extractClientIp({
    headers: { 'x-forwarded-for': 'not-an-ip, 198.51.100.77' },
    remoteAddress: '10.0.0.1',
    trustProxyHops: 1,
  });
  assert.equal(sanitized, '198.51.100.77');
});

test('prevents IP-switching bypass while allowing legitimate users on shared IP', async () => {
  const store = new InMemoryRateLimitStore();
  const limiter = new RateLimiter(store, () => 1_700_000_000_000);

  // 1. Single user switching IPs on every request is still blocked after 10 requests
  for (let i = 1; i <= 10; i++) {
    const res = await limiter.checkAuthorized({
      pathname: '/api/payments/create',
      method: 'POST',
      clientIp: `203.0.113.${i}`,
      tier: 'user',
      uid: 'ip-hopper-uid',
    });
    assert.equal(res.allowed, true);
  }
  const hopperBlocked = await limiter.checkAuthorized({
    pathname: '/api/payments/create',
    method: 'POST',
    clientIp: '203.0.113.99',
    tier: 'user',
    uid: 'ip-hopper-uid',
  });
  assert.equal(hopperBlocked.allowed, false);
  assert.equal(hopperBlocked.dimension, 'user');

  // 2. Three legitimate users sharing one office/CGNAT IP each get their 10 requests (30 total)
  const sharedIp = '192.0.2.50';
  for (const uid of ['alice', 'bob', 'charlie']) {
    for (let i = 1; i <= 10; i++) {
      const res = await limiter.checkAuthorized({
        pathname: '/api/payments/create',
        method: 'POST',
        clientIp: sharedIp,
        tier: 'user',
        uid,
      });
      assert.equal(res.allowed, true);
    }
  }

  // 3. A 4th account from the same IP hits the sharedIp cap (30) -> blocks multi-account spam
  const fourthAccount = await limiter.checkAuthorized({
    pathname: '/api/payments/create',
    method: 'POST',
    clientIp: sharedIp,
    tier: 'user',
    uid: 'sybil-4',
  });
  assert.equal(fourthAccount.allowed, false);
  assert.equal(fourthAccount.dimension, 'shared_ip');
});

test('applies separate admin vs normal user tiers and covers unlisted API routes', async () => {
  const store = new InMemoryRateLimitStore();
  const limiter = new RateLimiter(store, () => 1_700_000_000_000);

  // Admin gets 120/60s on /api/admin/orders/dispatch; normal user gets 10/60s
  for (let i = 1; i <= 15; i++) {
    const adminRes = await limiter.checkAuthorized({
      pathname: '/api/admin/orders/dispatch',
      method: 'POST',
      clientIp: '198.51.100.30',
      tier: 'admin',
      uid: 'admin-1',
    });
    assert.equal(adminRes.allowed, true);
    assert.equal(adminRes.limit, 120);
  }

  // Unlisted route falls back to unlisted_api policy and enforces limits
  const policy = resolveRoutePolicy('/api/some/future-unlisted-route', 'POST');
  assert.equal(policy.group, 'unlisted_api');

  for (let i = 1; i <= 30; i++) {
    const res = await limiter.checkAuthorized({
      pathname: '/api/some/future-unlisted-route',
      method: 'POST',
      clientIp: '198.51.100.31',
      tier: 'user',
      uid: 'user-unlisted',
    });
    assert.equal(res.allowed, true);
  }
  const unlistedBlocked = await limiter.checkAuthorized({
    pathname: '/api/some/future-unlisted-route',
    method: 'POST',
    clientIp: '198.51.100.31',
    tier: 'user',
    uid: 'user-unlisted',
  });
  assert.equal(unlistedBlocked.allowed, false);
});

test('disallows in-memory storage in production and selects shared stores', () => {
  assert.throws(
    () => resolveRateLimitStore({ nodeEnv: 'production' }),
    /In-memory storage is disabled in production/
  );
  assert.throws(
    () => resolveRateLimitStore({ isRender: true }),
    /In-memory storage is disabled in production/
  );

  const supaStore = resolveRateLimitStore({
    isRender: true,
    supabaseUrl: 'https://example.supabase.co',
    supabaseKey: 'service-role-key',
  });
  assert.equal(supaStore.kind, 'supabase-rpc');

  const redisStore = resolveRateLimitStore({
    isRender: true,
    upstashRedisRestUrl: 'https://example.upstash.io',
    upstashRedisRestToken: 'token',
    supabaseUrl: 'https://example.supabase.co',
    supabaseKey: 'service-role-key',
  });
  assert.equal(redisStore.kind, 'upstash-redis');
});

test('handles pre-auth floods, store outage fail-closed/open, and safe violation logs', async () => {
  const failingStore: RateLimitStore = {
    kind: 'supabase-rpc',
    async consume() {
      throw new Error('DB connection timeout');
    },
  };
  const failingLimiter = new RateLimiter(failingStore, () => 1_700_000_000_000);

  // Critical financial route fails closed
  const financial = await failingLimiter.checkAuthorized({
    pathname: '/api/orders/create',
    method: 'POST',
    clientIp: '198.51.100.40',
    tier: 'user',
    uid: 'u1',
  });
  assert.equal(financial.allowed, false);

  // Health route fails open
  const health = await failingLimiter.checkAuthorized({
    pathname: '/api/health',
    method: 'GET',
    clientIp: '198.51.100.40',
    tier: 'anon',
  });
  assert.equal(health.allowed, true);

  // Safe violation logging check
  const store = new InMemoryRateLimitStore();
  const limiter = new RateLimiter(store, () => 1_700_000_000_000);
  const warnings: string[] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    warnings.push(args.map(String).join(' '));
  };

  try {
    for (let i = 0; i < 41; i++) {
      await limiter.checkPreAuth({
        pathname: '/api/auth/verify',
        method: 'POST',
        clientIp: '198.51.100.88',
      });
    }
  } finally {
    console.warn = origWarn;
  }

  assert.ok(warnings.length >= 1);
  const logLine = warnings[0];
  assert.ok(logLine.includes('/api/auth/verify'));
  assert.ok(logLine.includes('198.51.100.88'));
  assert.equal(logLine.includes('Bearer'), false);
  assert.equal(logLine.includes('password'), false);
});
