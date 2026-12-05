/**
 * Client-Side APPs OTP (SastaSMS) API Helpers
 * Zero API keys live on the client — all requests pass through authenticated Worker/Node endpoints.
 */

import { auth } from './firebase';
import { getApiBase } from './walletApi';

export interface AdminOtpServiceItem {
  code: string;
  name: string;
  providerCost: number;
  sellingPrice: number;
  available: number;
  multiSms: boolean;
  expiresIn: number;
  approved: boolean;
  updatedAt: string;
}

export interface UserOtpServiceItem {
  code: string;
  name: string;
  sellingPrice: number;
  available: number;
  multiSms: boolean;
  expiresIn: number;
}

export interface OtpCountryOption {
  code: string;
  name: string;
  flag: string;
}

export interface OtpCountryPriceOption {
  countryCode: string;
  countryName: string;
  flag: string;
  sellingPrice: number;
  count: number;
}

export interface UserOtpOrderItem {
  id: string;
  activationId: string;
  serviceCode: string;
  serviceName: string;
  countryCode: string;
  countryName: string;
  countryFlag: string;
  phoneNumber: string;
  sellingPrice: number;
  status: 'waiting' | 'received' | 'completed' | 'cancelled' | 'expired';
  smsCode: string | null;
  smsText: string | null;
  cancelLockSeconds: number;
  remainingCancelLockSeconds?: number;
  remainingExpirySeconds?: number;
  expiresAt: string;
  refunded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOtpOrderItem extends UserOtpOrderItem {
  userId: string;
  userEmail: string;
  providerCost: number;
  profit: number;
  markupPercent: number;
}

async function callOtpApi<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in again to access APPs OTP.');
  }
  const token = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('APPs OTP backend is temporarily unavailable.');
  }

  const data = (await res.json()) as T & { error?: string; waitSeconds?: number };
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      waitSeconds?: number;
    };
    if (typeof data?.waitSeconds === 'number') {
      err.waitSeconds = data.waitSeconds;
    }
    throw err;
  }
  return data;
}

/* ───── Admin Endpoints ───── */

export async function adminFetchOtpServices(): Promise<{
  services: AdminOtpServiceItem[];
  countries: OtpCountryOption[];
  lastSyncedAt: string | null;
  providerBalance?: number;
  totalServices: number;
  approvedCount: number;
  markupPercent: number;
}> {
  return callOtpApi('/api/admin/otp/services');
}

export async function adminSyncOtpServices(): Promise<{
  services: AdminOtpServiceItem[];
  countries: OtpCountryOption[];
  lastSyncedAt: string | null;
  providerBalance?: number;
  totalServices: number;
  approvedCount: number;
  markupPercent: number;
}> {
  return callOtpApi('/api/admin/otp/sync', { method: 'POST', body: {} });
}

export async function adminSetOtpApproval(params: {
  code?: string;
  codes?: string[];
  approved: boolean;
}): Promise<{
  updatedCount: number;
  approvedCount: number;
  services: AdminOtpServiceItem[];
}> {
  return callOtpApi('/api/admin/otp/approve', { method: 'POST', body: params });
}

export async function adminFetchOtpOrders(): Promise<{ orders: AdminOtpOrderItem[] }> {
  return callOtpApi('/api/admin/otp/orders');
}

/* ───── User Endpoints ───── */

export async function userFetchApprovedOtpServices(): Promise<{
  services: UserOtpServiceItem[];
  countries: OtpCountryOption[];
  markupPercent: number;
}> {
  return callOtpApi('/api/otp/services');
}

export async function userFetchOtpPrices(serviceCode: string): Promise<{
  serviceCode: string;
  serviceName: string;
  options: OtpCountryPriceOption[];
}> {
  return callOtpApi(`/api/otp/prices?service=${encodeURIComponent(serviceCode)}`);
}

export async function userFetchOtpOrders(): Promise<{ orders: UserOtpOrderItem[] }> {
  return callOtpApi('/api/otp/orders');
}

export async function userBuyOtpNumber(params: {
  serviceCode: string;
  countryCode: string;
}): Promise<{
  order: UserOtpOrderItem;
  remainingBalance: number;
}> {
  return callOtpApi('/api/otp/buy', { method: 'POST', body: params });
}

export async function userCheckOtpStatus(orderId: string): Promise<{
  order: UserOtpOrderItem;
  remainingBalance?: number;
}> {
  return callOtpApi('/api/otp/status', { method: 'POST', body: { orderId } });
}

export async function userPerformOtpAction(
  orderId: string,
  action: 'cancel' | 'finish' | 'retry'
): Promise<{
  order: UserOtpOrderItem;
  remainingBalance?: number;
}> {
  return callOtpApi('/api/otp/action', { method: 'POST', body: { orderId, action } });
}
