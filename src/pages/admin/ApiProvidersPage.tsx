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
  ShieldCheck,
  Database,
  RotateCcw,
  Download,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import {
  getApiProviders,
  saveApiProvider,
  deleteApiProvider,
  testApiProviderConnection,
  type ApiProvider,
} from '../../lib/supabaseDb';
import { triggerServerCatalogSync } from '../../lib/servicesManager';
import { useAuth } from '../../context/AuthContext';
import { formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';

export const ApiProvidersPage: React.FC = () => {
  const [providers, setProviders] = useState<ApiProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<ApiProvider | null>(null);

  // Form states (preserved on failure)
  const [formName, setFormName] = useState('');
  const [formEndpoint, setFormEndpoint] = useState('');
  const [formApiKey, setFormApiKey] = useState('');
  const [formEnabled, setFormEnabled] = useState(true);

  // Operation states
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [storageSource, setStorageSource] = useState<'supabase' | 'fallback'>('supabase');

  const { user } = useAuth();
  const { showToast } = useToast();

  const fetchProviders = async () => {
    setLoading(true);
    try {
      const list = await getApiProviders();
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
    setSaveError(null);
    setModalOpen(true);
  };

  const openEditModal = (p: ApiProvider) => {
    setEditingProvider(p);
    setFormName(p.name);
    setFormEndpoint(p.api_url);
    setFormApiKey(''); // Keep secret reference secure
    setFormEnabled(p.status === 'active');
    setSaveError(null);
    setModalOpen(true);
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaveError(null);

    // 1. Validation
    if (!formName.trim() || formName.trim().length < 2) {
      setSaveError('Provider name must be at least 2 characters long.');
      return;
    }

    if (!formEndpoint.trim()) {
      setSaveError('API Endpoint URL is required.');
      return;
    }

    try {
      const url = new URL(formEndpoint.trim());
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('URL must start with http:// or https://');
      }
    } catch {
      setSaveError('Please enter a valid HTTP/HTTPS endpoint URL (e.g. https://api.smmhub.com/v2).');
      return;
    }

    // 2. Immediate visual saving state
    setSaving(true);

    try {
      const result = await saveApiProvider(
        {
          id: editingProvider?.id,
          name: formName,
          api_url: formEndpoint,
          api_key: formApiKey,
          status: formEnabled ? 'active' : 'inactive',
        },
        providers
      );

      // 3. Handle save failure without discarding form input
      if (!result.success || !result.data) {
        setSaveError(result.error || 'Failed to persist provider in database.');
        showToast('error', result.error || 'Database save rejected.');
        return;
      }

      // 4. Success confirmation and in-place state update
      setStorageSource(result.source === 'supabase' ? 'supabase' : 'fallback');
      showToast(
        'success',
        editingProvider
          ? `Provider "${result.data.name}" updated successfully.`
          : `Provider "${result.data.name}" registered in Supabase.`
      );

      // Update UI without full page refresh
      setProviders((prev) => {
        if (editingProvider) {
          return prev.map((p) => (p.id === result.data!.id ? result.data! : p));
        }
        return [result.data!, ...prev];
      });

      // Close modal on confirmed success
      setModalOpen(false);
      setSaveError(null);
    } catch (err: any) {
      console.error('[ApiProviders] Save error:', err);
      setSaveError(err.message || 'An unexpected error occurred while saving.');
      showToast('error', 'Save failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (p: ApiProvider) => {
    setTestingId(p.id);
    try {
      const result = await testApiProviderConnection(p);

      setProviders((prev) =>
        prev.map((item) =>
          item.id === p.id
            ? {
                ...item,
                connection_status: result.status,
                last_checked: new Date().toISOString(),
                error_message: result.status === 'error' ? result.message : null,
              }
            : item
        )
      );

      if (result.status === 'connected') {
        showToast('success', `Connection to "${p.name}" verified: ${result.message}`);
      } else {
        showToast('warning', `Connection warning: ${result.message}`);
      }
    } catch (err: any) {
      showToast('error', `Connection test failed: ${err.message}`);
    } finally {
      setTestingId(null);
    }
  };

  const handleSyncProvider = async (p: ApiProvider) => {
    const isSmmVault =
      p.api_url.includes('smmvault.in') || p.name.toLowerCase().includes('smmvault');
    const isPrimeSmm =
      p.api_url.includes('primesmm.org') || p.name.toLowerCase().includes('primesmm');
    const isNotPanel =
      p.api_url.includes('notpanel.com') || p.name.toLowerCase().includes('notpanel');
    if (!isSmmVault && !isPrimeSmm && !isNotPanel) {
      showToast('info', 'Direct server catalog sync is configured for NotPanel, PrimeSMM, and SMMVault.');
      return;
    }

    setSyncingId(p.id);
    try {
      const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;
      const res = await triggerServerCatalogSync(
        idToken,
        isSmmVault ? 'smmvault' : isPrimeSmm ? 'primesmm' : 'notpanel'
      );
      if (res.serverSupported && res.success) {
        showToast('success', res.message || `Synced services from "${p.name}".`);
      } else {
        showToast('warning', res.message || `Unable to sync "${p.name}" from this host.`);
      }
    } catch (err: any) {
      showToast('error', `Sync failed for "${p.name}": ${err.message}`);
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete API Provider "${name}"? Historical logs will be preserved.`)) return;
    try {
      await deleteApiProvider(id);
      showToast('success', `Provider "${name}" deleted.`);
      setProviders((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      showToast('error', 'Delete failed: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-white tracking-tight">API Providers</h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Database className="w-3 h-3" />
              Supabase PostgreSQL ({storageSource === 'supabase' ? 'Direct' : 'Sync'})
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Manage external upstream SMM, fulfillment gateways, and automated service providers
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={fetchProviders}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs font-semibold text-slate-300 transition-all cursor-pointer"
            title="Refresh Providers"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            onClick={openCreateModal}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500 hover:from-amber-500 hover:to-orange-400 text-xs font-semibold text-white shadow-lg shadow-amber-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Provider</span>
          </button>
        </div>
      </div>

      {/* Security notice & Schema info */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-400 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-200">Centralized Supabase Database:</span> All provider configurations, endpoints, and health telemetry are persisted directly in Supabase PostgreSQL (`public.api_providers`).
          </div>
        </div>
        <div className="text-[11px] text-slate-500 font-mono">
          Total Providers: <span className="text-white font-bold">{providers.length}</span>
        </div>
      </div>

      {/* Providers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-16 text-center text-slate-500 text-sm">
            <div className="flex items-center justify-center gap-2 text-slate-400">
              <SquareMorphLoader className="w-5 h-5 text-amber-400" />
              Loading API providers from Supabase...
            </div>
          </div>
        ) : providers.length === 0 ? (
          <div className="col-span-full py-16 text-center text-slate-500 text-sm rounded-2xl bg-slate-900/40 border border-slate-800">
            <Globe className="w-8 h-8 text-slate-600 mx-auto mb-2" />
            <p className="font-medium text-slate-300">No API providers configured yet.</p>
            <p className="text-xs text-slate-500 mt-1">Click "Add Provider" above to connect your first upstream service.</p>
          </div>
        ) : (
          providers.map((p) => (
            <div
              key={p.id}
              className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 hover:border-slate-700/80 transition-all space-y-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                        p.api_url.includes('smmvault.in')
                          ? 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30'
                          : p.api_url.includes('primesmm.org')
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      }`}
                    >
                      {p.api_url.includes('smmvault.in')
                        ? 'Server 3'
                        : p.api_url.includes('primesmm.org')
                        ? 'Server 2'
                        : 'Server 1'}
                    </span>
                    <h3 className="font-bold text-white text-base truncate">{p.name}</h3>
                  </div>
                  <div className="text-xs font-mono text-slate-400 truncate max-w-[240px] mt-1" title={p.api_url}>
                    {p.api_url}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider flex-shrink-0 ${
                    p.connection_status === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : p.connection_status === 'error'
                      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  }`}
                >
                  {p.connection_status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-400 border-t border-slate-800/80 pt-3">
                <div className="flex justify-between">
                  <span>Routing Status:</span>
                  <span className={p.status === 'active' ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                    {p.status === 'active' ? 'Active' : 'Disabled'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>API Key Reference:</span>
                  <span className="text-slate-300 font-mono text-[11px]">
                    {p.api_credentials_ref || 'Secured in Backend'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Last Checked:</span>
                  <span className="text-slate-300">{formatDate(p.last_checked)}</span>
                </div>
                {p.error_message && (
                  <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-300 mt-1">
                    {p.error_message}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleTestConnection(p)}
                    disabled={testingId === p.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 hover:text-white transition-all cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${testingId === p.id ? 'animate-spin text-amber-400' : ''}`} />
                    <span>{testingId === p.id ? 'Testing...' : 'Test Connection'}</span>
                  </button>
                  {(p.api_url.includes('primesmm.org') ||
                    p.api_url.includes('notpanel.com') ||
                    p.api_url.includes('smmvault.in')) && (
                    <button
                      onClick={() => handleSyncProvider(p)}
                      disabled={syncingId === p.id}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/30 text-xs font-semibold text-indigo-300 hover:text-white transition-all cursor-pointer disabled:opacity-60"
                      title={`Sync services from ${p.name}`}
                    >
                      <Download className={`w-3 h-3 ${syncingId === p.id ? 'animate-bounce text-cyan-300' : ''}`} />
                      <span>{syncingId === p.id ? 'Syncing...' : 'Sync'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(p)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer transition-colors"
                    title="Edit Provider"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(p.id, p.name)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400 cursor-pointer transition-colors"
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

      {/* Modal for Add / Edit with Instant Save Feedback */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-amber-400" />
                <span>{editingProvider ? 'Edit API Provider' : 'Add API Provider'}</span>
              </h2>
              <button
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error Banner with preserved inputs */}
            {saveError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSave()}
                  disabled={saving}
                  className="text-amber-400 hover:underline flex items-center gap-1 font-semibold text-[11px] flex-shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry
                </button>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Provider Name *
                </label>
                <input
                  type="text"
                  required
                  disabled={saving}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g., Primary Global SMM Gateway"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  API Endpoint URL *
                </label>
                <input
                  type="url"
                  required
                  disabled={saving}
                  value={formEndpoint}
                  onChange={(e) => setFormEndpoint(e.target.value)}
                  placeholder="https://api.provider.com/v2"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50 font-mono disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  API Secret Token / Key {editingProvider && '(Leave blank to retain existing key)'}
                </label>
                <input
                  type="password"
                  disabled={saving}
                  value={formApiKey}
                  onChange={(e) => setFormApiKey(e.target.value)}
                  placeholder="••••••••••••••••••••••••"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500/50 font-mono disabled:opacity-60"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Credentials are cryptographically handled through backend secrets and never stored in plain-text client state.
                </p>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={formEnabled}
                    onChange={(e) => setFormEnabled(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-amber-500 focus:ring-0"
                  />
                  <span className="text-slate-300 font-medium">Provider Active & Routing Enabled</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-400 text-white font-semibold text-xs shadow-md shadow-amber-600/20 transition-all cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <>
                      <SquareMorphLoader className="w-3.5 h-3.5" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>{editingProvider ? 'Update Provider' : 'Save Provider'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
