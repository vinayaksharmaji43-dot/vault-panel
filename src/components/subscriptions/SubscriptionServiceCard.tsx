import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles, Tag, Clock } from 'lucide-react';
import type { SubscriptionService } from '../../types/subscriptions';
import {
  formatDiscountLabel,
  formatSubscriptionPrice,
  getAvailabilityMeta,
  getBestDiscountPercent,
  getStartingPlan,
} from '../../lib/subscriptionPricing';

interface SubscriptionServiceCardProps {
  service: SubscriptionService;
  detailHref: string;
}

export const SubscriptionServiceCard: React.FC<SubscriptionServiceCardProps> = ({
  service,
  detailHref,
}) => {
  const startingPlan = getStartingPlan(service.plans);
  const bestDiscount = getBestDiscountPercent(service.plans);
  const discountLabel = formatDiscountLabel(
    startingPlan ? startingPlan.discount_percent : bestDiscount
  );
  const availMeta = getAvailabilityMeta(service.availability_status);
  const activePlansCount = (service.plans || []).filter((p) => p.is_active).length;

  return (
    <Link
      to={detailHref}
      className="glass-card rounded-2xl p-5 flex flex-col justify-between group relative overflow-hidden border border-slate-800/80 hover:border-cyan-500/40 transition-all duration-300"
    >
      {/* Top highlight bar */}
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-indigo-500 via-cyan-400 to-transparent opacity-60 group-hover:opacity-100 transition-opacity" />

      <div>
        {/* Header: Logo + Badges */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            {service.logo_url ? (
              <img
                src={service.logo_url}
                alt={service.name}
                className="w-12 h-12 rounded-xl object-cover bg-slate-900 border border-slate-700/80 flex-shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-indigo-600/30 to-cyan-500/20 border border-indigo-500/30 flex items-center justify-center text-lg font-extrabold text-cyan-300 flex-shrink-0">
                {service.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                {service.category?.name && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 px-2 py-0.5 rounded-full">
                    {service.category.name}
                  </span>
                )}
                {service.is_featured && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
                    <Sparkles className="w-2.5 h-2.5" />
                    Featured
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-white truncate mt-1 group-hover:text-cyan-300 transition-colors">
                {service.name}
              </h3>
            </div>
          </div>

          {discountLabel && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 whitespace-nowrap flex-shrink-0">
              <Tag className="w-3 h-3" />
              {discountLabel}
            </span>
          )}
        </div>

        {/* Description */}
        <p className="text-xs text-slate-300/90 leading-relaxed line-clamp-2 min-h-[2.5rem] mb-4">
          {service.description || 'Authorized digital subscription via verified channels.'}
        </p>
      </div>

      {/* Footer: Pricing + Availability + CTA */}
      <div className="pt-3.5 border-t border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${availMeta.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${availMeta.dotClass}`} />
            {availMeta.label}
          </span>

          {activePlansCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
              <Clock className="w-3 h-3 text-slate-500" />
              {activePlansCount} {activePlansCount === 1 ? 'plan' : 'plans'}
            </span>
          )}
        </div>

        <div className="flex items-end justify-between gap-2">
          <div>
            {startingPlan ? (
              <>
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Starting from ({startingPlan.duration_label})
                </div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-lg font-extrabold text-white">
                    {formatSubscriptionPrice(startingPlan.selling_price, startingPlan.currency)}
                  </span>
                  {startingPlan.reference_price > startingPlan.selling_price && (
                    <span className="text-xs text-slate-500 line-through">
                      {formatSubscriptionPrice(
                        startingPlan.reference_price,
                        startingPlan.currency
                      )}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Pricing
                </div>
                <div className="text-xs font-semibold text-slate-300 mt-0.5">
                  Plans updated by Admin
                </div>
              </div>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 group-hover:bg-gradient-to-r group-hover:from-indigo-600 group-hover:to-cyan-600 text-xs font-bold text-slate-200 group-hover:text-white border border-slate-700 group-hover:border-transparent transition-all">
            <span>View</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </div>
      </div>
    </Link>
  );
};
