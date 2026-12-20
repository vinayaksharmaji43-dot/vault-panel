import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Plus,
  Edit2,
  Trash2,
  Eye,
  Calendar,
  Users,
  SlidersHorizontal,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Power,
  Search,
  X,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { SquareMorphLoader } from '../../components/SquareMorphLoader';
import {
  adminDeleteAnnouncement,
  adminFetchAllAnnouncements,
  adminSaveAnnouncement,
} from '../../lib/announcementApi';
import {
  getAnnouncementLifecycleStatus,
  type AnnouncementAnalyticsSummary,
  type AnnouncementLabel,
  type AnnouncementLifecycleStatus,
  type AnnouncementPriority,
  type PerAnnouncementStat,
  type PopupFrequency,
  type SiteAnnouncement,
} from '../../lib/announcementEngine';
import { uploadFileToSupabase } from '../../lib/supabase';
import { fetchAllUsersForAdmin } from '../../lib/walletApi';
import { formatDate } from '../../lib/formatters';
import { useToast } from '../../components/admin/ToastProvider';
import { AnnouncementTopSlider } from '../../components/AnnouncementTopSlider';
import { AnnouncementPopupModal } from '../../components/AnnouncementPopupModal';
import type { UserProfile } from '../../types/dashboard';

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

interface FormState {
  id?: string;
  title: string;
  message: string;
  imageUrl: string;
  badge: AnnouncementLabel;
  ctaText: string;
  ctaUrl: string;
  showInSlider: boolean;
  showInPopup: boolean;
  popupFrequency: PopupFrequency;
  priority: AnnouncementPriority;
  displayOrder: string;
  targetType: 'all' | 'selected';
  targetUserIds: string[];
  startsAt: string;
  expiresAt: string;
  enabled: boolean;
}

const DEFAULT_FORM: FormState = {
  title: '',
  message: '',
  imageUrl: '',
  badge: 'NEW',
  ctaText: '',
  ctaUrl: '',
  showInSlider: true,
  showInPopup: true,
  popupFrequency: 'once',
  priority: 'normal',
  displayOrder: '10',
  targetType: 'all',
  targetUserIds: [],
  startsAt: '',
  expiresAt: '',
  enabled: true,
};

export const AdminAnnouncementsPage: React.FC = () => {
  const { showToast } = useToast();

  const [announcements, setAnnouncements] = useState<SiteAnnouncement[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [statusTab, setStatusTab] = useState<'all' | AnnouncementLifecycleStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [previewPopupItem, setPreviewPopupItem] = useState<SiteAnnouncement | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [analytics, setAnalytics] = useState<AnnouncementAnalyticsSummary>({
    totalAnnouncements: 0,
    totalEligibleUsers: 0,
    totalViews: 0,
    totalDismissed: 0,
    unseenUsers: 0,
  });
  const [perStats, setPerStats] = useState<Record<string, PerAnnouncementStat>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [annRes, userList] = await Promise.all([
        adminFetchAllAnnouncements(),
        fetchAllUsersForAdmin().catch(() => [] as UserProfile[]),
      ]);
      setAnnouncements(annRes.announcements);
      setAnalytics(annRes.analytics);
      setPerStats(annRes.perAnnouncementStats);
      setUsers(userList);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load announcements.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const lifecycleCounts = useMemo(() => {
    const now = Date.now();
    const counts = { all: announcements.length, active: 0, scheduled: 0, expired: 0, disabled: 0 };
    for (const item of announcements) {
      counts[getAnnouncementLifecycleStatus(item, now)]++;
    }
    return counts;
  }, [announcements]);

  const filteredAnnouncements = useMemo(() => {
    const now = Date.now();
    const q = searchTerm.trim().toLowerCase();
    return announcements.filter((a) => {
      const st = getAnnouncementLifecycleStatus(a, now);
      if (statusTab !== 'all' && st !== statusTab) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
      );
    });
  }, [announcements, statusTab, searchTerm]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 60);
    return users
      .filter(
        (u) =>
          (u.email || '').toLowerCase().includes(q) ||
          (u.displayName || '').toLowerCase().includes(q) ||
          u.uid.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [users, userSearch]);

  const livePreviewAnnouncement: SiteAnnouncement = useMemo(
    () => ({
      id: form.id || 'PREVIEW',
      title: form.title.trim() || 'Preview Announcement Headline',
      message:
        form.message.trim() ||
        'This live preview shows how your announcement looks in the top slider and popup modal.',
      imageUrl: form.imageUrl.trim() || undefined,
      badge: form.badge,
      ctaText: form.ctaText.trim() || undefined,
      ctaUrl: form.ctaUrl.trim() || undefined,
      showInSlider: form.showInSlider,
      showInPopup: form.showInPopup,
      popupFrequency: form.popupFrequency,
      priority: form.priority,
      displayOrder: Number(form.displayOrder) || 10,
      targetType: form.targetType,
      targetUserIds: form.targetUserIds,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      enabled: form.enabled,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [form]
  );

  const openCreateForm = () => {
    setForm(DEFAULT_FORM);
    setUserSearch('');
    setEditorOpen(true);
  };

  const openEditForm = (item: SiteAnnouncement) => {
    setForm({
      id: item.id,
      title: item.title,
      message: item.message,
      imageUrl: item.imageUrl || '',
      badge: item.badge || 'NONE',
      ctaText: item.ctaText || '',
      ctaUrl: item.ctaUrl || '',
      showInSlider: item.showInSlider,
      showInPopup: item.showInPopup,
      popupFrequency: item.popupFrequency || 'once',
      priority: item.priority || 'normal',
      displayOrder: String(item.displayOrder ?? 10),
      targetType: item.targetType || 'all',
      targetUserIds: item.targetUserIds || [],
      startsAt: toDatetimeLocalValue(item.startsAt),
      expiresAt: toDatetimeLocalValue(item.expiresAt),
      enabled: item.enabled,
    });
    setUserSearch('');
    setEditorOpen(true);
  };

  const handleToggleUser = (uid: string) => {
    setForm((prev) => {
      const exists = prev.targetUserIds.includes(uid);
      return {
        ...prev,
        targetUserIds: exists
          ? prev.targetUserIds.filter((id) => id !== uid)
          : [...prev.targetUserIds, uid],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      showToast('warning', 'Title and message are required.');
      return;
    }
    if (form.targetType === 'selected' && form.targetUserIds.length === 0) {
      showToast('warning', 'Select at least one target user or switch to All Users.');
      return;
    }

    setSaving(true);
    try {
      const res = await adminSaveAnnouncement({
        id: form.id,
        title: form.title.trim(),
        message: form.message.trim(),
        imageUrl: form.imageUrl.trim() || undefined,
        badge: form.badge,
        ctaText: form.ctaText.trim() || undefined,
        ctaUrl: form.ctaUrl.trim() || undefined,
        showInSlider: form.showInSlider,
        showInPopup: form.showInPopup,
        popupFrequency: form.popupFrequency,
        priority: form.priority,
        displayOrder: Number(form.displayOrder) || 10,
        targetType: form.targetType,
        targetUserIds: form.targetUserIds,
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        enabled: form.enabled,
      });
      setAnnouncements(res.announcements);
      setEditorOpen(false);
      showToast('success', form.id ? 'Announcement updated!' : 'Announcement published!');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save announcement.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickPatch = async (
    item: SiteAnnouncement,
    patch: Partial<Pick<SiteAnnouncement, 'enabled' | 'showInSlider' | 'showInPopup'>>
  ) => {
    setTogglingId(item.id);
    try {
      const res = await adminSaveAnnouncement({
        ...item,
        ...patch,
      });
      setAnnouncements(res.announcements);
      showToast('success', 'Announcement updated.');
    } catch (err: any) {
      showToast('error', err?.message || 'Update failed.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (item: SiteAnnouncement) => {
    if (!confirm(`Delete announcement "${item.title}"? This action cannot be undone.`)) {
      return;
    }
    setDeletingId(item.id);
    try {
      const updated = await adminDeleteAnnouncement(item.id);
      setAnnouncements(updated);
      showToast('success', 'Announcement deleted.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete announcement.');
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusBadge = (status: AnnouncementLifecycleStatus) => {
    switch (status) {
      case 'active':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'scheduled':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'expired':
        return 'bg-slate-700/60 text-slate-300 border-slate-600/50';
      case 'disabled':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/25">
              <Megaphone className="w-4.5 h-4.5 text-white" />
            </span>
            <span>Announcement Management</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Control website top slider announcements, glassmorphism popups, scheduling, priority, and target audiences
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="btn-shimmer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-xs sm:text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Announcement</span>
          </button>
        </div>
      </div>

      {/* Announcement Analytics Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Announcements', value: analytics.totalAnnouncements, tone: 'text-white border-slate-800' },
          { label: 'Eligible Users', value: analytics.totalEligibleUsers, tone: 'text-cyan-300 border-cyan-500/25' },
          { label: 'Total Views', value: analytics.totalViews, tone: 'text-[#9AA8FF] border-[#5265FF]/30' },
          { label: 'Total Dismissed', value: analytics.totalDismissed, tone: 'text-emerald-300 border-emerald-500/25' },
          { label: 'Unseen Users', value: analytics.unseenUsers, tone: 'text-amber-300 border-amber-500/25' },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`p-3.5 rounded-2xl bg-slate-900/65 border ${stat.tone} space-y-1`}
          >
            <div className="text-[11px] font-medium text-slate-400">{stat.label}</div>
            <div className="text-xl font-bold">{loading ? '—' : stat.value}</div>
          </div>
        ))}
      </div>

      {/* Status Filter Tabs & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'all', label: 'All', count: lifecycleCounts.all },
              { key: 'active', label: 'Active', count: lifecycleCounts.active },
              { key: 'scheduled', label: 'Scheduled', count: lifecycleCounts.scheduled },
              { key: 'expired', label: 'Expired', count: lifecycleCounts.expired },
              { key: 'disabled', label: 'Disabled', count: lifecycleCounts.disabled },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                statusTab === tab.key
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-400/40 shadow-md shadow-blue-600/20'
                  : 'bg-slate-900/70 text-slate-400 hover:text-white border-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  statusTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search announcements..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
          />
        </div>
      </div>

      {/* Announcements List */}
      {loading ? (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-10 text-center text-sm text-slate-400">
          Loading announcements...
        </div>
      ) : filteredAnnouncements.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-12 text-center space-y-3">
          <Megaphone className="w-10 h-10 text-blue-400/60 mx-auto" />
          <h3 className="text-base font-bold text-white">No announcements found</h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            Create your first blue-themed announcement to display in the top slider, popup modal, or both.
          </p>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-xs font-bold text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Announcement</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredAnnouncements.map((item) => {
            const lifecycle = getAnnouncementLifecycleStatus(item);
            const busy = togglingId === item.id || deletingId === item.id;

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900/70 border border-slate-800 hover:border-blue-500/35 p-5 transition-all space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${getStatusBadge(
                          lifecycle
                        )}`}
                      >
                        {lifecycle}
                      </span>
                      {item.badge !== 'NONE' && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-blue-500/20 text-cyan-200 border border-blue-400/40">
                          {item.badge}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-400">
                        Order #{item.displayOrder}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[10px] uppercase font-semibold text-indigo-300">
                        Priority: {item.priority}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[10px] text-slate-300">
                        <Users className="w-3 h-3 text-blue-400" />
                        {item.targetType === 'all'
                          ? 'All Users'
                          : `${item.targetUserIds.length} Selected User(s)`}
                      </span>
                      {perStats[item.id] && (
                        <>
                          <span className="px-2 py-0.5 rounded-md bg-[#2B3BFF]/15 border border-[#5265FF]/35 text-[10px] font-semibold text-[#9AA8FF]">
                            Views: {perStats[item.id].views}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-semibold text-emerald-300">
                            Dismissed: {perStats[item.id].dismissals}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-[10px] font-semibold text-amber-300">
                            Unseen: {perStats[item.id].unseenCount}
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="text-base font-bold text-white break-words">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed break-words">
                      {item.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-400 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-blue-400" />
                        Starts: {item.startsAt ? formatDate(item.startsAt) : 'Immediately'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-indigo-400" />
                        Expires: {item.expiresAt ? formatDate(item.expiresAt) : 'Never'}
                      </span>
                      {item.showInPopup && (
                        <span>Popup Frequency: {item.popupFrequency.replace('_', ' ')}</span>
                      )}
                      {item.ctaText && item.ctaUrl && (
                        <span className="text-cyan-300 font-medium">
                          CTA: {item.ctaText} → {item.ctaUrl}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Independent Controls & Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleQuickPatch(item, { showInSlider: !item.showInSlider })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                        item.showInSlider
                          ? 'bg-blue-500/20 text-blue-200 border-blue-400/40'
                          : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                      }`}
                    >
                      Top Slider: {item.showInSlider ? 'ON' : 'OFF'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleQuickPatch(item, { showInPopup: !item.showInPopup })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                        item.showInPopup
                          ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40'
                          : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                      }`}
                    >
                      Popup: {item.showInPopup ? 'ON' : 'OFF'}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickPatch(item, { enabled: !item.enabled })}
                      title={item.enabled ? 'Disable announcement' : 'Enable announcement'}
                      className={`p-2 rounded-xl border transition-all cursor-pointer ${
                        item.enabled
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPreviewPopupItem(item)}
                      title="Preview popup"
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      title="Edit announcement"
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-300 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(item)}
                      title="Delete announcement"
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {deletingId === item.id ? (
                        <SquareMorphLoader className="w-4 h-4" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal with Live Preview */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-4xl bg-slate-900 border border-blue-500/30 rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col animate-modal-in">
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-blue-400" />
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {form.id ? 'Edit Announcement' : 'Create New Announcement'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-6 text-xs">
              {/* Live Top Slider Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-300 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Live Preview Before Publishing</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewPopupItem(livePreviewAnnouncement)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/35 text-blue-200 font-semibold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Popup Modal</span>
                  </button>
                </div>
                <div className="rounded-xl overflow-hidden border border-blue-400/25">
                  {form.showInSlider ? (
                    <AnnouncementTopSlider previewItems={[livePreviewAnnouncement]} />
                  ) : (
                    <div className="px-4 py-2.5 bg-slate-950 text-slate-500 text-center">
                      Top Slider is disabled for this announcement
                    </div>
                  )}
                </div>
              </div>

              {/* Core Text Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Announcement Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g., Instant UPI Deposits Now Live 24/7"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Badge Label
                  </label>
                  <select
                    value={form.badge}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, badge: e.target.value as AnnouncementLabel }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="NONE">No Label</option>
                    <option value="NEW">NEW</option>
                    <option value="IMPORTANT">IMPORTANT</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  Description / Message *
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Enter clear announcement details shown in the slider and popup..."
                  className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Optional CTA & Banner Image */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Optional CTA Button Text
                  </label>
                  <input
                    type="text"
                    value={form.ctaText}
                    onChange={(e) => setForm((f) => ({ ...f, ctaText: e.target.value }))}
                    placeholder="e.g., Explore Services"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Optional CTA Link (Route or URL)
                  </label>
                  <input
                    type="text"
                    value={form.ctaUrl}
                    onChange={(e) => setForm((f) => ({ ...f, ctaUrl: e.target.value }))}
                    placeholder="e.g., /dashboard/services or https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  Optional Banner Image (URL or Upload)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))}
                    placeholder="https://... (optional banner image)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      disabled={uploadingImage}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploadingImage(true);
                        try {
                          const res = await uploadFileToSupabase(file, {
                            bucket: 'vault-assets',
                            folder: 'announcements',
                            allowedTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
                            maxSizeBytes: 5 * 1024 * 1024,
                          });
                          if (res.error && res.url.startsWith('blob:')) {
                            showToast('error', res.error);
                          } else {
                            setForm((f) => ({ ...f, imageUrl: res.url }));
                            showToast('success', 'Banner image uploaded.');
                          }
                        } catch (err: any) {
                          showToast('error', err?.message || 'Image upload failed');
                        } finally {
                          setUploadingImage(false);
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Display Channels & Priority */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
                <div className="flex items-center gap-2 text-slate-200 font-bold">
                  <SlidersHorizontal className="w-4 h-4 text-blue-400" />
                  <span>Visibility, Priority &amp; Popup Frequency</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="font-semibold text-white">Top Announcement Slider</span>
                    <input
                      type="checkbox"
                      checked={form.showInSlider}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, showInSlider: e.target.checked }))
                      }
                      className="w-4 h-4 accent-blue-500"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="font-semibold text-white">Announcement Popup</span>
                    <input
                      type="checkbox"
                      checked={form.showInPopup}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, showInPopup: e.target.checked }))
                      }
                      className="w-4 h-4 accent-blue-500"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <span className="font-semibold text-white">Announcement Enabled</span>
                    <input
                      type="checkbox"
                      checked={form.enabled}
                      onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                      className="w-4 h-4 accent-emerald-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1.5">
                      Popup Frequency
                    </label>
                    <select
                      value={form.popupFrequency}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          popupFrequency: e.target.value as PopupFrequency,
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white"
                    >
                      <option value="once">Once per user (remember dismissed)</option>
                      <option value="daily">Once every 24 hours</option>
                      <option value="every_session">Once per browser session</option>
                      <option value="always">Every visit</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1.5">Priority</label>
                    <select
                      value={form.priority}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          priority: e.target.value as AnnouncementPriority,
                        }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white"
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1.5">
                      Display Order (lower = first)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={form.displayOrder}
                      onChange={(e) => setForm((f) => ({ ...f, displayOrder: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Scheduling */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Start Date &amp; Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1.5">
                    Expiry Date &amp; Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  />
                </div>
              </div>

              {/* Target Audience */}
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <label className="block text-slate-200 font-bold">Target Audience</label>
                <div className="flex flex-wrap gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="annTargetType"
                      checked={form.targetType === 'all'}
                      onChange={() => setForm((f) => ({ ...f, targetType: 'all' }))}
                      className="accent-blue-500"
                    />
                    <span className="text-white font-semibold">All Users &amp; Visitors</span>
                  </label>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="annTargetType"
                      checked={form.targetType === 'selected'}
                      onChange={() => setForm((f) => ({ ...f, targetType: 'selected' }))}
                      className="accent-blue-500"
                    />
                    <span className="text-white font-semibold">Selected Users Only</span>
                  </label>
                </div>

                {form.targetType === 'selected' && (
                  <div className="space-y-2.5 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search users by email, name, or UID..."
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-white placeholder-slate-500"
                      />
                      <span className="text-[11px] font-semibold text-blue-300 shrink-0">
                        {form.targetUserIds.length} selected
                      </span>
                    </div>
                    <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 divide-y divide-slate-800/70">
                      {filteredUsers.length === 0 ? (
                        <div className="p-4 text-center text-slate-500">No matching users.</div>
                      ) : (
                        filteredUsers.map((u) => {
                          const checked = form.targetUserIds.includes(u.uid);
                          return (
                            <label
                              key={u.uid}
                              className="flex items-center justify-between gap-3 px-3.5 py-2 hover:bg-slate-800/60 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-white font-medium truncate">
                                  {u.displayName || 'Vault User'}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono truncate">
                                  {u.email || u.uid}
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleUser(u.uid)}
                                className="w-4 h-4 accent-blue-500 shrink-0"
                              />
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {!form.showInSlider && !form.showInPopup && (
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>
                    Both Top Slider and Popup are OFF — this announcement will only appear in the Notification Center until enabled.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-shimmer inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-bold shadow-lg shadow-blue-600/25 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <SquareMorphLoader className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{saving ? 'Saving...' : form.id ? 'Update Announcement' : 'Publish Announcement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Popup Preview Modal */}
      <AnnouncementPopupModal
        previewAnnouncement={previewPopupItem}
        onClosePreview={() => setPreviewPopupItem(null)}
      />
    </div>
  );
};
