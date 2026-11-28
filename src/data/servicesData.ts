export interface ServiceItem {
  id: string;
  name: string;
  category: 'youtube' | 'instagram' | 'telegram' | 'other';
  description: string;
  badge: string;
  speed: string;
  retention: string;
  minMax: string;
  iconName: 'youtube' | 'instagram' | 'telegram' | 'globe' | 'zap' | 'shield';
  popular?: boolean;
}

export interface ServiceCategory {
  id: 'all' | 'youtube' | 'instagram' | 'telegram' | 'other';
  label: string;
  description: string;
  count: number;
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  { id: 'all', label: 'All Services', description: 'Explore our complete suite of digital services', count: 12 },
  { id: 'youtube', label: 'YouTube Services', description: 'High-retention views, subscribers, watch hours, and engagement', count: 4 },
  { id: 'instagram', label: 'Instagram Services', description: 'Targeted followers, reel views, real likes, and reach enhancement', count: 3 },
  { id: 'telegram', label: 'Telegram Services', description: 'Real community members, post views, channel reactions, and bot growth', count: 3 },
  { id: 'other', label: 'Other Digital Services', description: 'TikTok, Discord, Website Traffic, and custom high-speed digital solutions', count: 2 },
];

export const SERVICES_LIST: ServiceItem[] = [
  {
    id: 'yt-views-hq',
    name: 'YouTube High Retention Views',
    category: 'youtube',
    description: 'Organic algorithm-friendly views with natural watch time duration for videos and shorts.',
    badge: 'Best Seller',
    speed: 'Instant (10K - 50K/day)',
    retention: 'High (4-8 mins average)',
    minMax: 'Min: 100 | Max: 1,000,000',
    iconName: 'youtube',
    popular: true,
  },
  {
    id: 'yt-subscribers',
    name: 'YouTube Verified Channel Subscribers',
    category: 'youtube',
    description: 'Steady, non-drop subscribers to accelerate channel monetization and creator milestones.',
    badge: 'Monetization Ready',
    speed: '500 - 2,000/day',
    retention: 'Lifetime Guarantee',
    minMax: 'Min: 50 | Max: 100,000',
    iconName: 'youtube',
  },
  {
    id: 'yt-watchtime',
    name: 'YouTube 4,000 Watch Hours Pack',
    category: 'youtube',
    description: 'Designed specifically for YPP eligibility with natural distribution across long-form content.',
    badge: 'Popular',
    speed: 'Completed in 3-7 days',
    retention: 'Safe & Compliant',
    minMax: 'Min: 500 hrs | Max: 4,000 hrs',
    iconName: 'youtube',
  },
  {
    id: 'yt-engagement',
    name: 'YouTube Custom Comments & Likes',
    category: 'youtube',
    description: 'Context-relevant comments and organic likes to boost video click-through and rank in search.',
    badge: 'High Engagement',
    speed: 'Instant Start',
    retention: 'Permanent',
    minMax: 'Min: 20 | Max: 5,000',
    iconName: 'youtube',
  },
  {
    id: 'ig-followers',
    name: 'Instagram Premium Active Followers',
    category: 'instagram',
    description: 'Profile-boosting active followers with realistic profiles and natural growth velocity.',
    badge: 'Top Tier',
    speed: 'Instant (5K - 15K/day)',
    retention: '30-Day Auto Refill',
    minMax: 'Min: 100 | Max: 500,000',
    iconName: 'instagram',
    popular: true,
  },
  {
    id: 'ig-reels',
    name: 'Instagram Viral Reel Views & Shares',
    category: 'instagram',
    description: 'High-speed impressions and reel play acceleration to trigger the Instagram Explore feed.',
    badge: 'Viral Boost',
    speed: 'Superfast (100K/hr)',
    retention: 'High Completion Rate',
    minMax: 'Min: 500 | Max: 10,000,000',
    iconName: 'instagram',
  },
  {
    id: 'ig-likes',
    name: 'Instagram Instant Real Likes',
    category: 'instagram',
    description: 'Fast delivery likes for posts, carousels, and reels with zero password or login needed.',
    badge: 'Instant',
    speed: 'Within 60 Seconds',
    retention: '100% Stable',
    minMax: 'Min: 50 | Max: 50,000',
    iconName: 'instagram',
  },
  {
    id: 'tg-members',
    name: 'Telegram Real Channel Members',
    category: 'telegram',
    description: 'Active and clean channel subscribers for crypto, gaming, trading, and business channels.',
    badge: 'Clean Quality',
    speed: '2K - 10K/day',
    retention: 'Low Drop Rate',
    minMax: 'Min: 100 | Max: 200,000',
    iconName: 'telegram',
    popular: true,
  },
  {
    id: 'tg-post-views',
    name: 'Telegram Auto Post Views & Reactions',
    category: 'telegram',
    description: 'Automated views and custom emoji reactions delivered across recent or upcoming posts.',
    badge: 'Automated',
    speed: 'Real-time Delivery',
    retention: 'Permanent',
    minMax: 'Min: 200 | Max: 100,000',
    iconName: 'telegram',
  },
  {
    id: 'tg-group-members',
    name: 'Telegram Supergroup Targeted Members',
    category: 'telegram',
    description: 'Engaged discussion members to build social proof and vibrant community engagement.',
    badge: 'Interactive',
    speed: 'Safe Paced',
    retention: 'Guaranteed Fill',
    minMax: 'Min: 100 | Max: 50,000',
    iconName: 'telegram',
  },
  {
    id: 'web-traffic',
    name: 'Targeted Organic Website Traffic',
    category: 'other',
    description: 'Geo-targeted search engine and referral visits with tracked Google Analytics sessions.',
    badge: 'SEO Friendly',
    speed: 'Custom Scheduled',
    retention: '60-180s Session Duration',
    minMax: 'Min: 1,000 | Max: 1,000,000',
    iconName: 'globe',
  },
  {
    id: 'discord-growth',
    name: 'Discord Server Members & Online Boost',
    category: 'other',
    description: 'Verified server joins with custom online presence badges to build community trust.',
    badge: 'Instant Start',
    speed: '500 - 3,000/day',
    retention: 'Stable Delivery',
    minMax: 'Min: 50 | Max: 20,000',
    iconName: 'zap',
  },
];
