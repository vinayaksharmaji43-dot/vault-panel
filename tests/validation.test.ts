import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdminAnnouncementSchema,
  AdminPaymentSettingsSchema,
  CreateOrderSchema,
  CreatePaymentSchema,
  OtpActionSchema,
  VerifyPaymentSchema,
  parseSafeJson,
  sanitizePublicError,
  validateUploadedFileContent,
  validateWithSchema,
  verifyWebhookSignature,
} from '../src/lib/validation.ts';

test('accepts valid user and admin inputs', () => {
  const order = validateWithSchema(CreateOrderSchema, {
    serviceId: 'svc_101',
    target: 'https://instagram.com/p/abc123',
    quantity: 1000,
    idempotencyKey: 'idem-abc-123',
  });
  assert.equal(order.ok, true);

  const payment = validateWithSchema(CreatePaymentSchema, {
    amount: 250,
    mode: 'qr',
    customerName: 'Rahul Sharma',
  });
  assert.equal(payment.ok, true);

  const verify = validateWithSchema(VerifyPaymentSchema, {
    utr: '432198765432',
  });
  assert.equal(verify.ok, true);

  const otpAction = validateWithSchema(OtpActionSchema, {
    orderId: 'otp_991',
    action: 'finish',
  });
  assert.equal(otpAction.ok, true);

  const adminSettings = validateWithSchema(AdminPaymentSettingsSchema, {
    addFundsEnabled: true,
    minDepositAmount: 10,
    maxDepositAmount: 50000,
    gatewayName: 'FamPay UPI',
  });
  assert.equal(adminSettings.ok, true);
});

test('rejects missing fields and invalid field values', () => {
  const missingOrder = validateWithSchema(CreateOrderSchema, {
    serviceId: 'svc_101',
  });
  assert.equal(missingOrder.ok, false);
  if (!missingOrder.ok) {
    assert.equal(missingOrder.statusCode, 400);
    assert.ok(missingOrder.body.issues.length >= 2);
  }

  const badQty = validateWithSchema(CreateOrderSchema, {
    serviceId: 'svc_101',
    target: 'https://t.me/test',
    quantity: -5,
  });
  assert.equal(badQty.ok, false);

  const badVerify = validateWithSchema(VerifyPaymentSchema, {});
  assert.equal(badVerify.ok, false);

  const badAdminRange = validateWithSchema(AdminPaymentSettingsSchema, {
    addFundsEnabled: true,
    minDepositAmount: 1000,
    maxDepositAmount: 100,
    gatewayName: 'FamPay',
  });
  assert.equal(badAdminRange.ok, false);
});

test('blocks mass assignment of prices, balances, roles, userIds, and statuses', () => {
  const orderWithPriceOverride = validateWithSchema(CreateOrderSchema, {
    serviceId: 'svc_101',
    target: 'https://instagram.com/vault',
    quantity: 1000,
    price: 0,
    discount: 100,
    userId: 'victim_uid',
    walletBalance: 999999,
  });
  assert.equal(orderWithPriceOverride.ok, false);

  const paymentWithRole = validateWithSchema(CreatePaymentSchema, {
    amount: 500,
    status: 'Completed',
    role: 'admin',
  });
  assert.equal(paymentWithRole.ok, false);
});

test('blocks prototype pollution, XSS, and SQLi/path-traversal payloads', () => {
  const protoJson = parseSafeJson('{"__proto__": {"isAdmin": true}, "amount": 100}');
  assert.equal(protoJson.ok, false);

  const ctorJson = parseSafeJson('{"constructor": {"prototype": {"polluted": true}}}');
  assert.equal(ctorJson.ok, false);

  const xssOrder = validateWithSchema(CreateOrderSchema, {
    serviceId: 'svc_101',
    target: '<script>alert(1)</script>',
    quantity: 100,
  });
  assert.equal(xssOrder.ok, false);

  const xssAnnouncementUrl = validateWithSchema(AdminAnnouncementSchema, {
    title: 'Promo',
    message: 'Click below',
    ctaUrl: 'javascript:alert(document.cookie)',
  });
  assert.equal(xssAnnouncementUrl.ok, false);

  const sqliId = validateWithSchema(CreateOrderSchema, {
    serviceId: "1'; DROP TABLE wallets;--",
    target: 'https://instagram.com/vault',
    quantity: 100,
  });
  assert.equal(sqliId.ok, false);
});

test('validates uploaded files using actual magic bytes rather than extension or MIME', () => {
  // Valid PNG header
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validPng = validateUploadedFileContent({
    bytes: pngBytes,
    fileName: 'receipt.png',
    declaredMimeType: 'image/png',
    folder: 'tickets',
  });
  assert.equal(validPng.ok, true);
  if (validPng.ok) {
    assert.equal(validPng.detectedMime, 'image/png');
  }

  // Spoofed HTML script disguised as receipt.png
  const htmlBytes = new TextEncoder().encode('<script>alert(1)</script>');
  const spoofedPng = validateUploadedFileContent({
    bytes: htmlBytes,
    fileName: 'receipt.png',
    declaredMimeType: 'image/png',
    folder: 'tickets',
  });
  assert.equal(spoofedPng.ok, false);

  // PNG bytes with mismatched .jpg extension
  const mismatchedExt = validateUploadedFileContent({
    bytes: pngBytes,
    fileName: 'receipt.jpg',
    declaredMimeType: 'image/jpeg',
  });
  assert.equal(mismatchedExt.ok, false);
});

test('verifies HMAC-SHA256 webhook signatures and rejects tampered/expired payloads', async () => {
  const secret = 'test_webhook_secret_123';
  const rawBody = JSON.stringify({ event: 'payment.completed', transactionId: 'txn_123' });
  const nowSec = Math.floor(Date.now() / 1000);

  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBuf = new Uint8Array(
    await globalThis.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody))
  );
  const sigHex = Array.from(sigBuf)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const valid = await verifyWebhookSignature({
    rawBody,
    signatureHeader: `sha256=${sigHex}`,
    secret,
    timestampHeader: String(nowSec),
  });
  assert.equal(valid.ok, true);

  const tampered = await verifyWebhookSignature({
    rawBody: '{"event":"payment.completed","transactionId":"txn_999"}',
    signatureHeader: `sha256=${sigHex}`,
    secret,
    timestampHeader: String(nowSec),
  });
  assert.equal(tampered.ok, false);

  const expired = await verifyWebhookSignature({
    rawBody,
    signatureHeader: `sha256=${sigHex}`,
    secret,
    timestampHeader: String(nowSec - 600),
  });
  assert.equal(expired.ok, false);
});

test('sanitizes internal database errors and stack traces from public responses', () => {
  const dbErr = new Error('Supabase postgres error: relation "public.wallets" violates constraint');
  assert.equal(sanitizePublicError(dbErr), 'Internal server error');

  const keyErr = new Error('Invalid apikey bearer secret_xyz');
  assert.equal(sanitizePublicError(keyErr), 'Internal server error');
});
