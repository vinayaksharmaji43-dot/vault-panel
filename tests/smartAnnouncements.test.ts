import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dismissAnnouncementForUser,
  getActiveAnnouncementsForVisitor,
  listAnnouncementsForAdmin,
  recordAnnouncementViewForUser,
  saveAnnouncementForAdmin,
  shouldShowPopupAnnouncement,
} from '../src/lib/announcementEngine.ts';

function createMockSupabaseFetch() {
  const settings = new Map<string, unknown>();
  settings.set('user_directory', {
    'user-1': { uid: 'user-1', email: 'u1@example.com' },
    'user-2': { uid: 'user-2', email: 'u2@example.com' },
  });
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || 'GET').toUpperCase();

    if (url.includes('/rest/v1/admin_settings')) {
      if (method === 'GET') {
        const keyMatch = url.match(/key=eq\.([^&]+)/);
        const key = keyMatch ? decodeURIComponent(keyMatch[1]) : '';
        const val = settings.get(key);
        return new Response(JSON.stringify(val !== undefined ? [{ value: val }] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'POST') {
        const parsed = JSON.parse(String(init?.body || '{}')) as { key: string; value: unknown };
        settings.set(parsed.key, parsed.value);
        return new Response('', { status: 201 });
      }
    }
    return new Response(JSON.stringify([]), { status: 200 });
  }) as typeof fetch;

  return {
    restore: () => {
      globalThis.fetch = origFetch;
    },
  };
}

test('Smart Announcement Popup lifecycle: 24h daily rules, new announcements, per-user isolation, and analytics', async () => {
  const mock = createMockSupabaseFetch();
  const env = { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'sb_secret_test' };

  try {
    // 1. Admin publishes daily announcement with imageUrl
    const save1 = await saveAnnouncementForAdmin(
      env,
      {
        title: '24/7 UPI Bonus',
        message: 'Instant deposits live now.',
        imageUrl: 'https://example.com/banner.png',
        badge: 'NEW',
        showInPopup: true,
        showInSlider: true,
        popupFrequency: 'daily',
        priority: 'high',
        targetType: 'all',
        enabled: true,
      },
      'admin@example.com'
    );
    assert.equal(save1.statusCode, 201);
    const ann1 = save1.body.announcement as any;
    assert.equal(ann1.imageUrl, 'https://example.com/banner.png');

    // 2. New user-1 logs in -> eligible
    const v1 = await getActiveAnnouncementsForVisitor(env, 'user-1');
    const list1 = v1.body.announcements as any[];
    const dis1 = v1.body.dismissedMap as Record<string, string>;
    assert.equal(list1.length, 1);
    assert.equal(shouldShowPopupAnnouncement(list1[0], dis1[ann1.id]), true);

    // 3. Record view & dismiss (Got It)
    await recordAnnouncementViewForUser(env, 'user-1', ann1.id);
    await dismissAnnouncementForUser(env, 'user-1', ann1.id);

    // 4. Refresh / return before 24 hours -> NOT shown to user-1
    const v1After = await getActiveAnnouncementsForVisitor(env, 'user-1');
    const dis1After = v1After.body.dismissedMap as Record<string, string>;
    const nowMs = Date.now();
    assert.equal(
      shouldShowPopupAnnouncement(ann1, dis1After[ann1.id], undefined, nowMs + 2 * 60 * 60 * 1000),
      false
    );

    // 5. Return after 24 hours -> eligible again for user-1
    assert.equal(
      shouldShowPopupAnnouncement(ann1, dis1After[ann1.id], undefined, nowMs + 25 * 60 * 60 * 1000),
      true
    );

    // 6. Different user (user-2) still sees ann1 independently
    const v2 = await getActiveAnnouncementsForVisitor(env, 'user-2');
    const dis2 = v2.body.dismissedMap as Record<string, string>;
    assert.equal(shouldShowPopupAnnouncement(ann1, dis2[ann1.id], undefined, nowMs), true);

    // 7. Admin publishes a NEW announcement -> user-1 immediately sees the new one without waiting 24h
    const save2 = await saveAnnouncementForAdmin(
      env,
      {
        title: 'New Server 3 Live',
        message: 'Faster fulfillment enabled.',
        badge: 'IMPORTANT',
        showInPopup: true,
        popupFrequency: 'once',
        priority: 'urgent',
        targetType: 'all',
        enabled: true,
      },
      'admin@example.com'
    );
    const ann2 = save2.body.announcement as any;
    const v1New = await getActiveAnnouncementsForVisitor(env, 'user-1');
    const eligibleForUser1 = (v1New.body.announcements as any[]).filter((a) =>
      shouldShowPopupAnnouncement(a, (v1New.body.dismissedMap as Record<string, string>)[a.id])
    );
    assert.equal(eligibleForUser1.length, 1);
    assert.equal(eligibleForUser1[0].id, ann2.id);

    // 8. Admin analytics reflect real database records
    const adminRes = await listAnnouncementsForAdmin(env);
    const analytics = adminRes.body.analytics as any;
    const perStats = adminRes.body.perAnnouncementStats as Record<string, any>;
    assert.equal(analytics.totalAnnouncements, 2);
    assert.equal(analytics.totalEligibleUsers, 2);
    assert.equal(analytics.totalViews, 1);
    assert.equal(analytics.totalDismissed, 1);
    assert.equal(analytics.unseenUsers, 1);
    assert.equal(perStats[ann1.id].views, 1);
    assert.equal(perStats[ann1.id].dismissals, 1);
    assert.equal(perStats[ann1.id].unseenCount, 1);
  } finally {
    mock.restore();
  }
});
