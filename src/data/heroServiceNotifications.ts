/**
 * Static service-discovery notifications displayed in the Hero section.
 * Purely decorative catalog highlights — no live user activity or API calls.
 * Edit items below to customize service names, descriptions, platforms, or routes.
 */

export type NotificationPlatform =
  | 'Instagram'
  | 'YouTube'
  | 'Telegram'
  | 'TikTok'
  | 'Facebook';

export interface HeroServiceNotification {
  id: string;
  platform: NotificationPlatform;
  serviceName: string;
  description: string;
  tag: string;
  route: string;
}

export const HERO_SERVICE_NOTIFICATIONS: HeroServiceNotification[] = [
  {
    id: 'ig-followers',
    platform: 'Instagram',
    serviceName: 'Instagram Followers',
    description: 'High-retention profile followers with smooth, natural delivery speed.',
    tag: 'Refill Supported',
    route: '/dashboard/services?category=Instagram',
  },
  {
    id: 'ig-likes',
    platform: 'Instagram',
    serviceName: 'Instagram Likes',
    description: 'Instant post & reel likes to boost early engagement and reach.',
    tag: 'Instant Start',
    route: '/dashboard/services?category=Instagram',
  },
  {
    id: 'ig-views',
    platform: 'Instagram',
    serviceName: 'Instagram Views',
    description: 'Fast reel & video views designed to amplify explore visibility.',
    tag: 'Reels & Video',
    route: '/dashboard/services?category=Instagram',
  },
  {
    id: 'yt-views',
    platform: 'YouTube',
    serviceName: 'YouTube Views',
    description: 'High-retention watch views for long-form videos and Shorts.',
    tag: 'High Retention',
    route: '/dashboard/services?category=YouTube',
  },
  {
    id: 'yt-subscribers',
    platform: 'YouTube',
    serviceName: 'YouTube Subscribers',
    description: 'Steady channel subscriber growth with automated drop protection.',
    tag: 'Channel Growth',
    route: '/dashboard/services?category=YouTube',
  },
  {
    id: 'yt-likes',
    platform: 'YouTube',
    serviceName: 'YouTube Likes',
    description: 'Clean, fast video likes to strengthen social proof on uploads.',
    tag: 'Fast Dispatch',
    route: '/dashboard/services?category=YouTube',
  },
  {
    id: 'tg-members',
    platform: 'Telegram',
    serviceName: 'Telegram Members',
    description: 'Reliable channel & group member packages with safe velocity.',
    tag: 'Channel & Group',
    route: '/dashboard/services?category=Telegram',
  },
  {
    id: 'tg-post-views',
    platform: 'Telegram',
    serviceName: 'Telegram Post Views',
    description: 'Automated post view delivery for channels and announcements.',
    tag: 'Auto Views',
    route: '/dashboard/services?category=Telegram',
  },
  {
    id: 'tt-followers',
    platform: 'TikTok',
    serviceName: 'TikTok Followers',
    description: 'Creator-focused follower boosts to build momentum on your profile.',
    tag: 'Creator Boost',
    route: '/dashboard/services?category=TikTok',
  },
  {
    id: 'fb-likes',
    platform: 'Facebook',
    serviceName: 'Facebook Likes',
    description: 'Page & post likes to grow brand credibility and audience trust.',
    tag: 'Page & Post',
    route: '/dashboard/services?category=Facebook',
  },
];
