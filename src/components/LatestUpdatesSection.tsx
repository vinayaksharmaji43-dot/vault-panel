import React from 'react';
import {
  Sparkles,
  Zap,
  Wallet,
  BellRing,
  ArrowRight,
  CheckCircle2,
  Layers,
} from 'lucide-react';

interface LatestUpdatesSectionProps {
  onOpenGetStarted: () => void;
}

const LATEST_UPDATES = [
  {
    title: 'Triple-Server SMM Dispatch',
    badge: '< 45s',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40',
    borderClass: 'border-cyan-500/30 hover:border-cyan-400/60',
    iconBg: 'from-cyan-500/20 to-indigo-500/20 text-cyan-300 border-cyan-400/30',
    icon: Zap,
    text: 'Automated Server 1, 2 & 3 routing for IG, YouTube, Telegram & more.',
  },
  {
    title: 'Complete SMM Catalog',
    badge: 'LIVE',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40',
    borderClass: 'border-indigo-500/30 hover:border-indigo-400/60',
    iconBg: 'from-indigo-500/20 to-blue-500/20 text-indigo-300 border-indigo-400/30',
    icon: Layers,
    text: 'Organized social media growth packages across all major platforms.',
  },
  {
    title: 'Instant UPI Wallet Top-Ups',
    badge: 'AUTO',
    badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/40',
    borderClass: 'border-fuchsia-500/30 hover:border-fuchsia-400/60',
    iconBg: 'from-fuchsia-500/20 to-violet-500/20 text-fuchsia-300 border-fuchsia-400/30',
    icon: Wallet,
    text: 'Scan QR or enter UTR for instant, zero-wait balance credit.',
  },
  {
    title: 'Smart Receipts & Live Tracking',
    badge: 'UPDATED',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
    borderClass: 'border-amber-500/30 hover:border-amber-400/60',
    iconBg: 'from-amber-500/20 to-orange-500/20 text-amber-300 border-amber-400/30',
    icon: BellRing,
    text: 'Real-time order progress, 1-click copy & auto refund protection.',
  },
];

export const LatestUpdatesSection: React.FC<LatestUpdatesSectionProps> = ({
  onOpenGetStarted,
}) => {
  return (
    <section
      id="latest-updates"
      className="py-14 sm:py-16 relative overflow-hidden bg-slate-950 border-b border-slate-800/80"
    >
      {/* Colorful ambient glow */}
      <div className="pointer-events-none absolute -top-24 left-1/4 w-80 h-80 rounded-full bg-fuchsia-600/10 blur-[110px]" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 w-80 h-80 rounded-full bg-cyan-500/10 blur-[110px]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Compact Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-r from-fuchsia-500/15 via-indigo-500/15 to-cyan-500/15 border border-cyan-400/35 text-xs font-bold text-cyan-300 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Latest Platform Updates</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              What&apos;s New in{' '}
              <span className="bg-gradient-to-r from-fuchsia-400 via-cyan-300 to-emerald-400 bg-clip-text text-transparent">
                Vault Panel
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenGetStarted}
            className="self-start md:self-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
          >
            <span>Try New Features</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Visual Showcase + Short Feature Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left Visual Showcase Image */}
          <div className="lg:col-span-5 relative group">
            <div className="absolute -inset-1 rounded-3xl bg-gradient-to-tr from-fuchsia-500/40 via-cyan-400/40 to-emerald-400/40 blur-xl opacity-50 group-hover:opacity-75 transition-opacity" />
            <div className="relative rounded-3xl p-[1.5px] bg-gradient-to-br from-fuchsia-500/60 via-cyan-400/60 to-emerald-400/60 overflow-hidden shadow-2xl">
              <div className="relative rounded-[22.5px] bg-slate-950 overflow-hidden">
                <img
                  src="/vault-showcase.jpg"
                  alt="Vault Panel Digital Services and APPs OTP Showcase"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-auto object-cover"
                />
                {/* Floating Brand Crest Pill */}
                <div className="absolute top-3 left-3 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/85 backdrop-blur-md border border-cyan-400/40 shadow-lg">
                  <img
                    src="/vault-logo.jpg"
                    alt="Vault Panel Crest"
                    className="w-6 h-6 rounded-lg object-cover object-[50%_26%] scale-[1.35]"
                  />
                  <span className="text-[11px] font-extrabold text-white tracking-wide">
                    LIVE <span className="text-emerald-400">2.0</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Short Feature Cards */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {LATEST_UPDATES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  onClick={onOpenGetStarted}
                  className={`rounded-2xl bg-slate-900/75 backdrop-blur-md border p-4 sm:p-5 transition-all cursor-pointer hover:-translate-y-0.5 shadow-lg ${item.borderClass}`}
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br border flex items-center justify-center ${item.iconBg}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border uppercase tracking-wider ${item.badgeClass}`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white mb-1">{item.title}</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{item.text}</p>
                </div>
              );
            })}

            {/* Compact Full-Width Highlights Bar */}
            <div className="sm:col-span-2 rounded-2xl bg-gradient-to-r from-indigo-950/80 via-slate-900 to-emerald-950/60 border border-indigo-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-200 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  99.98% Uptime
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400" />
                  Auto Refunds
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-fuchsia-400" />
                  Zero Password Sharing
                </span>
              </div>
              <span className="text-[11px] font-mono text-cyan-300 font-semibold">
                vault-panel.onrender.com
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
