import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Megaphone,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  dismissAnnouncement,
  fetchActiveAnnouncements,
  getLocalDismissedStorageKey,
  getSessionDismissedSet,
  markLoginAnnouncementSeenThisSession,
  recordAnnouncementView,
} from '../lib/announcementApi';
import {
  shouldShowPopupAnnouncement,
  type SiteAnnouncement,
} from '../lib/announcementEngine';
import { getBadgePillStyle } from './AnnouncementTopSlider';

interface AnnouncementPopupModalProps {
  /** Optional preview announcement (used inside Admin Preview modal) */
  previewAnnouncement?: SiteAnnouncement | null;
  onClosePreview?: () => void;
  /** Optional forced announcement triggered manually (e.g. clicked from top slider) */
  forcedAnnouncement?: SiteAnnouncement | null;
  onCloseForced?: () => void;
  /** Defer auto-showing announcement popups while a higher-priority login modal is open */
  deferAutoPopups?: boolean;
  /** When true (dashboard), show active announcement once per login session and route to All Services on close/skip */
  loginAnnouncementMode?: boolean;
  onAfterDismissToServices?: () => void;
}

export const AnnouncementPopupModal: React.FC<AnnouncementPopupModalProps> = ({
  previewAnnouncement,
  onClosePreview,
  forcedAnnouncement,
  onCloseForced,
  deferAutoPopups = false,
  loginAnnouncementMode = false,
  onAfterDismissToServices,
}) => {
  const { user, loading: authLoading, checkingRegistration, needsRegistration } = useAuth();
  const [queue, setQueue] = useState<SiteAnnouncement[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (previewAnnouncement || forcedAnnouncement) return;
    if (loginAnnouncementMode && (authLoading || checkingRegistration || needsRegistration || !user?.uid)) {
      return;
    }
    let mounted = true;

    const loadPopups = async (force = false) => {
      const uid = user?.uid || null;
      const { announcements, dismissedMap } = await fetchActiveAnnouncements({
        force,
        userId: uid,
      });
      if (!mounted) return;
      const sessionSet = getSessionDismissedSet(uid);
      const pending = announcements.filter((a) =>
        shouldShowPopupAnnouncement(a, dismissedMap[a.id], sessionSet)
      );
      setQueue(pending);
      setCurrentIndex(0);
    };

    const timer = window.setTimeout(() => {
      void loadPopups(false);
    }, 280);

    const onUpdated = () => void loadPopups(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === getLocalDismissedStorageKey(user?.uid || null)) {
        void loadPopups(false);
      }
    };
    window.addEventListener('vault:announcements-updated', onUpdated);
    window.addEventListener('storage', onStorage);
    return () => {
      mounted = false;
      window.clearTimeout(timer);
      window.removeEventListener('vault:announcements-updated', onUpdated);
      window.removeEventListener('storage', onStorage);
    };
  }, [
    previewAnnouncement,
    forcedAnnouncement,
    user?.uid,
    loginAnnouncementMode,
    authLoading,
    checkingRegistration,
    needsRegistration,
  ]);

  const activeList = useMemo(() => {
    if (previewAnnouncement) return [previewAnnouncement];
    if (forcedAnnouncement) return [forcedAnnouncement];
    if (deferAutoPopups) return [];
    return queue;
  }, [previewAnnouncement, forcedAnnouncement, deferAutoPopups, queue]);

  const safeIdx = activeList.length > 0 ? Math.min(currentIndex, activeList.length - 1) : 0;
  const current = activeList.length > 0 ? activeList[safeIdx] : null;

  useEffect(() => {
    if (!current || previewAnnouncement || forcedAnnouncement || deferAutoPopups) return;
    if (!user?.uid) return;
    void recordAnnouncementView(current.id, user.uid);
  }, [current, previewAnnouncement, forcedAnnouncement, deferAutoPopups, user?.uid]);

  if (!current) return null;

  const badge = getBadgePillStyle(current.badge);
  const isInternal = Boolean(current.ctaUrl && current.ctaUrl.startsWith('/'));

  const finishLoginDismiss = (redirectToServices: boolean) => {
    const uid = user?.uid || null;
    if (loginAnnouncementMode && uid) {
      markLoginAnnouncementSeenThisSession(uid);
    }
    const remaining = queue.filter((item) => item.id !== current.id);
    setClosing(true);
    void dismissAnnouncement(current.id, uid);
    window.setTimeout(() => {
      setClosing(false);
      setQueue(remaining);
      setCurrentIndex(0);
      if (remaining.length === 0 && redirectToServices) {
        onAfterDismissToServices?.();
      }
    }, 180);
  };

  const handleCloseOrSkip = async () => {
    if (previewAnnouncement) {
      onClosePreview?.();
      return;
    }
    if (forcedAnnouncement) {
      onCloseForced?.();
      return;
    }

    if (loginAnnouncementMode) {
      finishLoginDismiss(true);
      return;
    }

    setClosing(true);
    await dismissAnnouncement(current.id, user?.uid || null);
    window.setTimeout(() => {
      setClosing(false);
      setQueue((prev) => prev.filter((item) => item.id !== current.id));
      setCurrentIndex(0);
    }, 180);
  };

  const handleCtaClick = async () => {
    if (previewAnnouncement) {
      onClosePreview?.();
      return;
    }
    if (forcedAnnouncement) {
      onCloseForced?.();
      return;
    }
    if (loginAnnouncementMode) {
      finishLoginDismiss(false);
      return;
    }
    await handleCloseOrSkip();
  };

  const handleDismissAll = async () => {
    if (previewAnnouncement) {
      onClosePreview?.();
      return;
    }
    if (forcedAnnouncement) {
      onCloseForced?.();
      return;
    }
    if (loginAnnouncementMode) {
      finishLoginDismiss(true);
      return;
    }
    setClosing(true);
    await Promise.all(activeList.map((a) => dismissAnnouncement(a.id, user?.uid || null)));
    window.setTimeout(() => {
      setClosing(false);
      setQueue([]);
      setCurrentIndex(0);
    }, 180);
  };

  return (
    <div
      className={`fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md transition-opacity duration-200 ${
        closing ? 'opacity-0' : 'opacity-100 animate-fade-in'
      }`}
      onClick={handleCloseOrSkip}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vp-announcement-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950/95 to-indigo-950/95 border border-blue-400/35 shadow-[0_24px_70px_-15px_rgba(37,99,235,0.5)] transition-all duration-200 ${
          closing ? 'scale-95 opacity-0' : 'animate-modal-in'
        }`}
      >
        {/* Subtle top blue accent bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-500" />

        {/* Ambient glow */}
        <div className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 w-56 h-56 rounded-full bg-indigo-500/20 blur-3xl" />

        {/* Clearly Visible Top-Right Close (X) Button */}
        <button
          type="button"
          onClick={handleCloseOrSkip}
          aria-label="Close announcement"
          className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition-all active:scale-95 cursor-pointer shadow-md"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative p-6 sm:p-8 space-y-5">
          {/* Header Badges */}
          <div className="flex flex-wrap items-center gap-2 pr-10">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-500/25 to-cyan-500/20 border border-blue-400/35 flex items-center justify-center text-cyan-300 shadow-inner">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {badge ? (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${badge.className}`}
                >
                  {badge.label}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-200 border border-blue-400/30">
                  <Sparkles className="w-3 h-3 text-cyan-300" />
                  <span>Announcement</span>
                </span>
              )}
              {activeList.length > 1 && (
                <span className="px-2 py-0.5 rounded-full bg-slate-900/80 border border-slate-700/80 text-[10px] font-semibold text-slate-300">
                  {safeIdx + 1} of {activeList.length}
                </span>
              )}
            </div>
          </div>

          {/* Optional Announcement Image */}
          {current.imageUrl && (
            <div className="rounded-2xl overflow-hidden border border-blue-400/25 bg-slate-950/60">
              <img
                src={current.imageUrl}
                alt={current.title}
                className="w-full max-h-56 object-cover"
              />
            </div>
          )}

          {/* Title & Body */}
          <div className="space-y-2.5">
            <h3
              id="vp-announcement-title"
              className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-snug"
            >
              {current.title}
            </h3>
            <p className="text-sm sm:text-[15px] text-blue-100/85 leading-relaxed whitespace-pre-line">
              {current.message}
            </p>
          </div>

          {/* Footer Controls: Skip + Optional Link CTA */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-2">
              {activeList.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCurrentIndex((prev) => (prev - 1 + activeList.length) % activeList.length)
                    }
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 transition-colors cursor-pointer"
                    aria-label="Previous announcement"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentIndex((prev) => (prev + 1) % activeList.length)}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 transition-colors cursor-pointer"
                    aria-label="Next announcement"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={handleCloseOrSkip}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                Skip
              </button>

              {activeList.length > 1 && !loginAnnouncementMode && (
                <button
                  type="button"
                  onClick={handleDismissAll}
                  className="px-3 py-2.5 rounded-xl text-xs font-medium text-blue-200/75 hover:text-white transition-colors cursor-pointer"
                >
                  Dismiss all
                </button>
              )}
            </div>

            {current.ctaUrl && current.ctaText &&
              (isInternal ? (
                <Link
                  to={current.ctaUrl}
                  onClick={handleCtaClick}
                  className="btn-shimmer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-sm font-bold text-white shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98]"
                >
                  <span>{current.ctaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <a
                  href={current.ctaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCtaClick}
                  className="btn-shimmer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-sm font-bold text-white shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98]"
                >
                  <span>{current.ctaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
