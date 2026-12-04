import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  MessageSquareCode,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Smartphone,
  Wallet,
  XCircle,
} from 'lucide-react';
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
  const [buying, setBuying] = useState(false);

  // Order action / copy states
  const [pollingId, setPollingId] = useState<string | null>(null);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [svcRes, ordRes] = await Promise.all([
        userFetchApprovedOtpServices(),
        userFetchOtpOrders().catch(() => ({ orders: [] as UserOtpOrderItem[] })),
      ]);
      setServices(svcRes.services || []);
      setCountries(svcRes.countries || []);
      setOrders(ordRes.orders || []);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load APPs OTP services.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Auto-poll every 5 seconds for any waiting OTP activations
  useEffect(() => {
    const waitingOrders = orders.filter((o) => o.status === 'waiting');
    if (waitingOrders.length === 0) return;

    const timer = window.setInterval(() => {
      for (const ord of waitingOrders.slice(0, 3)) {
        userCheckOtpStatus(ord.id)
          .then((res) => {
            setOrders((prev) =>
              prev.map((item) => (item.id === ord.id ? res.order : item))
            );
            if (res.order.smsCode && !ord.smsCode) {
              showToast('success', `OTP received for ${res.order.serviceName}: ${res.order.smsCode}`);
            }
            if (typeof res.remainingBalance === 'number') {
              window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
            }
          })
          .catch(() => undefined);
      }
    }, 5000);

    return () => window.clearInterval(timer);
  }, [orders, showToast]);

  const handleSelectService = async (svc: UserOtpServiceItem) => {
    setSelectedService(svc);
    setCountryPrices([]);
    setLoadingPrices(true);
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

  const selectedCountryOption = useMemo(
    () => countryPrices.find((c) => c.countryCode === selectedCountryCode) || null,
    [countryPrices, selectedCountryCode]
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
      setOrders((prev) => [res.order, ...prev]);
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
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      if (action === 'cancel') {
        window.dispatchEvent(new CustomEvent('vault:wallet-updated'));
        showToast('success', 'Number cancelled and amount refunded to your wallet.');
      } else if (action === 'finish') {
        showToast('success', 'OTP activation completed.');
      } else {
        showToast('info', 'Waiting for next SMS on the same number...');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Action failed.');
    } finally {
      setActioningId(null);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore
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
    <div className="space-y-6">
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

      {/* Live Active Virtual Numbers */}
      {activeOrders.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-2">
            <MessageSquareCode className="w-4 h-4" />
            <span>Live Active Numbers ({activeOrders.length})</span>
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeOrders.map((ord) => (
              <div
                key={ord.id}
                className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/95 via-blue-950/35 to-slate-900/95 border border-cyan-500/35 shadow-lg space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-cyan-300">
                      {ord.countryFlag} {ord.serviceName} • {ord.countryName}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <Phone className="w-4 h-4 text-blue-400" />
                      <span className="text-lg sm:text-xl font-mono font-extrabold text-white tracking-wide">
                        +{ord.phoneNumber.replace(/^\+/, '')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(ord.phoneNumber.replace(/^\+/, ''), `ph-${ord.id}`)
                        }
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                        title="Copy phone number"
                      >
                        {copiedKey === `ph-${ord.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                      ord.status === 'received'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {ord.status === 'received' ? 'OTP Received' : 'Waiting SMS...'}
                  </span>
                </div>

                {/* OTP Code Display */}
                <div className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      OTP Verification Code
                    </div>
                    {ord.smsCode ? (
                      <div className="mt-0.5">
                        <div className="text-2xl font-mono font-extrabold text-emerald-400 tracking-widest">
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
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                        <span>Auto-checking every 5s (expires {formatDate(ord.expiresAt)})</span>
                      </div>
                    )}
                  </div>

                  {ord.smsCode && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(ord.smsCode!, `otp-${ord.id}`)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 cursor-pointer shrink-0"
                    >
                      {copiedKey === `otp-${ord.id}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy OTP</span>
                    </button>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">
                    Paid: <strong className="text-white">{formatCurrency(ord.sellingPrice, 'INR')}</strong>
                  </span>

                  <div className="flex items-center gap-2">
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
                        disabled={actioningId === ord.id}
                        onClick={() => void handleOrderAction(ord.id, 'cancel')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel &amp; Refund</span>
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
            ))}
          </div>
        </div>
      )}

      {/* Selected App Checkout Panel */}
      {selectedService && (
        <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-blue-500/40 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                Selected App
              </div>
              <h3 className="text-lg font-extrabold text-white">{selectedService.name}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedService(null)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
            >
              Change App
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Select Country &amp; Live Price
              </label>
              {loadingPrices ? (
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  <span>Checking live country availability...</span>
                </div>
              ) : countryPrices.length > 0 ? (
                <select
                  value={selectedCountryCode}
                  onChange={(e) => setSelectedCountryCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {countryPrices.map((c) => (
                    <option key={c.countryCode} value={c.countryCode}>
                      {c.flag} {c.countryName} — {formatCurrency(c.sellingPrice, 'INR')} ({c.count.toLocaleString()} available)
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={selectedCountryCode}
                  onChange={(e) => setSelectedCountryCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                >
                  {(countries.length > 0
                    ? countries
                    : [{ code: '22', name: 'India', flag: '🇮🇳' }]
                  ).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name} — {formatCurrency(selectedService.sellingPrice, 'INR')}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              disabled={buying || loadingPrices}
              onClick={() => void handleBuyNumber()}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer disabled:opacity-60"
            >
              {buying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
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
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-cyan-400" />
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
                    <td className="px-5 py-3 font-mono text-slate-300">{o.phoneNumber}</td>
                    <td className="px-5 py-3 font-mono font-bold text-emerald-400">
                      {o.smsCode || '—'}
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
    </div>
  );
};
