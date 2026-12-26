import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Compass,
  Eye,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  fetchAdminTutorialConfig,
  saveAdminTutorialConfig,
} from '../../lib/tutorialApi';
import {
  getDefaultTutorialConfig,
  type TutorialConfig,
  type TutorialPlacement,
  type TutorialStep,
} from '../../lib/tutorialEngine';
import { useToast } from '../../components/admin/ToastProvider';
import { WebsiteTutorial } from '../../components/dashboard/WebsiteTutorial';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';

const KNOWN_SELECTOR_PRESETS: Array<{ label: string; selector: string }> = [
  { label: 'Centered Modal (No target)', selector: '' },
  { label: 'Wallet Balance (Header)', selector: '[data-tour="wallet-balance"]' },
  { label: 'Add Funds (Quick Action)', selector: '[data-tour="add-funds"]' },
  { label: 'All Services (Quick Action)', selector: '[data-tour="all-services"]' },
  {
    label: 'Service Details / Categories',
    selector: '[data-tour="service-details"], [data-tour="popular-categories"]',
  },
  {
    label: 'New Order / Quick Search',
    selector: '[data-tour="new-order"], [data-tour="quick-search"]',
  },
  { label: 'My Orders (Quick Action)', selector: '[data-tour="my-orders"]' },
  { label: 'Recent Orders & Statuses', selector: '[data-tour="recent-orders"]' },
  { label: 'Help & Support Section', selector: '[data-tour="support-help"]' },
  { label: 'User Profile (Header)', selector: '[data-tour="user-profile"]' },
];

export const TutorialManagementPage: React.FC = () => {
  const { showToast } = useToast();
  const [config, setConfig] = useState<TutorialConfig>(() => getDefaultTutorialConfig());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const loaded = await fetchAdminTutorialConfig();
        if (active) {
          setConfig(loaded);
          setDirty(false);
        }
      } catch (err) {
        if (active) {
          setError((err as Error)?.message || 'Failed to load tutorial configuration.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const updateStep = (index: number, patch: Partial<TutorialStep>) => {
    setConfig((prev) => {
      const nextSteps = prev.steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...prev, steps: nextSteps };
    });
    setDirty(true);
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= config.steps.length) return;
    setConfig((prev) => {
      const next = [...prev.steps];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, steps: next };
    });
    setDirty(true);
  };

  const addStep = () => {
    const newId = `step-${Date.now().toString(36)}`;
    const newStep: TutorialStep = {
      id: newId,
      title: 'New Tutorial Step',
      description: 'Explain this feature in simple English or Hinglish.',
      selector: '',
      placement: 'auto',
      route: '/dashboard',
      enabled: true,
    };
    setConfig((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep],
    }));
    setDirty(true);
  };

  const deleteStep = (index: number) => {
    if (config.steps.length <= 1) {
      showToast('error', 'At least one tutorial step must remain.');
      return;
    }
    setConfig((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== index),
    }));
    setDirty(true);
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultTutorialConfig();
    setConfig((prev) => ({
      ...defaults,
      version: prev.version,
    }));
    setDirty(true);
    showToast('info', 'Default steps loaded. Click Save & Publish to apply.');
  };

  const handleSavePublish = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: TutorialConfig = {
        ...config,
        version: (config.version || 1) + 1,
        updatedAt: new Date().toISOString(),
      };
      const saved = await saveAdminTutorialConfig(payload);
      setConfig(saved);
      setDirty(false);
      showToast('success', 'Tutorial changes published live for all users!');
    } catch (err) {
      const msg = (err as Error)?.message || 'Failed to publish tutorial changes.';
      setError(msg);
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[40vh]">
        <div className="flex flex-col items-center gap-3 text-xs font-semibold text-slate-400">
          <SquareMorphLoader className="w-7 h-7 text-cyan-400" label="Loading tutorial settings" />
          <span>Loading tutorial configuration...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300 mb-1">
            <Compass className="w-4 h-4" />
            <span>Interactive Onboarding</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">Tutorial Management</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Configure the first-login walkthrough, edit step content, reorder steps, and publish live without redeploying.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-xs font-bold text-indigo-200 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview Tutorial</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSavePublish()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 disabled:opacity-60 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Publishing...' : 'Save & Publish'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {dirty && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-3">
          <span>You have unpublished changes. Preview or click &ldquo;Save &amp; Publish&rdquo; to push them live.</span>
          <span className="font-mono text-[11px] text-amber-300 shrink-0">Unsaved</span>
        </div>
      )}

      {/* Global Enable / Disable Card */}
      <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-white">
              First-Login Automatic Tutorial
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                config.enabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {config.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            When enabled, new users automatically see the interactive walkthrough after their first login. Users can still replay from Help &rarr; Website Guide anytime.
          </p>
        </div>

        <label className="inline-flex items-center gap-3 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => {
              setConfig((prev) => ({ ...prev, enabled: e.target.checked }));
              setDirty(true);
            }}
            className="w-5 h-5 accent-cyan-500 cursor-pointer"
          />
          <span className="text-xs font-bold text-slate-200">
            {config.enabled ? 'Active' : 'Paused'}
          </span>
        </label>
      </div>

      {/* Steps List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">
              Tutorial Steps ({config.steps.length})
            </h3>
            <p className="text-xs text-slate-400">
              Steps whose target selector is missing on a user&apos;s screen are automatically skipped without breaking the UI.
            </p>
          </div>

          <button
            type="button"
            onClick={addStep}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-bold text-emerald-200 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Step</span>
          </button>
        </div>

        <div className="space-y-3">
          {config.steps.map((step, idx) => (
            <div
              key={step.id}
              className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-all ${
                step.enabled === false
                  ? 'bg-slate-950/50 border-slate-800/60 opacity-70'
                  : 'bg-slate-900/75 border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-400/30 text-xs font-extrabold text-cyan-300 flex items-center justify-center">
                    {idx + 1}
                  </span>
                  <span className="font-mono text-xs text-slate-400">{step.id}</span>
                  {step.enabled !== false && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                      <CheckCircle2 className="w-3 h-3" />
                      Active
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-semibold text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={step.enabled !== false}
                      onChange={(e) => updateStep(idx, { enabled: e.target.checked })}
                      className="accent-cyan-500 cursor-pointer"
                    />
                    <span>Show</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => moveStep(idx, -1)}
                    disabled={idx === 0}
                    title="Move Up"
                    className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => moveStep(idx, 1)}
                    disabled={idx === config.steps.length - 1}
                    title="Move Down"
                    className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 disabled:opacity-35 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteStep(idx)}
                    title="Delete Step"
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Step Title
                  </label>
                  <input
                    type="text"
                    value={step.title}
                    maxLength={120}
                    onChange={(e) => updateStep(idx, { title: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400/60 text-xs sm:text-sm text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Tooltip Placement
                  </label>
                  <select
                    value={step.placement || 'auto'}
                    onChange={(e) =>
                      updateStep(idx, { placement: e.target.value as TutorialPlacement })
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400/60 text-xs sm:text-sm text-white focus:outline-none"
                  >
                    <option value="auto">Auto (Smart Fit)</option>
                    <option value="bottom">Bottom</option>
                    <option value="top">Top</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="center">Center Modal (No Highlight)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Description (English / Hinglish)
                </label>
                <textarea
                  rows={2}
                  value={step.description}
                  maxLength={600}
                  onChange={(e) => updateStep(idx, { description: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400/60 text-xs sm:text-sm text-slate-200 focus:outline-none resize-y"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Target Element CSS Selector
                  </label>
                  <input
                    type="text"
                    value={step.selector}
                    maxLength={240}
                    placeholder='e.g. [data-tour="wallet-balance"] or leave blank for center'
                    onChange={(e) => updateStep(idx, { selector: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400/60 text-xs font-mono text-cyan-300 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Quick Selector Preset
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '__none__') {
                        updateStep(idx, {
                          selector: val,
                          placement: val === '' ? 'center' : step.placement === 'center' ? 'auto' : step.placement,
                        });
                      }
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-400/60 text-xs text-slate-300 focus:outline-none"
                  >
                    <option value="__none__">Choose a known page element...</option>
                    {KNOWN_SELECTOR_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.selector}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Preview Modal */}
      <WebsiteTutorial
        isOpen={previewOpen}
        steps={config.steps}
        isPreview
        onComplete={() => setPreviewOpen(false)}
        onSkip={() => setPreviewOpen(false)}
      />
    </div>
  );
};
