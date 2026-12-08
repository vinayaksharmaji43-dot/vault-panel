/**
 * Dynamic Platform & Category Utilities for NotPanel Services
 * Pure JS/TS module safe for Browser, Node.js, and Cloudflare Workers.
 */

const PLATFORM_DISPLAY_MAP: Record<string, string> = {
  'telegram': 'Telegram',
  'instagram': 'Instagram',
  'youtube': 'YouTube',
  'tiktok': 'TikTok',
  'facebook': 'Facebook',
  'twitter-x': 'Twitter (X)',
  'whatsapp': 'WhatsApp',
  'spotify': 'Spotify',
  'twitch': 'Twitch',
  'kick': 'Kick',
  'website-traffic': 'Website Traffic',
  'reddit': 'Reddit',
  'linkedin': 'LinkedIn',
  'roblox': 'Roblox',
  'discord': 'Discord',
  'snapchat': 'Snapchat',
  'github': 'GitHub',
  'medium': 'Medium',
  'seo': 'SEO',
  'binance': 'Binance',
  'binance-square': 'Binance Square',
  'google-play': 'Google Play',
  'behance': 'Behance',
  'google-maps': 'Google Maps',
  'google-reviews': 'Google Reviews',
  'soundcloud': 'SoundCloud',
  'pinterest': 'Pinterest',
  'threads': 'Threads',
  'rumble': 'Rumble',
  'kwai': 'Kwai',
  'audiomack': 'Audiomack',
  'quora': 'Quora',
  'boomplay': 'Boomplay',
  'truth-social': 'Truth Social',
  'tumblr': 'Tumblr',
  'line': 'LINE',
  'jaco': 'JACO',
  'xiaohongshu-red': 'Xiaohongshu (RED)',
  'bluesky': 'Bluesky',
  'deezer': 'Deezer',
  'podcasts': 'Podcasts',
  'afreecatv-soop': 'AfreecaTV (SOOP)',
  'naver': 'Naver',
  'clubhouse': 'Clubhouse',
  'dribbble': 'Dribbble',
  'coinmarketcap': 'CoinMarketCap',
  'apple-music': 'Apple Music',
  'coub': 'Coub',
  'opensea': 'OpenSea',
  'crypto-listings': 'Crypto Listings',
  'rarible': 'Rarible',
  'coingecko': 'CoinGecko',
  'likee': 'Likee',
  'mentimeter': 'Mentimeter',
  'app-store': 'App Store',
  'ok-ru': 'OK.ru',
  'reverbnation': 'ReverbNation',
  'rutube': 'RuTube',
  'shazam': 'Shazam',
  'shopee': 'Shopee',
  'tidal': 'TIDAL',
  'trovo': 'Trovo',
  'vk': 'VK',
  'vimeo': 'Vimeo',
  'yandex-music': 'Yandex Music',
  'dzen': 'Dzen',
  'trustpilot': 'Trustpilot',
  'max-messenger': 'MAX Messenger',
  'snack-video': 'SnackVideo',
  'mixcloud': 'Mixcloud',
  'mobile-apps': 'Mobile Apps',
  'rubika': 'Rubika',
  'lazada': 'Lazada',
  'amazon': 'Amazon',
  'imdb': 'IMDb',
  'lemon8': 'Lemon8',
  'anghami': 'Anghami',
  'dailymotion': 'Dailymotion',
  'jiosaavn': 'JioSaavn',
  'steam': 'Steam',
  'wibes': 'Wibes',
  'dolap': 'Dolap',
  'douyin': 'Douyin',
  'mdundo': 'Mdundo',
  'onlyfans': 'OnlyFans',
  'provenexpert': 'ProvenExpert',
  'qobuz': 'Qobuz',
  'avito': 'Avito',
  'foursquare': 'Foursquare',
  'napster': 'Napster',
  'wildberries': 'Wildberries',
  'bigo-live': 'Bigo Live',
  'bilibili': 'Bilibili',
  'chzzk': 'CHZZK',
  'datpiff': 'DatPiff',
  'joylada': 'Joylada',
  'ozon': 'Ozon',
  'triller': 'Triller',
  'yappy': 'Yappy',
  'beatport': 'Beatport',
  'bereal': 'BeReal',
  'ebay': 'eBay',
  'fancentro': 'FanCentro',
  'fansly': 'Fansly',
  'fiverr': 'Fiverr',
  'kakao': 'Kakao',
  'kuaishou': 'Kuaishou',
  'periscope': 'Periscope',
  'rotten-tomatoes': 'Rotten Tomatoes',
  'sua-musica': 'Sua Música',
  'vc-ru': 'VC.ru',
  'wtv': 'WTV',
  'yandex-market': 'Yandex Market',
  '9gag': '9GAG',
  'crypto-com': 'Crypto.com',
  'dex-screener': 'DEX Screener',
  'etsy': 'Etsy',
  'maroof': 'Maroof',
  'megamarket': 'Megamarket',
  'mixchannel': 'MixChannel',
  'sitejabber': 'Sitejabber',
  'yelp': 'Yelp',
  'genius': 'Genius',
  'loco': 'Loco',
  'pandatv': 'PandaTV',
  'parti': 'Parti',
  'adult-cam-sites': 'Adult Cam Sites',
  '500px': '500px',
  'dextools': 'DEXTools',
  'fanvue': 'Fanvue',
  'shedevrum': 'Shedevrum',
  'potato-chat': 'Potato Chat',
};

const PLATFORM_KEYWORD_RULES: Array<[RegExp, string]> = [
  [/\binstagram\b|\big\b|\breels?\b|\bigtv\b/i, 'instagram'],
  [/\byoutube\b|\byt\b|\bshorts?\b/i, 'youtube'],
  [/\btelegram\b|\btg\b/i, 'telegram'],
  [/\btiktok\b|\bfyp\b/i, 'tiktok'],
  [/\bfacebook\b|\bfb\b/i, 'facebook'],
  [/\btwitter\b|\btweets?\b|\bx\.com\b/i, 'twitter-x'],
  [/\bwhatsapp\b/i, 'whatsapp'],
  [/\bspotify\b/i, 'spotify'],
  [/\bdiscord\b/i, 'discord'],
  [/\btwitch\b/i, 'twitch'],
  [/\bsnapchat\b/i, 'snapchat'],
  [/\blinkedin\b/i, 'linkedin'],
  [/\breddit\b/i, 'reddit'],
  [/\bpinterest\b/i, 'pinterest'],
  [/\bthreads\b/i, 'threads'],
  [/\bsoundcloud\b/i, 'soundcloud'],
  [/\bkick\b/i, 'kick'],
  [/\brumble\b/i, 'rumble'],
  [/\broblox\b/i, 'roblox'],
  [/\bwebsite\s*traffic\b|\bweb\s*traffic\b/i, 'website-traffic'],
  [/\bseo\b/i, 'seo'],
  [/\bgoogle\s*reviews?\b/i, 'google-reviews'],
  [/\bgoogle\s*maps?\b/i, 'google-maps'],
  [/\bgoogle\s*play\b/i, 'google-play'],
  [/\bapp\s*store\b/i, 'app-store'],
  [/\btrustpilot\b/i, 'trustpilot'],
  [/\bapple\s*music\b/i, 'apple-music'],
  [/\bjiosaavn\b/i, 'jiosaavn'],
  [/\bimdb\b/i, 'imdb'],
  [/\bamazon\b/i, 'amazon'],
  [/\bquora\b/i, 'quora'],
  [/\bmedium\b/i, 'medium'],
  [/\bgithub\b/i, 'github'],
  [/\bvimeo\b/i, 'vimeo'],
  [/\bdailymotion\b/i, 'dailymotion'],
  [/\bvk\b/i, 'vk'],
  [/\blikee\b/i, 'likee'],
  [/\bkwai\b/i, 'kwai'],
  [/\bclubhouse\b/i, 'clubhouse'],
  [/\btumblr\b/i, 'tumblr'],
  [/\bsteam\b/i, 'steam'],
  [/\bonlyfans\b/i, 'onlyfans'],
  [/\bfansly\b/i, 'fansly'],
  [/\bcoinmarketcap\b/i, 'coinmarketcap'],
  [/\bcoingecko\b/i, 'coingecko'],
];

/**
 * Infer a platform slug from category/service name when an upstream provider
 * (such as PrimeSMM) does not emit an explicit `platform` field.
 */
export function detectPlatformSlugFromText(
  category?: string | null,
  name?: string | null
): string {
  const combined = `${category || ''} ${name || ''}`.trim();
  if (!combined) return 'other';
  for (const [pattern, slug] of PLATFORM_KEYWORD_RULES) {
    if (pattern.test(combined)) {
      return slug;
    }
  }
  return 'other';
}

/**
 * Dynamically format any NotPanel platform slug into a clean display name.
 * Unknown future slugs are automatically Title-Cased without needing code changes.
 */
export function formatPlatformName(platformSlug?: string, fallbackCategory?: string): string {
  const raw = (platformSlug || '').trim().toLowerCase();
  if (raw && raw !== 'other' && PLATFORM_DISPLAY_MAP[raw]) {
    return PLATFORM_DISPLAY_MAP[raw];
  }
  if (raw && raw !== 'other') {
    return raw
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  const fb = (fallbackCategory || '').trim();
  return fb || 'Other Digital Services';
}

/**
 * Build a clean description for a provider service if no custom description exists.
 */
export function buildServiceDescription(service: {
  category?: string | null;
  type?: string;
  desc?: string | null;
  description?: string | null;
  refill?: boolean;
  cancel?: boolean;
  dripfeed?: boolean;
  average_time_minutes?: number;
}): string {
  const rawDesc = (service.desc || service.description || '').replace(/\r\n/g, '\n').trim();
  if (rawDesc) {
    const compact = rawDesc
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' • ');
    if (compact.length > 0) {
      return compact.length > 420 ? `${compact.slice(0, 417)}...` : compact;
    }
  }
  const parts: string[] = [];
  if (service.category) parts.push(service.category);
  if (service.type && service.type !== 'Default') parts.push(service.type);
  if (service.refill) parts.push('Refill Enabled');
  if (service.cancel) parts.push('Cancel Enabled');
  if (service.dripfeed) parts.push('Drip-Feed');
  if (typeof service.average_time_minutes === 'number' && service.average_time_minutes > 0) {
    parts.push(`Avg Time: ~${service.average_time_minutes} min`);
  }
  return parts.join(' • ') || 'Verified digital marketing service.';
}
