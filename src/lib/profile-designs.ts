import type { ProfileDesignConfig } from '../types.ts';

export const DESIGN_CATEGORIES = [
  'minimal',
  'gaming',
  'futuristic',
  'neon',
  'anime',
  'historical',
  'nature',
  'space',
  'cyberpunk',
  'professional',
  'artistic',
  'glassmorphism',
  'animated',
  'gradient',
  'dark',
  'light',
  'custom',
] as const;

export interface BannerPreset {
  id: string;
  label: string;
  category: string;
  gradient: string;
  pattern?: string;
}

export const BANNER_PRESETS: BannerPreset[] = [
  { id: 'cosmic_default', label: 'AYT Cosmic Orbit', category: 'space', gradient: 'from-violet-950 via-indigo-900 to-slate-950' },
  { id: 'cyber_grid', label: 'Cyberpunk Pulse', category: 'cyberpunk', gradient: 'from-fuchsia-950 via-violet-900 to-cyan-900' },
  { id: 'neon_arcade', label: 'Neon Arcade', category: 'neon', gradient: 'from-pink-700 via-purple-800 to-blue-900' },
  { id: 'gaming_esports', label: 'Esports Arena', category: 'gaming', gradient: 'from-blue-950 via-sky-800 to-indigo-950' },
  { id: 'futuristic_horizon', label: 'Quantum Horizon', category: 'futuristic', gradient: 'from-slate-950 via-cyan-900 to-violet-950' },
  { id: 'anime_sakura', label: 'Twilight Sakura', category: 'anime', gradient: 'from-rose-900 via-fuchsia-800 to-indigo-950' },
  { id: 'anime_sky', label: 'Starlit Sky', category: 'anime', gradient: 'from-indigo-950 via-sky-700 to-rose-700' },
  { id: 'morocco_atlas', label: 'Morocco — Atlas Dusk', category: 'historical', gradient: 'from-rose-900 via-amber-700 to-indigo-950' },
  { id: 'palestine_olive', label: 'Palestine — Olive & Sky', category: 'historical', gradient: 'from-emerald-950 via-teal-800 to-slate-900' },
  { id: 'andalus_gold', label: 'Al-Andalus Courtyard', category: 'historical', gradient: 'from-amber-900 via-emerald-900 to-slate-950' },
  { id: 'kyoto_night', label: 'Kyoto Lanterns', category: 'historical', gradient: 'from-indigo-950 via-blue-900 to-fuchsia-900' },
  { id: 'nature_alpine', label: 'Alpine Emerald', category: 'nature', gradient: 'from-emerald-950 via-teal-700 to-cyan-900' },
  { id: 'nature_desert', label: 'Sahara Sunset', category: 'nature', gradient: 'from-amber-900 via-orange-700 to-rose-950' },
  { id: 'space_nebula', label: 'Deep Nebula', category: 'space', gradient: 'from-purple-950 via-blue-950 to-slate-950' },
  { id: 'minimal_obsidian', label: 'Minimal Obsidian', category: 'minimal', gradient: 'from-slate-900 via-slate-800 to-slate-950' },
  { id: 'professional_navy', label: 'Executive Navy', category: 'professional', gradient: 'from-slate-900 via-blue-950 to-slate-900' },
  { id: 'artistic_prism', label: 'Artistic Prism', category: 'artistic', gradient: 'from-violet-700 via-pink-600 to-amber-600' },
  { id: 'glass_aurora', label: 'Glass Aurora', category: 'glassmorphism', gradient: 'from-cyan-800/80 via-indigo-900/80 to-violet-900/80' },
  { id: 'light_mist', label: 'Nordic Daylight', category: 'light', gradient: 'from-sky-200 via-indigo-200 to-violet-200' },
  { id: 'dark_void', label: 'Void Graphite', category: 'dark', gradient: 'from-zinc-950 via-neutral-900 to-slate-950' },
];

export const DECORATIONS: Array<{ id: ProfileDesignConfig['decoration']; label: string; ringClass: string }> = [
  { id: 'none', label: 'None', ringClass: '' },
  { id: 'orbit', label: 'Orbit Violet', ringClass: 'ring-2 ring-violet-500 ring-offset-2 ring-offset-transparent' },
  { id: 'electric', label: 'Electric Blue', ringClass: 'ring-2 ring-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.45)]' },
  { id: 'aurora', label: 'Aurora Glow', ringClass: 'ring-2 ring-emerald-400 shadow-[0_0_22px_rgba(52,211,153,0.4)]' },
  { id: 'neon', label: 'Neon Magenta', ringClass: 'ring-2 ring-fuchsia-500 shadow-[0_0_24px_rgba(217,70,239,0.5)]' },
  { id: 'starlight', label: 'Starlight Gold', ringClass: 'ring-2 ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.45)]' },
  { id: 'matrix', label: 'Cyber Cyan', ringClass: 'ring-2 ring-cyan-400 shadow-[0_0_22px_rgba(34,211,238,0.45)]' },
  { id: 'crown', label: 'Royal Prism', ringClass: 'ring-[3px] ring-purple-400 shadow-[0_0_28px_rgba(168,85,247,0.55)]' },
];

export const CARD_STYLES: Array<{ id: ProfileDesignConfig['cardStyle']; label: string; className: string }> = [
  { id: 'glass', label: 'Glassmorphism', className: 'ayt-glass' },
  { id: 'solid', label: 'Solid Surface', className: 'bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800' },
  { id: 'bordered', label: 'Sharp Border', className: 'bg-transparent border-2 border-violet-500/40' },
  { id: 'glow', label: 'Ambient Glow', className: 'ayt-surface shadow-[0_0_32px_rgba(139,92,246,0.16)] border border-violet-500/30' },
];

export const DEFAULT_PROFILE_DESIGN: ProfileDesignConfig = {
  category: 'gaming',
  bannerId: 'cosmic_default',
  bannerPosY: 50,
  accentHex: '#8b5cf6',
  layout: 'standard',
  cardStyle: 'glass',
  headerStyle: 'hero',
  decoration: 'orbit',
  borderEffect: 'soft',
  animatedBg: false,
  visibleSections: ['bio', 'stats', 'gaming', 'achievements', 'socials'],
  featuredPostIds: [],
};

export const STATUS_OPTIONS = [
  { id: 'online', label: 'Online', dot: 'bg-emerald-500' },
  { id: 'idle', label: 'Idle', dot: 'bg-amber-400' },
  { id: 'dnd', label: 'Do Not Disturb', dot: 'bg-rose-500' },
  { id: 'invisible', label: 'Invisible', dot: 'bg-slate-400' },
  { id: 'offline', label: 'Offline', dot: 'bg-slate-500' },
] as const;

export function resolveProfileDesign(raw?: Partial<ProfileDesignConfig> | null): ProfileDesignConfig {
  return {
    ...DEFAULT_PROFILE_DESIGN,
    ...(raw ?? {}),
    visibleSections: Array.isArray(raw?.visibleSections) ? raw!.visibleSections! : DEFAULT_PROFILE_DESIGN.visibleSections,
    featuredPostIds: Array.isArray(raw?.featuredPostIds) ? raw!.featuredPostIds! : [],
  };
}
