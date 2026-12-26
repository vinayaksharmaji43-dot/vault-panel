import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Layers, RefreshCw, Save, Search } from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import { useToast } from '../../components/admin/ToastProvider';
import { formatCurrency } from '../../lib/formatters';
import {
  fetchAdminApiServices,
  saveAdminApiServiceSetting,
} from '../../lib/apiProviderClient';

interface ApiServiceRow {
  service_id: string;
  name: string;
  category: string;
  web_price_per_1000: number;
  web_active: boolean;
  api_enabled: boolean;
  api_available: boolean;
  api_rate_per_1000: number;
  api_min_quantity: number;
  api_max_quantity: number;
  refill_supported: boolean;
  cancel_supported: boolean;
}

export const AdminApiServicesPage: React.FC = () => {
  const { showToast } = useToast();
  const [services, setServices] = useState<ApiServiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [onlyApiEnabled, setOnlyApiEnabled] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminApiServices();
      setServices(list);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load API services');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  const updateLocal = (serviceId: string, patch: Partial<ApiServiceRow>) => {
    setServices((prev) =>
      prev.map((s) => (s.service_id === serviceId ? { ...s, ...patch } : s))
    );
  };

  const handleSave = async (row: ApiServiceRow) => {
    setSavingId(row.service_id);
    try {
      await saveAdminApiServiceSetting({
        serviceId: row.service_id,
        apiEnabled: row.api_enabled,
        apiRatePer1000: Number(row.api_rate_per_1000),
        apiMinQuantity: Number(row.api_min_quantity),
        apiMaxQuantity: Number(row.api_max_quantity),
        apiAvailable: row.api_available,
        refillSupported: row.refill_supported,
        cancelSupported: row.cancel_supported,
      });
      showToast('success', `Saved API settings for ${row.name}`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save API service setting');
    } finally {
      setSavingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (onlyApiEnabled && !s.api_enabled) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.service_id.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [services, search, onlyApiEnabled]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-cyan-400" />
            API Service Management
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Control which services are exposed in Get Services API, with independent API selling rates and min/max limits.
          </p>
        </div>
        <button
          onClick={loadServices}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by service name, category, or API service ID..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
          />
        </div>
        <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyApiEnabled}
            onChange={(e) => setOnlyApiEnabled(e.target.checked)}
            className="accent-cyan-500"
          />
          <span>API Enabled Only</span>
        </label>
      </div>

      <div className="rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
        {loading ? (
          <div className="flex justify-center p-12">
            <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading API services" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">No services found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <th className="py-3 px-3">API Service ID & Name</th>
                  <th className="py-3 px-3">Web Price</th>
                  <th className="py-3 px-3">API Enabled</th>
                  <th className="py-3 px-3">Available</th>
                  <th className="py-3 px-3">API Rate / 1k</th>
                  <th className="py-3 px-3">API Min</th>
                  <th className="py-3 px-3">API Max</th>
                  <th className="py-3 px-3 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-200">
                {filtered.slice(0, 150).map((s) => (
                  <tr key={s.service_id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-white max-w-[230px] truncate">{s.name}</div>
                      <div className="text-[10px] font-mono text-cyan-300">{s.service_id}</div>
                      <div className="text-[10px] text-slate-500">{s.category}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{formatCurrency(s.web_price_per_1000)}</td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={s.api_enabled}
                        onChange={(e) => updateLocal(s.service_id, { api_enabled: e.target.checked })}
                        className="accent-cyan-500 w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={s.api_available}
                        onChange={(e) => updateLocal(s.service_id, { api_available: e.target.checked })}
                        className="accent-emerald-500 w-4 h-4 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={s.api_rate_per_1000}
                        onChange={(e) =>
                          updateLocal(s.service_id, { api_rate_per_1000: Number(e.target.value) })
                        }
                        className="w-24 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="1"
                        value={s.api_min_quantity}
                        onChange={(e) =>
                          updateLocal(s.service_id, { api_min_quantity: Number(e.target.value) })
                        }
                        className="w-20 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="number"
                        min="1"
                        value={s.api_max_quantity}
                        onChange={(e) =>
                          updateLocal(s.service_id, { api_max_quantity: Number(e.target.value) })
                        }
                        className="w-24 px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        onClick={() => handleSave(s)}
                        disabled={savingId === s.service_id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Save className="w-3 h-3" />
                        {savingId === s.service_id ? '...' : 'Save'}
                      </button>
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
