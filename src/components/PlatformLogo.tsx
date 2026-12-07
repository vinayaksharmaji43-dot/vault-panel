import React, { useId } from 'react';
import {
  Globe,
  Search,
  Music,
  Gamepad2,
  Podcast,
  Smartphone,
  ShoppingBag,
  Coins,
  MessageCircle,
} from 'lucide-react';

interface PlatformLogoProps {
  platform: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string; text: string }> = {
  xs: { box: 'w-5 h-5 rounded-md', icon: 'w-3.5 h-3.5', text: 'text-[9px]' },
  sm: { box: 'w-7 h-7 rounded-lg', icon: 'w-4 h-4', text: 'text-[10px]' },
  md: { box: 'w-10 h-10 rounded-xl', icon: 'w-5 h-5', text: 'text-xs' },
  lg: { box: 'w-12 h-12 rounded-2xl', icon: 'w-6 h-6', text: 'text-sm' },
};

const FALLBACK_PALETTES = [
  'bg-gradient-to-br from-indigo-500/35 to-blue-600/30 border-indigo-400/55 text-indigo-100 shadow-md shadow-indigo-500/20',
  'bg-gradient-to-br from-cyan-500/35 to-sky-600/30 border-cyan-400/55 text-cyan-100 shadow-md shadow-cyan-500/20',
  'bg-gradient-to-br from-emerald-500/35 to-teal-600/30 border-emerald-400/55 text-emerald-100 shadow-md shadow-emerald-500/20',
  'bg-gradient-to-br from-amber-500/35 to-orange-600/30 border-amber-400/55 text-amber-100 shadow-md shadow-amber-500/20',
  'bg-gradient-to-br from-rose-500/35 to-pink-600/30 border-rose-400/55 text-rose-100 shadow-md shadow-rose-500/20',
  'bg-gradient-to-br from-violet-500/35 to-purple-600/30 border-violet-400/55 text-violet-100 shadow-md shadow-violet-500/20',
];

function getPaletteForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
}

function getInitials(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9 ]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || 'SV';
}

const BASE_BADGE =
  'inline-flex items-center justify-center flex-shrink-0 border ring-1 ring-inset ring-white/15 transition-transform duration-200';

export const PlatformLogo: React.FC<PlatformLogoProps> = ({
  platform,
  size = 'sm',
  className = '',
}) => {
  const rawId = useId().replace(/:/g, '');
  const key = (platform || '').trim().toLowerCase();
  const dims = SIZE_CLASSES[size];

  // Telegram
  if (key.includes('telegram')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-sky-500/35 via-blue-500/25 to-cyan-500/30 border-sky-400/55 shadow-md shadow-sky-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={`${dims.icon} drop-shadow-sm`} fill="#38BDF8">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      </span>
    );
  }

  // Instagram
  if (key.includes('instagram')) {
    const gradId = `igGrad-${rawId}`;
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-amber-500/30 via-pink-500/35 to-violet-600/35 border-pink-400/55 shadow-md shadow-pink-500/25 ${dims.box} ${className}`}
      >
        <svg
          viewBox="0 0 24 24"
          className={`${dims.icon} drop-shadow-sm`}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="50%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#a78bfa" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      </span>
    );
  }

  // YouTube
  if (key.includes('youtube')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-red-600/35 via-rose-500/25 to-red-900/30 border-red-400/55 shadow-md shadow-red-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={`${dims.icon} drop-shadow-sm`} fill="#FF2A2A">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      </span>
    );
  }

  // TikTok
  if (key.includes('tiktok')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-cyan-500/25 via-slate-900 to-fuchsia-500/25 border-cyan-400/55 shadow-md shadow-cyan-500/20 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={`${dims.icon} drop-shadow-sm`} fill="#ffffff">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
        </svg>
      </span>
    );
  }

  // Facebook
  if (key.includes('facebook')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-blue-600/35 to-indigo-600/30 border-blue-400/55 shadow-md shadow-blue-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={`${dims.icon} drop-shadow-sm`} fill="#3B82F6">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      </span>
    );
  }

  // Twitter (X)
  if (key.includes('twitter') || key === 'x') {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-slate-700/90 to-slate-900 border-slate-400/50 shadow-md shadow-slate-500/15 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#ffffff">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </span>
    );
  }

  // Spotify
  if (key.includes('spotify')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-emerald-500/35 to-green-600/25 border-emerald-400/55 shadow-md shadow-emerald-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#22C55E">
          <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
      </span>
    );
  }

  // WhatsApp
  if (key.includes('whatsapp')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-green-500/35 to-emerald-600/25 border-green-400/55 shadow-md shadow-green-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#25D366">
          <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.188.109-1.906-.125-.438-.141-1-.328-1.719-.641-3.031-1.312-5-4.375-5.156-4.578-.156-.203-1.234-1.641-1.234-3.125s.781-2.219 1.063-2.516c.281-.297.609-.375.813-.375.203 0 .406 0 .578.016.188.016.438-.078.688.516.25.609.859 2.094.938 2.25.078.156.125.344.031.547-.094.203-.141.328-.297.5-.156.172-.313.391-.453.516-.156.141-.313.297-.141.594.172.297.781 1.281 1.672 2.078 1.156 1.016 2.125 1.344 2.422 1.484.297.141.469.125.641-.078.172-.203.75-.875.953-1.172.203-.297.406-.25.672-.156.266.094 1.703.813 2 .953.297.141.484.219.563.344.078.125.078.719-.172 1.422z" />
        </svg>
      </span>
    );
  }

  // Twitch
  if (key.includes('twitch')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-purple-500/35 to-violet-600/25 border-purple-400/55 shadow-md shadow-purple-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#A855F7">
          <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
        </svg>
      </span>
    );
  }

  // Kick
  if (key.includes('kick')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-lime-500/35 to-green-600/25 border-lime-400/55 shadow-md shadow-lime-500/20 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#53FC18">
          <path d="M3 2h5.5v6.5L14 2h7l-6.8 8.2L21 22h-7l-5.5-7.2V22H3V2z" />
        </svg>
      </span>
    );
  }

  // Discord
  if (key.includes('discord')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-indigo-500/35 to-blue-600/30 border-indigo-400/55 shadow-md shadow-indigo-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#818CF8">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      </span>
    );
  }

  // Reddit
  if (key.includes('reddit')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-orange-500/35 to-red-600/25 border-orange-400/55 shadow-md shadow-orange-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#FF5722">
          <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
        </svg>
      </span>
    );
  }

  // LinkedIn
  if (key.includes('linkedin')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-blue-500/35 to-sky-600/25 border-blue-400/55 shadow-md shadow-blue-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#38BDF8">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      </span>
    );
  }

  // Snapchat
  if (key.includes('snapchat')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-yellow-400/35 to-amber-500/25 border-yellow-400/55 shadow-md shadow-yellow-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#FFFC00">
          <path d="M12.166 2c2.52 0 4.544 1.724 4.812 4.197.106.976-.058 2.138-.15 2.755-.023.153.112.273.257.22.277-.1.61-.203.903-.203.524 0 .975.344 1.045.806.077.508-.298.96-.834 1.193-.35.152-.833.274-1.015.495-.126.153-.039.373.063.575.605 1.2 1.63 2.193 2.91 2.742.26.112.423.368.382.642-.072.473-.64.8-1.464.937-.326.054-.465.243-.547.547-.105.388-.248.724-.668.724-.344 0-.707-.124-1.158-.124-.57 0-1.062.132-1.716.583-.69.476-1.465.986-2.502.986-1.06 0-1.825-.504-2.52-.983-.65-.45-1.146-.586-1.714-.586-.453 0-.826.125-1.16.125-.423 0-.564-.336-.669-.724-.082-.304-.22-.493-.546-.547-.824-.137-1.392-.464-1.464-.937-.041-.274.122-.53.382-.642 1.28-.549 2.305-1.542 2.91-2.742.102-.202.189-.422.063-.575-.182-.221-.665-.343-1.015-.495-.536-.233-.911-.685-.834-1.193.07-.462.521-.806 1.045-.806.293 0 .626.103.903.203.145.053.28-.067.257-.22-.092-.617-.256-1.779-.15-2.755C7.622 3.724 9.646 2 12.166 2z" />
        </svg>
      </span>
    );
  }

  // Pinterest
  if (key.includes('pinterest')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-rose-500/35 to-red-600/25 border-red-400/55 shadow-md shadow-red-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#FB7185">
          <path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z" />
        </svg>
      </span>
    );
  }

  // SoundCloud
  if (key.includes('soundcloud')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-orange-500/35 to-amber-600/25 border-orange-400/55 shadow-md shadow-orange-500/25 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#FB923C">
          <path d="M11.56 8.87V17h8.76c1.48 0 2.68-1.2 2.68-2.68 0-1.34-.99-2.46-2.29-2.65a4.4 4.4 0 0 0-8.66-.78c-.17-.02-.33-.02-.49-.02zM9.6 9.8v7.2h1.1V9.43c-.4.08-.77.21-1.1.37zM7.65 11.15V17h1.1v-6.52c-.4.18-.76.41-1.1.67zM5.7 12.6V17h1.1v-4.96c-.4.15-.76.34-1.1.56zM3.75 13.75V17h1.1v-3.57a2.5 2.5 0 0 0-1.1.32zM1.8 15.1V17h1.1v-2.4c-.47.11-.87.3-1.1.5z" />
        </svg>
      </span>
    );
  }

  // GitHub
  if (key.includes('github')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-slate-700 to-slate-900 border-slate-400/55 shadow-md shadow-slate-500/20 ${dims.box} ${className}`}
      >
        <svg viewBox="0 0 24 24" className={dims.icon} fill="#ffffff">
          <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
        </svg>
      </span>
    );
  }

  // Threads
  if (key.includes('threads')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-slate-700 to-slate-900 border-slate-400/55 text-white font-extrabold shadow-md ${dims.box} ${className}`}
      >
        <span className={dims.text}>@</span>
      </span>
    );
  }

  // Binance / Crypto
  if (
    key.includes('binance') ||
    key.includes('coin') ||
    key.includes('crypto') ||
    key.includes('dex') ||
    key.includes('opensea') ||
    key.includes('rarible')
  ) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-amber-500/35 to-yellow-600/25 border-amber-400/55 text-amber-300 shadow-md shadow-amber-500/25 ${dims.box} ${className}`}
      >
        <Coins className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Website Traffic
  if (key.includes('website') || key.includes('traffic')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-cyan-500/35 to-blue-600/25 border-cyan-400/55 text-cyan-300 shadow-md shadow-cyan-500/25 ${dims.box} ${className}`}
      >
        <Globe className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // SEO
  if (key === 'seo' || key.includes('seo')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-emerald-500/35 to-teal-600/25 border-emerald-400/55 text-emerald-300 shadow-md shadow-emerald-500/25 ${dims.box} ${className}`}
      >
        <Search className={dims.icon} strokeWidth={2.5} />
      </span>
    );
  }

  // Google Play / App Store / Mobile Apps
  if (key.includes('google play') || key.includes('app store') || key.includes('mobile')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-teal-500/35 to-cyan-600/25 border-teal-400/55 text-teal-200 shadow-md shadow-teal-500/25 ${dims.box} ${className}`}
      >
        <Smartphone className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Roblox / Steam / Gaming
  if (key.includes('roblox') || key.includes('steam') || key.includes('loco') || key.includes('trovo')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-violet-500/35 to-purple-600/25 border-violet-400/55 text-violet-200 shadow-md shadow-violet-500/25 ${dims.box} ${className}`}
      >
        <Gamepad2 className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Music platforms
  if (
    key.includes('music') ||
    key.includes('deezer') ||
    key.includes('audiomack') ||
    key.includes('tidal') ||
    key.includes('boomplay') ||
    key.includes('shazam') ||
    key.includes('jiosaavn') ||
    key.includes('qobuz') ||
    key.includes('napster')
  ) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-fuchsia-500/35 to-pink-600/25 border-fuchsia-400/55 text-fuchsia-200 shadow-md shadow-fuchsia-500/25 ${dims.box} ${className}`}
      >
        <Music className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Podcasts
  if (key.includes('podcast')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-purple-500/35 to-indigo-600/25 border-purple-400/55 text-purple-200 shadow-md shadow-purple-500/25 ${dims.box} ${className}`}
      >
        <Podcast className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Ecommerce / Marketplaces
  if (
    key.includes('amazon') ||
    key.includes('ebay') ||
    key.includes('etsy') ||
    key.includes('shopee') ||
    key.includes('lazada') ||
    key.includes('ozon')
  ) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-amber-500/35 to-orange-600/25 border-amber-400/55 text-amber-200 shadow-md shadow-amber-500/25 ${dims.box} ${className}`}
      >
        <ShoppingBag className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Messengers (LINE, MAX, Potato, Kakao)
  if (key.includes('messenger') || key === 'line' || key.includes('kakao') || key.includes('potato')) {
    return (
      <span
        className={`${BASE_BADGE} bg-gradient-to-br from-emerald-500/35 to-green-600/25 border-emerald-400/55 text-emerald-200 shadow-md shadow-emerald-500/25 ${dims.box} ${className}`}
      >
        <MessageCircle className={dims.icon} strokeWidth={2.4} />
      </span>
    );
  }

  // Clean deterministic bold monogram badge for any remaining or newly-added platforms
  return (
    <span
      className={`${BASE_BADGE} font-extrabold tracking-tight ${getPaletteForName(platform)} ${dims.box} ${dims.text} ${className}`}
    >
      {getInitials(platform)}
    </span>
  );
};
