import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, ArrowRight } from 'lucide-react';
import { fetchPublicSubscriptionCatalog } from '../../lib/subscriptionsApi';
import { SubscriptionServiceCard } from './SubscriptionServiceCard';
import type { SubscriptionService } from '../../types/subscriptions';

export const FeaturedSubscriptionsSection: React.FC = () => {
  const [featured, setFeatured] = useState<SubscriptionService[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicSubscriptionCatalog({ featuredOnly: true })
      .then((res) => {
        if (active) setFeatured(res.services.slice(0, 6));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // If no featured services exist in Supabase yet, still show a clean CTA banner to the marketplace
  return (
    <section id="digital-subscriptions" className="py-20 relative overflow-hidden bg-slate-950 border-t border-slate-900">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-5xl h-72 bg-indigo-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-cyan-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Digital Subscriptions Marketplace</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              Featured Digital Subscriptions
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              Explore authorized OTT, Music, Education, Anime, Design, and VPN subscription plans
              managed directly with private 1-on-1 order support.
            </p>
          </div>

          <Link
            to="/subscriptions"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition-all self-start md:self-auto"
          >
            <span>Explore Digital Subscriptions</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loaded && featured.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {featured.map((svc) => (
              <SubscriptionServiceCard
                key={svc.id}
                service={svc}
                detailHref={`/subscriptions/${svc.slug || svc.id}`}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-white">
                Browse OTT, Music, Education, Anime, Design & VPN Plans
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                View live availability, compare plans, and chat privately with our team for every
                order.
              </p>
            </div>
            <Link
              to="/subscriptions"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white whitespace-nowrap"
            >
              <span>Open Marketplace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
};
