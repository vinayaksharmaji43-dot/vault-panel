import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Eye,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { useToast } from '../../components/admin/ToastProvider';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import {
  adjustAdminApiWalletApi,
  fetchAdminApiClientDetails,
  fetchAdminApiClients,
  updateAdminApiClientStatusApi,
} from '../../lib/apiProviderClient';

export const AdminApiClientsPage: React.FC = () => {
  const { showToast } = useToast();
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Client Details Modal
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [details, setDetails] = useState<any | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Manual Wallet Adjustment Form
  const [adjDirection, setAdjDirection] = useState<'add' | 'deduct'>('add');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjLoading, setAdjLoading] = useState(false);

  const loadClients = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminApiClients();
      setClients(list);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load API clients');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const openDetails = async (clientId: string) => {
    setSelectedClientId(clientId);
    setDetailsLoading(true);
    try {
      const d = await fetchAdminApiClientDetails(clientId);
      setDetails(d);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load client details');
      setSelectedClientId(null);
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleStatusChange = async (
    clientId: string,
    status: 'active' | 'suspended' | 'revoked'
  ) => {
    const label = status === 'active' ? 'activate' : status === 'suspended' ? 'suspend' : 'permanently revoke';
    if (!window.confirm(`Are you sure you want to ${label} API access for this client?`)) return;
    try {
      await updateAdminApiClientStatusApi({ clientId, status });
      showToast('success', `API client marked as ${status}`);
      await loadClients();
      if (selectedClientId === clientId) {
        await openDetails(clientId);
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update status');
    }
  };

  const handleWalletAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientId) return;
    const amt = Number(adjAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('error', 'Enter a valid positive amount');
      return;
    }
    if (adjReason.trim().length < 3) {
      showToast('error', 'Mandatory reason (min 3 characters) is required');
      return;
    }
    setAdjLoading(true);
    try {
      await adjustAdminApiWalletApi({
        apiClientId: selectedClientId,
        amount: amt,
        direction: adjDirection,
        reason: adjReason.trim(),
      });
      showToast('success', 'API wallet adjusted and logged in audit trail');
      setAdjAmount('');
      setAdjReason('');
      await Promise.all([loadClients(), openDetails(selectedClientId)]);
    } catch (err: any) {
      showToast('error', err?.message || 'Wallet adjustment failed');
    } finally {
      setAdjLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.client_name || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        String(c.id || '').toLowerCase().includes(q) ||
        String(c.website_domain || '').toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Users className="w-6 h-6 text-cyan-400" />
            API Clients & Wallet Management
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Monitor connected reseller panels, separate API wallet balances, orders, and audit logs.
          </p>
        </div>
        <button
          onClick={loadClients}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client name, email, API client ID, or domain..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-12">
            <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading API clients" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No API clients found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="py-3 px-4">Client / Email</th>
                  <th className="py-3 px-4">API Client ID</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">API Wallet</th>
                  <th className="py-3 px-4">Orders</th>
                  <th className="py-3 px-4">Spending</th>
                  <th className="py-3 px-4">Last Activity</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/30 text-slate-200">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{c.client_name}</div>
                      <div className="text-[11px] text-slate-400">{c.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{c.id.slice(0, 12)}...</td>
                    <td className="py-3 px-4 text-cyan-300">{c.website_domain || '—'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          c.status === 'active'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : c.status === 'suspended'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-cyan-300">
                      {formatCurrency(c.wallet_balance, c.currency)}
                    </td>
                    <td className="py-3 px-4">{c.total_orders}</td>
                    <td className="py-3 px-4">{formatCurrency(c.total_spending, c.currency)}</td>
                    <td className="py-3 px-4 text-[11px] text-slate-400">
                      {c.last_activity_at ? formatDate(c.last_activity_at) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openDetails(c.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
                          title="View Client Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {c.status !== 'active' && c.status !== 'revoked' && (
                          <button
                            onClick={() => handleStatusChange(c.id, 'active')}
                            className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 cursor-pointer"
                            title="Activate API Access"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {c.status === 'active' && (
                          <button
                            onClick={() => handleStatusChange(c.id, 'suspended')}
                            className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 cursor-pointer"
                            title="Suspend API Access"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {c.status !== 'revoked' && (
                          <button
                            onClick={() => handleStatusChange(c.id, 'revoked')}
                            className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                            title="Permanently Revoke"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CLIENT DETAILS MODAL */}
      {selectedClientId && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {details?.client?.client_name || 'API Client Profile'}
                </h2>
                <p className="text-xs text-slate-400">
                  {details?.client?.email} • ID: {selectedClientId}
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedClientId(null);
                  setDetails(null);
                }}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailsLoading || !details ? (
              <div className="flex justify-center py-12">
                <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading client profile" />
              </div>
            ) : (
              <>
                {/* Wallet & Order Overview */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Available Balance</div>
                    <div className="text-lg font-bold text-cyan-300 mt-1">
                      {formatCurrency(details.wallet.available_balance)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Total Deposits</div>
                    <div className="text-lg font-bold text-emerald-300 mt-1">
                      {formatCurrency(details.wallet.total_deposits)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Total Deductions</div>
                    <div className="text-lg font-bold text-white mt-1">
                      {formatCurrency(details.wallet.total_spending)}
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-[11px] text-slate-400">Total Refunds</div>
                    <div className="text-lg font-bold text-indigo-300 mt-1">
                      {formatCurrency(details.wallet.total_refunds)}
                    </div>
                  </div>
                </div>

                {/* Order Breakdown */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
                  {[
                    ['Total', details.orderOverview.total, 'text-white'],
                    ['Pending', details.orderOverview.pending, 'text-amber-300'],
                    ['Processing', details.orderOverview.processing, 'text-cyan-300'],
                    ['Completed', details.orderOverview.completed, 'text-emerald-300'],
                    ['Cancelled', details.orderOverview.cancelled, 'text-slate-400'],
                    ['Failed', details.orderOverview.failed, 'text-rose-300'],
                  ].map(([label, val, cls]) => (
                    <div key={String(label)} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                      <div className="text-[10px] text-slate-400">{label}</div>
                      <div className={`text-sm font-bold mt-0.5 ${cls}`}>{val}</div>
                    </div>
                  ))}
                </div>

                {/* Manual API Wallet Adjustment */}
                <form
                  onSubmit={handleWalletAdjust}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
                >
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-cyan-400" />
                    Manual API Wallet Adjustment (Immutable Audit Logged)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <select
                      value={adjDirection}
                      onChange={(e) => setAdjDirection(e.target.value as 'add' | 'deduct')}
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    >
                      <option value="add">Add Funds (+)</option>
                      <option value="deduct">Deduct Funds (-)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      placeholder="Amount (INR)"
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      placeholder="Mandatory reason..."
                      className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={adjLoading}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      {adjLoading ? 'Applying...' : 'Apply'}
                    </button>
                  </div>
                </form>

                {/* Recent Wallet Transactions & API Logs */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <h3 className="text-xs font-bold text-white">Wallet Transactions</h3>
                    <div className="max-h-56 overflow-y-auto space-y-2 text-[11px]">
                      {details.transactions.length === 0 ? (
                        <p className="text-slate-500">No transactions.</p>
                      ) : (
                        details.transactions.map((t: any) => (
                          <div key={t.id} className="p-2 rounded-lg bg-slate-900/70 flex justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-200">{t.type}</div>
                              <div className="text-slate-400">{t.description}</div>
                              <div className="text-slate-500">{formatDate(t.created_at)}</div>
                            </div>
                            <div className="text-right font-bold text-cyan-300">
                              {formatCurrency(t.amount)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                    <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-cyan-400" />
                      Recent API Requests ({details.failedRequestsCount} failed)
                    </h3>
                    <div className="max-h-56 overflow-y-auto space-y-2 text-[11px]">
                      {details.logs.length === 0 ? (
                        <p className="text-slate-500">No API requests logged.</p>
                      ) : (
                        details.logs.map((l: any) => (
                          <div key={l.id} className="p-2 rounded-lg bg-slate-900/70 flex justify-between gap-2">
                            <div>
                              <span className="font-mono text-cyan-300 font-semibold">{l.action}</span>
                              <span className="text-slate-500 ml-2">{l.request_ip}</span>
                              {l.error_code && <div className="text-rose-300">{l.error_code}</div>}
                            </div>
                            <div className="text-right">
                              <span className={l.response_status < 400 ? 'text-emerald-300' : 'text-rose-300'}>
                                {l.response_status}
                              </span>
                              <div className="text-slate-500">{l.response_time_ms}ms</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Recent Orders */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <h3 className="text-xs font-bold text-white">Recent API Orders</h3>
                  <div className="max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="text-slate-400 border-b border-slate-800">
                          <th className="py-1.5 pr-2">ID</th>
                          <th className="py-1.5 pr-2">Service</th>
                          <th className="py-1.5 pr-2">Qty</th>
                          <th className="py-1.5 pr-2">Amount</th>
                          <th className="py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50 text-slate-300">
                        {details.orders.slice(0, 20).map((o: any) => (
                          <tr key={o.id}>
                            <td className="py-1.5 pr-2 font-mono">{o.id.slice(0, 8)}...</td>
                            <td className="py-1.5 pr-2 truncate max-w-[180px]">{o.service_name}</td>
                            <td className="py-1.5 pr-2">{o.quantity}</td>
                            <td className="py-1.5 pr-2">{formatCurrency(o.total_amount)}</td>
                            <td className="py-1.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] ${getOrderStatusBadge(o.status)}`}>
                                {o.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
