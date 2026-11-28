import React from 'react';
import { BookOpen, Sparkles, Clock } from 'lucide-react';

export const BlogComingSoonPage: React.FC = () => {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] text-center p-6 space-y-6">
      <div className="relative flex items-center justify-center w-20 h-20 rounded-3xl bg-gradient-to-tr from-amber-600 via-orange-500 to-rose-500 p-0.5 shadow-2xl shadow-amber-600/20">
        <div className="w-full h-full bg-slate-950 rounded-[22px] flex items-center justify-center">
          <BookOpen className="w-9 h-9 text-amber-400" />
        </div>
      </div>

      <div className="max-w-md space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold uppercase tracking-wider">
          <Clock className="w-3.5 h-3.5" />
          <span>Module In Development</span>
        </div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight">
          Blog & Content Management
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          The Vault Panel article publishing engine, SEO metadata tools, and customer knowledge-base system will be released in an upcoming version update.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg w-full text-left">
        <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1">
          <div className="font-bold text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Rich Articles
          </div>
          <p className="text-slate-400 text-[11px]">Markdown and visual editor for publishing platform tutorials.</p>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1">
          <div className="font-bold text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-orange-400" /> SEO Optimization
          </div>
          <p className="text-slate-400 text-[11px]">Dynamic OpenGraph tags and search engine site maps.</p>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs space-y-1">
          <div className="font-bold text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-rose-400" /> Announcements
          </div>
          <p className="text-slate-400 text-[11px]">One-click syndicate to public overview news ticker.</p>
        </div>
      </div>
    </div>
  );
};
