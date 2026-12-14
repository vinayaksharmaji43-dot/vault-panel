import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAdminSettingKv,
  getPublicSettingKv,
  saveAdminSettingKv,
} from '../src/lib/adminSettingsServer.ts';
import { checkBinanceHealth, verifyBinanceDeposit } from '../src/lib/binanceGateway.ts';
import { AdminBinanceSettingsSchema, BinanceVerifySchema } from '../src/lib/validation.ts';

test('adminSettingsServer blocks non-allowlisted keys on public and admin endpoints', async () => {
  const pubBlocked = await getPublicSettingKv({}, 'user_directory');
  assert.equal(pubBlocked.statusCode, 403);

  const pubTicketsBlocked = await getPublicSettingKv({}, 'support_tickets');
  assert.equal(pubTicketsBlocked.statusCode, 403);

  const adminBlocked = await getAdminSettingKv({}, 'payment_gateway_ledger');
  assert.equal(adminBlocked.statusCode, 403);

  const saveBlocked = await saveAdminSettingKv({}, 'user_directory', { hacked: true });
  assert.equal(saveBlocked.statusCode, 403);
});

test('adminSettingsServer allows public read of safe keys when Supabase env is omitted', async () => {
  const res = await getPublicSettingKv({}, 'site_platform_config');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'success');
});

test('checkBinanceHealth reports unconfigured when API keys are missing', async () => {
  const health = await checkBinanceHealth({});
  assert.equal(health.configured, false);
  assert.equal(health.reachable, false);
});

test('verifyBinanceDeposit rejects when Binance gateway is disabled', async () => {
  const res = await verifyBinanceDeposit(
    {},
    {
      userId: 'user-1',
      mode: 'pay',
      referenceId: 'BINANCE123456',
    }
  );
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.status, 'error');
});

test('Binance Zod schemas validate valid payloads and reject invalid ones', () => {
  const validVerify = BinanceVerifySchema.safeParse({
    mode: 'pay',
    referenceId: '318940123456',
  });
  assert.equal(validVerify.success, true);

  const shortVerify = BinanceVerifySchema.safeParse({
    mode: 'deposit',
    referenceId: '123',
  });
  assert.equal(shortVerify.success, false);

  const validAdmin = AdminBinanceSettingsSchema.safeParse({
    enabled: true,
    payId: '521849302',
    usdtInrRate: 88.5,
    minUsdtAmount: 1,
  });
  assert.equal(validAdmin.success, true);

  const extraFieldAdmin = AdminBinanceSettingsSchema.safeParse({
    enabled: true,
    binanceApiSecret: 'should-be-rejected',
  });
  assert.equal(extraFieldAdmin.success, false);
});
