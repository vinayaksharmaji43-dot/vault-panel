import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../admin/ToastProvider';
import { placeSubscriptionOrder } from '../../lib/subscriptionsApi';
import {
  formatDiscountLabel,
  formatSubscriptionPrice,
  validateContactDetails,
} from '../../lib/subscriptionPricing';
import type {
  SubscriptionContactMethod,
  SubscriptionContactSettings,
  SubscriptionOrder,
  SubscriptionPlan,
  SubscriptionService,
} from '../../types/subscriptions';

interface SubscriptionOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  service: SubscriptionService;
  plan: SubscriptionPlan;
  contactSettings?: SubscriptionContactSettings;
  onOrderCreated: (order: SubscriptionOrder) => void;
}

const CONTACT_METHODS: Array<{
  value: SubscriptionContactMethod;
  label: string;
  placeholder: string;
  helper: string;
}> = [
  {
    value: 'WhatsApp',
    label: 'WhatsApp',
    placeholder: '+91 98765 43210',
    helper: 'Include your country code so our team can message you if needed.',
  },
  {
    value: 'Telegram',
    label: 'Telegram',
    placeholder: '@yourusername',
    helper: 'Enter your public Telegram @username.',
  },
  {
    value: 'Instagram',
    label: 'Instagram',
    placeholder: '@yourhandle',
    helper: 'Enter your Instagram handle.',
  },
];

export const SubscriptionOrderModal: React.FC<SubscriptionOrderModalProps> = ({
  isOpen,
  onClose,
  service,
  plan,
  contactSettings,
  onOrderCreated,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [contactMethod, setContactMethod] = useState<SubscriptionContactMethod>('WhatsApp');
  const [contactInfo, setContactInfo] = useState('');
  const [additionalMessage, setAdditionalMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // One idempotency key per modal instance to block duplicate submissions
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());
  const submitLockRef = useRef(false);

  const selectedMethodMeta = useMemo(
    () => CONTACT_METHODS.find((m) => m.value === contactMethod) || CONTACT_METHODS[0],
    [contactMethod]
  );

  if (!isOpen) return null;

  const discountLabel = formatDiscountLabel(plan.discount_percent);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setError(null);

    const cleanName = customerName.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      setError('Please enter your full name (2–100 characters).');
      return;
    }

    const contactCheck = validateContactDetails(contactMethod, contactInfo);
    if (!contactCheck.valid) {
      setError(contactCheck.error || 'Please provide valid contact information.');
      return;
    }

    if (additionalMessage.trim().length > 1000) {
      setError('Additional message must be under 1000 characters.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await placeSubscriptionOrder({
        serviceId: service.id,
        planId: plan.id,
        customerName: cleanName,
        contactMethod,
        contactInfo: contactCheck.normalized,
        additionalMessage: additionalMessage.trim(),
        idempotencyKey: idempotencyKeyRef.current,
      });

      showToast(
        'success',
        res.duplicate
          ? `Order ${res.order.order_code} already submitted.`
          : `Order ${res.order.order_code} placed! Private chat is now open.`
      );
      onOrderCreated(res.order);
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Failed to place order. Please try again.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
              Confirm Subscription Order
            </span>
            <h3 className="text-lg font-extrabold text-white">
              {service.name} — {plan.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close order form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Selected Plan Summary */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {service.logo_url ? (
                <img
                  src={service.logo_url}
                  alt={service.name}
                  className="w-11 h-11 rounded-xl object-cover border border-slate-800"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center font-extrabold text-cyan-300">
                  {service.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <div className="text-sm font-bold text-white">{service.name}</div>
                <div className="text-xs text-slate-400">
                  {plan.name} • {plan.duration_label}
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="flex items-center justify-end gap-2">
                <span className="text-xl font-extrabold text-cyan-400">
                  {formatSubscriptionPrice(plan.selling_price, plan.currency)}
                </span>
                {discountLabel && (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {discountLabel}
                  </span>
                )}
              </div>
              {plan.reference_price > plan.selling_price && (
                <div className="text-xs text-slate-500 line-through">
                  Ref: {formatSubscriptionPrice(plan.reference_price, plan.currency)}
                </div>
              )}
            </div>
          </div>

          {/* Primary Channel & Credential Safety Notice */}
          <div className="p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-1.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-indigo-200">
              <Lock className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
              <span>Private Order Chat & Account Safety</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              A private 1-on-1 order chat on Vault Panel is created automatically as our primary
              channel. <strong>Never share passwords, OTPs, or personal login credentials.</strong>
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Customer Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Customer Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Your full name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          {/* Preferred Contact Method */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Preferred Backup Contact Method <span className="text-rose-400">*</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {CONTACT_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => {
                    setContactMethod(m.value);
                    setError(null);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    contactMethod === m.value
                      ? 'bg-gradient-to-r from-indigo-600/90 to-cyan-600/80 text-white border-cyan-400/50 shadow-md shadow-indigo-600/20'
                      : 'bg-slate-950 text-slate-400 hover:text-white border-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contact Info */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {selectedMethodMeta.label} Contact <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={contactInfo}
              onChange={(e) => setContactInfo(e.target.value)}
              placeholder={selectedMethodMeta.placeholder}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none"
            />
            <p className="text-[11px] text-slate-400 mt-1">{selectedMethodMeta.helper}</p>
          </div>

          {/* Optional Additional Message */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Additional Message <span className="text-slate-500">(Optional)</span>
            </label>
            <textarea
              rows={3}
              value={additionalMessage}
              onChange={(e) => setAdditionalMessage(e.target.value)}
              placeholder="Any delivery notes or region preferences (do not include passwords or OTPs)..."
              maxLength={1000}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-sm text-white placeholder-slate-500 focus:outline-none resize-none"
            />
          </div>

          {/* Optional Official Business Links */}
          {contactSettings &&
            (contactSettings.whatsapp_enabled ||
              contactSettings.telegram_enabled ||
              contactSettings.instagram_enabled) && (
              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span>Official channels (optional):</span>
                {contactSettings.whatsapp_enabled && contactSettings.whatsapp_url && (
                  <a
                    href={contactSettings.whatsapp_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20"
                  >
                    <span>{contactSettings.whatsapp_label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {contactSettings.telegram_enabled && contactSettings.telegram_url && (
                  <a
                    href={contactSettings.telegram_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/10 text-sky-300 border border-sky-500/25 hover:bg-sky-500/20"
                  >
                    <span>{contactSettings.telegram_label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {contactSettings.instagram_enabled && contactSettings.instagram_url && (
                  <a
                    href={contactSettings.instagram_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/10 text-pink-300 border border-pink-500/25 hover:bg-pink-500/20"
                  >
                    <span>{contactSettings.instagram_label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

          {/* Submit */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-60 text-xs sm:text-sm font-bold text-white shadow-lg shadow-indigo-600/25 transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Placing Order...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm Order</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
