export type LanguageCode = 'en' | 'ar' | 'fr' | 'es' | 'de' | 'pt' | 'tr' | 'ja' | 'ko' | 'zh';
export type ThemePreset =
  | 'obsidian'
  | 'midnight'
  | 'aurora'
  | 'crimson'
  | 'emerald'
  | 'morocco'
  | 'palestine'
  | 'japan'
  | 'france'
  | 'germany'
  | 'spain'
  | 'turkey'
  | 'usa'
  | 'uk'
  | 'brazil'
  | 'china'
  | 'korea';
export type ColorMode = 'dark' | 'light';
export type FontScale = 'compact' | 'normal' | 'large';
export type ProfileFrame = 'orbit' | 'electric' | 'prism' | 'minimal';

export interface UserProfile {
  id: number;
  uid?: string;
  username: string;
  displayName: string;
  email?: string;
  avatarUrl: string | null;
  bannerUrl?: string | null;
  bio: string | null;
  role: string;
  isVerified: boolean;
  isFounder: boolean;
  onboardingCompleted?: boolean;
  themePreset?: ThemePreset;
  colorMode?: ColorMode;
  accentColor?: string;
  language?: LanguageCode;
  reducedMotion?: boolean;
  fontScale?: FontScale;
  profileFrame?: ProfileFrame;
  countryBg?: string;
  gamingStatus?: string | null;
  favoriteGames?: string[];
  socialLinks?: Record<string, string>;
  dashboardPrefs?: Record<string, boolean>;
  privacyPrefs?: Record<string, string | boolean>;
  country?: string | null;
  dateOfBirth?: string | null;
  statusMode?: 'online' | 'idle' | 'dnd' | 'invisible' | 'offline' | string;
  customStatus?: string | null;
  interests?: string[];
  isPrivate?: boolean;
  deletedAt?: string | null;
  profileDesign?: Partial<ProfileDesignConfig>;
  createdAt?: string;
  lastSeenAt?: string;
}

export interface WalletData {
  id: number;
  userId: number;
  aytCoins: number;
  diamonds: number;
  updatedAt: string;
}

export interface WalletTransaction {
  id: number;
  walletId: number;
  currency: 'coins' | 'diamonds' | string;
  amount: number;
  txType: string;
  description: string;
  createdAt: string;
}

export interface PlatformModule {
  id: number;
  code: string;
  name: string;
  route: string;
  phase: number;
  status: 'active' | 'foundation' | 'planned' | string;
  description: string | null;
  isEnabled: boolean;
  sortOrder: number;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  category: string;
  isPinned: boolean;
  createdAt: string;
}

export interface PostItem {
  id: number;
  title: string | null;
  content: string;
  postType: string;
  category: string;
  visibility: string;
  isPermanent: boolean;
  isPinned: boolean;
  tags: string[] | null;
  mediaUrl: string | null;
  mediaType?: 'none' | 'image' | 'video' | 'link' | 'poll' | string;
  linkUrl?: string | null;
  shareSourceId?: number | null;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
  communityId: number | null;
  authorId: number;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorIsVerified: boolean;
  authorRole: string;
  communityName?: string | null;
  communitySlug?: string | null;
  likedByMe?: boolean;
  bookmarkedByMe?: boolean;
  poll?: PostPoll | null;
}

export interface PostPoll {
  id: number;
  question: string;
  options: string[];
  counts: number[];
  totalVotes: number;
  myVote: number | null;
}

export interface PostComment {
  id: number;
  content: string;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorIsVerified: boolean;
}

export interface CommunityItem {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  category: string;
  communityType: 'community' | 'server' | 'group' | string;
  iconLabel: string;
  accentColor: string;
  ownerId: number | null;
  isOfficial: boolean;
  isPublic: boolean;
  memberCount: number;
  createdAt: string;
  isMember?: boolean;
}

export interface ChannelItem {
  id: number;
  communityId: number;
  slug: string;
  name: string;
  channelType: string;
  topic: string | null;
  isPrivate: boolean;
  sortOrder: number;
}

export interface ChannelMessage {
  id: number;
  channelId: number;
  content: string;
  isEdited: boolean;
  createdAt: string;
  senderId: number;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string | null;
  senderRole: string;
  senderIsVerified: boolean;
}

export interface FriendshipItem {
  id: number;
  status: 'pending' | 'accepted' | 'declined' | string;
  requesterId: number;
  addresseeId: number;
  direction: 'incoming' | 'outgoing';
  createdAt: string;
  user: {
    id: number;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    gamingStatus: string | null;
    role: string;
    isVerified: boolean;
    lastSeenAt: string;
  } | null;
}

export interface DmThread {
  id: number;
  title: string | null;
  isGroup: boolean;
  createdAt: string;
  members: Array<{
    threadId: number;
    id: number;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  }>;
  lastMessage: {
    threadId: number;
    content: string;
    createdAt: string;
  } | null;
}

export interface DmMessage {
  id: number;
  threadId: number;
  content: string;
  createdAt: string;
  senderId: number;
  senderDisplayName: string;
  senderUsername: string;
  senderAvatarUrl: string | null;
}

export interface MarketplaceItem {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  category: string;
  section: 'marketplace' | 'design_market' | string;
  currency: 'coins' | 'diamonds' | string;
  price: number;
  previewGradient: string;
  license: string;
  downloadsCount: number;
  createdAt: string;
  sellerDisplayName?: string | null;
  sellerUsername?: string | null;
}

export interface BookmarkItem {
  id: number;
  itemType: 'post' | 'community' | 'marketplace_item' | string;
  itemId: number;
  title: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string | null;
  linkPath: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface BootstrapData {
  modules: PlatformModule[];
  announcements: AnnouncementItem[];
  counts: {
    members: number;
    posts: number;
    communities: number;
    catalogItems: number;
  };
}

export interface PinnedItem {
  id: number;
  itemType: 'community' | 'server' | 'shortcut' | string;
  targetKey: string;
  label: string;
  route: string;
  createdAt: string;
}

export interface RecentVisit {
  id: number;
  visitType: 'page' | 'profile' | 'community' | 'server' | string;
  targetKey: string;
  title: string;
  route: string;
  visitedAt: string;
}

export interface CartItemRow {
  id: number;
  itemId: number;
  quantity: number;
  title: string;
  category: string;
  currency: string;
  price: number;
  previewGradient: string;
}

export interface OrderItemRow {
  id: number;
  currency: string;
  amount: number;
  status: string;
  createdAt: string;
  itemId: number;
  title: string;
  category: string;
  previewGradient: string;
}

export interface CommunityEventItem {
  id: number;
  communityId: number;
  title: string;
  description: string | null;
  location: string | null;
  startsAt: string;
}

export interface CommunityRoleItem {
  id: number;
  communityId: number;
  name: string;
  color: string;
  permissions: string[] | null;
  sortOrder: number;
}

export interface BlockedUserItem {
  id: number;
  blockedId: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface ProfileDesignConfig {
  category: string;
  bannerId: string;
  bannerPosY: number;
  accentHex: string;
  layout: 'standard' | 'compact' | 'showcase' | 'split';
  cardStyle: 'glass' | 'solid' | 'bordered' | 'glow';
  headerStyle: 'hero' | 'centered' | 'minimal';
  decoration: 'none' | 'orbit' | 'electric' | 'aurora' | 'neon' | 'starlight' | 'matrix' | 'crown';
  borderEffect: 'none' | 'soft' | 'neon' | 'prism';
  animatedBg: boolean;
  visibleSections: string[];
  featuredPostIds: number[];
}

export interface AchievementItem {
  id: number;
  code: string;
  name: string;
  description: string;
  category: string;
  iconKey: string;
  points: number;
  unlockedAt?: string;
}

export interface SessionItem {
  id: number;
  deviceLabel: string;
  ipHint: string | null;
  isActive: boolean;
  isSuspicious: boolean;
  isCurrent: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface LoginHistoryItem {
  id: number;
  deviceLabel: string;
  ipHint: string | null;
  method: string;
  isSuspicious: boolean;
  createdAt: string;
}

export interface FollowRequestItem {
  id: number;
  followerId: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
}

export interface SavedDesignItem {
  id: number;
  name: string;
  config: Partial<ProfileDesignConfig>;
  createdAt: string;
}

