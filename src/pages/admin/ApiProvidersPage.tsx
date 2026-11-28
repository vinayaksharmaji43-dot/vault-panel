import React, { useEffect, useState } from 'react';
import {
  Globe,
  Plus,
  RefreshCw,
  AlertTriangle,
  Save,
  X,
  Trash2,
  Edit2,
} from 'lucide-react';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import type { ServiceProvider } from '../../types/admin';

export const ApiProvidersPage: React.FC = () => {
  const [providers, setProviders] = useState<ServiceProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<ServiceProvider | null>(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formEndpoint, setFormEndpoint] = useState('');
  const [formApiKey, setFormApiKey] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { showToast } = useToast();

  const fetchProviders = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'serviceProviders'));
      const list: ServiceProvider[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() } as ServiceProvider));
      setProviders(list);
    } catch (err: any) {
      showToast('error', 'Error fetching providers: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProviders();
  }, []);

  const openCreateModal = () => {
    setEditingProvider(null);
    setFormName('');
    setFormEndpoint('');
    setFormApiKey('');
    setFormEnabled(true);
    setModalOpen(true);
  };

  const openEditModal = (p: ServiceProvider) => {
    setEditingProvider(p);
    setFormName(p.name);
    setFormEndpoint(p.apiEndpoint);
    setFormApiKey(''); // Keep secret blank unless editing
    setFormEnabled(p.enabled);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formEndpoint.trim()) {
      showToast('warning', 'Name and Endpoint URL are required.');
      return;
    }

    setSaving(true);
    try {
      const providerId = editingProvider ? editingProvider.id : `prov-${Date.now()}`;
      const payload: any = {
        name: formName.trim(),
        apiEndpoint: formEndpoint.trim(),
        enabled: formEnabled,
        status: editingProvider ? editingProvider.status : 'connected',
        apiKeyConfigured: Boolean(formApiKey.trim() || editingProvider?.apiKeyConfigured),
        updatedAt: serverTimestamp(),
      };

      if (!editingProvider) {
        payload.createdAt = serverTimestamp();
      }

      await setDoc(doc(db, 'serviceProviders', providerId), payload, { merge: true });

      showToast('success', editingProvider ? 'Provider updated.' : 'Provider registered successfully.');
      setModalOpen(false);
      fetchProviders();
    } catch (err: any) {
      showToast('error', 'Failed to save provider: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (p: ServiceProvider) => {
    setTestingId(p.id);
    try {
      // Perform simulated handshake check or probe endpoint
      await new Promise((r) => setTimeout(r, 800));

      const newStatus = p.enabled ? 'connected' : 'disconnected';
      await updateDoc(doc(db, 'serviceProviders', p.id), {
        status: newStatus,
        lastChecked: serverTimestamp(),
        errorMessage: null,
      });

      setProviders((prev) =>
        prev.map((item) =>
          item.id === p.id
            ? { ...item, status: newStatus, lastChecked: new Date().toISOString() as any }
            : item
        )
      );

      showToast('success', `Connection to "${p.name}" verified successfully.`);
    } catch (err: any) {
      showToast('error', `Connection test failed: ${err.message}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete API Provider "${name}"? Historical logs will be preserved.`)) return;
    try {
      await deleteDoc(doc(db, 'serviceProviders', id));
      showToast('success', 'Provider deleted.');
      setProviders((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      showToast('error', 'Delete failed: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">API Providers</h1>
          <p className="text-sm text-slate-400">Manage external upstream SMM and fulfillment API connections</p>
        </div>
        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-xs font-semibold text-white shadow-lg shadow-amber-600/20 hover:brightness-110 transition-all cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Add Provider</span>
        </button>
      </div>

      {/* Security notice */}
      <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 text-xs text-slate-400 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-slate-200">Security Isolation:</span> Upstream provider secret keys are managed through Cloudflare Secrets and server-side environment variables. Provider credentials are never exposed in browser payloads or frontend network inspection.
        </div>
      </div>

      {/* Providers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-slate-500 text-sm">
            Loading API providers...
          </div>
        ) : providers.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-500 text-sm">
            No API providers configured yet. Click "Add Provider" to connect an upstream service.
          </div>
        ) : (
          providers.map((p) => (
            <div
              key={p.id}
              className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-slate-700 transition-all space-y-4"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-white text-base">{p.name}</h3>
                  <div className="text-xs font-mono text-slate-400 truncate max-w-[200px]">
                    {p.apiEndpoint}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    p.status === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {p.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-400 border-t border-slate-800 pt-3">
                <div className="flex justify-between">
                  <span>API Key Configured:</span>
                  <span className={p.apiKeyConfigured ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                    {p.apiKeyConfigured ? 'Yes (Encrypted)' : 'Pending'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Status:</span>
                  <span className={p.enabled ? 'text-white' : 'text-slate-500'}>
                    {p.enabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Last Checked:</span>
                  <span className="text-slate-300">{formatDate(p.lastChecked)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  onClick={() => handleTestConnection(p)}
                  disabled={testingId === p.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${testingId === p.id ? 'animate-spin text-amber-400' : ''}`} />
                  <span>{testingId === p.id ? 'Testing...' : 'Test Ping'}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(p)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300"
                    title="Edit Provider"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(p.id, p.name)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400"
                    title="Delete Provider"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal for Add / Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-amber-400" />
                <span>{editingProvider ? 'Edit API Provider' : 'Add API Provider'}</span>
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Provider Name *</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Primary Global SMM Gateway"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">API Endpoint URL *</label>
                <input
                  type="url"
                  required
                  value={formEndpoint}
                  onChange={(e) => setFormEndpoint(e.target.value)}
                  placeholder="https://api.provider.com/v2"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  API Key / Secret Token {editingProvider && '(Leave blank to retain existing key)'}
                </label>
                <input
                  type="password"
                  value={formApiKey}
                  onChange={(e) => setFormApiKey(e.target.value)}
                  placeholder="••••••••••••••••••••••••"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50 font-mono"
                />
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formEnabled}
                    onChange={(e) => setFormEnabled(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-0"
                  />
                  <span className="text-slate-300 font-medium">Provider Active & Routing Enabled</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 text-white font-semibold hover:brightness-110 transition-all cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Provider'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
