import React, { useState } from 'react';
import { 
  LogIn, 
  ChevronRight, 
  ShieldCheck, 
  Sparkles, 
  TrendingUp, 
  CheckCircle2, 
  Clock, 
  Activity,
  Layers,
  BarChart3,
  ListChecks,
  Rocket,
  LayoutDashboard,
} from 'lucide-react';

import { VaultBrandIcon } from './VaultBrandIcon';

interface HeroProps {
  onOpenLogin: () => void;
  onOpenRegister?: () => void;
  onExploreHowItWorks: () => void;
  onOrderNow?: () => void;
  onOpenDashboard?: () => void;
  isLoggedIn?: boolean;
  isRegisteredVisitor?: boolean;
}

type PreviewTab = 'orders' | 'analytics';

export const Hero: React.FC<HeroProps> = ({
  onOpenLogin,
  onOpenRegister,
  onExploreHowItWorks,
  onOrderNow,
  onOpenDashboard,
  isLoggedIn = false,
  isRegisteredVisitor = false,
}) => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('orders');
  const showOrderNowInsteadOfRegister = isLoggedIn || isRegisteredVisitor;

  return (
    <section id="home" className="relative pt-28 pb-16 lg:pt-36 lg:pb-24 overflow-hidden bg-grid-pattern">
      {/* Multi-layered Aurora Background Glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[700px] radial-glow pointer-events-none -z-10" />
      <div className="absolute top-20 left-1/4 w-96 h-96 bg-indigo-600/20 rounded-full blur-[110px] pointer-events-none -z-10 animate-aurora" />
      <div className="absolute top-32 right-1/4 w-80 h-80 bg-cyan-500/15 rounded-full blur-[100px] pointer-events-none -z-10 animate-aurora" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center text-center max-w-4xl mx-auto">
          {/* Animated Logo Crest + Tagline Badge */}
          <div className="inline-flex items-center gap-2.5 pl-2 pr-4 py-1.5 rounded-full bg-slate-900/90 border border-indigo-500/35 text-xs font-semibold text-cyan-300 mb-6 shadow-lg shadow-indigo-500/15 backdrop-blur-md">
            <VaultBrandIcon className="w-6 h-6 rounded-full" />
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            <span>Dual-Server SMM Growth Platform</span>
          </div>

          {/* Main Heading */}
          <h1 className="animate-hero-reveal text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-[-0.03em] text-white leading-[1.1]">
            Your Digital Services,{' '}
            <span className="relative inline-block">
              <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 via-violet-400 to-indigo-400 bg-clip-text text-transparent animate-text-shimmer drop-shadow-[0_0_25px_rgba(56,189,248,0.28)]">
                All in One Place.
              </span>
              <span className="animate-underline-sweep absolute -bottom-1.5 left-0 right-0 h-1 rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-violet-500 blur-[1px]" />
            </span>
          </h1>

          {/* Subtitle */}
          <p className="mt-5 text-base sm:text-xl text-slate-300/90 max-w-2xl font-normal leading-relaxed">
            Fast SMM growth, dual-server fulfillment &amp; instant UPI wallet — automated 24/7.
          </p>

          {/* Action Buttons */}
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5 w-full sm:w-auto">
            {showOrderNowInsteadOfRegister ? (
              <button
                onClick={onOrderNow || onOpenLogin}
                className="btn-shimmer w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl text-base font-bold text-white bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 shadow-xl shadow-indigo-600/35 hover:shadow-cyan-500/45 transition-all duration-300 cursor-pointer transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <Rocket className="w-5 h-5" />
                <span>Order Now</span>
                <ChevronRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                onClick={onOpenRegister || onOpenLogin}
                className="btn-shimmer w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl text-base font-semibold text-white bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 shadow-xl shadow-indigo-600/30 hover:shadow-cyan-500/40 transition-all duration-300 cursor-pointer transform hover:-translate-y-0.5 active:translate-y-0"
              >
                <Sparkles className="w-5 h-5" />
                <span>Create Account (Register)</span>
              </button>
            )}

            {isLoggedIn ? (
              <button
                onClick={onOpenDashboard || onOpenLogin}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl text-base font-semibold text-slate-200 hover:text-white bg-slate-900/80 hover:bg-slate-800/90 border border-slate-700/80 hover:border-indigo-500/50 backdrop-blur-md transition-all duration-200 cursor-pointer"
              >
                <LayoutDashboard className="w-5 h-5 text-cyan-400" />
                <span>Dashboard</span>
              </button>
            ) : (
              <button
                onClick={onOpenLogin}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl text-base font-semibold text-slate-200 hover:text-white bg-slate-900/80 hover:bg-slate-800/90 border border-slate-700/80 hover:border-indigo-500/50 backdrop-blur-md transition-all duration-200 cursor-pointer"
              >
                <LogIn className="w-5 h-5 text-cyan-400" />
                <span>Login</span>
              </button>
            )}

            <button
              onClick={onExploreHowItWorks}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl text-base font-semibold text-slate-300 hover:text-white bg-slate-900/50 hover:bg-slate-800/70 border border-slate-800 hover:border-indigo-500/40 backdrop-blur-md transition-all duration-200 cursor-pointer group"
            >
              <span>How It Works</span>
              <ChevronRight className="w-5 h-5 text-slate-400 group-hover:translate-x-1 group-hover:text-cyan-400 transition-all" />
            </button>
          </div>

          {/* Trust Highlights */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs sm:text-sm text-slate-400">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Instant Automated Dispatch</span>
            </div>
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <span>99.98% Service Uptime</span>
            </div>
          </div>
        </div>

        {/* Interactive Glassmorphism Dashboard Preview */}
        <div className="mt-16 lg:mt-20 relative max-w-5xl mx-auto">
          {/* Outer Neon Halo */}
          <div className="absolute -inset-1 bg-gradient-to-r from-indigo-500/40 via-cyan-500/30 to-violet-500/40 rounded-3xl blur-2xl opacity-50 -z-10" />

          {/* Main Dashboard Window */}
          <div className="relative rounded-2xl bg-slate-950/90 border border-slate-800/90 shadow-2xl overflow-hidden backdrop-blur-2xl ring-1 ring-white/5">
            {/* Top Window Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-slate-900/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-rose-500/80" />
                <div className="w-3 h-3 rounded-full bg-amber-500/80" />
                <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
                <span className="ml-3 text-xs font-mono text-slate-400 hidden sm:inline">
                  vaultpanel.app/preview
                </span>
              </div>

              {/* Interactive Tab Switcher inside Mockup */}
              <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    activeTab === 'orders'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Live Orders</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('analytics')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    activeTab === 'analytics'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Analytics</span>
                </button>
              </div>

              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Live Interactive Preview
              </span>
            </div>

            {/* Dashboard Body */}
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              {/* Top KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className="p-3.5 sm:p-4 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-cyan-500/30 transition-colors">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-xs font-medium">Active Services</span>
                    <Layers className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-xl sm:text-2xl font-bold text-white">450+</div>
                  <div className="text-[11px] text-emerald-400 flex items-center gap-1 mt-1 font-medium">
                    <TrendingUp className="w-3 h-3" />
                    <span>Real-time Sync</span>
                  </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl bg-slate-900/70 border border-slate-800/80 hover:border-indigo-500/30 transition-colors">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="text-xs font-medium">Avg. Start Time</span>
                    <Clock className="w-4 h-4 text-indigo-400" />
                  </div>
                  <div className="text-xl sm:text-2xl font-bold text-white">&lt; 45 sec</div>
                  <div className="text-[11px] text-indigo-300 flex items-center gap-1 mt-1 font-medium">
                    <span>Instant Execution</span>
                  </div>
                </div>
              </div>

              {/* Dynamic Tab Content */}
              {activeTab === 'orders' && (
                <div className="rounded-xl bg-slate-900/50 border border-slate-800/80 p-4 sm:p-5 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                      <h3 className="text-sm font-semibold text-white">Real-Time Order Tracking Stream</h3>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">Simulated Telemetry</span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-slate-950/75 border border-slate-800/70 hover:border-slate-700 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 font-bold text-xs">
                          YT
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">YouTube High-Retention Views (50,000)</div>
                          <div className="text-xs text-slate-400 font-mono">Order #VP-89201 • Fast Dispatch</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div className="bg-gradient-to-r from-indigo-500 to-cyan-400 h-2 rounded-full w-4/5 animate-pulse" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                          In Progress (82%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-slate-950/75 border border-slate-800/70 hover:border-slate-700 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-xs">
                          IG
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">Instagram Reel Viral Engagement Package</div>
                          <div className="text-xs text-slate-400 font-mono">Order #VP-89200 • Automated Refill</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div className="bg-emerald-500 h-2 rounded-full w-full" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Completed
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-slate-950/75 border border-slate-800/70 hover:border-slate-700 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 font-bold text-xs">
                          TG
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">Telegram Channel Active Member Boost</div>
                          <div className="text-xs text-slate-400 font-mono">Order #VP-89199 • Safe Velocity</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-slate-800 rounded-full h-2 overflow-hidden">
                          <div className="bg-gradient-to-r from-indigo-500 to-cyan-400 h-2 rounded-full w-3/5" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                          Processing (60%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'analytics' && (
                <div className="rounded-xl bg-slate-900/50 border border-slate-800/80 p-4 sm:p-5 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-white">24-Hour Fulfillment Velocity</h3>
                      <p className="text-xs text-slate-400">Peak throughput across global categories</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/20 text-xs font-semibold text-indigo-300">
                      +28.4% vs last week
                    </span>
                  </div>

                  {/* Glowing SVG Area Chart */}
                  <div className="h-36 w-full relative mb-4">
                    <svg viewBox="0 0 600 130" className="w-full h-full overflow-visible">
                      <defs>
                        <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
                          <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M 0 110 C 60 95, 100 75, 150 80 C 210 85, 250 45, 310 50 C 370 55, 420 20, 480 28 C 530 34, 570 12, 600 15 L 600 130 L 0 130 Z"
                        fill="url(#chartGrad)"
                      />
                      <path
                        d="M 0 110 C 60 95, 100 75, 150 80 C 210 85, 250 45, 310 50 C 370 55, 420 20, 480 28 C 530 34, 570 12, 600 15"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <circle cx="480" cy="28" r="5" fill="#020617" stroke="#38bdf8" strokeWidth="3" />
                      <circle cx="600" cy="15" r="5" fill="#020617" stroke="#818cf8" strokeWidth="3" />
                    </svg>
                  </div>

                  {/* Category Share */}
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/70">
                      <div className="text-slate-400 mb-1">YouTube</div>
                      <div className="font-bold text-white">44% Share</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/70">
                      <div className="text-slate-400 mb-1">Instagram</div>
                      <div className="font-bold text-white">34% Share</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/70">
                      <div className="text-slate-400 mb-1">Telegram</div>
                      <div className="font-bold text-white">22% Share</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Floating Feature Badges */}
          <div className="animate-float-delayed hidden xl:flex items-center gap-3 absolute -bottom-6 -right-6 px-4 py-3 rounded-xl bg-slate-900/95 border border-indigo-500/30 shadow-2xl backdrop-blur-md z-10">
            <div className="w-9 h-9 rounded-lg bg-indigo-500/20 flex items-center justify-center text-indigo-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">256-Bit SSL Protection</div>
              <div className="text-[11px] text-slate-400">Zero Password Sharing Required</div>
            </div>
          </div>

          <div className="animate-float hidden xl:flex items-center gap-3 absolute -top-6 -left-6 px-4 py-3 rounded-xl bg-slate-900/95 border border-cyan-500/30 shadow-2xl backdrop-blur-md z-10">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Instant Fulfillment</div>
              <div className="text-[11px] text-slate-400">Auto-tracked 24/7</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
