import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Layers, Sparkles } from 'lucide-react';
import { PlatformLogo } from './PlatformLogo';
import {
  HERO_SERVICE_NOTIFICATIONS,
  type HeroServiceNotification,
} from '../data/heroServiceNotifications';

const VISIBLE_COUNT = 4;
const CARD_STEP_PX = 82;
const ROTATE_INTERVAL_MS = 2800;

interface HeroNotificationStackProps {
  onSelectNotification?: (item: HeroServiceNotification) => void;
}

export const HeroNotificationStack: React.FC<HeroNotificationStackProps> = ({
  onSelectNotification,
}) => {
  const navigate = useNavigate();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const total = HERO_SERVICE_NOTIFICATIONS.length;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (isPaused || prefersReducedMotion || total <= VISIBLE_COUNT) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, prefersReducedMotion, total]);

  const handleItemClick = (item: HeroServiceNotification) => {
    if (onSelectNotification) {
      onSelectNotification(item);
      return;
    }
    navigate(item.route);
  };

  return (
    <div
      className="relative w-full max-w-md lg:max-w-none mx-auto"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Ambient Electric Indigo Glow */}
      <div
        aria-hidden="true"
        className="absolute -inset-2 rounded-3xl bg-gradient-to-br from-[#2B3BFF]/30 via-[#5265FF]/20 to-[#7185FF]/15 blur-2xl opacity-70 pointer-events-none -z-10"
      />

      {/* Floating Glassmorphism Panel */}
      <div className="relative rounded-2xl bg-[#0B0D1A]/85 border border-[#2B3BFF]/35 shadow-[0_24px_60px_-16px_rgba(43,59,255,0.45)] backdrop-blur-xl ring-1 ring-white/10 p-4 sm:p-5 overflow-hidden">
        {/* Top subtle sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#7185FF]/60 to-transparent"
        />

        {/* Panel Header */}
        <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-[#2B3BFF]/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2B3BFF]/20 border border-[#5265FF]/40 flex items-center justify-center text-[#7185FF] shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-white tracking-tight truncate">
                Featured SMM Services
              </h2>
              <p className="text-[11px] text-[#A1A1B5] truncate">
                Click any service to browse catalog
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#2B3BFF]/15 text-[#7185FF] border border-[#2B3BFF]/35 shrink-0">
            <Sparkles className="w-3 h-3" />
            <span>450+ Ready</span>
          </span>
        </div>

        {/* Animated Vertical Notification Viewport */}
        <div
          className="relative overflow-hidden"
          style={{ height: `${VISIBLE_COUNT * CARD_STEP_PX - 8}px` }}
          aria-label="Featured social media services"
        >
          {HERO_SERVICE_NOTIFICATIONS.map((item, idx) => {
            const offset = (idx - activeIndex + total) % total;
            const isVisibleSlot = offset >= 0 && offset < VISIBLE_COUNT;
            const isExitingTop = offset === total - 1;
            const isStagingBottom = offset === VISIBLE_COUNT;

            let translateY = VISIBLE_COUNT * CARD_STEP_PX;
            let opacity = 0;
            let scale = 0.97;

            if (isVisibleSlot) {
              translateY = offset * CARD_STEP_PX;
              opacity = offset === 3 ? 0.78 : offset === 2 ? 0.92 : 1;
              scale = offset === 3 ? 0.985 : 1;
            } else if (isExitingTop) {
              translateY = -CARD_STEP_PX;
              opacity = 0;
              scale = 0.96;
            } else if (isStagingBottom) {
              translateY = VISIBLE_COUNT * CARD_STEP_PX;
              opacity = 0;
              scale = 0.96;
            }

            const shouldAnimate =
              !prefersReducedMotion && (isVisibleSlot || isExitingTop);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleItemClick(item)}
                tabIndex={isVisibleSlot ? 0 : -1}
                aria-hidden={!isVisibleSlot}
                style={{
                  transform: `translate3d(0, ${translateY}px, 0) scale(${scale})`,
                  opacity,
                }}
                className={`group absolute inset-x-0 top-0 h-[74px] w-full text-left rounded-xl px-3.5 py-2.5 bg-[#05060F]/85 hover:bg-[#11152B]/95 border border-[#2B3BFF]/25 hover:border-[#7185FF]/60 shadow-[0_8px_24px_-12px_rgba(43,59,255,0.4)] hover:shadow-[0_12px_28px_-10px_rgba(82,101,255,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7185FF] flex items-center gap-3 cursor-pointer ${
                  shouldAnimate
                    ? 'transition-[transform,opacity,background-color,border-color,box-shadow] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]'
                    : 'transition-[background-color,border-color,box-shadow] duration-200'
                } ${isVisibleSlot ? 'pointer-events-auto' : 'pointer-events-none'}`}
              >
                <PlatformLogo
                  platform={item.platform}
                  size="md"
                  className="group-hover:scale-105 transition-transform duration-200"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-[#9AA8FF] transition-colors">
                      {item.serviceName}
                    </span>
                    <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#2B3BFF]/15 text-[#7185FF] border border-[#2B3BFF]/30 shrink-0">
                      {item.tag}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-[#A1A1B5] line-clamp-1">
                    {item.description}
                  </p>
                </div>

                <div className="w-7 h-7 rounded-lg bg-[#2B3BFF]/10 border border-[#2B3BFF]/25 group-hover:bg-[#2B3BFF]/25 group-hover:border-[#7185FF]/50 flex items-center justify-center text-[#A1A1B5] group-hover:text-white shrink-0 transition-all duration-200">
                  <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-200" />
                </div>
              </button>
            );
          })}

          {/* Soft bottom gradient fade */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0B0D1A]/90 to-transparent"
          />
        </div>

        {/* Footer Strip */}
        <div className="mt-3 pt-2.5 border-t border-[#2B3BFF]/15 flex items-center justify-between text-[11px] text-[#A1A1B5]">
          <span>Instagram • YouTube • Telegram • TikTok • Facebook</span>
          <button
            type="button"
            onClick={() => navigate('/dashboard/services')}
            className="font-semibold text-[#7185FF] hover:text-white transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>All Services</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
