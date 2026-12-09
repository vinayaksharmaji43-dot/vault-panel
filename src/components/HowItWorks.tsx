import React from 'react';
import { 
  UserCheck, 
  Search, 
  Activity, 
  ArrowRight, 
  CheckCircle, 
  Zap
} from 'lucide-react';

import { LiquidButton } from './LiquidButton';

interface HowItWorksProps {
  onStartStep: (stepNumber: number) => void;
}

export const HowItWorks: React.FC<HowItWorksProps> = ({ onStartStep }) => {
  const steps = [
    {
      step: 1,
      title: 'Sign in to your account.',
      subtitle: 'Fast & Secure Access',
      description:
        'Log in with your Google account in a single click using Firebase Authentication. No complicated password setups or risky account details required.',
      icon: UserCheck,
      details: [
        'Instant Google single-sign-on integration',
        'Protected user session with secure tokens',
        'Custom dashboard tailored to your services',
      ],
      badge: 'Step 01',
      accentColor: 'from-[#2B3BFF] to-[#5265FF]',
      badgeColor: 'bg-[#2B3BFF]/15 text-[#7185FF] border-[#2B3BFF]/30',
    },
    {
      step: 2,
      title: 'Browse available services and place an order.',
      subtitle: 'Transparent Catalog',
      description:
        'Explore our organized categories including YouTube, Instagram, Telegram, and more. Choose your package, specify the quantity, and confirm in seconds.',
      icon: Search,
      details: [
        'Real-time pricing and speed benchmarks',
        'Direct link input with instant URL validation',
        'Flexible package sizes for any project scale',
      ],
      badge: 'Step 02',
      accentColor: 'from-[#5265FF] to-[#7185FF]',
      badgeColor: 'bg-[#2B3BFF]/15 text-[#7185FF] border-[#5265FF]/30',
    },
    {
      step: 3,
      title: 'Track your order from your dashboard.',
      subtitle: 'Live Milestone Updates',
      description:
        'Monitor delivery progression in real-time. View initial counters, live delivery velocity, remaining balances, and full order completion receipts.',
      icon: Activity,
      details: [
        'Dynamic real-time progress bars and status logs',
        'Automated speed adjustments and auto-refill triggers',
        'Exportable history and instant support lookup',
      ],
      badge: 'Step 03',
      accentColor: 'from-[#7185FF] to-[#2B3BFF]',
      badgeColor: 'bg-[#2B3BFF]/15 text-[#7185FF] border-[#7185FF]/30',
    },
  ];

  return (
    <section id="how-it-works" className="py-16 sm:py-20 relative overflow-hidden bg-[#05060F] border-y border-[#2B3BFF]/25">
      {/* Background Gradients */}
      <div className="absolute inset-0 lp-grid-bg opacity-65" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-5xl h-96 bg-[#2B3BFF]/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B0D1A] border border-[#2B3BFF]/30 text-xs font-semibold text-[#7185FF] mb-3">
            <Zap className="w-3.5 h-3.5" />
            <span>3-Step Workflow</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            How{' '}
            <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
              Vault Panel
            </span>{' '}
            Works
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#A1A1B5]">
            Sign in, add funds via UPI, and start ordering in under two minutes.
          </p>
        </div>

        {/* 3 Step Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 relative">
          {/* Connector line for desktop */}
          <div className="hidden lg:block absolute top-1/2 left-12 right-12 h-[2px] bg-gradient-to-r from-[#2B3BFF]/40 via-[#7185FF]/60 to-[#2B3BFF]/40 -translate-y-12 pointer-events-none" />

          {steps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="lp-card relative rounded-2xl p-8 flex flex-col justify-between group"
              >
                <div>
                  {/* Step Header & Badge */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="relative">
                      <div className="w-14 h-14 rounded-2xl bg-[#05060F] border border-[#2B3BFF]/35 flex items-center justify-center text-white shadow-[0_0_20px_-6px_rgba(43,59,255,0.5)] group-hover:scale-110 transition-transform duration-300">
                        <Icon className="w-7 h-7 text-[#7185FF]" />
                      </div>
                      <div className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-gradient-to-br from-[#2B3BFF] to-[#5265FF] text-[11px] font-bold text-white flex items-center justify-center border-2 border-[#05060F] shadow-[0_0_12px_rgba(43,59,255,0.75)]">
                        {item.step}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                  </div>

                  {/* Subtitle & Title */}
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#7185FF] mb-1">
                    {item.subtitle}
                  </div>
                  <h3 className="text-xl font-bold text-white mb-3 tracking-tight group-hover:text-[#7185FF] transition-colors">
                    {item.title}
                  </h3>

                  {/* Description */}
                  <p className="text-[#A1A1B5] text-sm leading-relaxed mb-6">
                    {item.description}
                  </p>

                  {/* Feature Checklist */}
                  <ul className="space-y-2.5 pt-4 border-t border-[#2B3BFF]/20">
                    {item.details.map((detail, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs text-white/90">
                        <CheckCircle className="w-4 h-4 text-[#7185FF] flex-shrink-0 mt-0.5" />
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive trigger */}
                <div className="mt-8 pt-4 border-t border-[#2B3BFF]/20">
                  <LiquidButton
                    variant="secondary"
                    onClick={() => onStartStep(item.step)}
                    className="w-full px-4 py-2.5 rounded-xl text-xs font-semibold justify-between"
                  >
                    <span className="w-full flex items-center justify-between gap-2">
                      <span>{item.step === 1 ? 'Go to Login' : item.step === 2 ? 'Browse Catalog' : 'Track Order Demo'}</span>
                      <ArrowRight className="w-4 h-4 text-[#7185FF] group-hover:translate-x-1 transition-transform" />
                    </span>
                  </LiquidButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
