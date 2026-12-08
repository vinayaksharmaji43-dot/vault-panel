/**
 * Server-Side NotPanel Full Catalog Sync Script
 * Usage: npm run sync:notpanel
 */

import fs from 'node:fs';
import path from 'node:path';
import { syncAllProviderCatalogs } from '../src/lib/notpanelSync.ts';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));
loadEnvFile(path.resolve(process.cwd(), '.dev.vars'));

const providerApiUrl = process.env.PROVIDER_API_URL || 'https://notpanel.com/api/v3';
const providerApiKey = process.env.PROVIDER_API_KEY || '';
const provider2ApiUrl = process.env.PROVIDER2_API_URL || 'https://primesmm.org/api/v2';
const provider2ApiKey = process.env.PROVIDER2_API_KEY || '';
const provider3ApiUrl = process.env.PROVIDER3_API_URL || 'https://smmvault.in/api/v2';
const provider3ApiKey = process.env.PROVIDER3_API_KEY || '';
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

if (!providerApiKey && !provider2ApiKey && !provider3ApiKey) {
  console.error('ERROR: PROVIDER_API_KEY, PROVIDER2_API_KEY, or PROVIDER3_API_KEY is missing in environment or .env');
  process.exit(1);
}
if (!supabaseUrl || !supabaseKey) {
  console.error('ERROR: Supabase URL/Key missing in environment or .env');
  process.exit(1);
}

console.log('[Sync] Starting full multi-provider catalog sync...');
const start = Date.now();
const result = await syncAllProviderCatalogs({
  providerApiUrl,
  providerApiKey,
  provider2ApiUrl,
  provider2ApiKey,
  provider3ApiUrl,
  provider3ApiKey,
  supabaseUrl,
  supabaseKey,
});

const elapsed = ((Date.now() - start) / 1000).toFixed(2);
console.log(`[Sync] Completed in ${elapsed}s`);
console.log(
  JSON.stringify(
    {
      success: result.success,
      syncStatus: result.syncStatus,
      totalFromProvider: result.totalFromProvider,
      totalSavedInDb: result.totalSavedInDb,
      totalDisplayedOnWebsite: result.totalDisplayedOnWebsite,
      totalPlatformsDetected: result.totalPlatformsDetected,
      totalSubCategoriesDetected: result.totalSubCategoriesDetected,
      missingServicesCount: result.missingServicesCount,
      missingCategories: result.missingCategories,
      apiErrors: result.apiErrors,
      exchangeRateUsed: result.exchangeRateUsed,
      lastSyncedAt: result.lastSyncedAt,
    },
    null,
    2
  )
);
