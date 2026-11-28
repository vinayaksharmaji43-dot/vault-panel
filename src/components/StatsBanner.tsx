import React from 'react';
import { Activity, Zap, Globe, Sparkles } from 'lucide-react';

export const StatsBanner: React.FC = () => {
  const stats = [
    {
      label: 'Platform Availability',
      value: '99.98%',
      subtitle: 'Continuous uptime & health checks',
      icon: Activity,
      color: 'text-emerald-400',
    },
    {
      label: 'Delivered Orders',
      value: '1.2M+',
      subtitle: 'Across YouTube, IG, & Telegram',
      icon: Zap,
      color: 'text-cyan-400',
    },
    {
      label: 'Avg. Dispatch Velocity',
      value: '< 45s',
      subtitle: 'Sub-second automated queuing',
      icon: Sparkles,
      color: 'text-amber-400',
    },
    {
      label: 'Global Edge Footprint',
      value: '310+ Cities',
      subtitle: 'Cloudflare Workers static & API edge',
      icon: Globe,
      color: 'text-indigo-400',
    },
  ];

  return (
    <div className="border-y border-slate-800/80 bg-slate-950/80 py-10 relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8">
          {stats.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="text-center sm:text-left flex flex-col sm:flex-row items-center sm:items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center flex-shrink-0">
                  <Icon className={`w-5 h-5 ${item.color}`} />
                </div>
                <div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    {item.value}
                  </div>
                  <div className="text-xs font-semibold text-slate-300 mt-0.5">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-400 hidden sm:block">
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
