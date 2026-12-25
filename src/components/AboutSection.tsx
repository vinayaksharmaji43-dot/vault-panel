import React from 'react';
import {
  ShieldCheck,
  Sparkles,
  Send,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { VaultBrandIcon } from './VaultBrandIcon';
import { LiquidButton } from './LiquidButton';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigHelpers';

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
    <section id="about" className="py-16 sm:py-20 relative overflow-hidden bg-[#05060F] border-t border-[#2B3BFF]/25">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-72 bg-[#2B3BFF]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
        <VaultBrandIcon fullFrame className="w-24 h-24 mx-auto mb-5 rounded-2xl shadow-[0_14px_34px_-8px_rgba(43,59,255,0.55)] border border-[#2B3BFF]/35" />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0B0D1A] border border-[#2B3BFF]/30 text-xs font-semibold text-[#7185FF] mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          <span>About Vault Panel</span>
        </div>

        <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight">
          Built for{' '}
          <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
            Fast, Secure Digital Delivery
          </span>
        </h2>

        <p className="mt-4 text-sm sm:text-base text-[#A1A1B5] leading-relaxed max-w-2xl mx-auto">
          <strong className="text-white">Vault Panel</strong> gives creators, resellers, and teams one fast gateway for SMM growth, dual-server fulfillment, and automated UPI billing — with real-time tracking and auto-refund protection.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <LiquidButton
            variant="secondary"
            onClick={onOpenContact}
            className="px-6 py-2.5 rounded-xl text-sm font-semibold"
          >
            Contact Our Team
          </LiquidButton>

          {channelUrl && (
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="lp-liquid-btn lp-liquid-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold"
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
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B0D1A] hover:bg-[#2B3BFF]/15 border border-[#2B3BFF]/35 text-sm font-semibold text-[#7185FF] hover:text-white transition-all"
              >
                <MessageCircle className="w-4 h-4 text-[#7185FF]" />
                <span>Support: {supportDisplay}</span>
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B0D1A] border border-[#2B3BFF]/30 text-sm font-semibold text-[#7185FF]">
                <MessageCircle className="w-4 h-4 text-[#7185FF]" />
                <span>Support: {supportDisplay}</span>
              </span>
            )
          )}

          <div className="flex items-center gap-2 text-xs text-[#A1A1B5] px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-[#7185FF]" />
            <span>Zero-Trust Edge &amp; Instant Support</span>
          </div>
        </div>
      </div>
    </section>
  );
};
