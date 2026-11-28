import type { Timestamp } from 'firebase/firestore';
import type { OrderStatus } from '../types/dashboard';

export function formatCurrency(amount: number, currency = 'INR'): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDate(value?: Timestamp | string | null): string {
  if (!value) return '—';
  let date: Date;
  if (typeof value === 'string') {
    date = new Date(value);
  } else if (typeof (value as Timestamp).toDate === 'function') {
    date = (value as Timestamp).toDate();
  } else {
    return '—';
  }
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getOrderStatusBadge(status: OrderStatus): string {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'Processing':
      return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
    case 'Pending':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'Cancelled':
      return 'bg-slate-500/15 text-slate-300 border-slate-500/30';
    case 'Failed':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    case 'Refunded':
      return 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30';
    default:
      return 'bg-slate-800 text-slate-300 border-slate-700';
  }
}
