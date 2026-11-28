import React from 'react';

export const CardsSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 animate-pulse space-y-3"
      >
        <div className="h-3 w-24 bg-slate-800 rounded" />
        <div className="h-7 w-20 bg-slate-800 rounded" />
        <div className="h-2.5 w-32 bg-slate-800/70 rounded" />
      </div>
    ))}
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 animate-pulse space-y-4">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center justify-between gap-4 py-2 border-b border-slate-800/60 last:border-0">
        <div className="h-4 w-1/3 bg-slate-800 rounded" />
        <div className="h-4 w-1/4 bg-slate-800 rounded" />
        <div className="h-4 w-20 bg-slate-800 rounded" />
      </div>
    ))}
  </div>
);
