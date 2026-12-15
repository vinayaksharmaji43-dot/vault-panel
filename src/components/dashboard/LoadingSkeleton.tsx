import React from 'react';
import { SquareMorphLoader } from '../SquareMorphLoader';

export const CardsSkeleton: React.FC<{ count?: number }> = ({ count = 5 }) => (
  <div className="space-y-3">
    <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
      <SquareMorphLoader className="w-3.5 h-3.5 text-cyan-400" label="Loading cards" />
      <span>Loading...</span>
    </div>
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
        count >= 5 ? 'xl:grid-cols-5' : 'lg:grid-cols-4'
      } gap-4`}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="h-3 w-24 rounded-md skeleton-shimmer" />
            <div className="h-8 w-8 rounded-xl skeleton-shimmer" />
          </div>
          <div className="h-7 w-28 rounded-md skeleton-shimmer" />
          <div className="h-2.5 w-32 rounded-md skeleton-shimmer" />
        </div>
      ))}
    </div>
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="rounded-2xl bg-slate-900/70 border border-slate-800/90 p-5 space-y-4">
    <div className="flex items-center gap-2.5 pb-2 border-b border-slate-800/70 text-xs font-semibold text-slate-400">
      <SquareMorphLoader className="w-3.5 h-3.5 text-cyan-400" label="Loading data" />
      <span>Loading data...</span>
    </div>
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="flex items-center justify-between gap-4 py-2 border-b border-slate-800/60 last:border-0"
      >
        <div className="h-4 w-1/3 rounded-md skeleton-shimmer" />
        <div className="h-4 w-1/4 rounded-md skeleton-shimmer" />
        <div className="h-4 w-20 rounded-md skeleton-shimmer" />
      </div>
    ))}
  </div>
);
