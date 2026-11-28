import React from 'react';
import { X, Clock, ShieldCheck, Zap, Info, Sparkles } from 'lucide-react';
import type { ServiceItem } from '../data/servicesData';

interface ServiceModalProps {
  service: ServiceItem | null;
  onClose: () => void;
  onOpenGetStarted: () => void;
}

export const ServiceModal: React.FC<ServiceModalProps> = ({
  service,
  onClose,
  onOpenGetStarted,
}) => {
  if (!service) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl shadow-black/60 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
            {service.category.toUpperCase()} CATEGORY
          </span>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
            {service.badge}
          </span>
        </div>

        <h3 className="text-xl sm:text-2xl font-bold text-white mb-2">
          {service.name}
        </h3>

        <p className="text-sm text-slate-300 mb-6 leading-relaxed">
          {service.description}
        </p>

        {/* Specifications Table */}
        <div className="bg-slate-950/70 rounded-xl border border-slate-800 p-4 space-y-3 mb-6 text-xs sm:text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-cyan-400" /> Start & Velocity
            </span>
            <span className="font-semibold text-white">{service.speed}</span>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800/80 pt-2.5">
            <span className="text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400" /> Retention Benchmark
            </span>
            <span className="font-semibold text-white">{service.retention}</span>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800/80 pt-2.5">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-400" /> Capacity Bounds
            </span>
            <span className="font-mono text-cyan-300">{service.minMax}</span>
          </div>
        </div>

        {/* Phase Notice */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-start gap-2.5 text-xs text-slate-300 mb-6">
          <Info className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
          <div>
            <strong className="text-white block">Preview Mode Only</strong>
            Live order placements and real-time balance deductions are disabled in Phase 1. Complete ordering functionality will launch after authentication and wallet modules are connected in Phase 2.
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              onClose();
              onOpenGetStarted();
            }}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Register for Early Access</span>
          </button>
          <button
            onClick={onClose}
            className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
