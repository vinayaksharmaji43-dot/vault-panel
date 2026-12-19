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
import { LiquidButton } from './LiquidButton';
import { HeroNotificationStack } from './HeroNotificationStack';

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
    <section id="home" className="relative pt-28 pb-16 lg:pt-36 lg:pb-24 overflow-hidden lp-grid-bg">
      {/* Multi-layered Electric Indigo Radial Glows */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[720px] lp-hero-glow pointer-events-none -z-10" />
      <div className="absolute top-16 left-1/4 w-96 h-96 bg-[#2B3BFF]/25 rounded-full blur-[120px] pointer-events-none -z-10 animate-aurora" />
      <div className="absolute top-36 right-1/4 w-80 h-80 bg-[#5265FF]/20 rounded-full blur-[110px] pointer-events-none -z-10 animate-aurora" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 xl:gap-12 items-center">
          {/* Left Side: Hero Copy & Actions */}
          <div className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left">
            {/* Animated Logo Crest + Tagline Badge */}
            <div className="inline-flex items-center gap-2.5 pl-2 pr-4 py-1.5 rounded-full bg-[#0B0D1A]/90 border border-[#2B3BFF]/35 text-xs font-semibold text-[#7185FF] mb-6 shadow-[0_8px_28px_-8px_rgba(43,59,255,0.45)] backdrop-blur-md">
              <VaultBrandIcon className="w-6 h-6 rounded-full" />
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#5265FF] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#7185FF]" />
              </span>
              <span>Dual-Server SMM Growth Platform</span>
            </div>

            {/* Main Heading */}
            <h1 className="animate-hero-reveal text-4xl sm:text-5xl lg:text-6xl xl:text-[64px] font-extrabold tracking-[-0.03em] text-white leading-[1.08]">
              Your Digital Services,{' '}
              <span className="relative inline-block">
                <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-[#2B3BFF] bg-clip-text text-transparent animate-text-shimmer drop-shadow-[0_0_28px_rgba(43,59,255,0.55)]">
                  All in One Place.
                </span>
                <span className="animate-underline-sweep absolute -bottom-1.5 left-0 right-0 h-1 rounded-full bg-gradient-to-r from-[#2B3BFF] via-[#7185FF] to-[#5265FF] blur-[1px]" />
              </span>
            </h1>

            {/* Subtitle */}
            <p className="mt-5 text-base sm:text-lg xl:text-xl text-[#A1A1B5] max-w-2xl font-normal leading-relaxed">
              Fast SMM growth, dual-server fulfillment &amp; instant UPI wallet — automated 24/7.
            </p>

            {/* Action Buttons */}
            <div className="mt-9 flex flex-col sm:flex-row flex-wrap items-center justify-center lg:justify-start gap-3.5 w-full sm:w-auto">
              {showOrderNowInsteadOfRegister ? (
                <LiquidButton
                  variant="primary"
                  onClick={onOrderNow || onOpenLogin}
                  className="w-full sm:w-auto px-8 py-4 rounded-xl text-base font-bold"
                >
                  <Rocket className="w-5 h-5" />
                  <span>Order Now</span>
                  <ChevronRight className="w-5 h-5" />
                </LiquidButton>
              ) : (
                <LiquidButton
                  variant="primary"
                  onClick={onOpenRegister || onOpenLogin}
                  className="w-full sm:w-auto px-8 py-4 rounded-xl text-base font-semibold"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>Create Account (Register)</span>
                </LiquidButton>
              )}

              {isLoggedIn ? (
                <LiquidButton
                  variant="secondary"
                  onClick={onOpenDashboard || onOpenLogin}
                  className="w-full sm:w-auto px-7 py-4 rounded-xl text-base font-semibold"
                >
                  <LayoutDashboard className="w-5 h-5 text-[#7185FF]" />
                  <span>Dashboard</span>
                </LiquidButton>
              ) : (
                <LiquidButton
                  variant="secondary"
                  onClick={onOpenLogin}
                  className="w-full sm:w-auto px-7 py-4 rounded-xl text-base font-semibold"
                >
                  <LogIn className="w-5 h-5 text-[#7185FF]" />
                  <span>Login</span>
                </LiquidButton>
              )}

              <LiquidButton
                variant="secondary"
                onClick={onExploreHowItWorks}
                className="w-full sm:w-auto px-6 py-4 rounded-xl text-base font-semibold text-[#A1A1B5] hover:text-white group"
              >
                <span>How It Works</span>
                <ChevronRight className="w-5 h-5 text-[#7185FF] group-hover:translate-x-1 transition-transform" />
              </LiquidButton>
            </div>

            {/* Trust Highlights */}
            <div className="mt-9 flex flex-wrap items-center justify-center lg:justify-start gap-x-8 gap-y-3 text-xs sm:text-sm text-[#A1A1B5]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#7185FF]" />
                <span>Instant Automated Dispatch</span>
              </div>
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#5265FF]" />
                <span>99.98% Service Uptime</span>
              </div>
            </div>
          </div>

          {/* Right Side: Hardcoded Animated Service Notification Stack */}
          <div className="lg:col-span-5 w-full">
            <HeroNotificationStack />
          </div>
        </div>

        {/* Interactive Glassmorphism Dashboard Preview */}
        <div className="mt-16 lg:mt-20 relative max-w-5xl mx-auto">
          {/* Outer Electric Indigo Halo */}
          <div className="absolute -inset-1 bg-gradient-to-r from-[#2B3BFF]/45 via-[#5265FF]/35 to-[#7185FF]/40 rounded-3xl blur-2xl opacity-55 -z-10" />

          {/* Main Dashboard Window */}
          <div className="relative rounded-2xl bg-[#0B0D1A]/95 border border-[#2B3BFF]/30 shadow-[0_28px_70px_-20px_rgba(43,59,255,0.45)] overflow-hidden backdrop-blur-2xl ring-1 ring-white/5">
            {/* Top Window Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#2B3BFF]/20 bg-[#05060F]/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-rose-500/80" />
                <div className="w-3 h-3 rounded-full bg-amber-500/80" />
                <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
                <span className="ml-3 text-xs font-mono text-[#A1A1B5] hidden sm:inline">
                  vaultpanel.app/preview
                </span>
              </div>

              {/* Interactive Tab Switcher inside Mockup */}
              <div className="flex items-center gap-1 bg-[#05060F]/90 p-1 rounded-lg border border-[#2B3BFF]/25">
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    activeTab === 'orders'
                      ? 'bg-[#2B3BFF] text-white shadow-[0_4px_14px_-2px_rgba(43,59,255,0.7)]'
                      : 'text-[#A1A1B5] hover:text-white'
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
                      ? 'bg-[#2B3BFF] text-white shadow-[0_4px_14px_-2px_rgba(43,59,255,0.7)]'
                      : 'text-[#A1A1B5] hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Analytics</span>
                </button>
              </div>

              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#2B3BFF]/15 text-[#7185FF] border border-[#2B3BFF]/30">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7185FF] animate-ping" />
                Live Interactive Preview
              </span>
            </div>

            {/* Dashboard Body */}
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              {/* Top KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div className="p-3.5 sm:p-4 rounded-xl bg-[#05060F]/85 border border-[#2B3BFF]/25 hover:border-[#7185FF]/50 transition-colors">
                  <div className="flex items-center justify-between text-[#A1A1B5] mb-1">
                    <span className="text-xs font-medium">Active Services</span>
                    <Layers className="w-4 h-4 text-[#7185FF]" />
                  </div>
                  <div className="text-xl sm:text-2xl font-bold text-white">450+</div>
                  <div className="text-[11px] text-[#7185FF] flex items-center gap-1 mt-1 font-medium">
                    <TrendingUp className="w-3 h-3" />
                    <span>Real-time Sync</span>
                  </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-xl bg-[#05060F]/85 border border-[#2B3BFF]/25 hover:border-[#7185FF]/50 transition-colors">
                  <div className="flex items-center justify-between text-[#A1A1B5] mb-1">
                    <span className="text-xs font-medium">Avg. Start Time</span>
                    <Clock className="w-4 h-4 text-[#5265FF]" />
                  </div>
                  <div className="text-xl sm:text-2xl font-bold text-white">&lt; 45 sec</div>
                  <div className="text-[11px] text-[#7185FF] flex items-center gap-1 mt-1 font-medium">
                    <span>Instant Execution</span>
                  </div>
                </div>
              </div>

              {/* Dynamic Tab Content */}
              {activeTab === 'orders' && (
                <div className="rounded-xl bg-[#05060F]/75 border border-[#2B3BFF]/20 p-4 sm:p-5 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-[#5265FF] animate-pulse" />
                      <h3 className="text-sm font-semibold text-white">Real-Time Order Tracking Stream</h3>
                    </div>
                    <span className="text-xs text-[#A1A1B5] font-mono">Simulated Telemetry</span>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-[#0B0D1A]/90 border border-[#2B3BFF]/20 hover:border-[#5265FF]/45 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 font-bold text-xs">
                          YT
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">YouTube High-Retention Views (50,000)</div>
                          <div className="text-xs text-[#A1A1B5] font-mono">Order #VP-89201 • Fast Dispatch</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-[#05060F] rounded-full h-2 overflow-hidden border border-[#2B3BFF]/20">
                          <div className="bg-gradient-to-r from-[#2B3BFF] to-[#7185FF] h-2 rounded-full w-4/5 animate-pulse" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#2B3BFF]/15 text-[#7185FF] border border-[#2B3BFF]/30">
                          In Progress (82%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-[#0B0D1A]/90 border border-[#2B3BFF]/20 hover:border-[#5265FF]/45 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/30 flex items-center justify-center text-pink-400 font-bold text-xs">
                          IG
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">Instagram Reel Viral Engagement Package</div>
                          <div className="text-xs text-[#A1A1B5] font-mono">Order #VP-89200 • Automated Refill</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-[#05060F] rounded-full h-2 overflow-hidden border border-[#2B3BFF]/20">
                          <div className="bg-emerald-500 h-2 rounded-full w-full" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Completed
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg bg-[#0B0D1A]/90 border border-[#2B3BFF]/20 hover:border-[#5265FF]/45 transition-colors gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-[#2B3BFF]/20 border border-[#5265FF]/35 flex items-center justify-center text-[#7185FF] font-bold text-xs">
                          TG
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">Telegram Channel Active Member Boost</div>
                          <div className="text-xs text-[#A1A1B5] font-mono">Order #VP-89199 • Safe Velocity</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 justify-between sm:justify-end">
                        <div className="w-24 sm:w-32 bg-[#05060F] rounded-full h-2 overflow-hidden border border-[#2B3BFF]/20">
                          <div className="bg-gradient-to-r from-[#2B3BFF] to-[#7185FF] h-2 rounded-full w-3/5" />
                        </div>
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#5265FF]/15 text-[#7185FF] border border-[#5265FF]/30">
                          Processing (60%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'analytics' && (
                <div className="rounded-xl bg-[#05060F]/75 border border-[#2B3BFF]/20 p-4 sm:p-5 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-semibold text-white">24-Hour Fulfillment Velocity</h3>
                      <p className="text-xs text-[#A1A1B5]">Peak throughput across global categories</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-[#2B3BFF]/15 border border-[#2B3BFF]/30 text-xs font-semibold text-[#7185FF]">
                      +28.4% vs last week
                    </span>
                  </div>

                  {/* Glowing SVG Area Chart */}
                  <div className="h-36 w-full relative mb-4">
                    <svg viewBox="0 0 600 130" className="w-full h-full overflow-visible">
                      <defs>
                        <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#5265FF" stopOpacity="0.42" />
                          <stop offset="100%" stopColor="#2B3BFF" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M 0 110 C 60 95, 100 75, 150 80 C 210 85, 250 45, 310 50 C 370 55, 420 20, 480 28 C 530 34, 570 12, 600 15 L 600 130 L 0 130 Z"
                        fill="url(#chartGrad)"
                      />
                      <path
                        d="M 0 110 C 60 95, 100 75, 150 80 C 210 85, 250 45, 310 50 C 370 55, 420 20, 480 28 C 530 34, 570 12, 600 15"
                        fill="none"
                        stroke="#7185FF"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <circle cx="480" cy="28" r="5" fill="#05060F" stroke="#7185FF" strokeWidth="3" />
                      <circle cx="600" cy="15" r="5" fill="#05060F" stroke="#5265FF" strokeWidth="3" />
                    </svg>
                  </div>

                  {/* Category Share */}
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-[#0B0D1A]/85 border border-[#2B3BFF]/20">
                      <div className="text-[#A1A1B5] mb-1">YouTube</div>
                      <div className="font-bold text-white">44% Share</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B0D1A]/85 border border-[#2B3BFF]/20">
                      <div className="text-[#A1A1B5] mb-1">Instagram</div>
                      <div className="font-bold text-white">34% Share</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B0D1A]/85 border border-[#2B3BFF]/20">
                      <div className="text-[#A1A1B5] mb-1">Telegram</div>
                      <div className="font-bold text-white">22% Share</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Floating Feature Badges */}
          <div className="animate-float-delayed hidden xl:flex items-center gap-3 absolute -bottom-6 -right-6 px-4 py-3 rounded-xl bg-[#0B0D1A]/95 border border-[#2B3BFF]/35 shadow-[0_16px_40px_-10px_rgba(43,59,255,0.45)] backdrop-blur-md z-10">
            <div className="w-9 h-9 rounded-lg bg-[#2B3BFF]/20 border border-[#5265FF]/35 flex items-center justify-center text-[#7185FF]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">256-Bit SSL Protection</div>
              <div className="text-[11px] text-[#A1A1B5]">Zero Password Sharing Required</div>
            </div>
          </div>

          <div className="animate-float hidden xl:flex items-center gap-3 absolute top-14 -left-10 px-4 py-3 rounded-xl bg-[#0B0D1A]/95 border border-[#2B3BFF]/35 shadow-[0_16px_40px_-10px_rgba(43,59,255,0.45)] backdrop-blur-md z-10">
            <div className="w-9 h-9 rounded-lg bg-[#2B3BFF]/20 border border-[#5265FF]/35 flex items-center justify-center text-[#7185FF]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">Instant Fulfillment</div>
              <div className="text-[11px] text-[#A1A1B5]">Auto-tracked 24/7</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
