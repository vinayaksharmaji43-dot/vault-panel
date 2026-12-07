import React from 'react';
import {
  ShieldCheck,
  Sparkles,
  Send,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { VaultBrandIcon } from './VaultBrandIcon';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';

interface AboutSectionProps {
  onOpenContact: () => void;
  siteConfig?: SitePlatformConfig | null;
}

export const AboutSection: React.FC<AboutSectionProps> = ({
  onOpenContact,
  siteConfig,
}) => {
  const channelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  return (
    <section id="about" className="py-14 sm:py-16 relative overflow-hidden bg-slate-900/30 border-t border-slate-800/80">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <VaultBrandIcon fullFrame className="w-24 h-24 mx-auto mb-5 rounded-2xl shadow-xl shadow-cyan-500/20" />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-semibold text-cyan-400 mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          <span>About Vault Panel</span>
        </div>

        <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
          Built for{' '}
          <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
            Fast, Secure Digital Delivery
          </span>
        </h2>

        <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl mx-auto">
          <strong>Vault Panel</strong> gives creators, resellers, and teams one fast gateway for SMM growth, dual-server fulfillment, and automated UPI billing — with real-time tracking and auto-refund protection.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onOpenContact}
            className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sm font-semibold text-white transition-all cursor-pointer"
          >
            Contact Our Team
          </button>

          {channelUrl && (
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-sm font-semibold text-white shadow-md shadow-sky-500/25 transition-all"
            >
              <Send className="w-4 h-4" />
              <span>Join Telegram Channel</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          {supportRaw && (
            supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-sm font-semibold text-cyan-200 transition-all"
              >
                <MessageCircle className="w-4 h-4 text-cyan-400" />
                <span>Support: {supportDisplay}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-sm font-semibold text-cyan-200">
                <MessageCircle className="w-4 h-4 text-cyan-400" />
                <span>Support: {supportDisplay}</span>
              </span>
            )
          )}

          <div className="flex items-center gap-2 text-xs text-slate-400 px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Zero-Trust Edge &amp; Instant Support</span>
          </div>
        </div>
      </div>
    </section>
  );
};
