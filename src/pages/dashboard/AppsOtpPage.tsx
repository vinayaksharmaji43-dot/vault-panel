import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  MessageSquareCode,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Timer,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import {
  userBuyOtpNumber,
  userCheckOtpStatus,
  userFetchApprovedOtpServices,
  userFetchOtpOrders,
  userFetchOtpPrices,
  userPerformOtpAction,
  type OtpCountryOption,
  type OtpCountryPriceOption,
  type UserOtpOrderItem,
  type UserOtpServiceItem,
} from '../../lib/appsOtpApi';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const AppsOtpPage: React.FC = () => {
  const { showToast } = useToast();

  const [services, setServices] = useState<UserOtpServiceItem[]>([]);
  const [countries, setCountries] = useState<OtpCountryOption[]>([]);
  const [orders, setOrders] = useState<UserOtpOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Selected app & country pricing state
  const [selectedService, setSelectedService] = useState<UserOtpServiceItem | null>(null);
  const [countryPrices, setCountryPrices] = useState<OtpCountryPriceOption[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [selectedCountryCode, setSelectedCountryCode] = useState('22');
  const [countrySearch, setCountrySearch] = useState('');
  const [countrySort, setCountrySort] = useState<'recommended' | 'cheapest' | 'stock'>('recommended');
  const [buying, setBuying] = useState(false);
  const checkoutBoxRef = useRef<HTMLDivElement>(null);
  const topActiveSectionRef = useRef<HTMLDivElement>(null);

  // Order action / copy / cancel & live-OTP modal & timer states
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeModalOrderId, setActiveModalOrderId] = useState<string | null>(null);
  const [cancelModalOrderId, setCancelModalOrderId] = useState<string | null>(null);
  const [serverCancelUnlockMap, setServerCancelUnlockMap] = useState<Record<string, number>>({});
  const [serverExpiryMap, setServerExpiryMap] = useState<Record<string, number>>({});

  const ordersRef = useRef<UserOtpOrderItem[]>(orders);
  ordersRef.current = orders;

  const syncOrderTimers = useCallback((list: UserOtpOrderItem[]) => {
    if (!list || list.length === 0) return;
    const now = Date.now();
    setServerCancelUnlockMap((prev) => {
      const next = { ...prev };
      for (const ord of list) {
        if (typeof ord.remainingCancelLockSeconds === 'number') {
          const candidate = now + Math.max(0, ord.remainingCancelLockSeconds) * 1000;
          if (ord.remainingCancelLockSeconds > 0) {
            next[ord.id] = candidate;
          } else if (!(typeof prev[ord.id] === 'number' && prev[ord.id] > now)) {
            next[ord.id] = candidate;
          }
        } else if (ord.status === 'waiting') {
          const createdMs = Date.parse(ord.createdAt);
          const lockSec = ord.cancelLockSeconds > 0 ? ord.cancelLockSeconds : 120;
          if (Number.isFinite(createdMs) && typeof prev[ord.id] !== 'number') {
            next[ord.id] = createdMs + lockSec * 1000;
          }
        }
      }
      return next;
    });
    setServerExpiryMap((prev) => {
      const next = { ...prev };
      for (const ord of list) {
        if (typeof ord.remainingExpirySeconds === 'number') {
          next[ord.id] = now + Math.max(0, ord.remainingExpirySeconds) * 1000;
        }
      }
      return next;
    });
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [svcRes, ordRes] = await Promise.all([
        userFetchApprovedOtpServices(),
        userFetchOtpOrders().catch(() => ({ orders: [] as UserOtpOrderItem[] })),
      ]);
      const loadedOrders = ordRes.orders || [];
      setServices(svcRes.services || []);
      setCountries(svcRes.countries || []);
      setOrders(loadedOrders);
      syncOrderTimers(loadedOrders);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load APPs OTP services.');
    } finally {
      setLoading(false);
    }
  }, [showToast, syncOrderTimers]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const hasWaitingOrders = useMemo(
    () => orders.some((o) => o.status === 'waiting'),
    [orders]
  );

  const hasActiveOrModal = useMemo(
    () =>
      orders.some((o) => o.status === 'waiting' || o.status === 'received') ||
      Boolean(cancelModalOrderId) ||
      Boolean(activeModalOrderId),
    [orders, cancelModalOrderId, activeModalOrderId]
  );

  // Clean 5s auto-poll for waiting OTP activations (uses ordersRef to avoid request loops)
  useEffect(() => {
    if (!hasWaitingOrders) return;

    let cancelled = false;
    let inFlight = false;

    const pollOnce = async () => {
      if (inFlight || cancelled) return;
      const waiting = ordersRef.current.filter((o) => o.status === 'waiting').slice(0, 3);
      if (waiting.length === 0) return;

      inFlight = true;
      try {
        await Promise.all(
          waiting.map(async (ord) => {
            try {
              const res = await userCheckOtpStatus(ord.id);
              if (cancelled) return;
              syncOrderTimers([res.order]);
              setOrders((prev) =>
                prev.map((item) => (item.id === ord.id ? res.order : item))
              );
              if (res.order.smsCode && !ord.smsCode) {
                showToast('success', `OTP received for ${res.order.serviceName}: ${res.order.smsCode}`);
              }
              if (typeof res.remainingBalance === 'number') {
                window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
              }
            } catch {
              // ignore transient poll error and try again on next 5s tick
            }
          })
        );
      } finally {
        inFlight = false;
      }
    };

    const timer = window.setInterval(() => {
      void pollOnce();
    }, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [hasWaitingOrders, showToast, syncOrderTimers]);

  // 1-second live timer ticker for active expiry & cancel-lock countdowns
  useEffect(() => {
    if (!hasActiveOrModal) return;

    setNowMs(Date.now());
    const ticker = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(ticker);
  }, [hasActiveOrModal]);

  const handleSelectService = async (svc: UserOtpServiceItem) => {
    setSelectedService(svc);
    setCountryPrices([]);
    setCountrySearch('');
    setCountrySort('recommended');
    setLoadingPrices(true);
    window.setTimeout(() => {
      checkoutBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    try {
      const res = await userFetchOtpPrices(svc.code);
      setCountryPrices(res.options || []);
      if (res.options && res.options.length > 0) {
        const india = res.options.find((o) => o.countryCode === '22');
        setSelectedCountryCode(india ? india.countryCode : res.options[0].countryCode);
      } else {
        setSelectedCountryCode('22');
      }
    } catch {
      setCountryPrices([]);
    } finally {
      setLoadingPrices(false);
    }
  };

  const normalizedCountryOptions = useMemo<OtpCountryPriceOption[]>(() => {
    const base: OtpCountryPriceOption[] =
      countryPrices.length > 0
        ? countryPrices.map((c) => ({
            ...c,
            countryName:
              c.countryCode === '*' ||
              c.countryCode === '999999' ||
              c.countryName === 'Country *' ||
              c.countryName.toUpperCase() === 'ANY COUNTRY'
                ? 'Any Country (Auto)'
                : c.countryName,
          }))
        : (countries.length > 0
            ? countries
            : [{ code: '22', name: 'India', flag: '🇮🇳' }]
          ).map((c) => ({
            countryCode: c.code,
            countryName:
              c.code === '*' || c.code === '999999' || c.name.toUpperCase() === 'ANY COUNTRY'
                ? 'Any Country (Auto)'
                : c.name,
            flag: c.flag || '🌍',
            sellingPrice: selectedService?.sellingPrice || 0,
            count: selectedService?.available || 0,
          }));

    const q = countrySearch.trim().toLowerCase();
    const filtered = q
      ? base.filter(
          (c) =>
            c.countryName.toLowerCase().includes(q) ||
            c.countryCode.toLowerCase().includes(q)
        )
      : base;

    const sorted = [...filtered];
    if (countrySort === 'cheapest') {
      sorted.sort((a, b) => a.sellingPrice - b.sellingPrice);
    } else if (countrySort === 'stock') {
      sorted.sort((a, b) => b.count - a.count);
    } else {
      sorted.sort((a, b) => {
        if (a.countryCode === '22') return -1;
        if (b.countryCode === '22') return 1;
        return a.sellingPrice - b.sellingPrice;
      });
    }
    return sorted;
  }, [countryPrices, countries, selectedService, countrySearch, countrySort]);

  const selectedCountryOption = useMemo(
    () =>
      normalizedCountryOptions.find((c) => c.countryCode === selectedCountryCode) ||
      countryPrices.find((c) => c.countryCode === selectedCountryCode) ||
      null,
    [normalizedCountryOptions, countryPrices, selectedCountryCode]
  );

  const activePrice = selectedCountryOption
    ? selectedCountryOption.sellingPrice
    : selectedService?.sellingPrice || 0;

  const handleBuyNumber = async () => {
    if (!selectedService) return;
    setBuying(true);
    try {
      const res = await userBuyOtpNumber({
        serviceCode: selectedService.code,
        countryCode: selectedCountryCode || '22',
      });
      syncOrderTimers([res.order]);
      setOrders((prev) => [res.order, ...prev]);
      setActiveModalOrderId(res.order.id);
      window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
      showToast(
        'success',
        `Number ${res.order.phoneNumber} ready! Waiting for OTP SMS...`
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Unable to buy number.');
      window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
    } finally {
      setBuying(false);
    }
  };

  const handleRefreshStatus = async (orderId: string) => {
    setPollingId(orderId);
    try {
      const res = await userCheckOtpStatus(orderId);
      syncOrderTimers([res.order]);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      if (res.order.smsCode) {
        showToast('success', `OTP Code: ${res.order.smsCode}`);
      } else if (res.order.status === 'expired' || res.order.status === 'cancelled') {
        showToast('info', 'Number expired/cancelled and wallet refunded.');
        window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
      } else {
        showToast('info', 'Still waiting for SMS...');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Status check failed.');
    } finally {
      setPollingId(null);
    }
  };

  const handleOrderAction = async (
    orderId: string,
    action: 'cancel' | 'finish' | 'retry'
  ) => {
    setActioningId(orderId);
    try {
      const res = await userPerformOtpAction(orderId, action);
      syncOrderTimers([res.order]);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      if (action === 'cancel') {
        setCancelModalOrderId(null);
        setActiveModalOrderId((prev) => (prev === orderId ? null : prev));
        window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
        showToast('success', 'Number cancelled on SastaSMS & amount refunded to your wallet.');
      } else if (action === 'finish') {
        setActiveModalOrderId((prev) => (prev === orderId ? null : prev));
        showToast('success', 'OTP activation completed.');
      } else {
        showToast('info', 'Waiting for next SMS on the same number...');
      }
    } catch (err: any) {
      const waitSec = Number(err?.waitSeconds || 0);
      if (action === 'cancel' && waitSec > 0) {
        setServerCancelUnlockMap((prev) => ({
          ...prev,
          [orderId]: Date.now() + waitSec * 1000,
        }));
      }
      showToast('error', err?.message || 'Action failed.');
    } finally {
      setActioningId(null);
    }
  };

  const getCancelLockRemainingSec = (ord: UserOtpOrderItem): number => {
    if (ord.status !== 'waiting' || ord.smsCode) return 0;
    if (typeof serverCancelUnlockMap[ord.id] === 'number') {
      return Math.max(0, Math.ceil((serverCancelUnlockMap[ord.id] - nowMs) / 1000));
    }
    const createdMs = Date.parse(ord.createdAt);
    const lockSec = ord.cancelLockSeconds > 0 ? ord.cancelLockSeconds : 120;
    const baseUnlockMs = Number.isFinite(createdMs)
      ? createdMs + lockSec * 1000
      : 0;
    return Math.max(0, Math.ceil((baseUnlockMs - nowMs) / 1000));
  };

  const getExpiryRemainingSec = (ord: UserOtpOrderItem): number => {
    if (typeof serverExpiryMap[ord.id] === 'number') {
      return Math.max(0, Math.floor((serverExpiryMap[ord.id] - nowMs) / 1000));
    }
    const expMs = Date.parse(ord.expiresAt);
    if (!Number.isFinite(expMs)) return 0;
    return Math.max(0, Math.floor((expMs - nowMs) / 1000));
  };

  const activeModalOrder = useMemo(
    () => orders.find((o) => o.id === activeModalOrderId) || null,
    [orders, activeModalOrderId]
  );

  const cancelModalOrder = useMemo(
    () => orders.find((o) => o.id === cancelModalOrderId) || null,
    [orders, cancelModalOrderId]
  );

  const handleCopy = async (text: string, key: string, label = 'Copied') => {
    const clean = String(text || '').trim();
    if (!clean) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, clean.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedKey(key);
      showToast('success', `${label} copied!`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } else {
      showToast('error', 'Unable to copy automatically — please select and copy manually.');
    }
  };

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) => s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
  }, [services, search]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status === 'waiting' || o.status === 'received'),
    [orders]
  );

  const pastOrders = useMemo(
    () => orders.filter((o) => !['waiting', 'received'].includes(o.status)),
    [orders]
  );

  return (
    <div ref={topActiveSectionRef} className="space-y-6">
      {/* Top Pinned Live Active OTP Cards (always visible right at the top when minimized) */}
      {activeOrders.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <MessageSquareCode className="w-4 h-4" />
              <span>Live Active OTP ({activeOrders.length})</span>
            </h3>
            <span className="text-[11px] text-slate-400">Auto-checking SMS every 5s</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeOrders.map((ord) => {
              const expiryRemSec = getExpiryRemainingSec(ord);
              const lockRemSec = getCancelLockRemainingSec(ord);
              const totalLock = Math.max(1, ord.cancelLockSeconds || 120);
              const lockProgressPct =
                lockRemSec > 0
                  ? Math.min(100, Math.max(4, ((totalLock - lockRemSec) / totalLock) * 100))
                  : 100;
              return (
              <div
                key={ord.id}
                className="p-5 rounded-2xl bg-gradient-to-br from-[#071631] via-slate-900/95 to-[#061224] border border-cyan-400/40 shadow-[0_14px_40px_-15px_rgba(6,182,212,0.35)] space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-cyan-300">
                      {ord.countryFlag} {ord.serviceName} • {ord.countryName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <Phone className="w-4 h-4 text-blue-400 shrink-0" />
                      <span className="text-lg sm:text-xl font-mono font-extrabold text-white tracking-wide select-all">
                        +{ord.phoneNumber.replace(/^\+/, '')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            ord.phoneNumber.replace(/^\+/, ''),
                            `ph-${ord.id}`,
                            'Phone number'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer"
                        title="Copy full phone number"
                      >
                        {copiedKey === `ph-${ord.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-300">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      {ord.countryCode === '22' &&
                        ord.phoneNumber.replace(/\D/g, '').startsWith('91') &&
                        ord.phoneNumber.replace(/\D/g, '').length === 12 && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(
                                ord.phoneNumber.replace(/\D/g, '').slice(2),
                                `ph10-${ord.id}`,
                                '10-digit number'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-semibold text-cyan-300 cursor-pointer"
                            title="Copy 10-digit mobile number without +91"
                          >
                            {copiedKey === `ph10-${ord.id}` ? 'Copied!' : '10-digit'}
                          </button>
                        )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        ord.status === 'received'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {ord.status === 'received' ? 'OTP Received' : 'Waiting SMS...'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/80 border border-slate-800 font-mono text-[11px] font-bold text-cyan-300">
                      <Timer className="w-3 h-3 text-cyan-400" />
                      <span>{formatCountdown(expiryRemSec)}</span>
                    </span>
                  </div>
                </div>

                {/* OTP Code Display */}
                <div className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      OTP Verification Code
                    </div>
                    {ord.smsCode ? (
                      <div className="mt-0.5">
                        <div className="text-2xl font-mono font-extrabold text-emerald-400 tracking-widest select-all">
                          {ord.smsCode}
                        </div>
                        {ord.smsText && (
                          <div className="text-[11px] text-slate-300 mt-1 break-words">
                            {ord.smsText}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-300 mt-1">
                        <SquareMorphLoader className="w-3.5 h-3.5 text-cyan-400" />
                        <span>
                          Auto-checking every 5s • Time left:{' '}
                          <strong className="font-mono text-cyan-300">
                            {formatCountdown(expiryRemSec)}
                          </strong>
                        </span>
                      </div>
                    )}
                  </div>

                  {ord.smsCode && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(ord.smsCode!, `otp-${ord.id}`, 'OTP code')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 cursor-pointer shrink-0"
                    >
                      {copiedKey === `otp-${ord.id}` ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy OTP</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* SastaSMS-style Cancel Lock Progress Timer (shown while locked) */}
                {ord.status === 'waiting' && lockRemSec > 0 && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-amber-200 font-medium">
                        <Timer className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Cancel unlocks after timer</span>
                      </div>
                      <span className="font-mono font-extrabold text-amber-300 text-sm tracking-wider">
                        {formatCountdown(lockRemSec)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-1000"
                        style={{ width: `${lockProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Paid: <strong className="text-white">{formatCurrency(ord.sellingPrice, 'INR')}</strong>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveModalOrderId(ord.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/35 text-blue-200 font-semibold cursor-pointer"
                    >
                      <MessageSquareCode className="w-3.5 h-3.5" />
                      <span>Open Popup</span>
                    </button>

                    <button
                      type="button"
                      disabled={pollingId === ord.id}
                      onClick={() => void handleRefreshStatus(ord.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${pollingId === ord.id ? 'animate-spin' : ''}`}
                      />
                      <span>Check SMS</span>
                    </button>

                    {ord.status === 'waiting' && (
                      <button
                        type="button"
                        disabled={actioningId === ord.id || lockRemSec > 0}
                        onClick={() => setCancelModalOrderId(ord.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold transition-all ${
                          lockRemSec > 0
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300/80 cursor-not-allowed'
                            : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-300 cursor-pointer'
                        }`}
                      >
                        {lockRemSec > 0 ? (
                          <>
                            <Timer className="w-3.5 h-3.5" />
                            <span>Cancel in {formatCountdown(lockRemSec)}</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel &amp; Refund</span>
                          </>
                        )}
                      </button>
                    )}

                    {ord.status === 'received' && (
                      <>
                        <button
                          type="button"
                          disabled={actioningId === ord.id}
                          onClick={() => void handleOrderAction(ord.id, 'retry')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Next SMS</span>
                        </button>
                        <button
                          type="button"
                          disabled={actioningId === ord.id}
                          onClick={() => void handleOrderAction(ord.id, 'finish')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Finish</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-lg shadow-blue-600/25">
              <Smartphone className="w-5 h-5 text-white" />
            </span>
            <span>APPs OTP</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Instant virtual numbers for app OTP verification — automatic wallet refund if cancelled or expired without SMS.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/dashboard/wallet?addFunds=true"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-blue-500/30 text-xs font-bold text-cyan-300 transition-colors"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Add Funds</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadInitial()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Selected App Checkout Panel */}
      {selectedService && (
        <div
          ref={checkoutBoxRef}
          className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-slate-900/95 via-[#08122b] to-slate-900/95 border border-blue-500/40 shadow-[0_20px_60px_-20px_rgba(37,99,235,0.4)] space-y-4"
        >
          {/* Box Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600/30 to-cyan-500/20 border border-blue-400/35 flex items-center justify-center text-cyan-300 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-2">
                  <span>Selected App</span>
                  {selectedService.multiSms && (
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-[9px] text-cyan-200">
                      Multi-SMS
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-extrabold text-white">{selectedService.name}</h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedService(null)}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer transition-colors"
            >
              Change App
            </button>
          </div>

          {/* Search & Sort Controls for Countries */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
                placeholder="Search country (e.g., India, USA, UK, Indonesia)..."
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-950/90 border border-slate-800 focus:border-blue-500/60 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(
                [
                  { id: 'recommended', label: 'India First' },
                  { id: 'cheapest', label: 'Lowest Price' },
                  { id: 'stock', label: 'Most Stock' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCountrySort(opt.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                    countrySort === opt.id
                      ? 'bg-blue-600/25 border border-blue-400/50 text-blue-200'
                      : 'bg-slate-950/80 border border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Rich Country & Live Price Cards Box */}
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 mb-2 px-1">
              <span>Select Country &amp; Live Price</span>
              <span>{normalizedCountryOptions.length} countries available</span>
            </div>

            {loadingPrices ? (
              <div className="p-8 rounded-2xl bg-slate-950/75 border border-slate-800 text-xs text-slate-300 flex items-center justify-center gap-2.5">
                <SquareMorphLoader className="w-4 h-4 text-cyan-400" />
                <span>Loading live country prices &amp; stock for {selectedService.name}...</span>
              </div>
            ) : normalizedCountryOptions.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-950/75 border border-slate-800 text-center text-xs text-slate-400">
                No countries matched &ldquo;{countrySearch}&rdquo;.
              </div>
            ) : (
              <div className="p-2.5 rounded-2xl bg-slate-950/75 border border-slate-800/90 max-h-[300px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {normalizedCountryOptions.map((c) => {
                  const isActive = selectedCountryCode === c.countryCode;
                  return (
                    <button
                      key={c.countryCode}
                      type="button"
                      onClick={() => setSelectedCountryCode(c.countryCode)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                        isActive
                          ? 'bg-gradient-to-br from-blue-600/25 to-cyan-500/15 border-blue-400 shadow-md shadow-blue-600/20'
                          : 'bg-slate-900/75 hover:bg-slate-800/80 border-slate-800 hover:border-blue-500/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-lg leading-none shrink-0">
                          {c.flag}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {c.countryName}
                          </div>
                          <div className="text-[10px] font-medium text-emerald-400/90 mt-0.5">
                            {c.count > 0
                              ? `${c.count.toLocaleString()} available`
                              : 'Live stock'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <div className="text-xs sm:text-sm font-extrabold text-cyan-300">
                            {formatCurrency(c.sellingPrice, 'INR')}
                          </div>
                        </div>
                        {isActive && (
                          <CheckCircle2 className="w-4 h-4 text-blue-300 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Checkout Summary & Buy Button */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-800/80">
            <div className="text-xs text-slate-300 flex flex-wrap items-center gap-2">
              <span className="text-slate-400">Selected:</span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 font-bold text-white inline-flex items-center gap-1.5">
                <span>{selectedCountryOption?.flag || '🌍'}</span>
                <span>{selectedCountryOption?.countryName || `Country ${selectedCountryCode}`}</span>
              </span>
              <span className="text-cyan-300 font-extrabold text-sm">
                {formatCurrency(activePrice, 'INR')}
              </span>
              {selectedCountryOption?.count ? (
                <span className="text-[11px] text-emerald-400">
                  ({selectedCountryOption.count.toLocaleString()} ready)
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={buying || loadingPrices || normalizedCountryOptions.length === 0}
              onClick={() => void handleBuyNumber()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer disabled:opacity-60"
            >
              {buying ? (
                <SquareMorphLoader className="w-4 h-4" />
              ) : (
                <ShoppingBag className="w-4 h-4" />
              )}
              <span>
                {buying
                  ? 'Getting Number...'
                  : `Buy Number (${formatCurrency(activePrice, 'INR')})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Approved Apps Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            Available Apps ({filteredServices.length})
          </h3>

          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search apps (e.g., Telegram, WhatsApp)..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500/50"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-12 rounded-2xl bg-slate-900/50 border border-slate-800 text-center text-xs text-slate-400">
            <SquareMorphLoader className="w-6 h-6 mx-auto mb-2 text-cyan-400" />
            Loading approved OTP apps...
          </div>
        ) : filteredServices.length === 0 ? (
          <div className="p-12 rounded-2xl bg-slate-900/50 border border-slate-800 text-center space-y-2">
            <Smartphone className="w-10 h-10 text-slate-600 mx-auto" />
            <h4 className="text-sm font-bold text-white">No OTP Apps Available</h4>
            <p className="text-xs text-slate-400">
              {services.length === 0
                ? 'Admin has not approved any APPs OTP services yet. Please check back shortly.'
                : 'No apps matched your search query.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredServices.map((svc) => {
              const isSelected = selectedService?.code === svc.code;
              return (
                <button
                  key={svc.code}
                  type="button"
                  onClick={() => void handleSelectService(svc)}
                  className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-blue-600/20 border-blue-400 shadow-md shadow-blue-600/20'
                      : 'bg-slate-900/70 hover:bg-slate-800/80 border-slate-800 hover:border-blue-500/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">{svc.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{svc.available.toLocaleString()} numbers</span>
                      {svc.multiSms && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px]">
                          Multi-SMS
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-extrabold text-cyan-300">
                      {formatCurrency(svc.sellingPrice, 'INR')}
                    </div>
                    <div className="text-[10px] text-slate-400">per OTP</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Past OTP Orders */}
      {pastOrders.length > 0 && (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/40 text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>Past OTP Activations</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="px-5 py-3">App</th>
                  <th className="px-5 py-3">Number</th>
                  <th className="px-5 py-3">OTP Code</th>
                  <th className="px-5 py-3">Price</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {pastOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-semibold text-white">
                      {o.countryFlag} {o.serviceName}
                    </td>
                    <td className="px-5 py-3 font-mono text-slate-300">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{o.phoneNumber}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(o.phoneNumber.replace(/^\+/, ''), `past-ph-${o.id}`, 'Phone number')
                          }
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                          title="Copy number"
                        >
                          {copiedKey === `past-ph-${o.id}` ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3 font-mono font-bold text-emerald-400">
                      {o.smsCode ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span>{o.smsCode}</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(o.smsCode!, `past-otp-${o.id}`, 'OTP code')
                            }
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 cursor-pointer"
                            title="Copy OTP"
                          >
                            {copiedKey === `past-otp-${o.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-5 py-3 text-slate-200">
                      {formatCurrency(o.sellingPrice, 'INR')}
                    </td>
                    <td className="px-5 py-3 capitalize">
                      <span
                        className={
                          o.status === 'completed'
                            ? 'text-emerald-400 font-semibold'
                            : 'text-rose-400 font-semibold'
                        }
                      >
                        {o.status}
                        {o.refunded ? ' (Refunded)' : ''}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-400">{formatDate(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Instant Live Virtual Number & OTP Popup Modal (opened on Buy Number) */}
      {activeModalOrder && !cancelModalOrder && (() => {
        const ord = activeModalOrder;
        const expiryRemSec = getExpiryRemainingSec(ord);
        const lockRemSec = getCancelLockRemainingSec(ord);
        const totalLock = Math.max(1, ord.cancelLockSeconds || 120);
        const lockProgressPct =
          lockRemSec > 0
            ? Math.min(100, Math.max(4, ((totalLock - lockRemSec) / totalLock) * 100))
            : 100;
        const cleanDigits = ord.phoneNumber.replace(/\D/g, '');
        const isIndian12 = ord.countryCode === '22' && cleanDigits.startsWith('91') && cleanDigits.length === 12;

        const minimizePopupToTop = () => {
          setActiveModalOrderId(null);
          window.setTimeout(() => {
            topActiveSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 60);
        };

        return (
          <div
            className="fixed inset-0 z-[94] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in"
            onClick={minimizePopupToTop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="vp-otp-live-title"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg rounded-3xl overflow-hidden bg-gradient-to-br from-[#060f26] via-[#091c3e] to-[#040b1a] border border-cyan-400/40 shadow-[0_28px_80px_-15px_rgba(6,182,212,0.5)] animate-modal-in"
            >
              {/* Ambient Glows */}
              <div className="pointer-events-none absolute -top-24 -right-24 w-60 h-60 rounded-full bg-cyan-500/20 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 -left-24 w-60 h-60 rounded-full bg-blue-600/20 blur-3xl" />

              <div className="h-1.5 w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400" />

              <button
                type="button"
                onClick={minimizePopupToTop}
                aria-label="Minimize OTP popup"
                className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="relative p-6 space-y-5">
                {/* Header */}
                <div className="flex items-start justify-between gap-3 pr-9">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>
                        {ord.countryFlag} {ord.serviceName} • {ord.countryName}
                      </span>
                    </div>
                    <h3 id="vp-otp-live-title" className="text-xl font-extrabold text-white mt-1.5 tracking-tight">
                      {ord.smsCode ? 'OTP Verification Received!' : 'Virtual Number Ready'}
                    </h3>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        ord.status === 'received'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      }`}
                    >
                      {ord.status === 'received' ? 'OTP Received' : 'Waiting SMS...'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-950/90 border border-slate-700/80 font-mono text-[11px] font-bold text-cyan-300">
                      <Timer className="w-3 h-3 text-cyan-400" />
                      <span>{formatCountdown(expiryRemSec)}</span>
                    </span>
                  </div>
                </div>

                {/* Big Phone Number Box + Copy Buttons */}
                <div className="p-4 rounded-2xl bg-slate-900/90 border border-blue-400/35 shadow-inner space-y-3">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Virtual Phone Number</span>
                    <span className="text-cyan-300">Paid {formatCurrency(ord.sellingPrice, 'INR')}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0">
                        <Phone className="w-4 h-4 text-cyan-300" />
                      </div>
                      <span className="text-2xl font-mono font-extrabold text-white tracking-wide select-all">
                        +{ord.phoneNumber.replace(/^\+/, '')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            ord.phoneNumber.replace(/^\+/, ''),
                            `modal-ph-${ord.id}`,
                            'Phone number'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600/80 to-indigo-600/80 hover:brightness-110 border border-blue-400/40 text-xs font-bold text-white cursor-pointer shadow-md shadow-blue-600/20"
                      >
                        {copiedKey === `modal-ph-${ord.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-cyan-200" />
                            <span>Copy Number</span>
                          </>
                        )}
                      </button>

                      {isIndian12 && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              cleanDigits.slice(2),
                              `modal-ph10-${ord.id}`,
                              '10-digit number'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-cyan-300 cursor-pointer"
                        >
                          {copiedKey === `modal-ph10-${ord.id}` ? 'Copied!' : '10-Digit'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live OTP Code Box + Copy OTP */}
                <div
                  className={`p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                    ord.smsCode
                      ? 'bg-emerald-950/35 border-emerald-400/45 shadow-lg shadow-emerald-500/15'
                      : 'bg-slate-950/90 border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      OTP Verification Code
                    </div>
                    {ord.smsCode ? (
                      <div className="mt-1">
                        <div className="text-3xl font-mono font-extrabold text-emerald-300 tracking-widest select-all">
                          {ord.smsCode}
                        </div>
                        {ord.smsText && (
                          <div className="text-xs text-slate-200 mt-1.5 break-words">
                            {ord.smsText}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 text-xs text-slate-300 mt-1.5">
                        <SquareMorphLoader className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span>Listening for incoming SMS (auto-check every 5s)...</span>
                      </div>
                    )}
                  </div>

                  {ord.smsCode && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(ord.smsCode!, `modal-otp-${ord.id}`, 'OTP code')
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-lg shadow-emerald-600/30 cursor-pointer shrink-0"
                    >
                      {copiedKey === `modal-otp-${ord.id}` ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copy OTP</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* SastaSMS-style Cancel Lock Timer Banner with Animated Progress Bar */}
                {ord.status === 'waiting' && lockRemSec > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-amber-200 flex items-center gap-2 font-semibold">
                        <Timer className="w-4 h-4 text-amber-400" />
                        <span>Cancel &amp; Refund unlocks in</span>
                      </span>
                      <span className="font-mono font-extrabold text-amber-300 text-sm tracking-wider">
                        {formatCountdown(lockRemSec)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-1000"
                        style={{ width: `${lockProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Modal Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
                  <button
                    type="button"
                    onClick={minimizePopupToTop}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                  >
                    Minimize to Top
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={pollingId === ord.id}
                      onClick={() => void handleRefreshStatus(ord.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${pollingId === ord.id ? 'animate-spin' : ''}`}
                      />
                      <span>Check SMS</span>
                    </button>

                    {ord.status === 'waiting' && (
                      <button
                        type="button"
                        disabled={actioningId === ord.id || lockRemSec > 0}
                        onClick={() => setCancelModalOrderId(ord.id)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border font-bold transition-all ${
                          lockRemSec > 0
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300/80 cursor-not-allowed'
                            : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/40 text-rose-300 cursor-pointer'
                        }`}
                      >
                        {lockRemSec > 0 ? (
                          <>
                            <Timer className="w-3.5 h-3.5" />
                            <span>Cancel in {formatCountdown(lockRemSec)}</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel &amp; Refund</span>
                          </>
                        )}
                      </button>
                    )}

                    {ord.status === 'received' && (
                      <>
                        <button
                          type="button"
                          disabled={actioningId === ord.id}
                          onClick={() => void handleOrderAction(ord.id, 'retry')}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/35 text-blue-200 font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Next SMS</span>
                        </button>
                        <button
                          type="button"
                          disabled={actioningId === ord.id}
                          onClick={() => void handleOrderAction(ord.id, 'finish')}
                          className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Finish</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SastaSMS-style Cancel & Refund Popup Modal */}
      {cancelModalOrder && (() => {
        const modalLockSec = getCancelLockRemainingSec(cancelModalOrder);
        const isCancelling = actioningId === cancelModalOrder.id;
        return (
          <div
            className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in"
            onClick={() => !isCancelling && setCancelModalOrderId(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="vp-otp-cancel-title"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl overflow-hidden bg-gradient-to-br from-slate-950 via-[#0e152b] to-slate-950 border border-rose-500/35 shadow-[0_24px_70px_-15px_rgba(244,63,94,0.35)] animate-modal-in"
            >
              <div
                className={`h-1.5 w-full ${
                  modalLockSec > 0
                    ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-amber-400'
                    : 'bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500'
                }`}
              />

              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setCancelModalOrderId(null)}
                aria-label="Close cancel modal"
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="p-6 space-y-5">
                <div className="flex items-center gap-3 pr-8">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                      modalLockSec > 0
                        ? 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                        : 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                    }`}
                  >
                    {modalLockSec > 0 ? (
                      <Timer className="w-5 h-5" />
                    ) : (
                      <AlertTriangle className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {cancelModalOrder.countryFlag} {cancelModalOrder.serviceName} • {cancelModalOrder.countryName}
                    </div>
                    <h3 id="vp-otp-cancel-title" className="text-lg font-extrabold text-white">
                      {modalLockSec > 0 ? 'Cancel Lock Active' : 'Cancel Number & Refund'}
                    </h3>
                  </div>
                </div>

                {/* Number & Refund Summary Box */}
                <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Virtual Number</span>
                    <span className="font-mono font-bold text-white">
                      +{cancelModalOrder.phoneNumber.replace(/^\+/, '')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Refund Amount</span>
                    <span className="font-bold text-emerald-400 text-sm">
                      +{formatCurrency(cancelModalOrder.sellingPrice, 'INR')}
                    </span>
                  </div>
                </div>

                {modalLockSec > 0 ? (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-center space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      Unlocking Cancel In
                    </div>
                    <div className="text-3xl font-mono font-extrabold text-amber-300 tracking-wider">
                      {formatCountdown(modalLockSec)}
                    </div>
                    <p className="text-xs text-amber-100/80 leading-relaxed">
                      Provider requires waiting before cancelling a fresh number. Once this timer reaches{' '}
                      <span className="font-mono font-bold">00:00</span>, you can cancel immediately and receive{' '}
                      <strong className="text-white">
                        {formatCurrency(cancelModalOrder.sellingPrice, 'INR')}
                      </strong>{' '}
                      back in your wallet.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Are you sure you want to cancel this number? It will be cancelled on SastaSMS immediately and{' '}
                    <strong className="text-emerald-400">
                      {formatCurrency(cancelModalOrder.sellingPrice, 'INR')}
                    </strong>{' '}
                    will be refunded to your Vault Panel wallet.
                  </p>
                )}

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={() => setCancelModalOrderId(null)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer"
                  >
                    Keep Number
                  </button>
                  <button
                    type="button"
                    disabled={isCancelling || modalLockSec > 0}
                    onClick={() => void handleOrderAction(cancelModalOrder.id, 'cancel')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-600 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-xs sm:text-sm font-bold text-white shadow-lg shadow-rose-600/25 cursor-pointer"
                  >
                    {isCancelling ? (
                      <SquareMorphLoader className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    <span>
                      {isCancelling
                        ? 'Cancelling...'
                        : modalLockSec > 0
                        ? `Wait ${formatCountdown(modalLockSec)}`
                        : `Yes, Cancel & Refund (${formatCurrency(cancelModalOrder.sellingPrice, 'INR')})`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
