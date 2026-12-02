import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  ShoppingBag,
  Layers,
} from 'lucide-react';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { AuthModal } from '../../components/AuthModal';
import { ContactModal } from '../../components/ContactModal';
import { LegalModal } from '../../components/LegalModal';
import { SubscriptionServiceCard } from '../../components/subscriptions/SubscriptionServiceCard';
import { CardsSkeleton } from '../../components/dashboard/LoadingSkeleton';
import { useAuth } from '../../context/AuthContext';
import { fetchPublicSubscriptionCatalog } from '../../lib/subscriptionsApi';
import type {
  SubscriptionCategory,
  SubscriptionService,
} from '../../types/subscriptions';

interface DigitalSubscriptionsPageProps {
  embedded?: boolean;
}

export const DigitalSubscriptionsPage: React.FC<DigitalSubscriptionsPageProps> = ({
  embedded = false,
}) => {
  const { user, logout, needsRegistration } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDashboard = embedded || location.pathname.startsWith('/dashboard');

  const [categories, setCategories] = useState<SubscriptionCategory[]>([]);
  const [services, setServices] = useState<SubscriptionService[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [availableOnly, setAvailableOnly] = useState(false);

  // Public wrapper modals (when not inside DashboardLayout)
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalType, setLegalType] = useState<'privacy' | 'terms'>('privacy');

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPublicSubscriptionCatalog();
      setCategories(data.categories);
      setServices(data.services);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Unable to load digital subscriptions marketplace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((svc) => {
      const matchCategory =
        selectedCategory === 'All' ||
        svc.category_id === selectedCategory ||
        svc.category?.slug === selectedCategory;
      const matchSearch =
        !q ||
        svc.name.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        (svc.category?.name || '').toLowerCase().includes(q);
      const matchAvail =
        !availableOnly ||
        svc.availability_status === 'available' ||
        svc.availability_status === 'limited';
      return matchCategory && matchSearch && matchAvail;
    });
  }, [services, selectedCategory, searchQuery, availableOnly]);

  const detailBase = isDashboard ? '/dashboard/subscriptions' : '/subscriptions';

  const content = (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/70 border border-slate-800 p-6 sm:p-8 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-xs font-bold text-cyan-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Digital Subscriptions Marketplace</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
              Authorized Digital Subscriptions & Gift Codes
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Browse verified streaming, music, education, anime, design, and VPN plans. Every
              order includes a private 1-on-1 order chat with our team — we never ask for your
              passwords or OTPs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {user && (
              <Link
                to="/dashboard/subscription-orders"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-white transition-colors"
              >
                <ShoppingBag className="w-4 h-4 text-cyan-400" />
                <span>My Subscription Orders</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Search & Category Filter Controls */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Netflix, Spotify, Canva, NordVPN..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-800 focus:border-cyan-500 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-xs font-semibold text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="rounded bg-slate-950 border-slate-700 text-cyan-500"
              />
              <span>Available Only</span>
            </label>

            <button
              type="button"
              onClick={loadCatalog}
              className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="Refresh catalog"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md shadow-indigo-600/20'
                : 'bg-slate-900/90 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-slate-900/90 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs sm:text-sm text-rose-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadCatalog}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-bold text-rose-200 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Services Grid */}
      {loading ? (
        <CardsSkeleton count={6} />
      ) : filteredServices.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-12 text-center space-y-3">
          <Layers className="w-10 h-10 text-slate-600 mx-auto" />
          <h3 className="text-base font-bold text-white">No matching subscriptions found</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {services.length === 0
              ? 'No digital subscription services are currently published. Check back soon or contact support.'
              : 'Try adjusting your search query, category filter, or availability toggle.'}
          </p>
          {(searchQuery || selectedCategory !== 'All' || availableOnly) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
                setAvailableOnly(false);
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredServices.map((svc) => (
            <SubscriptionServiceCard
              key={svc.id}
              service={svc}
              detailHref={`${detailBase}/${svc.slug || svc.id}`}
            />
          ))}
        </div>
      )}

      {/* Authorized Channels Compliance Note */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3 text-xs text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-slate-200">Authorized Delivery Policy:</strong> All listed
          digital subscriptions, vouchers, and gift codes are supplied exclusively through
          authorized channels. Vault Panel never sells unauthorized shared credentials and never
          requests customer account passwords or OTPs.
        </p>
      </div>
    </div>
  );

  if (isDashboard) {
    return content;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      <Navbar
        onOpenLogin={() => {
          if (user) {
            navigate(needsRegistration ? '/complete-registration' : '/dashboard');
          } else {
            setAuthMode('login');
            setAuthModalOpen(true);
          }
        }}
        onOpenGetStarted={() => {
          if (user) {
            navigate(needsRegistration ? '/complete-registration' : '/dashboard');
          } else {
            setAuthMode('register');
            setAuthModalOpen(true);
          }
        }}
        currentUser={user}
        onSignOut={logout}
      />

      <main className="flex-1 pt-28 pb-20 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
        {content}
      </main>

      <Footer
        onOpenPrivacy={() => {
          setLegalType('privacy');
          setLegalModalOpen(true);
        }}
        onOpenTerms={() => {
          setLegalType('terms');
          setLegalModalOpen(true);
        }}
        onOpenContact={() => setContactModalOpen(true)}
      />

      <AuthModal
        key={`${authMode}-${authModalOpen}`}
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authMode}
        currentUser={user}
      />
      <ContactModal isOpen={contactModalOpen} onClose={() => setContactModalOpen(false)} />
      <LegalModal
        isOpen={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
        type={legalType}
      />
    </div>
  );
};
