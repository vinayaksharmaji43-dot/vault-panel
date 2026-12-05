import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Shield,
  FileText,
  RefreshCw,
  ExternalLink,
  MessageCircle,
  Send,
} from 'lucide-react';
import { LEGAL_POLICIES, type LegalPolicyType } from '../data/legalPolicies';
import {
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';

interface LegalModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: LegalPolicyType;
  siteConfig?: SitePlatformConfig | null;
}

const TAB_ROUTES: Record<LegalPolicyType, string> = {
  terms: '/terms',
  privacy: '/privacy',
  refund: '/refund',
};

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  onClose,
  type,
  siteConfig,
}) => {
  const [activeTab, setActiveTab] = useState<LegalPolicyType>(type);

  if (!isOpen) return null;

  const doc = LEGAL_POLICIES[activeTab];
  const channelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const channelDisplay =
    formatTelegramDisplay(siteConfig?.telegramChannelUrl) ||
    siteConfig?.telegramChannelUrl ||
    '';
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[88vh] rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-7 shadow-2xl shadow-black/60 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-4 pr-10">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shrink-0">
            {activeTab === 'privacy' ? (
              <Shield className="w-5 h-5" />
            ) : activeTab === 'refund' ? (
              <RefreshCw className="w-5 h-5" />
            ) : (
              <FileText className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-bold text-white truncate">
              {doc.title}
            </h3>
            <p className="text-xs text-slate-400">
              Vault Panel Legal &amp; Service Policy • Updated {doc.lastUpdated}
            </p>
          </div>
        </div>

        {/* Policy Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-800">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'terms', label: 'Terms of Service' },
                { key: 'privacy', label: 'Privacy Policy' },
                { key: 'refund', label: 'Refund & Service Policy' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === tab.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-950/70 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            to={TAB_ROUTES[activeTab]}
            onClick={onClose}
            className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
          >
            <span>Open Full Page</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto space-y-5 pr-2 text-xs sm:text-sm text-slate-300 leading-relaxed custom-scrollbar">
          <p className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-slate-300">
            {doc.intro}
          </p>

          {doc.sections.map((section) => (
            <div key={section.id} className="space-y-2">
              <h4 className="text-white font-bold text-sm flex items-center gap-2">
                <span className="text-xs font-mono text-cyan-400">{section.number}</span>
                <span>{section.title}</span>
              </h4>
              {section.paragraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
              {section.formula && (
                <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 font-mono text-xs text-cyan-300">
                  {section.formula}
                </div>
              )}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="pl-5 list-disc space-y-1 text-slate-300 marker:text-cyan-400">
                  {section.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}

          {(supportRaw || channelUrl) && (
            <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                Official Support &amp; Telegram Links
              </div>
              <div className="flex flex-wrap gap-2">
                {supportRaw && (
                  supportUrl ? (
                    <a
                      href={supportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-200"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Support: {supportDisplay}</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-semibold text-cyan-300">
                      Support Telegram: {supportDisplay}
                    </span>
                  )
                )}
                {channelUrl && (
                  <a
                    href={channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs font-semibold text-sky-200"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{channelDisplay || 'Telegram Channel'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 mt-4 border-t border-slate-800 flex items-center justify-between gap-3">
          <Link
            to={TAB_ROUTES[activeTab]}
            onClick={onClose}
            className="text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            View full legal page →
          </Link>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
};
