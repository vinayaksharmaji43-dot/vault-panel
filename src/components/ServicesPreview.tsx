import React from 'react';
import { 
  Sparkles, 
  Info,
  Send,
  Globe,
  ArrowRight
} from 'lucide-react';

// Crisp, accurate brand icon SVGs
const YoutubeIcon: React.FC<{ className?: string }> = ({ className = "w-6 h-6" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path
      fill="#ef4444"
      d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"
    />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = "w-6 h-6" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" className="text-pink-500" stroke="currentColor" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" className="text-pink-400" stroke="currentColor" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" className="text-pink-400" stroke="currentColor" />
  </svg>
);

interface ServicesPreviewProps {
  onOpenGetStarted: () => void;
}

export const ServicesPreview: React.FC<ServicesPreviewProps> = ({ 
  onOpenGetStarted 
}) => {
  const categoryCards = [
    {
      id: 'youtube',
      title: 'YouTube Services',
      description: 'High-retention views, channel subscribers, watch hours, and organic engagement packages.',
      tags: ['High-Retention Views', 'Subscribers', 'Watch Time', 'Likes'],
      icon: <YoutubeIcon className="w-6 h-6" />,
      topAccent: 'from-red-500 via-rose-500 to-transparent',
      hoverClass: 'hover:border-red-500/40 hover:shadow-red-500/10',
      iconBg: 'bg-red-500/10 border-red-500/25',
    },
    {
      id: 'instagram',
      title: 'Instagram Services',
      description: 'Targeted followers, viral reel views, instant likes, and profile reach enhancement.',
      tags: ['Active Followers', 'Reel Views', 'Instant Likes', 'Reach'],
      icon: <InstagramIcon className="w-6 h-6" />,
      topAccent: 'from-pink-500 via-fuchsia-500 to-transparent',
      hoverClass: 'hover:border-pink-500/40 hover:shadow-pink-500/10',
      iconBg: 'bg-pink-500/10 border-pink-500/25',
    },
    {
      id: 'telegram',
      title: 'Telegram Services',
      description: 'Real channel members, automated post views, emoji reactions, and supergroup growth.',
      tags: ['Channel Members', 'Post Views', 'Reactions', 'Group Growth'],
      icon: <Send className="w-6 h-6 text-sky-400" />,
      topAccent: 'from-sky-400 via-cyan-500 to-transparent',
      hoverClass: 'hover:border-sky-500/40 hover:shadow-sky-500/10',
      iconBg: 'bg-sky-500/10 border-sky-500/25',
    },
    {
      id: 'other',
      title: 'Other Digital Services',
      description: 'Geo-targeted website traffic, Discord community boosts, and custom digital solutions.',
      tags: ['Website Traffic', 'Discord Boosts', 'SEO Signals', 'Custom'],
      icon: <Globe className="w-6 h-6 text-indigo-400" />,
      topAccent: 'from-indigo-500 via-violet-500 to-transparent',
      hoverClass: 'hover:border-indigo-500/40 hover:shadow-indigo-500/10',
      iconBg: 'bg-indigo-500/10 border-indigo-500/25',
    },
  ];

  return (
    <section id="services" className="py-24 relative overflow-hidden bg-slate-950">
      {/* Background Accent */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-full max-w-6xl h-80 bg-cyan-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-indigo-400 mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Service Categories Preview</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-[-0.02em]">
            Comprehensive Digital Service Categories
          </h2>
          <p className="mt-4 text-base sm:text-lg text-slate-300">
            Explore our core service categories across leading digital platforms. Sign in to unlock the full service catalog.
          </p>

          {/* Phase 1 Notice Box */}
          <div className="mt-6 inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-900/90 border border-indigo-500/30 text-xs text-indigo-300 max-w-xl text-left">
            <Info className="w-4 h-4 text-cyan-400 flex-shrink-0" />
            <span>
              <strong>Category Previews Only:</strong> Full service lists, live pricing, and order placement will be available inside your dashboard after login.
            </span>
          </div>
        </div>

        {/* 4 Service Category Headline Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {categoryCards.map((cat) => (
            <div
              key={cat.id}
              onClick={onOpenGetStarted}
              className={`glass-card relative rounded-2xl p-6 flex flex-col justify-between group cursor-pointer overflow-hidden ${cat.hoverClass}`}
            >
              {/* Top Gradient Edge */}
              <div className={`absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r ${cat.topAccent} opacity-75 group-hover:opacity-100 transition-opacity`} />

              <div>
                {/* Platform Icon */}
                <div className={`w-12 h-12 rounded-xl border flex items-center justify-center mb-5 group-hover:scale-110 transition-transform duration-300 ${cat.iconBg}`}>
                  {cat.icon}
                </div>

                {/* Category Headline */}
                <h3 className="text-xl font-bold text-white group-hover:text-cyan-300 transition-colors mb-2.5">
                  {cat.title}
                </h3>

                {/* Short Description */}
                <p className="text-slate-300 text-xs sm:text-sm leading-relaxed mb-5">
                  {cat.description}
                </p>

                {/* Preview Tags */}
                <div className="flex flex-wrap gap-1.5 mb-6">
                  {cat.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-slate-900/90 text-slate-300 border border-slate-800"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bottom Preview Action */}
              <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-400">Category Preview</span>
                <span className="text-cyan-400 flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  Explore <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom CTA Banner */}
        <div className="mt-16 relative rounded-2xl bg-gradient-to-r from-indigo-900/50 via-slate-900 to-cyan-900/50 border border-indigo-500/30 p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 backdrop-blur-md shadow-2xl shadow-indigo-500/10 overflow-hidden">
          <div className="absolute -right-12 -top-12 w-48 h-48 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="relative z-10">
            <h3 className="text-xl sm:text-2xl font-bold text-white mb-2">
              Ready to access the full service catalog?
            </h3>
            <p className="text-slate-300 text-sm max-w-xl">
              Vault Panel is engineered to handle millions of requests with sub-second orchestration and complete confidentiality.
            </p>
          </div>
          <button
            onClick={onOpenGetStarted}
            className="btn-shimmer relative z-10 flex-shrink-0 inline-flex items-center gap-2 px-7 py-3.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-cyan-500 hover:from-indigo-500 hover:to-cyan-400 shadow-lg shadow-indigo-600/30 transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Create Free Account</span>
          </button>
        </div>
      </div>
    </section>
  );
};
