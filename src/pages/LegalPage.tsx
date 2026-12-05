import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ExternalLink,
  FileText,
  Headphones,
  MessageCircle,
  RefreshCw,
  Send,
  Shield,
} from 'lucide-react';
import { LEGAL_POLICIES, type LegalPolicyType } from '../data/legalPolicies';
import {
  fetchSitePlatformConfig,
  formatTelegramDisplay,
  getEffectiveSupportTelegram,
  normalizeTelegramLink,
  type SitePlatformConfig,
} from '../lib/siteConfigApi';
import { VaultBrandIcon } from '../components/VaultBrandIcon';

interface LegalPageProps {
  policy: LegalPolicyType;
}

const POLICY_TABS: Array<{
  key: LegalPolicyType;
  label: string;
  to: string;
  icon: React.ReactNode;
}> = [
  {
    key: 'terms',
    label: 'Terms of Service',
    to: '/terms',
    icon: <FileText className="w-4 h-4" />,
  },
  {
    key: 'privacy',
    label: 'Privacy Policy',
    to: '/privacy',
    icon: <Shield className="w-4 h-4" />,
  },
  {
    key: 'refund',
    label: 'Refund & Service Policy',
    to: '/refund',
    icon: <RefreshCw className="w-4 h-4" />,
  },
];

export const LegalPage: React.FC<LegalPageProps> = ({ policy }) => {
  const doc = LEGAL_POLICIES[policy];
  const [siteConfig, setSiteConfig] = useState<SitePlatformConfig | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [policy]);

  useEffect(() => {
    let active = true;
    const loadCfg = async () => {
      try {
        const cfg = await fetchSitePlatformConfig();
        if (active) setSiteConfig(cfg);
      } catch {
        // non-fatal
      }
    };
    void loadCfg();
    const onCfgUpdated = () => void loadCfg();
    window.addEventListener('vault:site-config-updated', onCfgUpdated);
    return () => {
      active = false;
      window.removeEventListener('vault:site-config-updated', onCfgUpdated);
    };
  }, []);

  const channelUrl = normalizeTelegramLink(siteConfig?.telegramChannelUrl);
  const channelDisplay =
    formatTelegramDisplay(siteConfig?.telegramChannelUrl) ||
    siteConfig?.telegramChannelUrl ||
    '';
  const supportRaw = getEffectiveSupportTelegram(siteConfig);
  const supportUrl = normalizeTelegramLink(supportRaw);
  const supportDisplay = formatTelegramDisplay(supportRaw) || supportRaw;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-xl border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <VaultBrandIcon className="w-9 h-9" />
            <span className="text-lg font-bold tracking-tight text-white">
              Vault{' '}
              <span className="bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
                Panel
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>
            <Link
              to="/dashboard"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:brightness-110 text-xs font-semibold text-white transition-all"
            >
              <span>Dashboard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Header & Policy Switcher */}
        <div className="mb-8 pb-8 border-b border-slate-800/80 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/25 text-xs font-bold uppercase tracking-wider text-indigo-300">
            <span>Legal Documentation</span>
            <span>•</span>
            <span>Last Updated: {doc.lastUpdated}</span>
          </div>

          <div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              {doc.title}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-400 max-w-3xl">
              {doc.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {POLICY_TABS.map((tab) => {
              const active = tab.key === policy;
              return (
                <Link
                  key={tab.key}
                  to={tab.to}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                    active
                      ? 'bg-gradient-to-r from-indigo-600/90 to-cyan-600/85 text-white border-cyan-400/40 shadow-lg shadow-indigo-600/20'
                      : 'bg-slate-900/70 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Content Grid: Sticky TOC + Policy Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sidebar Table of Contents */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                On This Page ({doc.sections.length} Sections)
              </div>
              <nav className="space-y-1 max-h-[52vh] overflow-y-auto pr-1">
                {doc.sections.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => scrollToSection(section.id)}
                    className="w-full text-left flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                  >
                    <span className="font-mono text-cyan-400 font-bold shrink-0">
                      {section.number}
                    </span>
                    <span className="leading-snug">{section.title}</span>
                  </button>
                ))}
              </nav>
            </div>

            {/* Support Box */}
            <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-sky-950/40 border border-sky-500/25 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                <Headphones className="w-4 h-4" />
                <span>Questions About This Policy?</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Contact our support team anytime through Dashboard Support Tickets or directly on Telegram.
              </p>
              <div className="space-y-2 pt-1">
                <Link
                  to="/dashboard/support"
                  className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors"
                >
                  <span>Open Support Tickets</span>
                </Link>

                {supportRaw && (
                  supportUrl ? (
                    <a
                      href={supportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-200 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Support: {supportDisplay}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <div className="w-full text-center px-3.5 py-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs font-semibold text-cyan-200">
                      Support Telegram: {supportDisplay}
                    </div>
                  )
                )}

                {channelUrl && (
                  <a
                    href={channelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-xs font-semibold text-white transition-all"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{channelDisplay || 'Official Telegram Channel'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </aside>

          {/* Policy Sections */}
          <div className="lg:col-span-8 space-y-6">
            <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-6 text-sm text-slate-300 leading-relaxed">
              {doc.intro}
            </div>

            {doc.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 rounded-2xl bg-slate-900/70 border border-slate-800 p-6 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-xs font-mono font-bold text-cyan-300">
                    {section.number}
                  </span>
                  <h2 className="text-lg font-bold text-white">{section.title}</h2>
                </div>

                <div className="space-y-3 text-sm text-slate-300 leading-relaxed">
                  {section.paragraphs.map((p, idx) => (
                    <p key={idx}>{p}</p>
                  ))}

                  {section.formula && (
                    <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/30 font-mono text-xs sm:text-sm text-cyan-300">
                      {section.formula}
                    </div>
                  )}

                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="space-y-2 pt-1 pl-4 list-disc marker:text-cyan-400">
                      {section.bullets.map((b, idx) => (
                        <li key={idx} className="text-slate-300">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            ))}

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-400">
                Last updated: {doc.lastUpdated}
              </span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer transition-colors"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Back to Top</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
