import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  email: text('email').notNull(),
  avatarUrl: text('avatar_url'),
  bannerUrl: text('banner_url'),
  bio: text('bio').default(''),
  role: text('role').notNull().default('member'),
  isVerified: boolean('is_verified').notNull().default(false),
  isFounder: boolean('is_founder').notNull().default(false),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  themePreset: text('theme_preset').notNull().default('obsidian'),
  colorMode: text('color_mode').notNull().default('dark'),
  accentColor: text('accent_color').notNull().default('#8b5cf6'),
  language: text('language').notNull().default('en'),
  reducedMotion: boolean('reduced_motion').notNull().default(false),
  fontScale: text('font_scale').notNull().default('normal'),
  profileFrame: text('profile_frame').notNull().default('orbit'),
  countryBg: text('country_bg').notNull().default('none'),
  gamingStatus: text('gaming_status').default(''),
  favoriteGames: jsonb('favorite_games').$type<string[]>().default([]),
  socialLinks: jsonb('social_links').$type<Record<string, string>>().default({}),
  dashboardPrefs: jsonb('dashboard_prefs').$type<Record<string, boolean>>().default({}),
  privacyPrefs: jsonb('privacy_prefs').$type<Record<string, string | boolean>>().default({}),
  country: text('country').default(''),
  dateOfBirth: text('date_of_birth').default(''),
  termsAcceptedAt: timestamp('terms_accepted_at'),
  usernameChangedAt: timestamp('username_changed_at'),
  statusMode: text('status_mode').notNull().default('online'), // 'online' | 'idle' | 'dnd' | 'invisible' | 'offline'
  customStatus: text('custom_status').default(''),
  interests: jsonb('interests').$type<string[]>().default([]),
  isPrivate: boolean('is_private').notNull().default(false),
  deletedAt: timestamp('deleted_at'),
  profileDesign: jsonb('profile_design').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
});

export const wallets = pgTable('wallets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  aytCoins: integer('ayt_coins').notNull().default(500),
  diamonds: integer('diamonds').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const walletTransactions = pgTable('wallet_transactions', {
  id: serial('id').primaryKey(),
  walletId: integer('wallet_id')
    .references(() => wallets.id, { onDelete: 'cascade' })
    .notNull(),
  currency: text('currency').notNull(), // 'coins' | 'diamonds'
  amount: integer('amount').notNull(),
  txType: text('tx_type').notNull(), // 'welcome_bonus' | 'reward' | 'purchase' | 'adjustment'
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communities = pgTable('communities', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  category: text('category').notNull().default('general'),
  communityType: text('community_type').notNull().default('community'), // 'community' | 'server' | 'group'
  iconLabel: text('icon_label').notNull().default('AM'),
  accentColor: text('accent_color').notNull().default('#3b82f6'),
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'set null' }),
  isOfficial: boolean('is_official').notNull().default(false),
  isPublic: boolean('is_public').notNull().default(true),
  memberCount: integer('member_count').notNull().default(1),
  bannerUrl: text('banner_url'),
  rules: text('rules').default(''),
  welcomeMessage: text('welcome_message').default(''),
  language: text('language').notNull().default('en'),
  memberLimit: integer('member_limit').notNull().default(0),
  themeColor: text('theme_color').notNull().default('#8b5cf6'),
  isArchived: boolean('is_archived').notNull().default(false),
  autoModKeywords: jsonb('auto_mod_keywords').$type<string[]>().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityMembers = pgTable(
  'community_members',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('community_members_unique_idx').on(table.communityId, table.userId)],
);

export const channels = pgTable(
  'channels',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    channelType: text('channel_type').notNull().default('text'), // 'text' | 'announcement' | 'rules' | 'forum' | 'voice'
    topic: text('topic').default(''),
    isPrivate: boolean('is_private').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    categoryLabel: text('category_label').default('Text Channels'),
    isArchived: boolean('is_archived').notNull().default(false),
    permissionsJson: jsonb('permissions_json').$type<Record<string, string[]>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('channels_community_slug_idx').on(table.communityId, table.slug)],
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  content: text('content').notNull(),
  replyToId: integer('reply_to_id'),
  isEdited: boolean('is_edited').notNull().default(false),
  isPinned: boolean('is_pinned').notNull().default(false),
  threadParentId: integer('thread_parent_id'),
  attachments: jsonb('attachments').$type<Array<{ name: string; url: string; type: string }>>().default([]),
  reactionsJson: jsonb('reactions_json').$type<Record<string, number[]>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const directThreads = pgTable('direct_threads', {
  id: serial('id').primaryKey(),
  title: text('title'),
  isGroup: boolean('is_group').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const directThreadMembers = pgTable(
  'direct_thread_members',
  {
    id: serial('id').primaryKey(),
    threadId: integer('thread_id')
      .references(() => directThreads.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('dm_thread_member_unique_idx').on(table.threadId, table.userId)],
);

export const directMessages = pgTable('direct_messages', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id')
    .references(() => directThreads.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  communityId: integer('community_id').references(() => communities.id, { onDelete: 'set null' }),
  title: text('title'),
  content: text('content').notNull(),
  postType: text('post_type').notNull().default('text'), // 'text' | 'announcement' | 'gaming' | 'design' | 'question'
  category: text('category').notNull().default('general'),
  visibility: text('visibility').notNull().default('public'),
  isPermanent: boolean('is_permanent').notNull().default(true),
  isPinned: boolean('is_pinned').notNull().default(false),
  tags: jsonb('tags').$type<string[]>().default([]),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').notNull().default('none'), // 'none' | 'image' | 'video' | 'link' | 'poll'
  linkUrl: text('link_url'),
  shareSourceId: integer('share_source_id'),
  likesCount: integer('likes_count').notNull().default(0),
  commentsCount: integer('comments_count').notNull().default(0),
  sharesCount: integer('shares_count').notNull().default(0),
  reactionsSummary: jsonb('reactions_summary').$type<Record<string, number>>().default({}),
  contentWarning: text('content_warning').default(''),
  commentsDisabled: boolean('comments_disabled').notNull().default(false),
  isDeleted: boolean('is_deleted').notNull().default(false),
  editHistory: jsonb('edit_history').$type<Array<{ content: string; editedAt: string }>>().default([]),
  scheduledAt: timestamp('scheduled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const postLikes = pgTable(
  'post_likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_likes_unique_idx').on(table.postId, table.userId)],
);

export const postComments = pgTable('post_comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  content: text('content').notNull(),
  parentId: integer('parent_id'),
  isPinned: boolean('is_pinned').notNull().default(false),
  isEdited: boolean('is_edited').notNull().default(false),
  likesCount: integer('likes_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const friendships = pgTable(
  'friendships',
  {
    id: serial('id').primaryKey(),
    requesterId: integer('requester_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    addresseeId: integer('addressee_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'declined'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('friendships_pair_unique_idx').on(table.requesterId, table.addresseeId)],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').default(''),
  linkPath: text('link_path').default('/notifications'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marketplaceItems = pgTable('marketplace_items', {
  id: serial('id').primaryKey(),
  sellerId: integer('seller_id').references(() => users.id, { onDelete: 'set null' }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').default(''),
  category: text('category').notNull(),
  section: text('section').notNull().default('marketplace'), // 'marketplace' | 'design_market'
  currency: text('currency').notNull().default('coins'), // 'coins' | 'diamonds'
  price: integer('price').notNull().default(0),
  previewGradient: text('preview_gradient').notNull().default('from-violet-600 via-blue-600 to-cyan-500'),
  license: text('license').notNull().default('personal'),
  status: text('status').notNull().default('published'),
  downloadsCount: integer('downloads_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemType: text('item_type').notNull(), // 'post' | 'community' | 'marketplace_item'
    itemId: integer('item_id').notNull(),
    title: text('title').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('bookmarks_unique_idx').on(table.userId, table.itemType, table.itemId)],
);

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').default(''),
  details: jsonb('details').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformModules = pgTable('platform_modules', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  route: text('route').notNull(),
  phase: integer('phase').notNull().default(1),
  status: text('status').notNull().default('active'), // 'active' | 'foundation' | 'planned'
  description: text('description').default(''),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('platform'),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  isPinned: boolean('is_pinned').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// PART 02 Extensions
export const blockedUsers = pgTable(
  'blocked_users',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    blockedId: integer('blocked_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('blocked_users_pair_idx').on(table.blockerId, table.blockedId)],
);

export const postPolls = pgTable('post_polls', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  question: text('question').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pollVotes = pgTable(
  'poll_votes',
  {
    id: serial('id').primaryKey(),
    pollId: integer('poll_id')
      .references(() => postPolls.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    optionIndex: integer('option_index').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('poll_votes_unique_idx').on(table.pollId, table.userId)],
);

export const pinnedItems = pgTable(
  'pinned_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemType: text('item_type').notNull(), // 'community' | 'server' | 'shortcut'
    targetKey: text('target_key').notNull(),
    label: text('label').notNull(),
    route: text('route').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('pinned_items_unique_idx').on(table.userId, table.itemType, table.targetKey)],
);

export const recentVisits = pgTable('recent_visits', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  visitType: text('visit_type').notNull(), // 'page' | 'profile' | 'community' | 'server'
  targetKey: text('target_key').notNull(),
  title: text('title').notNull(),
  route: text('route').notNull(),
  visitedAt: timestamp('visited_at').defaultNow().notNull(),
});

export const recentSearches = pgTable('recent_searches', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  query: text('query').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityEvents = pgTable('community_events', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .references(() => communities.id, { onDelete: 'cascade' })
    .notNull(),
  creatorId: integer('creator_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description').default(''),
  location: text('location').default('Online'),
  startsAt: timestamp('starts_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityRoles = pgTable(
  'community_roles',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    color: text('color').notNull().default('#8b5cf6'),
    permissions: jsonb('permissions').$type<string[]>().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('community_roles_unique_idx').on(table.communityId, table.name)],
);

export const cartItems = pgTable(
  'cart_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemId: integer('item_id')
      .references(() => marketplaceItems.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('cart_items_unique_idx').on(table.userId, table.itemId)],
);

export const marketplaceOrders = pgTable('marketplace_orders', {
  id: serial('id').primaryKey(),
  buyerId: integer('buyer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  itemId: integer('item_id')
    .references(() => marketplaceItems.id, { onDelete: 'cascade' })
    .notNull(),
  currency: text('currency').notNull(), // 'coins' | 'diamonds'
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('completed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// PART 03 Extensions
export const userFollowers = pgTable(
  'user_followers',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('accepted'), // 'accepted' | 'pending'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_followers_pair_idx').on(table.followerId, table.followingId)],
);

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionToken: text('session_token').notNull().unique(),
  deviceLabel: text('device_label').notNull().default('Web Browser'),
  userAgent: text('user_agent').default(''),
  ipHint: text('ip_hint').default(''),
  isActive: boolean('is_active').notNull().default(true),
  isSuspicious: boolean('is_suspicious').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
});

export const loginHistory = pgTable('login_history', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  deviceLabel: text('device_label').notNull().default('Web Browser'),
  userAgent: text('user_agent').default(''),
  ipHint: text('ip_hint').default(''),
  method: text('method').notNull().default('oauth'),
  isSuspicious: boolean('is_suspicious').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const profileAchievements = pgTable('profile_achievements', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // 'community' | 'gaming' | 'creativity' | 'social' | 'marketplace' | 'creator' | 'participation' | 'events'
  iconKey: text('icon_key').notNull().default('award'),
  points: integer('points').notNull().default(10),
  criteriaType: text('criteria_type').notNull(), // 'account_created' | 'posts_count' | 'friends_count' | 'communities_count' | 'orders_count' | 'profile_customized' | 'gaming_status' | 'followers_count'
  criteriaThreshold: integer('criteria_threshold').notNull().default(1),
});

export const userAchievements = pgTable(
  'user_achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    achievementId: integer('achievement_id')
      .references(() => profileAchievements.id, { onDelete: 'cascade' })
      .notNull(),
    unlockedAt: timestamp('unlocked_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_achievements_unique_idx').on(table.userId, table.achievementId)],
);

export const userMedia = pgTable('user_media', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mediaType: text('media_type').notNull(), // 'avatar' | 'banner' | 'photo'
  dataUrl: text('data_url').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  caption: text('caption').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedProfileDesigns = pgTable('saved_profile_designs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  config: jsonb('config').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// PART 04: Social Network, Reactions, Nested Comments, Stories, Hashtags, Collections & Drafts
export const postReactions = pgTable(
  'post_reactions',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reaction: text('reaction').notNull().default('like'), // 'like' | 'love' | 'laugh' | 'wow' | 'sad' | 'support'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_reactions_unique_idx').on(table.postId, table.userId)],
);

export const postMedia = pgTable('post_media', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  mediaType: text('media_type').notNull(), // 'image' | 'video' | 'gif' | 'file'
  url: text('url').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  caption: text('caption').default(''),
  mimeType: text('mime_type').default(''),
  sizeBytes: integer('size_bytes').default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  allowDownload: boolean('allow_download').notNull().default(true),
  processingStatus: text('processing_status').notNull().default('ready'), // 'ready' | 'processing' | 'failed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const commentReactions = pgTable(
  'comment_reactions',
  {
    id: serial('id').primaryKey(),
    commentId: integer('comment_id')
      .references(() => postComments.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reaction: text('reaction').notNull().default('like'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('comment_reactions_unique_idx').on(table.commentId, table.userId)],
);

export const postShares = pgTable('post_shares', {
  id: serial('id').primaryKey(),
  postId: integer('post_id')
    .references(() => posts.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  shareType: text('share_type').notNull().default('repost'), // 'repost' | 'quote' | 'copy' | 'dm' | 'community'
  commentary: text('commentary').default(''),
  targetCommunityId: integer('target_community_id').references(() => communities.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stories = pgTable('stories', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  storyType: text('story_type').notNull().default('text'), // 'text' | 'image' | 'video' | 'music'
  mediaUrl: text('media_url'),
  caption: text('caption').default(''),
  bgGradient: text('bg_gradient').default('from-violet-700 via-indigo-700 to-blue-700'),
  musicLink: text('music_link'),
  stickers: jsonb('stickers').$type<string[]>().default([]),
  visibility: text('visibility').notNull().default('public'), // 'public' | 'followers' | 'friends'
  durationHours: integer('duration_hours').notNull().default(24), // 24 | 48 | 72 | 168
  isArchived: boolean('is_archived').notNull().default(false),
  viewsCount: integer('views_count').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const storyViews = pgTable(
  'story_views',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id')
      .references(() => stories.id, { onDelete: 'cascade' })
      .notNull(),
    viewerId: integer('viewer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('story_views_unique_idx').on(table.storyId, table.viewerId)],
);

export const hashtags = pgTable('hashtags', {
  id: serial('id').primaryKey(),
  tag: text('tag').notNull().unique(),
  postsCount: integer('posts_count').notNull().default(0),
  followersCount: integer('followers_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const postHashtags = pgTable(
  'post_hashtags',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    hashtagId: integer('hashtag_id')
      .references(() => hashtags.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('post_hashtags_unique_idx').on(table.postId, table.hashtagId)],
);

export const userMentions = pgTable('user_mentions', {
  id: serial('id').primaryKey(),
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }),
  commentId: integer('comment_id').references(() => postComments.id, { onDelete: 'cascade' }),
  mentionedUserId: integer('mentioned_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedCollections = pgTable('saved_collections', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').default(''),
  isPrivate: boolean('is_private').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const savedCollectionItems = pgTable(
  'saved_collection_items',
  {
    id: serial('id').primaryKey(),
    collectionId: integer('collection_id')
      .references(() => savedCollections.id, { onDelete: 'cascade' })
      .notNull(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_collection_items_unique_idx').on(table.collectionId, table.postId)],
);

export const creatorDrafts = pgTable('creator_drafts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').default(''),
  content: text('content').default(''),
  postType: text('post_type').notNull().default('text'),
  category: text('category').notNull().default('general'),
  visibility: text('visibility').notNull().default('public'),
  tags: jsonb('tags').$type<string[]>().default([]),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').default('none'),
  contentWarning: text('content_warning').default(''),
  scheduledAt: timestamp('scheduled_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videoEntries = pgTable('video_entries', {
  id: serial('id').primaryKey(),
  creatorId: integer('creator_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').default(''),
  category: text('category').notNull().default('gaming'),
  videoUrl: text('video_url').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  captionText: text('caption_text').default(''),
  tags: jsonb('tags').$type<string[]>().default([]),
  processingStatus: text('processing_status').notNull().default('ready'),
  likesCount: integer('likes_count').notNull().default(0),
  viewsCount: integer('views_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videoLikes = pgTable(
  'video_likes',
  {
    id: serial('id').primaryKey(),
    videoId: integer('video_id')
      .references(() => videoEntries.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('video_likes_unique_idx').on(table.videoId, table.userId)],
);

// PART 05: Discord-Style Servers, Invites, Threads, Moderation & Voice Presence
export const serverInvitations = pgTable('server_invitations', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .references(() => communities.id, { onDelete: 'cascade' })
    .notNull(),
  creatorId: integer('creator_id')
    .references(() => users.id, { onDelete: 'set null' }),
  code: text('code').notNull().unique(),
  maxUses: integer('max_uses').notNull().default(0), // 0 = unlimited
  usesCount: integer('uses_count').notNull().default(0),
  singleUse: boolean('single_use').notNull().default(false),
  isRevoked: boolean('is_revoked').notNull().default(false),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serverThreads = pgTable('server_threads', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id')
    .references(() => channels.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').default('discussion'),
  isPinned: boolean('is_pinned').notNull().default(false),
  repliesCount: integer('replies_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serverThreadReplies = pgTable('server_thread_replies', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id')
    .references(() => serverThreads.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serverBans = pgTable(
  'server_bans',
  {
    id: serial('id').primaryKey(),
    communityId: integer('community_id')
      .references(() => communities.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bannedById: integer('banned_by_id').references(() => users.id, { onDelete: 'set null' }),
    reason: text('reason').default('Violation of server rules'),
    expiresAt: timestamp('expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('server_bans_unique_idx').on(table.communityId, table.userId)],
);

export const serverWarnings = pgTable('server_warnings', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .references(() => communities.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  moderatorId: integer('moderator_id').references(() => users.id, { onDelete: 'set null' }),
  actionType: text('action_type').notNull().default('warning'), // 'warning' | 'timeout' | 'kick'
  reason: text('reason').notNull(),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serverEmojis = pgTable('server_emojis', {
  id: serial('id').primaryKey(),
  communityId: integer('community_id')
    .references(() => communities.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  symbol: text('symbol').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const voiceSessions = pgTable(
  'voice_sessions',
  {
    id: serial('id').primaryKey(),
    channelId: integer('channel_id')
      .references(() => channels.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    isMuted: boolean('is_muted').notNull().default(false),
    isDeafened: boolean('is_deafened').notNull().default(false),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('voice_sessions_unique_idx').on(table.channelId, table.userId)],
);

// PART 07: Gaming Hub, Game Library, Integrations, Teams, Server Directory, Tournaments, Events & News
export const games = pgTable('games', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  genre: text('genre').notNull(), // 'Sandbox' | 'Survival' | 'RPG' | 'FPS' | 'Battle Royale' | etc.
  platforms: jsonb('platforms').$type<string[]>().default(['PC']),
  description: text('description').default(''),
  officialUrl: text('official_url').default(''),
  coverGradient: text('cover_gradient').notNull().default('from-violet-600 via-blue-600 to-cyan-500'),
  isFeatured: boolean('is_featured').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userGames = pgTable(
  'user_games',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    gameId: integer('game_id')
      .references(() => games.id, { onDelete: 'cascade' })
      .notNull(),
    platform: text('platform').default('PC'),
    gamertag: text('gamertag').default(''),
    isFavorite: boolean('is_favorite').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_games_unique_idx').on(table.userId, table.gameId)],
);

export const gamingIntegrations = pgTable(
  'gaming_integrations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull(), // 'minecraft_java' | 'minecraft_bedrock' | 'roblox' | 'steam' | 'discord' | 'epic' | 'xbox' | 'playstation' | 'twitch'
    handle: text('handle').notNull(),
    isVerified: boolean('is_verified').notNull().default(false),
    syncEnabled: boolean('sync_enabled').notNull().default(false),
    statusNote: text('status_note').default('Manual handle linked — API verification requires provider OAuth key.'),
    connectedAt: timestamp('connected_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('gaming_integrations_unique_idx').on(table.userId, table.provider)],
);

export const gameServers = pgTable('game_servers', {
  id: serial('id').primaryKey(),
  gameSlug: text('game_slug').notNull(), // 'minecraft' | 'roblox' | etc.
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  address: text('address').notNull(),
  version: text('version').default('Latest'),
  category: text('category').notNull().default('Survival'), // 'Survival' | 'PvP' | 'Roleplay' | 'Creative' | 'Minigames' | 'Competitive'
  edition: text('edition').default('Java'), // 'Java' | 'Bedrock' | 'Crossplay' | 'Roblox'
  description: text('description').default(''),
  website: text('website').default(''),
  votesCount: integer('votes_count').notNull().default(0),
  isVerified: boolean('is_verified').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gameServerVotes = pgTable(
  'game_server_votes',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => gameServers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('game_server_votes_unique_idx').on(table.serverId, table.userId)],
);

export const gameServerReviews = pgTable('game_server_reviews', {
  id: serial('id').primaryKey(),
  serverId: integer('server_id')
    .references(() => gameServers.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  rating: integer('rating').notNull().default(5),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gamingTeams = pgTable('gaming_teams', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  gameSlug: text('game_slug').default('general'),
  description: text('description').default(''),
  accentColor: text('accent_color').default('#8b5cf6'),
  leaderId: integer('leader_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  isRecruiting: boolean('is_recruiting').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gamingTeamMembers = pgTable(
  'gaming_team_members',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .references(() => gamingTeams.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('gaming_team_members_unique_idx').on(table.teamId, table.userId)],
);

export const tournaments = pgTable('tournaments', {
  id: serial('id').primaryKey(),
  organizerId: integer('organizer_id')
    .references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  gameSlug: text('game_slug').notNull(),
  description: text('description').default(''),
  rules: text('rules').default('Fair play and sportsmanship required.'),
  format: text('format').notNull().default('single_elimination'), // 'single_elimination' | 'double_elimination' | 'round_robin'
  maxParticipants: integer('max_participants').notNull().default(16),
  status: text('status').notNull().default('registration'), // 'registration' | 'in_progress' | 'completed'
  startsAt: timestamp('starts_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tournamentParticipants = pgTable(
  'tournament_participants',
  {
    id: serial('id').primaryKey(),
    tournamentId: integer('tournament_id')
      .references(() => tournaments.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id').references(() => gamingTeams.id, { onDelete: 'set null' }),
    wins: integer('wins').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('tournament_participants_unique_idx').on(table.tournamentId, table.userId)],
);

export const tournamentMatches = pgTable('tournament_matches', {
  id: serial('id').primaryKey(),
  tournamentId: integer('tournament_id')
    .references(() => tournaments.id, { onDelete: 'cascade' })
    .notNull(),
  round: integer('round').notNull().default(1),
  playerOneId: integer('player_one_id').references(() => users.id, { onDelete: 'set null' }),
  playerTwoId: integer('player_two_id').references(() => users.id, { onDelete: 'set null' }),
  winnerId: integer('winner_id').references(() => users.id, { onDelete: 'set null' }),
  scoreText: text('score_text').default(''),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'pending_review' | 'completed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gamingEvents = pgTable('gaming_events', {
  id: serial('id').primaryKey(),
  creatorId: integer('creator_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  gameSlug: text('game_slug').default('general'),
  eventType: text('event_type').notNull().default('community_match'),
  description: text('description').default(''),
  startsAt: timestamp('starts_at').notNull(),
  attendeesCount: integer('attendees_count').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const gamingNews = pgTable('gaming_news', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  sourceType: text('source_type').notNull().default('community'), // 'official' | 'community'
  sourceUrl: text('source_url').default(''),
  gameSlug: text('game_slug').default('general'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// PART 08: AYT Design Market, Creator Stores, Dual Currency Ledgers, Rewards, Discounts & Moderation
export const marketplaceCategories = pgTable('marketplace_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  iconKey: text('icon_key').default('tag'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const creatorStores = pgTable('creator_stores', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  logoUrl: text('logo_url'),
  bannerUrl: text('banner_url'),
  bannerGradient: text('banner_gradient').default('from-violet-700 via-indigo-700 to-blue-700'),
  categories: jsonb('categories').$type<string[]>().default([]),
  announcement: text('announcement').default(''),
  isVerified: boolean('is_verified').notNull().default(false),
  status: text('status').notNull().default('active'),
  followersCount: integer('followers_count').notNull().default(0),
  payoutMethod: text('payout_method').default('not_configured'),
  payoutNote: text('payout_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const storeFollowers = pgTable(
  'store_followers',
  {
    id: serial('id').primaryKey(),
    storeId: integer('store_id')
      .references(() => creatorStores.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('store_followers_unique_idx').on(table.storeId, table.userId)],
);

export const marketplaceProducts = pgTable('marketplace_products', {
  id: serial('id').primaryKey(),
  legacyItemId: integer('legacy_item_id').references(() => marketplaceItems.id, { onDelete: 'set null' }),
  sellerId: integer('seller_id').references(() => users.id, { onDelete: 'set null' }),
  storeId: integer('store_id').references(() => creatorStores.id, { onDelete: 'set null' }),
  categoryId: integer('category_id').references(() => marketplaceCategories.id, { onDelete: 'set null' }),
  categorySlug: text('category_slug').notNull().default('other-digital-products'),
  section: text('section').notNull().default('design_market'),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  features: jsonb('features').$type<string[]>().default([]),
  compatibility: text('compatibility').default('AYT MNICH Web & Standard Formats'),
  currency: text('currency').notNull().default('coins'),
  price: integer('price').notNull().default(0),
  discountPrice: integer('discount_price'),
  fileFormat: text('file_format').default('PNG / ZIP'),
  license: text('license').notNull().default('personal'),
  previewGradient: text('preview_gradient').notNull().default('from-violet-600 via-indigo-600 to-blue-500'),
  previewImageUrl: text('preview_image_url'),
  previewVideoUrl: text('preview_video_url'),
  isFeatured: boolean('is_featured').notNull().default(false),
  isTrending: boolean('is_trending').notNull().default(false),
  status: text('status').notNull().default('published'),
  ratingAvg: integer('rating_avg_x100').notNull().default(0),
  reviewsCount: integer('reviews_count').notNull().default(0),
  salesCount: integer('sales_count').notNull().default(0),
  favoritesCount: integer('favorites_count').notNull().default(0),
  viewsCount: integer('views_count').notNull().default(0),
  currentVersion: text('current_version').notNull().default('1.0.0'),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productMedia = pgTable('product_media', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
    .notNull(),
  mediaType: text('media_type').notNull().default('image'),
  url: text('url').notNull(),
  caption: text('caption').default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productFiles = pgTable('product_files', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
    .notNull(),
  originalName: text('original_name').notNull(),
  storageKey: text('storage_key').notNull().unique(),
  mimeType: text('mime_type').notNull(),
  extension: text('extension').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256Hash: text('sha256_hash').notNull(),
  version: text('version').notNull().default('1.0.0'),
  scanStatus: text('scan_status').notNull().default('validated_type_size'),
  downloadCount: integer('download_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productVersions = pgTable('product_versions', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
    .notNull(),
  version: text('version').notNull(),
  changelog: text('changelog').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shoppingCarts = pgTable('shopping_carts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  discountCode: text('discount_code'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id'),
  buyerId: integer('buyer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
    .notNull(),
  sellerId: integer('seller_id').references(() => users.id, { onDelete: 'set null' }),
  currency: text('currency').notNull(),
  unitPrice: integer('unit_price').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  finalAmount: integer('final_amount').notNull(),
  commissionAmount: integer('commission_amount').notNull().default(0),
  sellerNetAmount: integer('seller_net_amount').notNull().default(0),
  discountCode: text('discount_code'),
  status: text('status').notNull().default('completed'),
  receiptCode: text('receipt_code').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const productReviews = pgTable(
  'product_reviews',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    rating: integer('rating').notNull(),
    title: text('title').default(''),
    body: text('body').notNull(),
    isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(false),
    creatorResponse: text('creator_response'),
    creatorRespondedAt: timestamp('creator_responded_at'),
    isReported: boolean('is_reported').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('product_reviews_unique_idx').on(table.productId, table.authorId)],
);

export const productFavorites = pgTable(
  'product_favorites',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => marketplaceProducts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('product_favorites_unique_idx').on(table.productId, table.userId)],
);

export const coinLedger = pgTable('coin_ledger', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  txRef: text('tx_ref').notNull().unique(),
  amount: integer('amount').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  entryType: text('entry_type').notNull(),
  status: text('status').notNull().default('completed'),
  description: text('description').notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const diamondLedger = pgTable('diamond_ledger', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  txRef: text('tx_ref').notNull().unique(),
  amount: integer('amount').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  entryType: text('entry_type').notNull(),
  status: text('status').notNull().default('completed'),
  description: text('description').notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rewardRules = pgTable('reward_rules', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  currency: text('currency').notNull().default('coins'),
  amount: integer('amount').notNull(),
  dailyLimit: integer('daily_limit').notNull().default(1),
  weeklyLimit: integer('weekly_limit').notNull().default(1),
  cooldownMinutes: integer('cooldown_minutes').notNull().default(1440),
  eligibilityType: text('eligibility_type').notNull().default('manual_or_activity'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rewardClaims = pgTable('reward_claims', {
  id: serial('id').primaryKey(),
  ruleId: integer('rule_id')
    .references(() => rewardRules.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  currency: text('currency').notNull(),
  amount: integer('amount').notNull(),
  status: text('status').notNull().default('granted'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const creatorEarnings = pgTable('creator_earnings', {
  id: serial('id').primaryKey(),
  sellerId: integer('seller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  orderItemId: integer('order_item_id').references(() => orderItems.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => marketplaceProducts.id, { onDelete: 'set null' }),
  currency: text('currency').notNull(),
  grossAmount: integer('gross_amount').notNull(),
  commissionRatePct: integer('commission_rate_pct').notNull().default(10),
  commissionAmount: integer('commission_amount').notNull(),
  netAmount: integer('net_amount').notNull(),
  status: text('status').notNull().default('approved'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payoutRequests = pgTable('payout_requests', {
  id: serial('id').primaryKey(),
  sellerId: integer('seller_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  currency: text('currency').notNull().default('coins'),
  amount: integer('amount').notNull(),
  destinationLabel: text('destination_label').notNull(),
  status: text('status').notNull().default('pending_review'),
  reviewNote: text('review_note').default(''),
  reviewedById: integer('reviewed_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const discountCodes = pgTable('discount_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  discountType: text('discount_type').notNull().default('percent'),
  discountValue: integer('discount_value').notNull(),
  currencyScope: text('currency_scope').notNull().default('all'),
  creatorId: integer('creator_id').references(() => users.id, { onDelete: 'set null' }),
  minSubtotal: integer('min_subtotal').notNull().default(0),
  maxUses: integer('max_uses').notNull().default(100),
  usesCount: integer('uses_count').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const marketplaceReports = pgTable('marketplace_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id').references(() => users.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => marketplaceProducts.id, { onDelete: 'set null' }),
  reviewId: integer('review_id').references(() => productReviews.id, { onDelete: 'set null' }),
  reportType: text('report_type').notNull().default('inappropriate'),
  reason: text('reason').notNull(),
  evidenceUrl: text('evidence_url'),
  status: text('status').notNull().default('open'),
  resolutionNote: text('resolution_note').default(''),
  resolvedById: integer('resolved_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sellerVerifications = pgTable('seller_verifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  portfolioUrl: text('portfolio_url').default(''),
  statement: text('statement').notNull(),
  status: text('status').notNull().default('pending'),
  reviewNote: text('review_note').default(''),
  reviewedById: integer('reviewed_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// PART 09: Owner Dashboard, Admin RBAC, Moderation, Analytics, Health, Ads, Translations, Automation & Support
export const adminRoles = pgTable('admin_roles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  hierarchyLevel: integer('hierarchy_level').notNull().default(10),
  isSystem: boolean('is_system').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminPermissions = pgTable('admin_permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  module: text('module').notNull(),
  description: text('description').default(''),
});

export const adminRolePermissions = pgTable(
  'admin_role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => adminRoles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => adminPermissions.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [uniqueIndex('admin_role_permissions_unique_idx').on(table.roleId, table.permissionId)],
);

export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  roleId: integer('role_id')
    .references(() => adminRoles.id, { onDelete: 'restrict' })
    .notNull(),
  require2fa: boolean('require_2fa').notNull().default(false),
  assignedById: integer('assigned_by_id').references(() => users.id, { onDelete: 'set null' }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').default(''),
  actorRole: text('actor_role').default(''),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').default(''),
  reason: text('reason').default(''),
  previousState: jsonb('previous_state').$type<Record<string, unknown>>().default({}),
  newState: jsonb('new_state').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const moderationReports = pgTable('moderation_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  category: text('category').notNull().default('abuse'),
  reason: text('reason').notNull(),
  evidenceNote: text('evidence_note').default(''),
  priority: text('priority').notNull().default('normal'),
  status: text('status').notNull().default('open'),
  assignedToId: integer('assigned_to_id').references(() => users.id, { onDelete: 'set null' }),
  resolutionNote: text('resolution_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const moderationActions = pgTable('moderation_actions', {
  id: serial('id').primaryKey(),
  reportId: integer('report_id').references(() => moderationReports.id, { onDelete: 'set null' }),
  moderatorId: integer('moderator_id').references(() => users.id, { onDelete: 'set null' }),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id').notNull(),
  actionType: text('action_type').notNull(),
  reason: text('reason').notNull(),
  notes: text('notes').default(''),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userAppeals = pgTable('user_appeals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actionId: integer('action_id').references(() => moderationActions.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  statement: text('statement').notNull(),
  status: text('status').notNull().default('open'),
  reviewerId: integer('reviewer_id').references(() => users.id, { onDelete: 'set null' }),
  reviewNote: text('review_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull(),
  category: text('category').notNull().default('general'),
  updatedById: integer('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemNotifications = pgTable('system_notifications', {
  id: serial('id').primaryKey(),
  creatorId: integer('creator_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  notifType: text('notif_type').notNull().default('platform'),
  audience: text('audience').notNull().default('all'),
  scheduledAt: timestamp('scheduled_at'),
  isSent: boolean('is_sent').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const analyticsEvents = pgTable('analytics_events', {
  id: serial('id').primaryKey(),
  eventName: text('event_name').notNull(),
  category: text('category').notNull().default('general'),
  metaJson: jsonb('meta_json').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const systemHealthChecks = pgTable('system_health_checks', {
  id: serial('id').primaryKey(),
  serviceName: text('service_name').notNull(),
  status: text('status').notNull(),
  latencyMs: integer('latency_ms').default(0),
  details: jsonb('details').$type<Record<string, unknown>>().default({}),
  checkedAt: timestamp('checked_at').defaultNow().notNull(),
});

export const advertisingCampaigns = pgTable('advertising_campaigns', {
  id: serial('id').primaryKey(),
  advertiserName: text('advertiser_name').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetUrl: text('target_url').notNull(),
  placement: text('placement').notNull().default('feed_sponsored'),
  status: text('status').notNull().default('pending'),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  startsAt: timestamp('starts_at'),
  endsAt: timestamp('ends_at'),
  createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const translationKeys = pgTable(
  'translation_keys',
  {
    id: serial('id').primaryKey(),
    language: text('language').notNull(),
    keyPath: text('key_path').notNull(),
    valueText: text('value_text').notNull(),
    updatedById: integer('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('translation_keys_unique_idx').on(table.language, table.keyPath)],
);

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('general'),
  priority: text('priority').notNull().default('normal'),
  subject: text('subject').notNull(),
  status: text('status').notNull().default('open'),
  assignedAgentId: integer('assigned_agent_id').references(() => users.id, { onDelete: 'set null' }),
  attachmentUrl: text('attachment_url'),
  rating: integer('rating'),
  feedback: text('feedback'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supportMessages = pgTable('support_messages', {
  id: serial('id').primaryKey(),
  ticketId: integer('ticket_id')
    .references(() => supportTickets.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id').references(() => users.id, { onDelete: 'set null' }),
  isStaff: boolean('is_staff').notNull().default(false),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const automationRules = pgTable('automation_rules', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  triggerEvent: text('trigger_event').notNull(),
  actionType: text('action_type').notNull(),
  configJson: jsonb('config_json').$type<Record<string, unknown>>().default({}),
  isEnabled: boolean('is_enabled').notNull().default(true),
  lastRunAt: timestamp('last_run_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const automationLogs = pgTable('automation_logs', {
  id: serial('id').primaryKey(),
  ruleId: integer('rule_id')
    .references(() => automationRules.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('ok'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// PART 10: Advanced Security, TOTP 2FA, Recovery Codes, Login Attempts, Trusted Devices & Incidents
export const securityEvents = pgTable('security_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  severity: text('severity').notNull().default('info'),
  summary: text('summary').notNull(),
  ipHint: text('ip_hint').default(''),
  status: text('status').notNull().default('open'),
  resolutionNote: text('resolution_note').default(''),
  resolvedById: integer('resolved_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loginAttempts = pgTable('login_attempts', {
  id: serial('id').primaryKey(),
  emailHash: text('email_hash').notNull(),
  ipHint: text('ip_hint').default(''),
  succeeded: boolean('succeeded').notNull().default(false),
  reason: text('reason').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const trustedDevices = pgTable('trusted_devices', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  deviceLabel: text('device_label').notNull(),
  fingerprintHash: text('fingerprint_hash').notNull(),
  ipHint: text('ip_hint').default(''),
  lastUsedAt: timestamp('last_used_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const twoFactorSettings = pgTable('two_factor_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  isEnabled: boolean('is_enabled').notNull().default(false),
  method: text('method').notNull().default('totp'),
  secretEnc: text('secret_enc'),
  pendingSecretEnc: text('pending_secret_enc'),
  enabledAt: timestamp('enabled_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const recoveryCodes = pgTable('recovery_codes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  codeHash: text('code_hash').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailVerificationTokens = pgTable('email_verification_tokens', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securityNotifications = pgTable('security_notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('account'),
  title: text('title').notNull(),
  body: text('body').default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const abuseReports = pgTable('abuse_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id').references(() => users.id, { onDelete: 'set null' }),
  reportType: text('report_type').notNull().default('compromised_account'),
  targetInfo: text('target_info').notNull(),
  description: text('description').notNull(),
  severity: text('severity').notNull().default('medium'),
  status: text('status').notNull().default('open'),
  resolutionNote: text('resolution_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accountRecoveryRequests = pgTable('account_recovery_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  contactEmail: text('contact_email').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ==================================================
// PART 11: SUBSCRIPTIONS, PREMIUM MEMBERSHIPS & BILLING
// ==================================================

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // 'FREE' | 'AYT_PLUS' | 'AYT_PRO' | 'AYT_ELITE'
  name: text('name').notNull(),
  tagline: text('tagline').default(''),
  description: text('description').default(''),
  monthlyPriceCents: integer('monthly_price_cents').notNull().default(0),
  annualPriceCents: integer('annual_price_cents').notNull().default(0),
  introPriceCents: integer('intro_price_cents'),
  introDurationDays: integer('intro_duration_days'),
  currency: text('currency').notNull().default('USD'),
  regionalPricesJson: jsonb('regional_prices_json')
    .$type<Record<string, { monthlyCents: number; annualCents: number; currency: string }>>()
    .default({}),
  trialEnabled: boolean('trial_enabled').notNull().default(false),
  trialDays: integer('trial_days').notNull().default(0),
  providerMonthlyPriceId: text('provider_monthly_price_id'),
  providerAnnualPriceId: text('provider_annual_price_id'),
  badgeLabel: text('badge_label'),
  accentGradient: text('accent_gradient').default('from-violet-600 to-blue-600'),
  isPublic: boolean('is_public').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subscriptionBenefits = pgTable('subscription_benefits', {
  id: serial('id').primaryKey(),
  benefitKey: text('benefit_key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').default(''),
  category: text('category').notNull().default('general'),
  valueType: text('value_type').notNull().default('boolean'), // 'boolean' | 'limit' | 'tier'
  // Maps plan code ('FREE' | 'AYT_PLUS' | 'AYT_PRO' | 'AYT_ELITE') -> boolean | number | string
  applicablePlans: jsonb('applicable_plans')
    .$type<Record<string, boolean | number | string>>()
    .notNull()
    .default({}),
  expirationRule: text('expiration_rule').default('end_of_period'),
  isEnabled: boolean('is_enabled').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSubscriptions = pgTable(
  'user_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    planId: integer('plan_id')
      .references(() => subscriptionPlans.id)
      .notNull(),
    planCode: text('plan_code').notNull().default('FREE'),
    status: text('status').notNull().default('FREE'), // FREE | TRIALING | ACTIVE | PAST_DUE | CANCELLED | EXPIRED | SUSPENDED | PAYMENT_FAILED
    billingCycle: text('billing_cycle').notNull().default('none'), // none | monthly | annual
    currency: text('currency').notNull().default('USD'),
    unitAmountCents: integer('unit_amount_cents').notNull().default(0),
    provider: text('provider').notNull().default('none'), // none | stripe
    providerSubscriptionId: text('provider_subscription_id').unique(),
    providerCustomerId: text('provider_customer_id'),
    pendingPlanCode: text('pending_plan_code'),
    currentPeriodStart: timestamp('current_period_start'),
    currentPeriodEnd: timestamp('current_period_end'),
    trialStart: timestamp('trial_start'),
    trialEnd: timestamp('trial_end'),
    hadTrial: boolean('had_trial').notNull().default(false),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    cancelledAt: timestamp('cancelled_at'),
    lastPaymentFailedAt: timestamp('last_payment_failed_at'),
    notifyRenewals: boolean('notify_renewals').notNull().default(true),
    notifyPromos: boolean('notify_promos').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('user_subscriptions_status_idx').on(t.status)],
);

export const subscriptionEvents = pgTable(
  'subscription_events',
  {
    id: serial('id').primaryKey(),
    subscriptionId: integer('subscription_id')
      .references(() => userSubscriptions.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    eventType: text('event_type').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    fromPlanCode: text('from_plan_code'),
    toPlanCode: text('to_plan_code'),
    actorType: text('actor_type').notNull().default('system'), // user | admin | webhook | system
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    note: text('note').default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [index('subscription_events_user_idx').on(t.userId, t.createdAt)],
);

export const billingCustomers = pgTable('billing_customers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  provider: text('provider').notNull().default('stripe'),
  providerCustomerId: text('provider_customer_id').notNull().unique(),
  email: text('email'),
  countryCode: text('country_code').default('US'),
  preferredCurrency: text('preferred_currency').default('USD'),
  taxId: text('tax_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Non-sensitive references ONLY — never store full card numbers or CVVs
export const paymentMethodsReferences = pgTable('payment_methods_references', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  billingCustomerId: integer('billing_customer_id').references(() => billingCustomers.id, {
    onDelete: 'cascade',
  }),
  provider: text('provider').notNull().default('stripe'),
  providerMethodId: text('provider_method_id').notNull().unique(),
  methodType: text('method_type').notNull().default('card'),
  brand: text('brand'),
  last4: text('last4'),
  expMonth: integer('exp_month'),
  expYear: integer('exp_year'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const discountCoupons = pgTable('discount_coupons', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').default(''),
  discountType: text('discount_type').notNull().default('percent'), // 'percent' | 'fixed'
  discountValue: integer('discount_value').notNull(), // percent (1..90) or cents if fixed
  currency: text('currency').notNull().default('USD'),
  eligiblePlans: jsonb('eligible_plans').$type<string[]>().default(['AYT_PLUS', 'AYT_PRO', 'AYT_ELITE']),
  maxRedemptions: integer('max_redemptions').notNull().default(500),
  perUserLimit: integer('per_user_limit').notNull().default(1),
  redemptionsCount: integer('redemptions_count').notNull().default(0),
  campaignTag: text('campaign_tag').default(''),
  startsAt: timestamp('starts_at'),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdById: integer('created_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: serial('id').primaryKey(),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    provider: text('provider').notNull().default('stripe'),
    providerTransactionId: text('provider_transaction_id').unique(),
    subscriptionId: integer('subscription_id').references(() => userSubscriptions.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    planId: integer('plan_id').references(() => subscriptionPlans.id, { onDelete: 'set null' }),
    couponId: integer('coupon_id').references(() => discountCoupons.id, { onDelete: 'set null' }),
    paymentType: text('payment_type').notNull().default('subscription'), // subscription | renewal | upgrade | refund
    amountCents: integer('amount_cents').notNull(),
    discountCents: integer('discount_cents').notNull().default(0),
    taxCents: integer('tax_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull(),
    currency: text('currency').notNull().default('USD'),
    status: text('status').notNull().default('pending'), // pending | succeeded | failed | refunded | partially_refunded
    failureCode: text('failure_code'),
    failureMessage: text('failure_message'),
    receiptUrl: text('receipt_url'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('payment_transactions_user_idx').on(t.userId, t.createdAt)],
);

export const invoices = pgTable(
  'invoices',
  {
    id: serial('id').primaryKey(),
    invoiceNumber: text('invoice_number').notNull().unique(),
    providerInvoiceId: text('provider_invoice_id').unique(),
    transactionId: integer('transaction_id').references(() => paymentTransactions.id, {
      onDelete: 'set null',
    }),
    subscriptionId: integer('subscription_id').references(() => userSubscriptions.id, {
      onDelete: 'set null',
    }),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    currency: text('currency').notNull().default('USD'),
    subtotalCents: integer('subtotal_cents').notNull().default(0),
    discountCents: integer('discount_cents').notNull().default(0),
    taxCents: integer('tax_cents').notNull().default(0),
    totalCents: integer('total_cents').notNull().default(0),
    status: text('status').notNull().default('open'), // draft | open | paid | void | uncollectible | refunded
    periodStart: timestamp('period_start'),
    periodEnd: timestamp('period_end'),
    hostedInvoiceUrl: text('hosted_invoice_url'),
    lineItemsJson: jsonb('line_items_json')
      .$type<Array<{ description: string; quantity: number; unitAmountCents: number; totalCents: number }>>()
      .default([]),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    paidAt: timestamp('paid_at'),
  },
  (t) => [index('invoices_user_idx').on(t.userId, t.issuedAt)],
);

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  transactionId: integer('transaction_id')
    .references(() => paymentTransactions.id, { onDelete: 'cascade' })
    .notNull(),
  invoiceId: integer('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amountCents: integer('amount_cents').notNull(),
  currency: text('currency').notNull().default('USD'),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('pending'), // pending | succeeded | failed | rejected
  providerRefundId: text('provider_refund_id').unique(),
  processedById: integer('processed_by_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: serial('id').primaryKey(),
    couponId: integer('coupon_id')
      .references(() => discountCoupons.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subscriptionId: integer('subscription_id').references(() => userSubscriptions.id, {
      onDelete: 'set null',
    }),
    transactionId: integer('transaction_id').references(() => paymentTransactions.id, {
      onDelete: 'set null',
    }),
    discountAppliedCents: integer('discount_applied_cents').notNull().default(0),
    redeemedAt: timestamp('redeemed_at').defaultNow().notNull(),
  },
  (t) => [index('coupon_redemptions_lookup_idx').on(t.couponId, t.userId)],
);

export const subscriptionUsage = pgTable(
  'subscription_usage',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    benefitKey: text('benefit_key').notNull(),
    periodKey: text('period_key').notNull(), // e.g. '2026-12' or 'lifetime'
    usedCount: integer('used_count').notNull().default(0),
    limitSnapshot: integer('limit_snapshot').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('subscription_usage_unique_idx').on(t.userId, t.benefitKey, t.periodKey)],
);

export const billingWebhookEvents = pgTable('billing_webhook_events', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull().default('stripe'),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  signatureVerified: boolean('signature_verified').notNull().default(false),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}),
  processingStatus: text('processing_status').notNull().default('processed'), // processed | ignored | failed
  errorMessage: text('error_message'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

export const billingSupportTickets = pgTable('billing_support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subscriptionId: integer('subscription_id').references(() => userSubscriptions.id, {
    onDelete: 'set null',
  }),
  transactionId: integer('transaction_id').references(() => paymentTransactions.id, {
    onDelete: 'set null',
  }),
  category: text('category').notNull().default('billing_problem'), // billing_problem | benefits_question | cancellation_help | payment_status | refund_request
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // open | in_progress | resolved | closed
  priority: text('priority').notNull().default('normal'),
  adminResponse: text('admin_response'),
  respondedById: integer('responded_by_id').references(() => users.id, { onDelete: 'set null' }),
  respondedAt: timestamp('responded_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});




