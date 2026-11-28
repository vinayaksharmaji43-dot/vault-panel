import React from 'react';
import { 
  UserCheck, 
  Search, 
  Activity, 
  ArrowRight, 
  CheckCircle, 
  Zap
} from 'lucide-react';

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
      accentColor: 'from-blue-500 to-indigo-600',
      badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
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
      accentColor: 'from-cyan-400 to-blue-500',
      badgeColor: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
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
      accentColor: 'from-emerald-400 to-teal-500',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    },
  ];

  return (
    <section id="how-it-works" className="py-24 relative overflow-hidden bg-slate-900/40 border-y border-slate-800/80">
      {/* Background Gradients */}
      <div className="absolute inset-0 bg-grid-pattern opacity-50" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-5xl h-96 bg-indigo-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-cyan-400 mb-4">
            <Zap className="w-3.5 h-3.5" />
            <span>Smooth 3-Step Workflow</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            How Vault Panel Works
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-300">
            Getting started takes under two minutes. Follow three straightforward steps from sign-in to completed delivery.
          </p>
        </div>

        {/* 3 Step Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 relative">
          {/* Connector line for desktop */}
          <div className="hidden lg:block absolute top-1/2 left-12 right-12 h-0.5 bg-gradient-to-r from-indigo-500/30 via-cyan-500/30 to-emerald-500/30 -translate-y-12 pointer-events-none" />

          {steps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="relative rounded-2xl bg-slate-950/80 border border-slate-800/90 hover:border-slate-700 p-8 flex flex-col justify-between shadow-xl backdrop-blur-md transition-all duration-300 hover:-translate-y-1 group"
              >
                <div>
                  {/* Step Header & Badge */}
                  <div className="flex items-center justify-between mb-6">
                    <div className="relative">
                      <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700/80 flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform duration-300">
                        <Icon className="w-7 h-7 text-cyan-400" />
                      </div>
                      <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-indigo-600 text-[11px] font-bold text-white flex items-center justify-center border-2 border-slate-950">
                        {item.step}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                  </div>

                  {/* Subtitle & Title */}
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                    {item.subtitle}
                  </div>
                  <h3 className="text-xl font-bold text-white mb-3 tracking-tight group-hover:text-cyan-300 transition-colors">
                    {item.title}
                  </h3>

                  {/* Description */}
                  <p className="text-slate-300 text-sm leading-relaxed mb-6">
                    {item.description}
                  </p>

                  {/* Feature Checklist */}
                  <ul className="space-y-2.5 pt-4 border-t border-slate-800/80">
                    {item.details.map((detail, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-300">
                        <CheckCircle className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
                        <span>{detail}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Interactive trigger */}
                <div className="mt-8 pt-4 border-t border-slate-800/60">
                  <button
                    onClick={() => onStartStep(item.step)}
                    className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
                  >
                    <span>{item.step === 1 ? 'Go to Login' : item.step === 2 ? 'Browse Catalog' : 'Track Order Demo'}</span>
                    <ArrowRight className="w-4 h-4 text-cyan-400 group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
