import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
  Tag,
  Clock,
  AlertCircle,
  ShoppingBag,
  FileText,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { Navbar } from '../../components/Navbar';
import { Footer } from '../../components/Footer';
import { AuthModal } from '../../components/AuthModal';
import { ContactModal } from '../../components/ContactModal';
import { LegalModal } from '../../components/LegalModal';
import { SubscriptionOrderModal } from '../../components/subscriptions/SubscriptionOrderModal';
import { useAuth } from '../../context/AuthContext';
import { fetchSubscriptionServiceDetail } from '../../lib/subscriptionsApi';
import {
  formatDiscountLabel,
  formatSubscriptionPrice,
  getAvailabilityMeta,
} from '../../lib/subscriptionPricing';
import type {
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionPlan,
  SubscriptionService,
} from '../../types/subscriptions';

interface SubscriptionServiceDetailPageProps {
  embedded?: boolean;
}

export const SubscriptionServiceDetailPage: React.FC<SubscriptionServiceDetailPageProps> = ({
  embedded = false,
}) => {
  const { slugOrId } = useParams<{ slugOrId: string }>();
  const { user, logout, needsRegistration } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isDashboard = embedded || location.pathname.startsWith('/dashboard');

  const [service, setService] = useState<SubscriptionService | null>(null);
  const [contactSettings, setContactSettings] = useState<SubscriptionContactSettings | undefined>();
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalType, setLegalType] = useState<'privacy' | 'terms'>('privacy');

  const loadService = useCallback(async () => {
    if (!slugOrId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSubscriptionServiceDetail(slugOrId);
      setService(data.service);
      setContactSettings(data.contactSettings);
      const plans = data.service.plans || [];
      const defaultPlan =
        plans.find((p) => p.is_active && p.availability_status !== 'out_of_stock') || plans[0];
      if (defaultPlan) {
        setSelectedPlanId(defaultPlan.id);
      }
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Failed to load service details.');
    } finally {
      setLoading(false);
    }
  }, [slugOrId]);

  useEffect(() => {
    loadService();
  }, [loadService]);

  const plans = service?.plans || [];
  const selectedPlan: SubscriptionPlan | null =
    plans.find((p) => p.id === selectedPlanId) || plans[0] || null;

  const serviceAvail = service
    ? getAvailabilityMeta(service.availability_status)
    : getAvailabilityMeta('out_of_stock');

  const planAvail = selectedPlan
    ? getAvailabilityMeta(selectedPlan.availability_status)
    : getAvailabilityMeta('out_of_stock');

  const canPlaceOrder = Boolean(
    service && selectedPlan && serviceAvail.canOrder && planAvail.canOrder
  );

  const handlePlaceOrderClick = () => {
    if (!canPlaceOrder) return;
    if (!user) {
      setAuthMode('login');
      setAuthModalOpen(true);
      return;
    }
    if (needsRegistration) {
      navigate('/complete-registration');
      return;
    }
    setOrderModalOpen(true);
  };

  const handleOrderCreated = (order: SubscriptionOrder) => {
    setOrderModalOpen(false);
    navigate(`/dashboard/subscription-orders?order=${encodeURIComponent(order.id)}`);
  };

  const backHref = isDashboard ? '/dashboard/subscriptions' : '/subscriptions';

  const body = loading ? (
    <div className="flex items-center justify-center min-h-[45vh]">
      <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
        <span>Loading subscription details...</span>
      </div>
    </div>
  ) : error || !service ? (
    <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-10 text-center space-y-4">
      <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
      <h2 className="text-lg font-bold text-white">{error || 'Service not found'}</h2>
      <Link
        to={backHref}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Digital Subscriptions</span>
      </Link>
    </div>
  ) : (
    <div className="space-y-6">
      {/* Back link */}
      <div>
        <Link
          to={backHref}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Digital Subscriptions</span>
        </Link>
      </div>

      {/* Service Header Card */}
      <div className="rounded-2xl bg-slate-900/75 border border-slate-800 p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            {service.logo_url ? (
              <img
                src={service.logo_url}
                alt={service.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover bg-slate-950 border border-slate-800 flex-shrink-0"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-indigo-600/30 to-cyan-500/20 border border-indigo-500/30 flex items-center justify-center text-2xl font-extrabold text-cyan-300 flex-shrink-0">
                {service.name.slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {service.category?.name && (
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {service.category.name}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${serviceAvail.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${serviceAvail.dotClass}`} />
                  {serviceAvail.label}
                </span>
                {service.is_featured && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    <Sparkles className="w-3 h-3" />
                    Featured
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {service.name}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                {service.description}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Layout: Plans + Order Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Plans Selector */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            <span>Select a Subscription Plan</span>
          </h2>

          {plans.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-8 text-center space-y-2">
              <p className="text-sm font-bold text-white">No plans published yet</p>
              <p className="text-xs text-slate-400">
                This service is currently being configured by the Vault Panel administrator.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {plans.map((plan) => {
                const isSelected = selectedPlan?.id === plan.id;
                const discountLabel = formatDiscountLabel(plan.discount_percent);
                const pAvail = getAvailabilityMeta(plan.availability_status);

                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`text-left rounded-2xl p-5 border transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                      isSelected
                        ? 'bg-slate-900 border-cyan-400/70 shadow-lg shadow-cyan-500/10 ring-1 ring-cyan-400/30'
                        : 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-white">{plan.name}</div>
                          <div className="text-xs text-cyan-400 font-semibold mt-0.5">
                            Duration: {plan.duration_label}
                          </div>
                        </div>

                        {discountLabel && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                            <Tag className="w-2.5 h-2.5" />
                            {discountLabel}
                          </span>
                        )}
                      </div>

                      {/* Prices */}
                      <div className="pt-1 space-y-1">
                        <div className="flex items-baseline gap-2.5 flex-wrap">
                          <span className="text-2xl font-extrabold text-white">
                            {formatSubscriptionPrice(plan.selling_price, plan.currency)}
                          </span>
                          {plan.reference_price > plan.selling_price && (
                            <span className="text-xs text-slate-500 line-through">
                              {formatSubscriptionPrice(plan.reference_price, plan.currency)}
                            </span>
                          )}
                        </div>
                        {plan.other_platform_price !== null &&
                          plan.other_platform_price > 0 && (
                            <div className="text-[11px] text-slate-400">
                              Other platforms:{' '}
                              <span className="text-slate-300 font-semibold">
                                {formatSubscriptionPrice(
                                  plan.other_platform_price,
                                  plan.currency
                                )}
                              </span>
                            </div>
                          )}
                      </div>

                      {plan.features && plan.features.length > 0 && (
                        <ul className="space-y-1 pt-2 border-t border-slate-800/80">
                          {plan.features.map((feat, idx) => (
                            <li
                              key={idx}
                              className="flex items-center gap-1.5 text-[11px] text-slate-300"
                            >
                              <CheckCircle2 className="w-3 h-3 text-emerald-400 flex-shrink-0" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/70">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${pAvail.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${pAvail.dotClass}`} />
                        {pAvail.label}
                      </span>

                      <span
                        className={`text-xs font-bold ${
                          isSelected ? 'text-cyan-300' : 'text-slate-400'
                        }`}
                      >
                        {isSelected ? 'Selected' : 'Select Plan'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Terms and Conditions */}
          {service.terms_and_conditions && (
            <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" />
                <span>Terms & Conditions</span>
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                {service.terms_and_conditions}
              </p>
            </div>
          )}
        </div>

        {/* Order Action Sidebar */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-5 sticky top-24">
            <h2 className="text-base font-bold text-white">Order Summary</h2>

            {selectedPlan ? (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between gap-2 text-slate-400">
                  <span>Service</span>
                  <span className="font-bold text-white">{service.name}</span>
                </div>
                <div className="flex justify-between gap-2 text-slate-400">
                  <span>Plan</span>
                  <span className="font-semibold text-slate-200">{selectedPlan.name}</span>
                </div>
                <div className="flex justify-between gap-2 text-slate-400">
                  <span>Duration</span>
                  <span className="font-semibold text-slate-200">
                    {selectedPlan.duration_label}
                  </span>
                </div>
                {selectedPlan.reference_price > selectedPlan.selling_price && (
                  <div className="flex justify-between gap-2 text-slate-400">
                    <span>Reference Price</span>
                    <span className="line-through text-slate-500">
                      {formatSubscriptionPrice(
                        selectedPlan.reference_price,
                        selectedPlan.currency
                      )}
                    </span>
                  </div>
                )}
                {selectedPlan.discount_percent > 0 && (
                  <div className="flex justify-between gap-2 text-emerald-400">
                    <span>Savings</span>
                    <span className="font-bold">
                      {formatDiscountLabel(selectedPlan.discount_percent)}
                    </span>
                  </div>
                )}
                <div className="pt-3 border-t border-slate-800 flex items-baseline justify-between">
                  <span className="text-sm font-bold text-white">Our Price</span>
                  <span className="text-2xl font-extrabold text-cyan-400">
                    {formatSubscriptionPrice(
                      selectedPlan.selling_price,
                      selectedPlan.currency
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No active plans are available for this service yet.
              </p>
            )}

            <button
              type="button"
              disabled={!canPlaceOrder}
              onClick={handlePlaceOrderClick}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {!serviceAvail.canOrder
                  ? serviceAvail.label
                  : !selectedPlan
                  ? 'No Plans Available'
                  : !planAvail.canOrder
                  ? 'Plan Currently Unavailable'
                  : user
                  ? 'Place Order'
                  : 'Sign In to Place Order'}
              </span>
            </button>

            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-start gap-2.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>
                Every order opens a private 1-on-1 chat with our team. Passwords and OTPs are never
                requested.
              </span>
            </div>
          </div>
        </div>
      </div>

      {selectedPlan && (
        <SubscriptionOrderModal
          isOpen={orderModalOpen}
          onClose={() => setOrderModalOpen(false)}
          service={service}
          plan={selectedPlan}
          contactSettings={contactSettings}
          onOrderCreated={handleOrderCreated}
        />
      )}
    </div>
  );

  if (isDashboard) {
    return body;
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
        {body}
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
