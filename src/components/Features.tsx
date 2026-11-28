import React from 'react';
import { 
  Sliders, 
  ShieldCheck, 
  Zap, 
  Check, 
  Sparkles,
  ArrowRight,
  Lock
} from 'lucide-react';

interface FeaturesProps {
  onLearnMore?: () => void;
}

export const Features: React.FC<FeaturesProps> = ({ onLearnMore }) => {
  const mainFeatures = [
    {
      title: 'Easy Service Management',
      tagline: 'Simple & Intuitive',
      description:
        'Navigate effortlessly through hundreds of categorized services. Filter, configure quantities, and submit requests within seconds from an uncluttered, modern interface.',
      icon: Sliders,
      topAccent: 'from-blue-500 via-indigo-500 to-transparent',
      iconColor: 'text-indigo-400',
      iconBg: 'bg-indigo-500/15 border-indigo-500/30',
      highlights: [
        'One-click category filtering',
        'Custom order sizes & scheduling',
        'Bulk service requests support',
        'Transparent package specifications',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
            <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">YouTube</span>
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">Instagram</span>
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800">Telegram</span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 pt-1">
            <span>Selected Qty:</span>
            <span className="text-cyan-400 font-bold">10,000 Units</span>
          </div>
        </div>
      ),
    },
    {
      title: 'Secure & Reliable Platform',
      tagline: 'Enterprise-Grade Defense',
      description:
        'Engineered with Cloudflare Workers Edge security and Google Firebase database protection. No passwords or account credentials are ever required for digital services.',
      icon: ShieldCheck,
      topAccent: 'from-cyan-400 via-sky-500 to-transparent',
      iconColor: 'text-cyan-400',
      iconBg: 'bg-cyan-500/15 border-cyan-500/30',
      highlights: [
        'Zero credential sharing needed',
        'Encrypted database transactions',
        'Cloudflare edge DDoS mitigation',
        'High-uptime automated architecture',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Lock className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-white">Zero-Trust Edge</div>
              <div className="text-[10px] text-emerald-400 font-mono">TLS 1.3 Verified</div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Protected
          </span>
        </div>
      ),
    },
    {
      title: 'Fast Order Tracking',
      tagline: 'Real-Time Visibility',
      description:
        'Watch your orders progress continuously with live status updates, start counts, remaining tallies, and instant completion records directly from your panel.',
      icon: Zap,
      topAccent: 'from-amber-400 via-orange-500 to-transparent',
      iconColor: 'text-amber-400',
      iconBg: 'bg-amber-500/15 border-amber-500/30',
      highlights: [
        'Live percentage progress indicators',
        'Detailed start & current count audits',
        'Instant status notifications',
        'Searchable historical order logs',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono text-slate-300">#VP-90412</span>
            <span className="text-amber-400 font-semibold">88% Dispatched</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full w-[88%] rounded-full bg-gradient-to-r from-amber-400 to-cyan-400 animate-pulse" />
          </div>
        </div>
      ),
    },
  ];

  return (
    <section id="features" className="py-24 relative overflow-hidden bg-slate-950">
      {/* Decorative Glow */}
      <div className="absolute top-1/2 left-0 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none -z-10" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-indigo-400 mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Built For Precision &amp; Scale</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-[-0.02em]">
            Designed to Make Digital Services <br className="hidden sm:block" />
            <span className="bg-gradient-to-r from-indigo-400 via-sky-400 to-cyan-300 bg-clip-text text-transparent">
              Effortless &amp; Reliable
            </span>
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-300">
            Vault Panel eliminates tedious friction with enterprise-grade stability, lightning speed, and clear tracking.
          </p>
        </div>

        {/* 3 Main Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {mainFeatures.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="glass-card group relative rounded-2xl p-8 flex flex-col justify-between overflow-hidden"
              >
                {/* Top Edge Gradient Line */}
                <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r ${feat.topAccent} opacity-70 group-hover:opacity-100 transition-opacity`} />

                {/* Top Corner Glow on hover */}
                <div className="absolute top-0 right-0 w-36 h-36 bg-gradient-to-bl from-indigo-500/15 via-transparent to-transparent rounded-tr-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                <div>
                  {/* Icon & Tag */}
                  <div className="flex items-center justify-between mb-6">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center ${feat.iconBg} border ${feat.iconColor} shadow-inner transition-transform group-hover:scale-110 duration-300`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <span className="text-xs font-mono font-medium px-2.5 py-1 rounded-full bg-slate-900 text-slate-400 border border-slate-800">
                      0{idx + 1}
                    </span>
                  </div>

                  {/* Title & Tagline */}
                  <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1">
                    {feat.tagline}
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-3 tracking-tight group-hover:text-cyan-300 transition-colors">
                    {feat.title}
                  </h3>

                  {/* Description */}
                  <p className="text-slate-300 text-sm leading-relaxed mb-5">
                    {feat.description}
                  </p>

                  {/* Embedded Mini-UI Visual */}
                  {feat.miniUi}

                  {/* Highlights Bullet List */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-800/80">
                    {feat.highlights.map((highlight) => (
                      <div key={highlight} className="flex items-center gap-2.5 text-xs text-slate-300">
                        <div className="w-4 h-4 rounded-full bg-emerald-500/15 text-emerald-400 flex items-center justify-center flex-shrink-0">
                          <Check className="w-3 h-3" />
                        </div>
                        <span>{highlight}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom Status / Footer */}
                <div className="mt-8 pt-4 border-t border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-400">Production Ready</span>
                  <button
                    onClick={onLearnMore}
                    className="text-cyan-400 font-semibold flex items-center gap-1 group-hover:translate-x-1 transition-transform cursor-pointer bg-transparent border-0 p-0"
                  >
                    <span>Explore Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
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
