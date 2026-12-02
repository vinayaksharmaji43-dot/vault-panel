import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  Plus,
  Receipt,
  AlertCircle,
  QrCode,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Copy,
  Check,
  RefreshCw,
  ShieldCheck,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../lib/formatters';
import {
  createDepositOrder,
  fetchDepositSettings,
  fetchUserWalletAndTransactions,
  pollDepositStatus,
  verifyDepositPayment,
  type CreatedDepositOrder,
  type DepositGatewaySettings,
} from '../../lib/walletApi';
import { CardsSkeleton, TableSkeleton } from '../../components/dashboard/LoadingSkeleton';
import type { WalletDoc, TransactionDoc } from '../../types/dashboard';

const QUICK_AMOUNTS = [50, 100, 250, 500, 1000, 2000];

export const WalletPage: React.FC = () => {
  const { user } = useAuth();
  const [wallet, setWallet] = useState<WalletDoc | null>(null);
  const [transactions, setTransactions] = useState<TransactionDoc[]>([]);
  const [depositSettings, setDepositSettings] = useState<DepositGatewaySettings>({
    addFundsEnabled: true,
    minDepositAmount: 50,
    maxDepositAmount: 50000,
    gatewayName: 'FamPay Instant UPI',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Deposit flow state
  const [showAddFunds, setShowAddFunds] = useState(false);
  const [amountInput, setAmountInput] = useState('100');
  const [depositMode, setDepositMode] = useState<'qr' | 'invoice'>('qr');
  const [generating, setGenerating] = useState(false);
  const [activeOrder, setActiveOrder] = useState<CreatedDepositOrder | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [depositNotice, setDepositNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  const loadWalletData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [{ wallet: w, transactions: txs }, settings] = await Promise.all([
        fetchUserWalletAndTransactions(user.uid),
        fetchDepositSettings(),
      ]);
      setWallet(w);
      setTransactions(txs);
      setDepositSettings(settings);
      setAmountInput((prev) => {
        const parsed = Number(prev);
        if (!Number.isFinite(parsed) || parsed < settings.minDepositAmount) {
          return String(settings.minDepositAmount);
        }
        return prev;
      });
    } catch (err) {
      setError((err as Error)?.message || 'Failed to load wallet data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    loadWalletData();
  }, [loadWalletData]);

  // Countdown timer for active QR / Invoice
  useEffect(() => {
    if (!activeOrder?.expiresAt) {
      setSecondsLeft(0);
      return;
    }
    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(activeOrder.expiresAt!).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [activeOrder]);

  // Automatic background polling for payment completion
  useEffect(() => {
    if (!activeOrder) return;
    const interval = setInterval(async () => {
      try {
        const res = await pollDepositStatus({
          transactionId: activeOrder.transactionId,
          invoiceId: activeOrder.invoiceId,
        });
        if (res.status === 'verified' || res.status === 'already_verified') {
          setDepositNotice({
            type: 'success',
            text:
              res.message ||
              `₹${Number(res.amount || activeOrder.amount).toFixed(2)} verified & added to your wallet!`,
          });
          setActiveOrder(null);
          setUtrInput('');
          await loadWalletData();
        } else if (res.status === 'expired' || res.status === 'cancelled') {
          setDepositNotice({
            type: 'error',
            text: 'Payment session expired or was cancelled. Please generate a new QR code.',
          });
          setActiveOrder(null);
        }
      } catch {
        // Ignore transient poll errors cleanly
      }
    }, 6000);

    return () => clearInterval(interval);
  }, [activeOrder, loadWalletData]);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGeneratePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setDepositNotice(null);

    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) {
      setDepositNotice({ type: 'error', text: 'Enter a valid deposit amount in INR.' });
      return;
    }
    if (
      amount < depositSettings.minDepositAmount ||
      amount > depositSettings.maxDepositAmount
    ) {
      setDepositNotice({
        type: 'error',
        text: `Amount must be between ₹${depositSettings.minDepositAmount} and ₹${depositSettings.maxDepositAmount}.`,
      });
      return;
    }

    setGenerating(true);
    try {
      const order = await createDepositOrder({
        amount,
        mode: depositMode,
        customerName: user?.displayName || user?.email || undefined,
      });
      setActiveOrder(order);
      setUtrInput('');
      setDepositNotice({
        type: 'info',
        text:
          order.mode === 'qr'
            ? 'UPI QR generated! Scan & pay using any UPI app, then enter your 12-digit UTR below for instant credit.'
            : 'Payment link created! Complete payment on the link, or verify automatically below.',
      });
      await loadWalletData();
    } catch (err) {
      setDepositNotice({
        type: 'error',
        text: (err as Error)?.message || 'Failed to initiate payment.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleVerifyUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUtr = utrInput.trim();
    if (!cleanUtr) {
      setDepositNotice({
        type: 'error',
        text: 'Enter your 12-digit UPI UTR number (or FamPay ID) after paying.',
      });
      return;
    }

    setVerifying(true);
    setDepositNotice({
      type: 'info',
      text: 'Verifying payment automatically with FamPay gateway (checking confirmation email)...',
    });

    try {
      const res = await verifyDepositPayment({
        utr: cleanUtr,
        transactionId: activeOrder?.transactionId,
        invoiceId: activeOrder?.invoiceId,
      });

      if (res.status === 'verified' || res.status === 'already_verified') {
        setDepositNotice({
          type: 'success',
          text:
            res.message ||
            `Payment verified! ₹${Number(res.amount || 0).toFixed(2)} added to your wallet.`,
        });
        setActiveOrder(null);
        setUtrInput('');
        await loadWalletData();
      } else {
        setDepositNotice({
          type: 'error',
          text:
            res.error ||
            res.message ||
            'Payment confirmation not found yet. Double-check the UTR and retry in a few seconds.',
        });
      }
    } catch (err) {
      setDepositNotice({
        type: 'error',
        text: (err as Error)?.message || 'Verification failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleManualCheckStatus = async () => {
    if (!activeOrder) return;
    setCheckingStatus(true);
    try {
      const res = await pollDepositStatus({
        transactionId: activeOrder.transactionId,
        invoiceId: activeOrder.invoiceId,
      });
      if (res.status === 'verified' || res.status === 'already_verified') {
        setDepositNotice({
          type: 'success',
          text:
            res.message ||
            `₹${Number(res.amount || activeOrder.amount).toFixed(2)} credited to your wallet!`,
        });
        setActiveOrder(null);
        await loadWalletData();
      } else if (res.status === 'expired' || res.status === 'cancelled') {
        setDepositNotice({
          type: 'error',
          text: 'This payment session expired. Generate a fresh QR to deposit.',
        });
        setActiveOrder(null);
      } else {
        setDepositNotice({
          type: 'info',
          text: 'Still waiting for payment confirmation. Once paid, enter your 12-digit UTR below for instant check.',
        });
      }
    } catch (err) {
      setDepositNotice({
        type: 'error',
        text: (err as Error)?.message || 'Unable to check status right now.',
      });
    } finally {
      setCheckingStatus(false);
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const currency = wallet?.currency || 'INR';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Wallet</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Instant automated UPI deposits, balance tracking, and verified wallet ledger.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowAddFunds((prev) => !prev);
            setDepositNotice(null);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
        >
          {showAddFunds ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showAddFunds ? 'Close Add Funds' : 'Add Funds (UPI Instant)'}</span>
        </button>
      </div>

      {/* Automated UPI Deposit Panel */}
      {showAddFunds && (
        <div className="rounded-2xl bg-slate-900/90 border border-indigo-500/30 p-5 sm:p-6 space-y-5 shadow-xl shadow-indigo-950/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <span>Automated UPI Deposit</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <Sparkles className="w-3 h-3" /> 0% Fee • Instant
                  </span>
                </h3>
                <p className="text-xs text-slate-400">
                  Limits: {formatCurrency(depositSettings.minDepositAmount, 'INR')} –{' '}
                  {formatCurrency(depositSettings.maxDepositAmount, 'INR')} • Auto-verified via
                  FamPay Gateway
                </p>
              </div>
            </div>

            {!depositSettings.addFundsEnabled && (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                Deposits Paused by Admin
              </span>
            )}
          </div>

          {depositNotice && (
            <div
              className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
                depositNotice.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : depositNotice.type === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
              }`}
            >
              {depositNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              )}
              <span>{depositNotice.text}</span>
            </div>
          )}

          {!activeOrder ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Step 1: Create QR / Link */}
              <form onSubmit={handleGeneratePayment} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDepositMode('qr')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        depositMode === 'qr'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <QrCode className="w-4 h-4 text-cyan-400" />
                      <span>Dynamic UPI QR</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDepositMode('invoice')}
                      className={`px-3 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        depositMode === 'invoice'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <ExternalLink className="w-4 h-4 text-emerald-400" />
                      <span>Payment Link</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Enter Amount (INR ₹)
                  </label>
                  <input
                    type="number"
                    min={depositSettings.minDepositAmount}
                    max={depositSettings.maxDepositAmount}
                    step="1"
                    required
                    disabled={!depositSettings.addFundsEnabled || generating}
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="Enter amount in ₹"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white text-base font-bold focus:outline-none focus:border-cyan-500"
                  />
                  <div className="flex flex-wrap gap-2 mt-2.5">
                    {QUICK_AMOUNTS.filter(
                      (amt) =>
                        amt >= depositSettings.minDepositAmount &&
                        amt <= depositSettings.maxDepositAmount
                    ).map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setAmountInput(String(amt))}
                        className="px-3 py-1 rounded-lg bg-slate-800/80 hover:bg-indigo-600/30 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                      >
                        +₹{amt}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!depositSettings.addFundsEnabled || generating}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 text-sm font-bold text-white shadow-lg transition-all cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generating UPI Payment...</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="w-4 h-4" />
                      <span>
                        {depositMode === 'qr'
                          ? `Generate ₹${amountInput || '0'} UPI QR Code`
                          : `Create ₹${amountInput || '0'} Payment Link`}
                      </span>
                    </>
                  )}
                </button>
              </form>

              {/* Verify existing UTR directly */}
              <form
                onSubmit={handleVerifyUtr}
                className="p-4 sm:p-5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3.5"
              >
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Already Paid? Verify UTR Instantly</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  If you already sent a UPI payment and haven&apos;t claimed it yet, enter the
                  12-digit UTR (or FamPay ID <code className="text-slate-300">FMPIB...</code>) to
                  auto-credit your wallet.
                </p>
                <input
                  type="text"
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="Enter 12-digit UTR (e.g. 670250209312)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white border border-slate-700 transition-colors cursor-pointer"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying via FamPay (up to 30s)...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Verify UTR &amp; Credit Balance</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          ) : (
            /* Active QR / Invoice Screen */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="p-5 rounded-2xl bg-slate-950/80 border border-slate-800 flex flex-col items-center text-center space-y-4">
                <div className="w-full flex items-center justify-between text-xs">
                  <span className="font-mono text-cyan-300">{activeOrder.transactionId}</span>
                  {secondsLeft > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                      <Clock className="w-3 h-3" /> Expires in {formatTimer(secondsLeft)}
                    </span>
                  )}
                </div>

                {activeOrder.qrImage ? (
                  <div className="p-3 bg-white rounded-2xl shadow-lg">
                    <img
                      src={activeOrder.qrImage}
                      alt="UPI Payment QR Code"
                      className="w-52 h-52 object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-full py-6 px-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                    <p className="text-xs text-slate-300">
                      Open the FamPay secure checkout link below to pay via UPI and verify
                      automatically:
                    </p>
                    {activeOrder.paymentUrl && (
                      <a
                        href={activeOrder.paymentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Open Payment Page</span>
                      </a>
                    )}
                  </div>
                )}

                <div className="text-xl font-extrabold text-white">
                  Pay Exact Amount: {formatCurrency(activeOrder.amount, 'INR')}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                  {activeOrder.upiUri && (
                    <a
                      href={activeOrder.upiUri}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open UPI App</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy('txn', activeOrder.transactionId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    {copiedKey === 'txn' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'txn' ? 'Copied ID' : 'Copy Order ID'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleManualCheckStatus}
                    disabled={checkingStatus}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-cyan-300 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                    <span>Check Status</span>
                  </button>
                </div>
              </div>

              {/* UTR verification form */}
              <div className="p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Step 2: Instant Automated Verification</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  After scanning &amp; paying{' '}
                  <strong className="text-white">{formatCurrency(activeOrder.amount, 'INR')}</strong>
                  , copy your 12-digit <strong>UTR / UPI Reference No.</strong> from your UPI app
                  and submit it below. Your wallet credits automatically!
                </p>

                <form onSubmit={handleVerifyUtr} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={utrInput}
                    onChange={(e) => setUtrInput(e.target.value)}
                    placeholder="Enter 12-digit UTR / FamPay Ref ID"
                    className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={verifying}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 text-sm font-bold text-white shadow-lg transition-all cursor-pointer"
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying Payment (Checking Inbox)...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Verify Payment &amp; Add {formatCurrency(activeOrder.amount, 'INR')}</span>
                      </>
                    )}
                  </button>
                </form>

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                    Auto-polling active every 6s
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOrder(null);
                      setDepositNotice(null);
                    }}
                    className="text-slate-400 hover:text-white underline cursor-pointer"
                  >
                    Change Amount / Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <CardsSkeleton count={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Available Balance</span>
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.availableBalance || 0, currency)}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Deposits</span>
              <ArrowDownCircle className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.totalDeposits || 0, currency)}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Spending</span>
              <ArrowUpCircle className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="text-3xl font-extrabold text-white">
              {formatCurrency(wallet?.totalSpending || 0, currency)}
            </div>
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-white">Wallet Transaction History</h3>
          <button
            type="button"
            onClick={() => loadWalletData()}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-400 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <TableSkeleton rows={4} />
        ) : transactions.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/50 border border-slate-800 p-10 text-center">
            <Receipt className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h4 className="text-sm font-bold text-white mb-1">No wallet transactions yet</h4>
            <p className="text-xs text-slate-400">
              Your automated UPI deposits, order charges, and refunds will appear here.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-800 text-slate-400 text-xs uppercase">
                <tr>
                  <th className="px-5 py-3.5">Transaction ID</th>
                  <th className="px-5 py-3.5">Type</th>
                  <th className="px-5 py-3.5">Description</th>
                  <th className="px-5 py-3.5">Amount</th>
                  <th className="px-5 py-3.5">Date</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transactions.slice(0, 20).map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-900/80">
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-300">
                      {tx.transactionId}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-white">{tx.type}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 max-w-xs truncate">
                      {tx.description || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-semibold text-slate-200">
                      {formatCurrency(tx.amount, currency)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-400 text-xs">
                      {formatDate(tx.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          tx.status === 'Completed'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : tx.status === 'Pending'
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
