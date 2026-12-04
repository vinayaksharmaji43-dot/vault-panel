import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Megaphone,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchActiveAnnouncements } from '../lib/announcementApi';
import type { AnnouncementLabel, SiteAnnouncement } from '../lib/announcementEngine';

interface AnnouncementTopSliderProps {
  /** Optional preview announcements (bypasses network fetch in Admin Preview) */
  previewItems?: SiteAnnouncement[];
  /** Optional callback when visibility changes (e.g. for layout padding) */
  onVisibilityChange?: (visible: boolean) => void;
  /** Optional click handler to inspect announcement in popup */
  onSelectAnnouncement?: (announcement: SiteAnnouncement) => void;
}

export function getBadgePillStyle(badge: AnnouncementLabel): {
  label: string;
  className: string;
} | null {
  switch (badge) {
    case 'NEW':
      return {
        label: 'NEW',
        className:
          'bg-cyan-400/20 text-cyan-100 border-cyan-300/45 shadow-sm shadow-cyan-500/20',
      };
    case 'IMPORTANT':
      return {
        label: 'IMPORTANT',
        className:
          'bg-blue-400/25 text-white border-blue-200/45 shadow-sm shadow-blue-500/20',
      };
    case 'URGENT':
      return {
        label: 'URGENT',
        className:
          'bg-rose-500/85 text-white border-rose-300/60 shadow-sm shadow-rose-500/30',
      };
    default:
      return null;
  }
}

export const AnnouncementTopSlider: React.FC<AnnouncementTopSliderProps> = ({
  previewItems,
  onVisibilityChange,
  onSelectAnnouncement,
}) => {
  const { user } = useAuth();
  const [fetchedItems, setFetchedItems] = useState<SiteAnnouncement[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [barClosed, setBarClosed] = useState(false);

  useEffect(() => {
    if (previewItems) return;
    let mounted = true;

    const load = async (force = false) => {
      const { announcements } = await fetchActiveAnnouncements({
        force,
        userId: user?.uid || null,
      });
      if (mounted) {
        setFetchedItems(announcements.filter((a) => a.showInSlider));
      }
    };

    void load(false);
    const onUpdated = () => void load(true);
    window.addEventListener('vault:announcements-updated', onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('vault:announcements-updated', onUpdated);
    };
  }, [previewItems, user?.uid]);

  const items = useMemo(() => {
    const source = previewItems ? previewItems.filter((a) => a.showInSlider) : fetchedItems;
    return source;
  }, [previewItems, fetchedItems]);

  const isVisible = !barClosed && items.length > 0;

  useEffect(() => {
    onVisibilityChange?.(isVisible);
  }, [isVisible, onVisibilityChange]);

  const safeIndex = items.length > 0 ? activeIndex % items.length : 0;

  useEffect(() => {
    if (paused || items.length <= 1 || barClosed) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % items.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [paused, items.length, barClosed]);

  if (!isVisible) return null;

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % items.length);
  };

  return (
    <div
      role="region"
      aria-label="Platform announcements"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className="relative w-full bg-gradient-to-r from-slate-950 via-blue-800 to-indigo-800 border-b border-blue-400/25 text-white overflow-hidden select-none"
    >
      {/* Subtle sheen highlight */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(96,165,250,0.22),transparent_65%)]" />

      <div className="relative max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-11 sm:h-10 flex items-center gap-2">
        {/* Left Arrow */}
        {items.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous announcement"
            className="p-1.5 rounded-lg text-blue-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        )}

        {/* Horizontal Sliding Track */}
        <div className="flex-1 min-w-0 overflow-hidden">
          <div
            className="flex transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${safeIndex * 100}%)` }}
          >
            {items.map((item) => {
              const badge = getBadgePillStyle(item.badge);
              const hasCta = Boolean(item.ctaUrl && item.ctaText);
              const isInternal = Boolean(item.ctaUrl && item.ctaUrl.startsWith('/'));

              return (
                <div
                  key={item.id}
                  className="w-full shrink-0 flex items-center justify-center gap-2 sm:gap-2.5 px-1"
                >
                  <Megaphone className="w-3.5 h-3.5 text-cyan-300 shrink-0 hidden sm:inline-block" />

                  {badge && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold tracking-wider uppercase border shrink-0 ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectAnnouncement?.(item)}
                    className={`min-w-0 truncate text-xs sm:text-[13px] font-medium text-white/95 ${
                      onSelectAnnouncement ? 'hover:text-cyan-200 cursor-pointer' : 'cursor-default'
                    }`}
                    title={`${item.title} — ${item.message}`}
                  >
                    <span className="font-bold text-white">{item.title}</span>
                    {item.message && (
                      <span className="text-blue-100/90 font-normal">
                        {' '}
                        — {item.message}
                      </span>
                    )}
                  </button>

                  {hasCta &&
                    (isInternal ? (
                      <Link
                        to={item.ctaUrl!}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold text-white transition-all shrink-0 whitespace-nowrap"
                      >
                        <span>{item.ctaText}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </Link>
                    ) : (
                      <a
                        href={item.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold text-white transition-all shrink-0 whitespace-nowrap"
                      >
                        <span>{item.ctaText}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                    ))}
                </div>
              );
            })}
          </div>
        </div>

        {/* Dots + Right Arrow + Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          {items.length > 1 && (
            <div className="hidden md:flex items-center gap-1 mr-1">
              {items.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === safeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
          )}

          {items.length > 1 && (
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next announcement"
              className="p-1.5 rounded-lg text-blue-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}

          {!previewItems && (
            <button
              type="button"
              onClick={() => setBarClosed(true)}
              aria-label="Hide announcement bar"
              className="p-1 rounded-lg text-blue-100/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
