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
      topAccent: 'from-[#2B3BFF] via-[#5265FF] to-transparent',
      iconColor: 'text-[#7185FF]',
      iconBg: 'bg-[#2B3BFF]/15 border-[#2B3BFF]/35',
      highlights: [
        'One-click category filtering',
        'Custom order sizes & scheduling',
        'Bulk service requests support',
        'Transparent package specifications',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-[#05060F]/90 border border-[#2B3BFF]/25 space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
            <span className="px-2 py-0.5 rounded bg-[#2B3BFF]/20 text-[#7185FF] border border-[#2B3BFF]/35">YouTube</span>
            <span className="px-2 py-0.5 rounded bg-[#0B0D1A] text-[#A1A1B5] border border-[#2B3BFF]/20">Instagram</span>
            <span className="px-2 py-0.5 rounded bg-[#0B0D1A] text-[#A1A1B5] border border-[#2B3BFF]/20">Telegram</span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1B5] pt-1">
            <span>Selected Qty:</span>
            <span className="text-[#7185FF] font-bold">10,000 Units</span>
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
      topAccent: 'from-[#5265FF] via-[#7185FF] to-transparent',
      iconColor: 'text-[#7185FF]',
      iconBg: 'bg-[#2B3BFF]/15 border-[#5265FF]/35',
      highlights: [
        'Zero credential sharing needed',
        'Encrypted database transactions',
        'Cloudflare edge DDoS mitigation',
        'High-uptime automated architecture',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-[#05060F]/90 border border-[#2B3BFF]/25 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#2B3BFF]/20 border border-[#5265FF]/35 flex items-center justify-center text-[#7185FF]">
              <Lock className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="text-[11px] font-bold text-white">Zero-Trust Edge</div>
              <div className="text-[10px] text-[#7185FF] font-mono">TLS 1.3 Verified</div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#2B3BFF]/15 text-[#7185FF] border border-[#2B3BFF]/30">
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
      topAccent: 'from-[#7185FF] via-[#2B3BFF] to-transparent',
      iconColor: 'text-[#7185FF]',
      iconBg: 'bg-[#2B3BFF]/15 border-[#2B3BFF]/35',
      highlights: [
        'Live percentage progress indicators',
        'Detailed start & current count audits',
        'Instant status notifications',
        'Searchable historical order logs',
      ],
      miniUi: (
        <div className="mb-5 p-3 rounded-xl bg-[#05060F]/90 border border-[#2B3BFF]/25 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono text-[#A1A1B5]">#VP-90412</span>
            <span className="text-[#7185FF] font-semibold">88% Dispatched</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#0B0D1A] overflow-hidden border border-[#2B3BFF]/20">
            <div className="h-full w-[88%] rounded-full bg-gradient-to-r from-[#2B3BFF] to-[#7185FF] animate-pulse" />
          </div>
        </div>
      ),
    },
  ];

  return (
    <section id="features" className="py-16 sm:py-20 relative overflow-hidden bg-[#05060F]">
      {/* Decorative Electric Indigo Glows */}
      <div className="absolute top-1/2 left-0 w-96 h-96 bg-[#2B3BFF]/12 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-0 right-0 w-96 h-96 bg-[#5265FF]/12 rounded-full blur-3xl pointer-events-none -z-10" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B0D1A] border border-[#2B3BFF]/30 text-xs font-semibold text-[#7185FF] mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Built For Speed &amp; Trust</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-[-0.02em]">
            Fast, Secure &amp;{' '}
            <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
              Effortless Delivery
            </span>
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#A1A1B5]">
            Simple ordering, automated wallet protection, and live progress tracking.
          </p>
        </div>

        {/* 3 Main Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
          {mainFeatures.map((feat, idx) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="lp-card group relative rounded-2xl p-8 flex flex-col justify-between overflow-hidden"
              >
                {/* Top Edge Gradient Line */}
                <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r ${feat.topAccent} opacity-75 group-hover:opacity-100 transition-opacity`} />

                {/* Top Corner Glow on hover */}
                <div className="absolute top-0 right-0 w-36 h-36 bg-gradient-to-bl from-[#2B3BFF]/20 via-transparent to-transparent rounded-tr-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

                <div>
                  {/* Icon & Tag */}
                  <div className="flex items-center justify-between mb-6">
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center ${feat.iconBg} border ${feat.iconColor} shadow-inner transition-transform group-hover:scale-110 duration-300`}
                    >
                      <Icon className="w-7 h-7" />
                    </div>
                    <span className="text-xs font-mono font-medium px-2.5 py-1 rounded-full bg-[#05060F] text-[#A1A1B5] border border-[#2B3BFF]/25">
                      0{idx + 1}
                    </span>
                  </div>

                  {/* Title & Tagline */}
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#7185FF] mb-1">
                    {feat.tagline}
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-3 tracking-tight group-hover:text-[#7185FF] transition-colors">
                    {feat.title}
                  </h3>

                  {/* Description */}
                  <p className="text-[#A1A1B5] text-sm leading-relaxed mb-5">
                    {feat.description}
                  </p>

                  {/* Embedded Mini-UI Visual */}
                  {feat.miniUi}

                  {/* Highlights Bullet List */}
                  <div className="space-y-2.5 pt-4 border-t border-[#2B3BFF]/20">
                    {feat.highlights.map((highlight) => (
                      <div key={highlight} className="flex items-center gap-2.5 text-xs text-white/90">
                        <div className="w-4 h-4 rounded-full bg-[#2B3BFF]/20 text-[#7185FF] flex items-center justify-center flex-shrink-0 border border-[#2B3BFF]/30">
                          <Check className="w-3 h-3" />
                        </div>
                        <span>{highlight}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom Status / Footer */}
                <div className="mt-8 pt-4 border-t border-[#2B3BFF]/20 flex items-center justify-between text-xs text-[#A1A1B5]">
                  <span className="font-medium text-[#A1A1B5]">Production Ready</span>
                  <button
                    type="button"
                    onClick={onLearnMore}
                    className="text-[#7185FF] hover:text-white font-semibold flex items-center gap-1 group-hover:translate-x-1 transition-all cursor-pointer bg-transparent border-0 p-0"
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
