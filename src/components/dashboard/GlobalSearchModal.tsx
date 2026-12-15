import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  Layers,
  ClipboardList,
  Tag,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { SquareMorphLoader } from '../SquareMorphLoader';
import { fetchApprovedServices, getCachedApprovedServices } from '../../lib/servicesManager';
import { formatCurrency, getOrderStatusBadge } from '../../lib/formatters';
import type { OrderDoc, ServiceDoc } from '../../types/dashboard';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: OrderDoc[];
}

interface SearchResultItem {
  id: string;
  kind: 'category' | 'service' | 'order';
  title: string;
  subtitle: string;
  badge?: string;
  badgeClass?: string;
  to: string;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  orders,
}) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [queryText, setQueryText] = useState('');
  const [services, setServices] = useState<ServiceDoc[]>(() => getCachedApprovedServices() || []);
  const [loadingServices, setLoadingServices] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setQueryText('');
    setActiveIndex(0);

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);

    if (!getCachedApprovedServices()) {
      setLoadingServices(true);
      fetchApprovedServices()
        .then((list) => setServices(list))
        .catch(() => undefined)
        .finally(() => setLoadingServices(false));
    }

    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = queryText.trim().toLowerCase();
    const items: SearchResultItem[] = [];

    // 1. Categories
    const catCounts = new Map<string, number>();
    for (const s of services) {
      const cat = s.category || 'General';
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    }
    const matchingCats = Array.from(catCounts.entries())
      .filter(([cat]) => !q || cat.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1])
      .slice(0, q ? 4 : 4);

    for (const [cat, count] of matchingCats) {
      items.push({
        id: `cat-${cat}`,
        kind: 'category',
        title: cat,
        subtitle: `${count.toLocaleString()} available service${count === 1 ? '' : 's'}`,
        badge: 'Category',
        badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
        to: `/dashboard/services?category=${encodeURIComponent(cat)}`,
      });
    }

    // 2. Services
    const matchingServices = (
      q
        ? services.filter(
            (s) =>
              s.name.toLowerCase().includes(q) ||
              s.category.toLowerCase().includes(q) ||
              (s.subCategory || '').toLowerCase().includes(q) ||
              (s.externalServiceId || '').toLowerCase().includes(q)
          )
        : services
    ).slice(0, q ? 6 : 4);

    for (const s of matchingServices) {
      const isS3 = s.id.startsWith('smmvault-') || s.providerId === 'prov_smmvault_v2';
      const isS2 = !isS3 && (s.id.startsWith('primesmm-') || s.providerId === 'prov_primesmm_v2');
      items.push({
        id: `svc-${s.id}`,
        kind: 'service',
        title: s.name,
        subtitle: `${s.category}${s.subCategory ? ` • ${s.subCategory}` : ''} • ${formatCurrency(
          s.pricePer1000
        )}/1K`,
        badge: isS3 ? 'Server 3' : isS2 ? 'Server 2' : 'Server 1',
        badgeClass: isS3
          ? 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30'
          : isS2
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
        to: `/dashboard/new-order?serviceId=${encodeURIComponent(s.id)}`,
      });
    }

    // 3. User Orders
    const matchingOrders = (
      q
        ? orders.filter(
            (o) =>
              (o.orderId || o.id).toLowerCase().includes(q) ||
              o.serviceName.toLowerCase().includes(q) ||
              (o.target || '').toLowerCase().includes(q) ||
              o.status.toLowerCase().includes(q)
          )
        : orders
    ).slice(0, q ? 5 : 3);

    for (const o of matchingOrders) {
      items.push({
        id: `ord-${o.id}`,
        kind: 'order',
        title: `#${o.orderId || o.id} — ${o.serviceName}`,
        subtitle: `${o.quantity.toLocaleString()} qty • ${formatCurrency(o.totalAmount)}`,
        badge: o.status,
        badgeClass: getOrderStatusBadge(o.status),
        to: '/dashboard/orders',
      });
    }

    return items;
  }, [queryText, services, orders]);

  useEffect(() => {
    setActiveIndex(0);
  }, [queryText]);

  const handleSelect = (item: SearchResultItem) => {
    onClose();
    navigate(item.to);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) handleSelect(target);
    }
  };

  if (!isOpen) return null;

  const grouped = {
    category: results.filter((r) => r.kind === 'category'),
    service: results.filter((r) => r.kind === 'service'),
    order: results.filter((r) => r.kind === 'order'),
  };

  const renderGroup = (label: string, groupItems: SearchResultItem[]) => {
    if (groupItems.length === 0) return null;
    return (
      <div className="space-y-1">
        <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </div>
        {groupItems.map((item) => {
          const flatIndex = results.findIndex((r) => r.id === item.id);
          const isSelected = flatIndex === activeIndex;
          const Icon =
            item.kind === 'category'
              ? Tag
              : item.kind === 'service'
              ? Layers
              : ClipboardList;

          return (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setActiveIndex(flatIndex)}
              onClick={() => handleSelect(item)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                isSelected
                  ? 'bg-blue-600/20 border border-blue-500/40 text-white'
                  : 'border border-transparent hover:bg-slate-800/70 text-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-blue-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-semibold text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{item.subtitle}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.badge && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.badgeClass}`}
                  >
                    {item.badge}
                  </span>
                )}
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-start justify-center pt-14 sm:pt-24 px-3 sm:px-4 bg-slate-950/80 backdrop-blur-md animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-2xl rounded-2xl bg-slate-950/95 border border-blue-500/30 shadow-[0_24px_70px_-15px_rgba(37,99,235,0.4)] overflow-hidden animate-modal-in"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800/80 bg-slate-900/60">
          <Search className="w-4 h-4 text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search services, categories, or order IDs..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none min-w-0"
          />
          {loadingServices && <SquareMorphLoader className="w-4 h-4 text-blue-400 shrink-0" label="Searching services" />}
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[65vh] overflow-y-auto p-3 space-y-4">
          {results.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Sparkles className="w-8 h-8 text-blue-400/50 mx-auto" />
              <div className="text-sm font-bold text-white">No matches found</div>
              <p className="text-xs text-slate-400 max-w-xs mx-auto">
                Try searching a platform like Instagram or Telegram, a service name, or an order ID like VP-.
              </p>
            </div>
          ) : (
            <>
              {renderGroup('Categories', grouped.category)}
              {renderGroup('Services', grouped.service)}
              {renderGroup('Your Orders', grouped.order)}
            </>
          )}
        </div>

        {/* Keyboard Footer */}
        <div className="px-4 py-2.5 border-t border-slate-800/80 bg-slate-900/40 flex items-center justify-between text-[11px] text-slate-400">
          <div className="hidden sm:flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Open</span>
            <span>ESC Close</span>
          </div>
          <span className="text-blue-300 font-medium">
            {services.length.toLocaleString()} services • {orders.length.toLocaleString()} orders indexed
          </span>
        </div>
      </div>
    </div>
  );
};
