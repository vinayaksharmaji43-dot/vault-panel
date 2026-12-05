import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ExternalLink, MessageCircle, Send } from 'lucide-react';
import { VaultBrandIcon } from './VaultBrandIcon';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';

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
    <footer className="bg-slate-950 border-t border-slate-800/80 pt-16 pb-12 relative overflow-hidden">
      {/* Background glow */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-32 bg-indigo-500/5 blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-slate-800/80">
          {/* Brand Info (2 cols on lg) */}
          <div className="lg:col-span-2 space-y-4">
            <a href="#home" className="flex items-center gap-2.5">
              <VaultBrandIcon className="w-9 h-9" />
              <span className="text-xl font-bold tracking-tight text-white">
                Vault <span className="bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">Panel</span>
              </span>
            </a>
            <p className="text-sm text-slate-300 max-w-sm leading-relaxed">
              Your digital services, all in one place. Manage, order, and track high-retention digital services with an enterprise-grade, privacy-focused foundation.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400 pt-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Systems Operational (99.98%)
              </span>

              {channelUrl && (
                <a
                  href={channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 font-semibold transition-colors"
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
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-semibold transition-colors"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>Support: {supportDisplay}</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 font-semibold">
                    <MessageCircle className="w-3 h-3" />
                    <span>Support: {supportDisplay}</span>
                  </span>
                )
              )}
            </div>
          </div>

          {/* Quick Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Navigation</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <a href="#home" className="text-slate-400 hover:text-white transition-colors">
                  Home Overview
                </a>
              </li>
              <li>
                <a href="#services" className="text-slate-400 hover:text-white transition-colors">
                  Services Catalog
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="text-slate-400 hover:text-white transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#about" className="text-slate-400 hover:text-white transition-colors">
                  About Vault Panel
                </a>
              </li>
            </ul>
          </div>

          {/* Service Categories */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Categories</h4>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>YouTube Services</li>
              <li>Instagram Services</li>
              <li>Telegram Services</li>
              <li>APPs OTP &amp; Digital Services</li>
            </ul>
          </div>

          {/* Legal & Support */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Legal &amp; Support</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  onClick={onOpenTerms}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Terms &amp; Conditions
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenPrivacy}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenRefund}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
                >
                  Refund &amp; Service Policy
                </button>
              </li>
              <li>
                <button
                  onClick={onOpenContact}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer text-left"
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
                    className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 transition-colors"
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
                      className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Telegram Support ({supportDisplay})</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-cyan-400">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Support: {supportDisplay}</span>
                    </span>
                  )}
                </li>
              )}
              <li className="pt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                <Link to="/terms" className="hover:text-slate-300">
                  /terms
                </Link>
                <Link to="/privacy" className="hover:text-slate-300">
                  /privacy
                </Link>
                <Link to="/refund" className="hover:text-slate-300">
                  /refund
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom row: copyright & scroll to top */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div>
            &copy; {CURRENT_YEAR} Vault Panel. All rights reserved.
          </div>

          <div className="flex items-center gap-4">
            <button
              onClick={scrollToTop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-all cursor-pointer"
            >
              <span>Back to Top</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
