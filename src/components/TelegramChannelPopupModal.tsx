import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Headphones,
  MessageCircle,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';

interface TelegramChannelPopupModalProps {
  isOpen: boolean;
  config: SitePlatformConfig | null;
  onSkip: () => void;
}

export const TelegramChannelPopupModal: React.FC<TelegramChannelPopupModalProps> = ({
  isOpen,
  config,
  onSkip,
}) => {
  const [copiedField, setCopiedField] = useState<'support' | 'admin' | null>(null);

  if (!isOpen || !config) return null;

  const channelUrl = normalizeTelegramLink(config.telegramChannelUrl);
  const channelDisplay =
    formatTelegramDisplay(config.telegramChannelUrl) || config.telegramChannelUrl;

  const supportRaw = getEffectiveSupportTelegram(config);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  const adminRaw = String(config.telegramAdminId || '').trim();
  const showSeparateAdmin =
    Boolean(adminRaw) &&
    adminRaw.toLowerCase() !== supportRaw.toLowerCase() &&
    formatTelegramDisplay(adminRaw).toLowerCase() !== supportDisplay.toLowerCase();
  const adminUrl = normalizeTelegramLink(adminRaw);
  const adminDisplay = formatTelegramDisplay(adminRaw) || adminRaw;

  if (!channelUrl && !config.telegramChannelUrl && !supportRaw && !adminRaw) {
    return null;
  }

  const handleCopy = async (value: string, field: 'support' | 'admin') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in"
      onClick={onSkip}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vp-telegram-popup-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-3xl overflow-hidden bg-gradient-to-br from-slate-950 via-[#071834] to-indigo-950/95 border border-sky-400/35 shadow-[0_24px_70px_-15px_rgba(14,165,233,0.45)] animate-modal-in"
      >
        <div className="h-1.5 w-full bg-gradient-to-r from-sky-400 via-blue-500 to-cyan-400" />
        <div className="pointer-events-none absolute -top-20 -right-20 w-52 h-52 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 w-52 h-52 rounded-full bg-blue-600/20 blur-3xl" />

        <button
          type="button"
          onClick={onSkip}
          aria-label="Skip Telegram popup"
          className="absolute top-4 right-4 z-10 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-slate-200 hover:text-white transition-all active:scale-95 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative p-6 sm:p-7 space-y-5">
          <div className="flex items-center gap-3 pr-8">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 border border-sky-300/40 flex items-center justify-center text-white shadow-lg shadow-sky-500/30 shrink-0">
              <Send className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/30 text-[10px] font-bold uppercase tracking-wider text-sky-200">
                Official Community
              </span>
              <h3
                id="vp-telegram-popup-title"
                className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-1 truncate"
              >
                {config.telegramChannelName || 'Join Our Telegram Channel'}
              </h3>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-sky-100/85 leading-relaxed">
            Stay updated with live service alerts, price drops, instant support, and important platform announcements on Telegram.
          </p>

          <div className="space-y-2.5">
            {config.telegramChannelUrl && (
              <div className="p-3.5 rounded-2xl bg-slate-900/75 border border-sky-500/25 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
                    Telegram Channel
                  </div>
                  <div className="text-sm font-bold text-white truncate mt-0.5">
                    {channelDisplay}
                  </div>
                </div>
                {channelUrl && (
                  <a
                    href={channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={onSkip}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-xs font-bold text-white shadow-md shadow-sky-500/25 transition-all shrink-0"
                  >
                    <span>Join</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {supportRaw && (
              <div className="p-3.5 rounded-2xl bg-slate-900/75 border border-cyan-500/25 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300/85 flex items-center gap-1">
                    <Headphones className="w-3 h-3 text-cyan-400" />
                    <span>Support Telegram ID</span>
                  </div>
                  <div className="text-sm font-mono font-bold text-cyan-300 truncate mt-0.5">
                    {supportDisplay}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(supportDisplay, 'support')}
                    title="Copy Support Telegram ID"
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
                  >
                    {copiedField === 'support' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {supportUrl && (
                    <a
                      href={supportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-sky-300" />
                      <span>Support</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            {showSeparateAdmin && (
              <div className="p-3.5 rounded-2xl bg-slate-900/75 border border-slate-700/80 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-indigo-400" />
                    <span>Admin Telegram ID</span>
                  </div>
                  <div className="text-sm font-mono font-bold text-indigo-300 truncate mt-0.5">
                    {adminDisplay}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(adminDisplay, 'admin')}
                    title="Copy Admin ID"
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
                  >
                    {copiedField === 'admin' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {adminUrl && (
                    <a
                      href={adminUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-sky-300" />
                      <span>Chat</span>
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-1 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={onSkip}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
            >
              Skip
            </button>

            {channelUrl ? (
              <a
                href={channelUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onSkip}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-lg shadow-sky-500/30 transition-all"
              >
                <Send className="w-4 h-4" />
                <span>Join Telegram Channel</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onSkip}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:brightness-110 text-xs sm:text-sm font-bold text-white shadow-lg shadow-sky-500/30 transition-all"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Contact Support on Telegram</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
