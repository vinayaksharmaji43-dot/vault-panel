import React from 'react';
import { 
  ShieldCheck, 
  Sparkles,
} from 'lucide-react';

interface AboutSectionProps {
  onOpenContact: () => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({ onOpenContact }) => {
  return (
    <section id="about" className="py-24 relative overflow-hidden bg-slate-900/30 border-t border-slate-800/80">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-cyan-400 mb-4">
          <Sparkles className="w-3.5 h-3.5" />
          <span>About Vault Panel</span>
        </div>

        <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
          A Modern Infrastructure for{' '}
          <span className="bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">
            Digital Service Delivery
          </span>
        </h2>

        <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl mx-auto">
          <strong>Vault Panel</strong> was conceptualized to solve the common frustrations users face in digital service portals: slow execution, fragmented tracking, unreliable uptime, and murky privacy standards.
        </p>
        <p className="mt-4 text-base text-slate-300 leading-relaxed max-w-3xl mx-auto">
          By combining modern edge computing with trusted cloud foundations, Vault Panel provides creators, agencies, and businesses with a transparent, fast, and secure gateway to manage their digital services all in one place.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <button
            onClick={onOpenContact}
            className="px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm font-semibold text-white transition-all cursor-pointer"
          >
            Contact Our Team
          </button>
          <div className="flex items-center gap-2 text-xs text-slate-400 px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Isolated Environment &amp; Confidential Execution</span>
          </div>
        </div>
      </div>
    </section>
  );
};
