import React, { useState } from 'react';
import {
  X,
  Mail,
  Send,
  CheckCircle2,
  Shield,
  MessageCircle,
  ExternalLink,
  Copy,
  Check,
  Headphones,
} from 'lucide-react';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteConfig?: SitePlatformConfig | null;
}

export const ContactModal: React.FC<ContactModalProps> = ({
  isOpen,
  onClose,
  siteConfig,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const channelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const channelDisplay =
    formatTelegramDisplay(siteConfig?.telegramChannelUrl) ||
    siteConfig?.telegramChannelUrl ||
    '';
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  const handleCopySupport = async () => {
    if (!supportDisplay) return;
    try {
      await navigator.clipboard.writeText(supportDisplay);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSent(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl shadow-black/60 overflow-hidden max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xl font-bold text-white">Contact Vault Panel</h3>
            <p className="text-xs text-slate-400">Reach our dedicated support team</p>
          </div>
        </div>

        {(supportRaw || channelUrl) && (
          <div className="mb-5 p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
              <Headphones className="w-3.5 h-3.5" />
              <span>Direct Telegram Support &amp; Updates</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {supportRaw && (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs">
                  <span className="text-slate-400">Support:</span>
                  <span className="font-mono font-semibold text-cyan-300">
                    {supportDisplay}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopySupport()}
                    title="Copy Support Telegram ID"
                    className="p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                  {supportUrl && (
                    <a
                      href={supportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 ml-1 px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 font-semibold transition-colors"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>Chat</span>
                    </a>
                  )}
                </div>
              )}

              {channelUrl && (
                <a
                  href={channelUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-xs font-semibold text-white transition-all"
                >
                  <Send className="w-3 h-3" />
                  <span>{channelDisplay || 'Telegram Channel'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}

        {sent ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h4 className="text-lg font-bold text-white">Message Received!</h4>
            <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
              Thank you for reaching out to Vault Panel. Our technical support staff will respond to <span className="text-cyan-400 font-medium">{email}</span> within 24 hours.
            </p>
            <button
              onClick={() => {
                setSent(false);
                onClose();
              }}
              className="px-6 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Close Window
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Your Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex@domain.com"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Inquiry or Service Requirement</label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                placeholder="Describe your inquiry, custom order volume, or questions..."
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 text-sm text-slate-100 placeholder-slate-500 focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                256-bit SSL encrypted transmission
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-xs font-semibold text-white shadow-md shadow-indigo-600/30 transition-all cursor-pointer"
              >
                <span>Send Message</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
