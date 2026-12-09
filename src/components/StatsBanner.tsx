import React from 'react';
import { Activity, Zap, Globe, Sparkles } from 'lucide-react';

export const StatsBanner: React.FC = () => {
  const stats = [
    {
      label: 'Platform Availability',
      value: '99.98%',
      subtitle: 'Continuous uptime & health checks',
      icon: Activity,
      color: 'text-[#7185FF]',
    },
    {
      label: 'Delivered Orders',
      value: '1.2M+',
      subtitle: 'Across YouTube, IG, & Telegram',
      icon: Zap,
      color: 'text-[#5265FF]',
    },
    {
      label: 'Avg. Dispatch Velocity',
      value: '< 45s',
      subtitle: 'Sub-second automated queuing',
      icon: Sparkles,
      color: 'text-[#7185FF]',
    },
    {
      label: 'Global Edge Footprint',
      value: '310+ Cities',
      subtitle: 'Cloudflare Workers static & API edge',
      icon: Globe,
      color: 'text-[#5265FF]',
    },
  ];

  return (
    <div className="border-y border-[#2B3BFF]/25 bg-[#05060F] py-10 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-r from-[#2B3BFF]/5 via-transparent to-[#5265FF]/5 pointer-events-none" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
          {stats.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="lp-card rounded-2xl p-4 sm:p-5 text-center sm:text-left flex flex-col sm:flex-row items-center sm:items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#2B3BFF]/15 border border-[#2B3BFF]/30 flex items-center justify-center flex-shrink-0 shadow-[0_0_16px_-4px_rgba(43,59,255,0.45)]">
                  <Icon className={`w-5 h-5 ${item.color}`} />
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    {item.value}
                  </div>
                  <div className="text-xs font-semibold text-white/90 mt-0.5">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-[#A1A1B5] hidden sm:block mt-0.5">
                    {item.subtitle}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
