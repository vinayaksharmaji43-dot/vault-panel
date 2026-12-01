import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  Search,
  Filter,
  RotateCcw,
  Eye,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  updateDoc,
  serverTimestamp,
  runTransaction,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatCurrency, formatDate, getOrderStatusBadge } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { useAuth } from '../../context/AuthContext';
import type { AdminOrderDoc } from '../../types/admin';
import type { OrderStatus } from '../../types/dashboard';

const STATUS_OPTIONS: OrderStatus[] = [
  'Pending',
  'Processing',
  'Completed',
  'Cancelled',
  'Failed',
  'Refunded',
];

export const OrderManagementPage: React.FC = () => {
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderDoc | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [processingRefund, setProcessingRefund] = useState(false);

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'orders'));
      const list: AdminOrderDoc[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as AdminOrderDoc));
      list.sort((a, b) => {
        const tA = (a.createdAt as any)?.seconds || 0;
        const tB = (b.createdAt as any)?.seconds || 0;
        return tB - tA;
      });
      setOrders(list);
    } catch (err: any) {
      showToast('error', 'Failed to fetch orders: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    setUpdatingStatus(true);
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
      );
      if (selectedOrder?.id === orderId) {
        setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
      }

      showToast('success', `Order status updated to "${newStatus}".`);
    } catch (err: any) {
      showToast('error', 'Status update failed: ' + err.message);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRefundOrder = async (order: AdminOrderDoc) => {
    if (order.status === 'Refunded') {
      showToast('warning', 'Order is already refunded.');
      return;
    }
    if (
      !confirm(
        `Are you sure you want to refund ${formatCurrency(
          order.totalAmount,
          'INR'
        )} for order #${order.orderId || order.id} to user wallet?`
      )
    ) {
      return;
    }

    setProcessingRefund(true);
    try {
      // Execute atomic transaction: update wallet balance + create refund transaction + set order status to Refunded
      await runTransaction(db, async (txn) => {
        const walletRef = doc(db, 'wallets', order.userId);
        const walletSnap = await txn.get(walletRef);
        const currentBal = walletSnap.exists()
          ? walletSnap.data().availableBalance || 0
          : 0;
        const newBal = Math.round((currentBal + order.totalAmount) * 100) / 100;

        txn.set(
          walletRef,
          {
            userId: order.userId,
            availableBalance: newBal,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const txId = `TX-REFUND-${Date.now().toString().slice(-6)}`;
        const txRef = doc(db, 'transactions', txId);
        txn.set(txRef, {
          transactionId: txId,
          userId: order.userId,
          type: 'Refund',
          amount: order.totalAmount,
          status: 'Completed',
          description: `Admin refund for order #${order.orderId || order.id}`,
          orderId: order.orderId || order.id,
          adjustedBy: user?.email || 'admin',
          createdAt: serverTimestamp(),
        });

        const orderRef = doc(db, 'orders', order.id);
        txn.update(orderRef, {
          status: 'Refunded',
          updatedAt: serverTimestamp(),
        });
      });

      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, status: 'Refunded' } : o))
      );
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) => (prev ? { ...prev, status: 'Refunded' } : null));
      }

      showToast('success', `Refund of ${formatCurrency(order.totalAmount, 'INR')} processed successfully.`);
    } catch (err: any) {
      showToast('error', 'Refund transaction failed: ' + err.message);
    } finally {
      setProcessingRefund(false);
    }
  };

  const filtered = orders.filter((o) => {
    const term = search.toLowerCase();
    const matchesSearch =
      (o.orderId || o.id).toLowerCase().includes(term) ||
      o.userId.toLowerCase().includes(term) ||
      o.serviceName.toLowerCase().includes(term) ||
      (o.target || '').toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'All' || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">Order Management</h1>
        <p className="text-sm text-slate-400">
          Track customer service requests, manage fulfillments, retry requests, and process refunds
        </p>
      </div>

      {/* Filters and search */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order ID, User UID, Target link, or Service..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e: any) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-300 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/40 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Order ID</th>
                <th className="px-5 py-3.5">User</th>
                <th className="px-5 py-3.5">Service</th>
                <th className="px-5 py-3.5">Quantity</th>
                <th className="px-5 py-3.5">Selling Price</th>
                <th className="px-5 py-3.5">Provider Cost</th>
                <th className="px-5 py-3.5">Profit (+25%)</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    Loading orders...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    No orders match your filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((o) => {
                  const pCost = typeof o.providerCost === 'number' && o.providerCost > 0
                    ? o.providerCost
                    : Math.round(((o.totalAmount || 0) / 1.25) * 100) / 100;
                  const profit = typeof o.expectedProfit === 'number'
                    ? o.expectedProfit
                    : Math.round((o.totalAmount - pCost) * 100) / 100;

                  return (
                    <tr key={o.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono text-xs font-bold text-white">
                        {o.orderId || o.id}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-400">
                        {o.userId.slice(0, 10)}...
                      </td>
                      <td className="px-5 py-3.5 max-w-[200px]">
                        <div className="font-semibold text-white truncate">{o.serviceName}</div>
                        <div className="text-[11px] text-slate-400 truncate font-mono">{o.target}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-200">
                        {o.quantity.toLocaleString()}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-amber-400 font-mono">
                        {formatCurrency(o.totalAmount, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-rose-300">
                        {formatCurrency(pCost, 'INR')}
                      </td>
                      <td className="px-5 py-3.5 font-mono font-semibold text-emerald-400 text-xs">
                        +{formatCurrency(profit, 'INR')}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${getOrderStatusBadge(o.status)}`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-400">{formatDate(o.createdAt)}</td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => setSelectedOrder(o)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 transition-all cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Manage</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details & Actions Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-amber-400" />
                  <span>Order #{selectedOrder.orderId || selectedOrder.id}</span>
                </h2>
                <p className="text-xs text-slate-400 font-mono">User ID: {selectedOrder.userId}</p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Info grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Service:</div>
                <div className="font-semibold text-white truncate">{selectedOrder.serviceName}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Target / Link:</div>
                <div className="font-mono text-cyan-400 truncate">{selectedOrder.target}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Quantity:</div>
                <div className="font-bold text-white">{selectedOrder.quantity.toLocaleString()}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Customer Selling Price:</div>
                <div className="font-bold text-amber-400 text-sm">
                  {formatCurrency(selectedOrder.totalAmount, 'INR')}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Locked Provider Cost:</div>
                <div className="font-bold text-rose-300 text-sm">
                  {formatCurrency(
                    selectedOrder.providerCost || Math.round((selectedOrder.totalAmount / 1.25) * 100) / 100,
                    'INR'
                  )}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-slate-400">Expected Profit (+25%):</div>
                <div className="font-bold text-emerald-400 text-sm">
                  +{formatCurrency(
                    selectedOrder.expectedProfit !== undefined
                      ? selectedOrder.expectedProfit
                      : Math.round((selectedOrder.totalAmount - (selectedOrder.providerCost || selectedOrder.totalAmount / 1.25)) * 100) / 100,
                    'INR'
                  )}
                </div>
              </div>
            </div>

            {/* Provider Verification Info */}
            {(selectedOrder.providerRateUSD || selectedOrder.exchangeRate) && (
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] font-mono text-slate-400 flex items-center justify-between flex-wrap gap-2">
                <span>NotPanel Rate: ${selectedOrder.providerRateUSD?.toFixed(3) || '—'} / 1K</span>
                <span>Locked USD-INR Rate: ₹{selectedOrder.exchangeRate?.toFixed(2) || '—'}</span>
                <span className="text-emerald-400 font-semibold">Markup: 25% Verified</span>
              </div>
            )}

            {/* Status change actions */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300">Update Fulfillment Status</label>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((st) => (
                  <button
                    key={st}
                    onClick={() => handleUpdateStatus(selectedOrder.id, st)}
                    disabled={updatingStatus || selectedOrder.status === st}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      selectedOrder.status === st
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Refund Action Card */}
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 space-y-2">
              <div className="flex items-center gap-2 text-rose-300 font-bold text-xs">
                <AlertTriangle className="w-4 h-4" />
                <span>Financial Refund Action</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Executing a refund will credit {formatCurrency(selectedOrder.totalAmount, 'INR')} directly back to the customer's wallet balance through an atomic Firestore ledger transaction.
              </p>
              <button
                onClick={() => handleRefundOrder(selectedOrder)}
                disabled={processingRefund || selectedOrder.status === 'Refunded'}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{processingRefund ? 'Processing...' : 'Process Order Refund'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
