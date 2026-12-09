import React from 'react';
import { 
  Sparkles, 
  Info,
  Send,
  Globe,
  ArrowRight,
  Rocket,
} from 'lucide-react';

import { LiquidButton } from './LiquidButton';

// Crisp, accurate brand icon SVGs
const YoutubeIcon: React.FC<{ className?: string }> = ({ className = "w-7 h-7" }) => (
  <svg className={`${className} drop-shadow-sm`} viewBox="0 0 24 24" fill="currentColor">
    <path
      fill="#FF2A2A"
      d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
    />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = "w-7 h-7" }) => (
  <svg className={`${className} drop-shadow-sm`} viewBox="0 0 24 24" fill="none" stroke="url(#spIgGrad)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <linearGradient id="spIgGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#fbbf24" />
        <stop offset="50%" stopColor="#f472b6" />
        <stop offset="100%" stopColor="#a78bfa" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);

interface ServicesPreviewProps {
  onOpenGetStarted: () => void;
  onOrderNow?: () => void;
  isRegisteredVisitor?: boolean;
}

export const ServicesPreview: React.FC<ServicesPreviewProps> = ({ 
  onOpenGetStarted,
  onOrderNow,
  isRegisteredVisitor = false,
}) => {
  const categoryCards = [
    {
      id: 'youtube',
      title: 'YouTube Services',
      description: 'High-retention views, subscribers, watch hours & likes.',
      tags: ['Retention Views', 'Subscribers', 'Watch Time'],
      icon: <YoutubeIcon className="w-7 h-7" />,
      topAccent: 'from-[#2B3BFF] via-[#5265FF] to-transparent',
      hoverClass: 'hover:border-[#7185FF]/60',
      iconBg: 'bg-[#05060F] border-[#2B3BFF]/35 shadow-[0_8px_22px_-6px_rgba(43,59,255,0.45)]',
    },
    {
      id: 'instagram',
      title: 'Instagram Services',
      description: 'Real followers, viral reel views, instant likes & reach.',
      tags: ['Followers', 'Reel Views', 'Instant Likes'],
      icon: <InstagramIcon className="w-7 h-7" />,
      topAccent: 'from-[#5265FF] via-[#7185FF] to-transparent',
      hoverClass: 'hover:border-[#7185FF]/60',
      iconBg: 'bg-[#05060F] border-[#2B3BFF]/35 shadow-[0_8px_22px_-6px_rgba(43,59,255,0.45)]',
    },
    {
      id: 'telegram',
      title: 'Telegram Services',
      description: 'Channel members, post views, reactions & group growth.',
      tags: ['Members', 'Post Views', 'Reactions'],
      icon: <Send className="w-7 h-7 text-[#7185FF] drop-shadow-sm" strokeWidth={2.4} />,
      topAccent: 'from-[#2B3BFF] via-[#7185FF] to-transparent',
      hoverClass: 'hover:border-[#7185FF]/60',
      iconBg: 'bg-[#05060F] border-[#2B3BFF]/35 shadow-[0_8px_22px_-6px_rgba(43,59,255,0.45)]',
    },
    {
      id: 'other',
      title: 'Multi-Server SMM & More',
      description: 'Automated Server 1, 2 & 3 routing for TikTok, X, Discord & SEO.',
      tags: ['Server 1, 2 & 3', 'TikTok & X', 'Discord & SEO'],
      icon: <Globe className="w-7 h-7 text-[#7185FF] drop-shadow-sm" strokeWidth={2.4} />,
      topAccent: 'from-[#7185FF] via-[#2B3BFF] to-transparent',
      hoverClass: 'hover:border-[#7185FF]/60',
      iconBg: 'bg-[#05060F] border-[#2B3BFF]/35 shadow-[0_8px_22px_-6px_rgba(43,59,255,0.45)]',
    },
  ];

  return (
    <section id="services" className="py-16 sm:py-20 relative overflow-hidden bg-[#05060F]">
      {/* Background Accent */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-full max-w-6xl h-80 bg-[#2B3BFF]/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B0D1A] border border-[#2B3BFF]/30 text-xs font-semibold text-[#7185FF] mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Service Categories</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-[-0.02em]">
            Everything You Need to{' '}
            <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
              Grow
            </span>
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#A1A1B5]">
            Dual-server SMM packages and digital growth services ready in one clean dashboard.
          </p>

          {/* Compact Notice Box */}
          <div className="mt-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[#0B0D1A] border border-[#2B3BFF]/30 text-xs text-[#A1A1B5] max-w-xl text-left">
            <Info className="w-3.5 h-3.5 text-[#7185FF] flex-shrink-0" />
            <span>Sign in to unlock live prices, countries, and instant ordering.</span>
          </div>
        </div>

        {/* 4 Service Category Headline Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {categoryCards.map((cat) => (
            <div
              key={cat.id}
              onClick={onOpenGetStarted}
              className={`lp-card relative rounded-2xl p-6 flex flex-col justify-between group cursor-pointer overflow-hidden ${cat.hoverClass}`}
            >
              {/* Top Gradient Edge */}
              <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r ${cat.topAccent} opacity-80 group-hover:opacity-100 transition-opacity`} />

              <div>
                {/* Platform Icon */}
                <div className={`w-14 h-14 rounded-2xl border flex items-center justify-center mb-5 group-hover:scale-110 transition-transform duration-300 ${cat.iconBg}`}>
                  {cat.icon}
                </div>

                {/* Category Headline */}
                <h3 className="text-xl font-bold text-white group-hover:text-[#7185FF] transition-colors mb-2.5">
                  {cat.title}
                </h3>

                {/* Short Description */}
                <p className="text-[#A1A1B5] text-xs sm:text-sm leading-relaxed mb-5">
                  {cat.description}
                </p>

                {/* Preview Tags */}
                <div className="flex flex-wrap gap-1.5 mb-6">
                  {cat.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#05060F] text-[#A1A1B5] border border-[#2B3BFF]/25"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bottom Preview Action */}
              <div className="pt-4 border-t border-[#2B3BFF]/20 flex items-center justify-between text-xs font-semibold">
                <span className="text-[#A1A1B5]">Category Preview</span>
                <span className="text-[#7185FF] flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  Explore <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom CTA Banner */}
        <div className="mt-16 relative rounded-2xl bg-gradient-to-r from-[#2B3BFF]/20 via-[#0B0D1A] to-[#5265FF]/20 border border-[#2B3BFF]/35 p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 backdrop-blur-md shadow-[0_24px_60px_-20px_rgba(43,59,255,0.45)] overflow-hidden">
          <div className="absolute -right-12 -top-12 w-48 h-48 bg-[#2B3BFF]/20 rounded-full blur-2xl pointer-events-none" />
          <div className="relative z-10">
            <h3 className="text-xl sm:text-2xl font-bold text-white mb-2">
              Ready to access the full service catalog?
            </h3>
            <p className="text-[#A1A1B5] text-sm max-w-xl">
              Vault Panel is engineered to handle millions of requests with sub-second orchestration and complete confidentiality.
            </p>
          </div>
          <LiquidButton
            variant="primary"
            onClick={isRegisteredVisitor ? (onOrderNow || onOpenGetStarted) : onOpenGetStarted}
            className="relative z-10 flex-shrink-0 px-7 py-3.5 rounded-xl text-sm font-bold"
          >
            {isRegisteredVisitor ? (
              <>
                <Rocket className="w-4 h-4" />
                <span>Order Now</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Create Free Account</span>
              </>
            )}
          </LiquidButton>
        </div>
      </div>
    </section>
  );
};
