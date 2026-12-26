import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_TUTORIAL_STEPS,
  TutorialConfigSchema,
  TutorialStatusUpdateSchema,
  getDefaultTutorialConfig,
  getUserTutorialStatus,
  normalizeTutorialConfig,
  saveUserTutorialStatus,
} from '../src/lib/tutorialEngine.ts';
import {
  getPublicSettingKv,
  saveAdminSettingKv,
} from '../src/lib/adminSettingsServer.ts';

test('default tutorial configuration passes strict schema validation', () => {
  const def = getDefaultTutorialConfig();
  assert.equal(def.enabled, true);
  assert.equal(def.steps.length, DEFAULT_TUTORIAL_STEPS.length);
  const parsed = TutorialConfigSchema.safeParse(def);
  assert.equal(parsed.success, true);
});

test('tutorial_config is publicly readable with defaults and rejects XSS/invalid admin writes', async () => {
  const pubRes = await getPublicSettingKv({}, 'tutorial_config');
  assert.equal(pubRes.statusCode, 200);
  const data = pubRes.body.data as { enabled: boolean; steps: unknown[] };
  assert.equal(data.enabled, true);
  assert.ok(Array.isArray(data.steps) && data.steps.length >= 10);

  const badSave = await saveAdminSettingKv({}, 'tutorial_config', {
    enabled: true,
    steps: [
      {
        id: 'xss-step',
        title: '<script>alert(1)</script>',
        description: 'bad',
        selector: '',
      },
    ],
  });
  assert.equal(badSave.statusCode, 400);
});

test('per-user tutorial completion and skip states are isolated per user in DB', async () => {
  const kvStore = new Map<string, unknown>();
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    if (url.includes('/rest/v1/admin_settings') && method === 'GET') {
      const match = url.match(/key=eq\.([^&]+)/);
      const key = match ? decodeURIComponent(match[1]) : '';
      const val = kvStore.get(key);
      return new Response(JSON.stringify(val ? [{ value: val }] : []), { status: 200 });
    }
    if (url.includes('/rest/v1/admin_settings') && method === 'POST') {
      const rows = JSON.parse(String(init?.body || '[]')) as Array<{ key: string; value: unknown }>;
      for (const r of rows) {
        kvStore.set(r.key, r.value);
      }
      return new Response('', { status: 201 });
    }
    return new Response('Not found', { status: 404 });
  }) as typeof fetch;

  try {
    const env = { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'test-service-key' };

    // 1. New users A and B both start incomplete
    const initA = await getUserTutorialStatus(env, 'user-a');
    assert.equal(initA.statusCode, 200);
    assert.equal((initA.body.data as { completed: boolean }).completed, false);

    const initB = await getUserTutorialStatus(env, 'user-b');
    assert.equal(initB.statusCode, 200);
    assert.equal((initB.body.data as { completed: boolean }).completed, false);

    // 2. User A skips tutorial -> saved only for user A
    const skipA = await saveUserTutorialStatus(env, 'user-a', 'skip');
    assert.equal(skipA.statusCode, 200);
    assert.equal((skipA.body.data as { completed: boolean; skipped: boolean }).completed, true);
    assert.equal((skipA.body.data as { completed: boolean; skipped: boolean }).skipped, true);

    // User B is still incomplete
    const afterSkipB = await getUserTutorialStatus(env, 'user-b');
    assert.equal((afterSkipB.body.data as { completed: boolean }).completed, false);

    // 3. User B completes tutorial
    const completeB = await saveUserTutorialStatus(env, 'user-b', 'complete');
    assert.equal(completeB.statusCode, 200);
    assert.equal((completeB.body.data as { completed: boolean; skipped: boolean }).completed, true);
    assert.equal((completeB.body.data as { completed: boolean; skipped: boolean }).skipped, false);

    // 4. Reloading user A still reflects completed=true
    const reloadA = await getUserTutorialStatus(env, 'user-a');
    assert.equal((reloadA.body.data as { completed: boolean }).completed, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('TutorialStatusUpdateSchema and normalizeTutorialConfig validate inputs safely', () => {
  assert.equal(TutorialStatusUpdateSchema.safeParse({ action: 'complete' }).success, true);
  assert.equal(TutorialStatusUpdateSchema.safeParse({ action: 'skip' }).success, true);
  assert.equal(TutorialStatusUpdateSchema.safeParse({ action: 'reset' }).success, false);

  const normalized = normalizeTutorialConfig({ invalid: true });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.steps.length, DEFAULT_TUTORIAL_STEPS.length);
});

test('server.mjs and worker/index.ts expose /api/me/tutorial-status route', () => {
  const serverCode = fs.readFileSync('server.mjs', 'utf8');
  const workerCode = fs.readFileSync('src/worker/index.ts', 'utf8');
  assert.match(serverCode, /\/api\/me\/tutorial-status/);
  assert.match(workerCode, /\/api\/me\/tutorial-status/);
});
