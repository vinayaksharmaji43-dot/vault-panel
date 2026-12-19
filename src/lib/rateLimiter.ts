/**
 * Distributed, Atomic API Rate Limiter for Vault Panel
 * Pure TypeScript (compatible with Node.js server.mjs and Cloudflare Workers).
 *
 * Security properties:
 * - Covers all /api/* routes, including unlisted/catch-all routes.
 * - Dual-key enforcement (authenticated UID + shared-IP cap) prevents both
 *   IP-rotation and account-switching bypasses without blocking shared NAT IPs.
 * - Separate tiers for anonymous, normal users, and admins.
 * - Right-to-left X-Forwarded-For parsing for Render proxy (never trusts arbitrary leftmost IPs).
 * - Zero in-memory fallback in production (uses Redis REST or Supabase Atomic RPC).
 * - Safe violation logging (never logs tokens, passwords, OTPs, UTRs, or bodies).
 */

export type CallerTier = 'anon' | 'user' | 'admin';
export type LimitDimension = 'preauth_ip' | 'user' | 'admin' | 'shared_ip';

export interface WindowRule {
  limit: number;
  windowSeconds: number;
}

export interface RouteRateLimitPolicy {
  group: string;
  preAuthIp: WindowRule;
  anon?: WindowRule;
  user?: WindowRule;
  admin: WindowRule;
  sharedIp: WindowRule;
  failClosed: boolean;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtEpochSec: number;
  retryAfterSeconds: number;
  windowSeconds: number;
  dimension: LimitDimension;
  group: string;
}

export interface RateLimitStore {
  readonly kind: 'upstash-redis' | 'supabase-rpc' | 'in-memory';
  consume(key: string, limit: number, windowSeconds: number, nowMs?: number): Promise<{
    count: number;
    resetAtEpochSec: number;
  }>;
}

export interface RateLimiterEnv {
  nodeEnv?: string;
  isRender?: boolean;
  requireSharedStore?: boolean;
  trustProxyHops?: number;
  isCloudflare?: boolean;
  upstashRedisRestUrl?: string;
  upstashRedisRestToken?: string;
  supabaseUrl?: string;
  supabaseKey?: string;
}

export interface ViolationLogPayload {
  timestamp: string;
  method: string;
  route: string;
  tier: CallerTier;
  limitType: LimitDimension;
  group: string;
  clientIp: string;
  uid?: string;
  limit: number;
  windowSeconds: number;
  retryAfterSeconds: number;
}

const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const IPV6_REGEX = /^[0-9a-fA-F:]{2,45}$/;

export function normalizeIp(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value) return null;

  // Strip IPv6 brackets and optional port: [::1]:1234 or 1.2.3.4:1234
  if (value.startsWith('[')) {
    const closeIdx = value.indexOf(']');
    if (closeIdx > 0) {
      value = value.slice(1, closeIdx);
    }
  } else if (value.includes('.') && value.includes(':') && !value.startsWith('::')) {
    const lastColon = value.lastIndexOf(':');
    const maybePort = value.slice(lastColon + 1);
    if (/^\d+$/.test(maybePort)) {
      value = value.slice(0, lastColon);
    }
  }

  // Normalize IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (value.toLowerCase().startsWith('::ffff:')) {
    const v4 = value.slice(7);
    if (IPV4_REGEX.test(v4)) return v4;
  }

  if (IPV4_REGEX.test(value)) return value;
  if (value.includes(':') && IPV6_REGEX.test(value)) return value.toLowerCase();
  return null;
}

/**
 * Extracts client IP safely from Render / Cloudflare / direct Node headers.
 * Never trusts leftmost X-Forwarded-For values supplied by clients.
 */
export function extractClientIp(params: {
  headers: Record<string, string | string[] | undefined> | Headers;
  remoteAddress?: string | null;
  trustProxyHops?: number;
  isCloudflare?: boolean;
}): string {
  const getHeader = (name: string): string | undefined => {
    if (params.headers instanceof Headers) {
      return params.headers.get(name) ?? undefined;
    }
    const raw = params.headers[name.toLowerCase()] ?? params.headers[name];
    if (Array.isArray(raw)) return raw.join(', ');
    return raw;
  };

  if (params.isCloudflare) {
    const cfIp = normalizeIp(getHeader('cf-connecting-ip'));
    if (cfIp) return cfIp;
  }

  const hops = Math.max(0, Math.floor(params.trustProxyHops ?? 0));
  if (hops > 0) {
    const xff = getHeader('x-forwarded-for');
    if (xff) {
      const parts = xff
        .split(',')
        .map((part) => normalizeIp(part))
        .filter((ip): ip is string => Boolean(ip));
      if (parts.length > 0) {
        const targetIdx = Math.max(0, parts.length - hops);
        return parts[targetIdx];
      }
    }
    const realIp = normalizeIp(getHeader('x-real-ip'));
    if (realIp) return realIp;
  }

  return normalizeIp(params.remoteAddress) || 'unknown';
}

export function isProductionRuntime(env: RateLimiterEnv): boolean {
  return (
    String(env.nodeEnv || '').toLowerCase() === 'production' ||
    Boolean(env.isRender) ||
    Boolean(env.requireSharedStore)
  );
}

/**
 * In-memory fixed-window store. Strictly disallowed in production.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  readonly kind = 'in-memory' as const;
  private readonly buckets = new Map<string, { count: number; resetAtEpochSec: number }>();

  async consume(
    key: string,
    limit: number,
    windowSeconds: number,
    nowMs = Date.now()
  ): Promise<{ count: number; resetAtEpochSec: number }> {
    const nowSec = Math.floor(nowMs / 1000);
    const windowStart = Math.floor(nowSec / windowSeconds) * windowSeconds;
    const resetAtEpochSec = windowStart + windowSeconds;
    const bucketKey = `${key}:${windowStart}`;

    // Opportunistic cleanup to keep test/dev memory bounded
    if (this.buckets.size > 5000) {
      for (const [k, v] of this.buckets.entries()) {
        if (v.resetAtEpochSec <= nowSec) {
          this.buckets.delete(k);
        }
      }
    }

    const existing = this.buckets.get(bucketKey);
    if (!existing || existing.resetAtEpochSec <= nowSec) {
      const entry = { count: 1, resetAtEpochSec };
      this.buckets.set(bucketKey, entry);
      return { count: entry.count, resetAtEpochSec };
    }

    existing.count += 1;
    void limit;
    return { count: existing.count, resetAtEpochSec };
  }
}

/**
 * Atomic Redis store using Upstash Redis REST API + Lua script.
 */
export class UpstashRedisRateLimitStore implements RateLimitStore {
  readonly kind = 'upstash-redis' as const;
  private readonly restUrl: string;
  private readonly restToken: string;

  constructor(restUrl: string, restToken: string) {
    this.restUrl = restUrl.replace(/\/+$/, '');
    this.restToken = restToken;
  }

  async consume(
    key: string,
    _limit: number,
    windowSeconds: number,
    nowMs = Date.now()
  ): Promise<{ count: number; resetAtEpochSec: number }> {
    const nowSec = Math.floor(nowMs / 1000);
    const windowStart = Math.floor(nowSec / windowSeconds) * windowSeconds;
    const resetAtEpochSec = windowStart + windowSeconds;
    const redisKey = `rl:${key}:${windowStart}`;
    const ttlSeconds = Math.max(1, resetAtEpochSec - nowSec + 2);

    const luaScript = `
      local current = redis.call("INCR", KEYS[1])
      if current == 1 then
        redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
      end
      return current
    `;

    const res = await fetch(this.restUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['EVAL', luaScript, '1', redisKey, String(ttlSeconds)]),
    });

    if (!res.ok) {
      throw new Error(`Redis rate-limit error (${res.status})`);
    }
    const payload = (await res.json()) as { result?: number; error?: string };
    if (payload.error || typeof payload.result !== 'number') {
      throw new Error(payload.error || 'Invalid Redis rate-limit response');
    }

    return { count: payload.result, resetAtEpochSec };
  }
}

/**
 * Atomic PostgreSQL store using existing Supabase infrastructure via RPC `check_rate_limit`.
 */
export class SupabaseAtomicRateLimitStore implements RateLimitStore {
  readonly kind = 'supabase-rpc' as const;
  private readonly supabaseUrl: string;
  private readonly supabaseKey: string;

  constructor(supabaseUrl: string, supabaseKey: string) {
    this.supabaseUrl = supabaseUrl.replace(/\/+$/, '');
    this.supabaseKey = supabaseKey;
  }

  async consume(
    key: string,
    limit: number,
    windowSeconds: number
  ): Promise<{ count: number; resetAtEpochSec: number }> {
    const headers: Record<string, string> = {
      apikey: this.supabaseKey,
      'Content-Type': 'application/json',
    };
    if (!this.supabaseKey.startsWith('sb_')) {
      headers.Authorization = `Bearer ${this.supabaseKey}`;
    }

    const res = await fetch(`${this.supabaseUrl}/rest/v1/rpc/check_rate_limit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Supabase rate-limit RPC error (${res.status}): ${errText.slice(0, 120)}`);
    }

    const data = (await res.json()) as
      | Array<{ current_count?: number; reset_at_epoch?: number }>
      | { current_count?: number; reset_at_epoch?: number };

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.current_count !== 'number' || typeof row.reset_at_epoch !== 'number') {
      throw new Error('Invalid Supabase check_rate_limit RPC payload');
    }

    return {
      count: row.current_count,
      resetAtEpochSec: row.reset_at_epoch,
    };
  }
}

export function resolveRateLimitStore(env: RateLimiterEnv): RateLimitStore {
  if (env.upstashRedisRestUrl && env.upstashRedisRestToken) {
    return new UpstashRedisRateLimitStore(env.upstashRedisRestUrl, env.upstashRedisRestToken);
  }
  if (env.supabaseUrl && env.supabaseKey) {
    return new SupabaseAtomicRateLimitStore(env.supabaseUrl, env.supabaseKey);
  }
  if (isProductionRuntime(env)) {
    throw new Error(
      'Production rate limiting requires a shared atomic store (Upstash Redis or Supabase RPC). In-memory storage is disabled in production.'
    );
  }
  return new InMemoryRateLimitStore();
}

const POLICIES: Record<string, RouteRateLimitPolicy> = {
  health_public: {
    group: 'health_public',
    preAuthIp: { limit: 180, windowSeconds: 60 },
    anon: { limit: 120, windowSeconds: 60 },
    user: { limit: 150, windowSeconds: 60 },
    admin: { limit: 300, windowSeconds: 60 },
    sharedIp: { limit: 360, windowSeconds: 60 },
    failClosed: false,
  },
  auth_verify: {
    group: 'auth_verify',
    preAuthIp: { limit: 40, windowSeconds: 60 },
    anon: { limit: 20, windowSeconds: 60 },
    user: { limit: 20, windowSeconds: 60 },
    admin: { limit: 60, windowSeconds: 60 },
    sharedIp: { limit: 60, windowSeconds: 60 },
    failClosed: true,
  },
  financial_payment: {
    group: 'financial_payment',
    preAuthIp: { limit: 60, windowSeconds: 60 },
    user: { limit: 10, windowSeconds: 60 },
    admin: { limit: 60, windowSeconds: 60 },
    sharedIp: { limit: 30, windowSeconds: 60 },
    failClosed: true,
  },
  financial_order: {
    group: 'financial_order',
    preAuthIp: { limit: 80, windowSeconds: 60 },
    user: { limit: 15, windowSeconds: 60 },
    admin: { limit: 100, windowSeconds: 60 },
    sharedIp: { limit: 45, windowSeconds: 60 },
    failClosed: true,
  },
  status_poll: {
    group: 'status_poll',
    preAuthIp: { limit: 180, windowSeconds: 60 },
    user: { limit: 40, windowSeconds: 60 },
    admin: { limit: 180, windowSeconds: 60 },
    sharedIp: { limit: 150, windowSeconds: 60 },
    failClosed: false,
  },
  standard_api: {
    group: 'standard_api',
    preAuthIp: { limit: 240, windowSeconds: 60 },
    anon: { limit: 60, windowSeconds: 60 },
    user: { limit: 60, windowSeconds: 60 },
    admin: { limit: 300, windowSeconds: 60 },
    sharedIp: { limit: 240, windowSeconds: 60 },
    failClosed: false,
  },
  admin_ops: {
    group: 'admin_ops',
    preAuthIp: { limit: 90, windowSeconds: 60 },
    user: { limit: 10, windowSeconds: 60 },
    admin: { limit: 120, windowSeconds: 60 },
    sharedIp: { limit: 120, windowSeconds: 60 },
    failClosed: true,
  },
  expensive_sync: {
    group: 'expensive_sync',
    preAuthIp: { limit: 15, windowSeconds: 300 },
    anon: { limit: 3, windowSeconds: 300 },
    user: { limit: 3, windowSeconds: 300 },
    admin: { limit: 10, windowSeconds: 300 },
    sharedIp: { limit: 12, windowSeconds: 300 },
    failClosed: true,
  },
  unlisted_api: {
    group: 'unlisted_api',
    preAuthIp: { limit: 60, windowSeconds: 60 },
    anon: { limit: 30, windowSeconds: 60 },
    user: { limit: 30, windowSeconds: 60 },
    admin: { limit: 120, windowSeconds: 60 },
    sharedIp: { limit: 90, windowSeconds: 60 },
    failClosed: true,
  },
};

export function resolveRoutePolicy(pathname: string, method: string): RouteRateLimitPolicy {
  const m = method.toUpperCase();

  if (
    pathname === '/api/health' ||
    pathname === '/api/payments/health' ||
    (pathname === '/api/payments/settings' && m === 'GET') ||
    pathname === '/api/announcements/active' ||
    pathname === '/api/catalog/diagnostics' ||
    pathname === '/api/pricing/config'
  ) {
    return POLICIES.health_public;
  }

  if (pathname === '/api/auth/verify' || pathname === '/api/admin/verify') {
    return POLICIES.auth_verify;
  }

  if (pathname === '/api/payments/create' || pathname === '/api/payments/verify') {
    return POLICIES.financial_payment;
  }

  if (
    pathname === '/api/orders/create' ||
    pathname === '/api/otp/buy' ||
    pathname === '/api/otp/action' ||
    pathname === '/api/provider/order'
  ) {
    return POLICIES.financial_order;
  }

  if (
    pathname === '/api/payments/status' ||
    pathname === '/api/otp/status' ||
    pathname === '/api/provider/status'
  ) {
    return POLICIES.status_poll;
  }

  if (
    pathname === '/api/catalog/sync' ||
    pathname === '/api/pricing/sync' ||
    pathname === '/api/pricing/recalculate' ||
    pathname === '/api/admin/orders/sync-all' ||
    pathname === '/api/admin/otp/sync'
  ) {
    return POLICIES.expensive_sync;
  }

  if (
    pathname.startsWith('/api/admin/') ||
    (pathname === '/api/payments/settings' && m === 'POST')
  ) {
    return POLICIES.admin_ops;
  }

  if (
    pathname === '/api/payments/list' ||
    pathname === '/api/otp/services' ||
    pathname === '/api/otp/prices' ||
    pathname === '/api/otp/orders' ||
    pathname === '/api/announcements/dismiss' ||
    pathname === '/api/provider/balance' ||
    pathname === '/api/provider/services' ||
    pathname.startsWith('/api/me/')
  ) {
    return POLICIES.standard_api;
  }

  return POLICIES.unlisted_api;
}

export function buildRateLimitHeaders(result: RateLimitCheckResult): Record<string, string> {
  const headers: Record<string, string> = {
    'x-ratelimit-limit': String(result.limit),
    'x-ratelimit-remaining': String(Math.max(0, result.remaining)),
    'x-ratelimit-reset': String(result.resetAtEpochSec),
    'ratelimit-policy': `${result.limit};w=${result.windowSeconds}`,
  };
  if (!result.allowed) {
    headers['retry-after'] = String(Math.max(1, result.retryAfterSeconds));
  }
  return headers;
}

export function logRateLimitViolation(payload: ViolationLogPayload): void {
  // Explicitly emit only non-sensitive metadata (never tokens, passwords, OTPs, UTRs, or bodies)
  const safeRecord: ViolationLogPayload = {
    timestamp: payload.timestamp,
    method: payload.method,
    route: payload.route,
    tier: payload.tier,
    limitType: payload.limitType,
    group: payload.group,
    clientIp: payload.clientIp,
    uid: payload.uid,
    limit: payload.limit,
    windowSeconds: payload.windowSeconds,
    retryAfterSeconds: payload.retryAfterSeconds,
  };
  console.warn('[RateLimitViolation]', JSON.stringify(safeRecord));
}

export class RateLimiter {
  private readonly store: RateLimitStore;
  private readonly nowFn: () => number;

  constructor(store: RateLimitStore, nowFn: () => number = () => Date.now()) {
    this.store = store;
    this.nowFn = nowFn;
  }

  private async checkRule(params: {
    key: string;
    rule: WindowRule;
    dimension: LimitDimension;
    group: string;
    failClosed: boolean;
    route: string;
    method: string;
    tier: CallerTier;
    clientIp: string;
    uid?: string;
  }): Promise<RateLimitCheckResult> {
    const nowMs = this.nowFn();
    const nowSec = Math.floor(nowMs / 1000);

    try {
      const { count, resetAtEpochSec } = await this.store.consume(
        params.key,
        params.rule.limit,
        params.rule.windowSeconds,
        nowMs
      );
      const remaining = Math.max(0, params.rule.limit - count);
      const allowed = count <= params.rule.limit;
      const retryAfterSeconds = Math.max(1, resetAtEpochSec - nowSec);

      const result: RateLimitCheckResult = {
        allowed,
        limit: params.rule.limit,
        remaining,
        resetAtEpochSec,
        retryAfterSeconds,
        windowSeconds: params.rule.windowSeconds,
        dimension: params.dimension,
        group: params.group,
      };

      if (!allowed) {
        logRateLimitViolation({
          timestamp: new Date(nowMs).toISOString(),
          method: params.method,
          route: params.route,
          tier: params.tier,
          limitType: params.dimension,
          group: params.group,
          clientIp: params.clientIp,
          uid: params.uid,
          limit: params.rule.limit,
          windowSeconds: params.rule.windowSeconds,
          retryAfterSeconds,
        });
      }

      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Store error';
      console.error(`[RateLimiter] Store failure on ${params.group} (${params.dimension}):`, msg);
      const resetAtEpochSec = nowSec + params.rule.windowSeconds;
      if (params.failClosed) {
        return {
          allowed: false,
          limit: params.rule.limit,
          remaining: 0,
          resetAtEpochSec,
          retryAfterSeconds: params.rule.windowSeconds,
          windowSeconds: params.rule.windowSeconds,
          dimension: params.dimension,
          group: params.group,
        };
      }
      return {
        allowed: true,
        limit: params.rule.limit,
        remaining: params.rule.limit,
        resetAtEpochSec,
        retryAfterSeconds: 0,
        windowSeconds: params.rule.windowSeconds,
        dimension: params.dimension,
        group: params.group,
      };
    }
  }

  /**
   * Step 1: Pre-auth IP gate before Firebase JWT verification.
   */
  async checkPreAuth(params: {
    pathname: string;
    method: string;
    clientIp: string;
  }): Promise<RateLimitCheckResult> {
    const policy = resolveRoutePolicy(params.pathname, params.method);
    return this.checkRule({
      key: `preauth:ip:${params.clientIp}:${policy.group}`,
      rule: policy.preAuthIp,
      dimension: 'preauth_ip',
      group: policy.group,
      failClosed: policy.failClosed,
      route: params.pathname,
      method: params.method,
      tier: 'anon',
      clientIp: params.clientIp,
    });
  }

  /**
   * Step 2: Role-aware dual-key check (UID + Shared IP cap).
   */
  async checkAuthorized(params: {
    pathname: string;
    method: string;
    clientIp: string;
    tier: CallerTier;
    uid?: string;
  }): Promise<RateLimitCheckResult> {
    const policy = resolveRoutePolicy(params.pathname, params.method);

    if (params.tier === 'admin' && params.uid) {
      const adminRes = await this.checkRule({
        key: `admin:uid:${params.uid}:${policy.group}`,
        rule: policy.admin,
        dimension: 'admin',
        group: policy.group,
        failClosed: policy.failClosed,
        route: params.pathname,
        method: params.method,
        tier: 'admin',
        clientIp: params.clientIp,
        uid: params.uid,
      });
      return adminRes;
    }

    if (params.tier === 'user' && params.uid) {
      const userRule = policy.user ?? policy.anon ?? policy.preAuthIp;
      const userRes = await this.checkRule({
        key: `user:uid:${params.uid}:${policy.group}`,
        rule: userRule,
        dimension: 'user',
        group: policy.group,
        failClosed: policy.failClosed,
        route: params.pathname,
        method: params.method,
        tier: 'user',
        clientIp: params.clientIp,
        uid: params.uid,
      });
      if (!userRes.allowed) return userRes;

      // Secondary shared-IP cap: prevents account-switching from one IP while allowing shared NAT IPs
      const ipRes = await this.checkRule({
        key: `shared:ip:${params.clientIp}:${policy.group}`,
        rule: policy.sharedIp,
        dimension: 'shared_ip',
        group: policy.group,
        failClosed: policy.failClosed,
        route: params.pathname,
        method: params.method,
        tier: 'user',
        clientIp: params.clientIp,
        uid: params.uid,
      });
      if (!ipRes.allowed) return ipRes;

      // Return the tighter remaining budget to the caller
      return userRes.remaining <= ipRes.remaining ? userRes : ipRes;
    }

    // Anonymous / unauthenticated route
    const anonRule = policy.anon ?? policy.preAuthIp;
    return this.checkRule({
      key: `anon:ip:${params.clientIp}:${policy.group}`,
      rule: anonRule,
      dimension: 'shared_ip',
      group: policy.group,
      failClosed: policy.failClosed,
      route: params.pathname,
      method: params.method,
      tier: 'anon',
      clientIp: params.clientIp,
    });
  }
}
