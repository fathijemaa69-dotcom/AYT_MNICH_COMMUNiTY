import {
  Bell,
  Bookmark,
  Compass,
  Crown,
  Gamepad2,
  Globe,
  Hash,
  HelpCircle,
  Home,
  LayoutGrid,
  MessageSquare,
  Newspaper,
  Palette,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';

export interface NavItemConfig {
  id: string;
  path: string;
  group: 'main' | 'social' | 'discover' | 'workspace';
  icon: LucideIcon;
  phase: number;
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', path: '/', group: 'main', icon: Home, phase: 1 },
  { id: 'explore', path: '/explore', group: 'main', icon: Compass, phase: 1 },
  { id: 'feed', path: '/feed', group: 'main', icon: Newspaper, phase: 1 },
  { id: 'search', path: '/search', group: 'main', icon: Search, phase: 1 },

  { id: 'profile', path: '/profile', group: 'social', icon: User, phase: 1 },
  { id: 'friends', path: '/friends', group: 'social', icon: Users, phase: 1 },
  { id: 'messages', path: '/messages', group: 'social', icon: MessageSquare, phase: 2 },
  { id: 'communities', path: '/communities', group: 'social', icon: Globe, phase: 1 },
  { id: 'servers', path: '/servers', group: 'social', icon: Hash, phase: 2 },
  { id: 'groups', path: '/groups', group: 'social', icon: LayoutGrid, phase: 2 },

  { id: 'gaming', path: '/gaming', group: 'discover', icon: Gamepad2, phase: 3 },
  { id: 'videos', path: '/videos', group: 'discover', icon: Video, phase: 3 },
  { id: 'marketplace', path: '/marketplace', group: 'discover', icon: Store, phase: 4 },
  { id: 'design_market', path: '/design-market', group: 'discover', icon: Palette, phase: 4 },
  { id: 'subscriptions', path: '/subscriptions', group: 'discover', icon: Crown, phase: 4 },
  { id: 'creator_studio', path: '/creator-studio', group: 'discover', icon: Sparkles, phase: 4 },

  { id: 'notifications', path: '/notifications', group: 'workspace', icon: Bell, phase: 1 },
  { id: 'library', path: '/library', group: 'workspace', icon: Bookmark, phase: 1 },
  { id: 'settings', path: '/settings', group: 'workspace', icon: Settings, phase: 1 },
  { id: 'admin', path: '/admin', group: 'workspace', icon: ShieldCheck, phase: 1, adminOnly: true },
  { id: 'help', path: '/help', group: 'workspace', icon: HelpCircle, phase: 1 },
];

export const OFFICIAL_LOGO_URL = '/assets/aistudio/sadaa_7c518332.jpeg';

export function matchRoute(pathname: string): { routeId: string; param?: string } {
  const clean = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  if (clean.startsWith('/profile/')) {
    return { routeId: 'profile', param: decodeURIComponent(clean.slice('/profile/'.length)) };
  }
  if (clean.startsWith('/servers/')) {
    return { routeId: 'servers', param: decodeURIComponent(clean.slice('/servers/'.length)) };
  }
  const exact = NAV_ITEMS.find((item) => item.path === clean);
  return { routeId: exact?.id ?? 'home' };
}
