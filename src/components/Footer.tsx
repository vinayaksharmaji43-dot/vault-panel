import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ExternalLink, MessageCircle, Send } from 'lucide-react';
import { VaultBrandIcon } from './VaultBrandIcon';
import { LiquidButton } from './LiquidButton';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigHelpers';

interface FooterProps {
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onOpenRefund: () => void;
  onOpenContact: () => void;
  siteConfig?: SitePlatformConfig | null;
}

const CURRENT_YEAR = new Date().getFullYear();

export const Footer: React.FC<FooterProps> = ({
  onOpenPrivacy,
  onOpenTerms,
  onOpenRefund,
  onOpenContact,
  siteConfig,
}) => {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const channelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const channelDisplay =
    formatTelegramDisplay(siteConfig?.telegramChannelUrl) ||
    siteConfig?.telegramChannelUrl ||
    '';
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  return (
    <footer className="bg-[#05060F] border-t border-[#2B3BFF]/25 pt-16 pb-12 relative overflow-hidden">
      {/* Background glow */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-36 bg-[#2B3BFF]/10 blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-[#2B3BFF]/20">
          {/* Brand Info (2 cols on lg) */}
          <div className="lg:col-span-2 space-y-4">
            <a href="#home" className="flex items-center gap-2.5">
              <VaultBrandIcon className="w-9 h-9" />
              <span className="text-xl font-bold tracking-tight text-white">
                Vault{' '}
                <span className="bg-gradient-to-r from-[#5265FF] via-[#7185FF] to-white bg-clip-text text-transparent">
                  Panel
                </span>
              </span>
            </a>
            <p className="text-sm text-[#A1A1B5] max-w-sm leading-relaxed">
              Your digital services, all in one place. Manage, order, and track high-retention digital services with an enterprise-grade, privacy-focused foundation.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#A1A1B5] pt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0B0D1A] text-[#7185FF] border border-[#2B3BFF]/30">
                <span className="w-1.5 h-1.5 rounded-full bg-[#7185FF] animate-pulse" />
                Systems Operational (99.98%)
              </span>

              {channelUrl && (
                <a
                  href={channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2B3BFF]/15 hover:bg-[#2B3BFF]/25 text-[#7185FF] hover:text-white border border-[#2B3BFF]/30 font-semibold transition-colors"
                >
                  <Send className="w-3 h-3" />
                  <span>{channelDisplay || 'Telegram Channel'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              {supportRaw && (
                supportUrl ? (
                  <a
                    href={supportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0D1A] hover:bg-[#2B3BFF]/20 text-[#7185FF] hover:text-white border border-[#2B3BFF]/30 font-semibold transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>Support: {supportDisplay}</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B0D1A] text-[#7185FF] border border-[#2B3BFF]/25 font-semibold">
                    <MessageCircle className="w-3 h-3" />
                    <span>Support: {supportDisplay}</span>
                  </span>
                )
              )}
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Navigation</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <a href="#home" className="text-[#A1A1B5] hover:text-white transition-colors">
                  Home Overview
                </a>
              </li>
              <li>
                <a href="#services" className="text-[#A1A1B5] hover:text-white transition-colors">
                  Services Catalog
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="text-[#A1A1B5] hover:text-white transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#about" className="text-[#A1A1B5] hover:text-white transition-colors">
                  About Vault Panel
                </a>
              </li>
            </ul>
          </div>

          {/* Service Categories */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Categories</h4>
            <ul className="space-y-2 text-sm text-[#A1A1B5]">
              <li>YouTube Services</li>
              <li>Instagram Services</li>
              <li>Telegram Services</li>
              <li>Dual-Server SMM Services</li>
            </ul>
          </div>

          {/* Legal & Support */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">Legal &amp; Support</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  onClick={onOpenTerms}
                  className="text-[#A1A1B5] hover:text-white transition-colors cursor-pointer text-left"
                >
                  Terms &amp; Conditions
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenPrivacy}
                  className="text-[#A1A1B5] hover:text-white transition-colors cursor-pointer text-left"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenRefund}
                  className="text-[#A1A1B5] hover:text-white transition-colors cursor-pointer text-left"
                >
                  Refund &amp; Service Policy
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenContact}
                  className="text-[#A1A1B5] hover:text-white transition-colors cursor-pointer text-left"
                >
                  Contact Helpdesk
                </button>
              </li>
              {channelUrl && (
                <li>
                  <a
                    href={channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[#7185FF] hover:text-white transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegram Channel</span>
                  </a>
                </li>
              )}
              {supportRaw && (
                <li>
                  {supportUrl ? (
                    <a
                      href={supportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#7185FF] hover:text-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Telegram Support ({supportDisplay})</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#7185FF]">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Support: {supportDisplay}</span>
                    </span>
                  )}
                </li>
              )}
              <li className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#A1A1B5]/70">
                <Link to="/terms" className="hover:text-white">
                  /terms
                </Link>
                <Link to="/privacy" className="hover:text-white">
                  /privacy
                </Link>
                <Link to="/refund" className="hover:text-white">
                  /refund
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom row: copyright & scroll to top */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#A1A1B5]">
          <div>
            &copy; {CURRENT_YEAR} Vault Panel. All rights reserved.
          </div>

          <div className="flex items-center gap-4">
            <LiquidButton
              variant="secondary"
              onClick={scrollToTop}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold"
            >
              <span>Back to Top</span>
              <ArrowUp className="w-3.5 h-3.5 text-[#7185FF]" />
            </LiquidButton>
          </div>
        </div>
      </div>
    </footer>
  );
};
