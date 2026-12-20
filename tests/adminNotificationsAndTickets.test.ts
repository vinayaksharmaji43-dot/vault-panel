import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAuthorizedUserTicket,
  listAuthorizedUserTickets,
  markTicketReadByAdmin,
  replyToAuthorizedUserTicket,
} from '../src/lib/authzEngine.ts';
import {
  DEFAULT_ADMIN_NOTIFICATION_SETTINGS,
  emitAdminNotification,
  listAdminNotifications,
  markAdminNotificationsRead,
  saveAdminNotificationSettings,
} from '../src/lib/adminNotificationEngine.ts';

function createMockSupabaseFetch() {
  const settings = new Map<string, unknown>();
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
        const parsed = JSON.parse(String(init?.body || '[]')) as Array<{ key: string; value: unknown }>;
        for (const row of parsed) {
          settings.set(row.key, row.value);
        }
        return new Response('', { status: 201 });
      }
    }
    return new Response(JSON.stringify([]), { status: 200 });
  }) as typeof fetch;

  return {
    settings,
    restore: () => {
      globalThis.fetch = origFetch;
    },
  };
}

test('customer creates ticket, replies, admin reads and notifications deduplicate', async () => {
  const mock = createMockSupabaseFetch();
  const env = { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'sb_secret_test' };

  try {
    // 1. Customer creates ticket with image attachment
    const createRes = await createAuthorizedUserTicket(env, 'cust-1', 'cust@example.com', {
      subject: 'Payment verification help',
      message: 'Sent 500 INR via UPI, screenshot attached.',
      attachmentUrl: 'https://example.supabase.co/storage/v1/object/public/vault-assets/tickets/receipt.png',
      attachmentName: 'receipt.png',
    });
    assert.equal(createRes.statusCode, 201);
    const created = createRes.body.data as Record<string, unknown>;
    assert.equal(created.unreadByAdmin, true);
    assert.equal(Array.isArray(created.messages), true);

    // 2. Admin lists tickets and sees the customer ticket
    const adminList = await listAuthorizedUserTickets(env, 'admin-1', true);
    assert.equal(adminList.statusCode, 200);
    const tickets = adminList.body.data as Array<Record<string, unknown>>;
    assert.equal(tickets.length, 1);
    assert.equal(tickets[0].subject, 'Payment verification help');

    // 3. Another customer cannot reply to cust-1's ticket (IDOR blocked)
    const forbiddenReply = await replyToAuthorizedUserTicket(env, 'cust-2', 'other@example.com', {
      ticketId: String(created.id),
      message: 'Hijack attempt',
    });
    assert.equal(forbiddenReply.statusCode, 403);

    // 4. Customer replies to their own ticket
    const replyRes = await replyToAuthorizedUserTicket(env, 'cust-1', 'cust@example.com', {
      ticketId: String(created.id),
      message: 'Adding UTR 123456789012',
    });
    assert.equal(replyRes.statusCode, 200);
    const updatedTicket = replyRes.body.data as Record<string, unknown>;
    assert.equal((updatedTicket.messages as unknown[]).length, 2);
    assert.equal(updatedTicket.unreadByAdmin, true);

    // 5. Admin marks ticket as read
    const markRes = await markTicketReadByAdmin(env, true, String(created.id));
    assert.equal(markRes.statusCode, 200);
    const afterRead = await listAuthorizedUserTickets(env, 'admin-1', true);
    assert.equal((afterRead.body.data as Array<Record<string, unknown>>)[0].unreadByAdmin, false);

    // 6. Emit & deduplicate admin notifications
    await emitAdminNotification(env, {
      eventKey: 'order_created:VP-1001',
      type: 'new_order',
      category: 'orders',
      title: 'New Order Received',
      message: 'Instagram Followers (1,000)',
      targetRoute: '/admin/orders?order=VP-1001',
      entityId: 'VP-1001',
    });
    await emitAdminNotification(env, {
      eventKey: 'order_created:VP-1001',
      type: 'new_order',
      category: 'orders',
      title: 'New Order Received',
      message: 'Instagram Followers (1,000)',
      targetRoute: '/admin/orders?order=VP-1001',
      entityId: 'VP-1001',
    });

    const notifs = await listAdminNotifications(env, 50);
    const orderNotifs = notifs.items.filter((n) => n.eventKey === 'order_created:VP-1001');
    assert.equal(orderNotifs.length, 1);

    // 7. Mark all notifications read persists
    const marked = await markAdminNotificationsRead(env, { markAll: true });
    assert.equal(marked.unreadCount, 0);

    // 8. Save & respect notification preferences
    await saveAdminNotificationSettings(env, {
      ...DEFAULT_ADMIN_NOTIFICATION_SETTINGS,
      newOrders: { inApp: false, push: false },
    });
    await emitAdminNotification(env, {
      eventKey: 'order_created:VP-1002',
      type: 'new_order',
      category: 'orders',
      title: 'New Order Received',
      message: 'Should be suppressed',
      targetRoute: '/admin/orders?order=VP-1002',
      entityId: 'VP-1002',
    });
    const afterDisabled = await listAdminNotifications(env, 50);
    assert.equal(afterDisabled.items.some((n) => n.eventKey === 'order_created:VP-1002'), false);
  } finally {
    mock.restore();
  }
});
