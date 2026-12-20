import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  announcements,
  auditLogs,
  blockedUsers,
  bookmarks,
  cartItems,
  channels,
  commentReactions,
  communities,
  communityEvents,
  communityMembers,
  communityRoles,
  creatorDrafts,
  directMessages,
  directThreadMembers,
  directThreads,
  friendships,
  gameServerReviews,
  gameServerVotes,
  gameServers,
  games,
  gamingEvents,
  gamingIntegrations,
  gamingNews,
  gamingTeamMembers,
  gamingTeams,
  hashtags,
  loginHistory,
  marketplaceItems,
  marketplaceOrders,
  messages,
  notifications,
  pinnedItems,
  platformModules,
  pollVotes,
  postComments,
  postHashtags,
  postLikes,
  postMedia,
  postPolls,
  postReactions,
  postShares,
  posts,
  profileAchievements,
  recentSearches,
  recentVisits,
  reports,
  savedCollectionItems,
  savedCollections,
  savedProfileDesigns,
  serverBans,
  serverEmojis,
  serverInvitations,
  serverThreadReplies,
  serverThreads,
  serverWarnings,
  stories,
  storyViews,
  tournamentMatches,
  tournamentParticipants,
  tournaments,
  userAchievements,
  userFollowers,
  userGames,
  userMedia,
  userMentions,
  userSessions,
  users,
  videoEntries,
  videoLikes,
  voiceSessions,
  walletTransactions,
  wallets,
  abuseReports,
  accountRecoveryRequests,
  adminAuditLogs,
  adminPermissions,
  adminRolePermissions,
  adminRoles,
  adminUsers,
  advertisingCampaigns,
  analyticsEvents,
  automationLogs,
  automationRules,
  coinLedger,
  creatorEarnings,
  creatorStores,
  diamondLedger,
  discountCodes,
  emailVerificationTokens,
  loginAttempts,
  marketplaceCategories,
  marketplaceProducts,
  marketplaceReports,
  moderationActions,
  moderationReports,
  orderItems,
  passwordResetTokens,
  payoutRequests,
  platformSettings,
  productFavorites,
  productFiles,
  productMedia,
  productReviews,
  productVersions,
  recoveryCodes,
  rewardClaims,
  rewardRules,
  securityEvents,
  securityNotifications,
  sellerVerifications,
  shoppingCarts,
  storeFollowers,
  supportMessages,
  supportTickets,
  systemHealthChecks,
  systemNotifications,
  translationKeys,
  trustedDevices,
  twoFactorSettings,
  userAppeals,
  billingCustomers,
  billingSupportTickets,
  billingWebhookEvents,
  couponRedemptions,
  discountCoupons,
  invoices,
  paymentMethodsReferences,
  paymentTransactions,
  refunds,
  subscriptionBenefits,
  subscriptionEvents,
  subscriptionPlans,
  subscriptionUsage,
  userSubscriptions,
} from './schema.ts';
import { isInitialAdminEmail } from '../middleware/auth.ts';

function sanitizeDbError(context: string, error: unknown): Error {
  console.error(`[DB:${context}]`, error);
  return new Error('Database operation failed. Please try again later.', { cause: error });
}

function buildBaseUsername(email: string, uid: string): string {
  const local = (email.split('@')[0] || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18);
  const suffix = uid.slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  return `${local || 'member'}_${suffix}`;
}

export const INITIAL_PLATFORM_MODULES = [
  { code: 'home', name: 'Home Dashboard', route: '/', phase: 1, status: 'active', description: 'Unified command center with announcements, activity summary, and quick navigation.', sortOrder: 1 },
  { code: 'explore', name: 'Explore', route: '/explore', phase: 1, status: 'active', description: 'Discover communities, servers, trending posts, creators, and cultural backgrounds.', sortOrder: 2 },
  { code: 'feed', name: 'Social Feed', route: '/feed', phase: 1, status: 'active', description: 'Permanent posts with comments, likes, bookmarks, categories, and tags.', sortOrder: 3 },
  { code: 'profile', name: 'User Profiles', route: '/profile', phase: 1, status: 'active', description: 'Customizable identity pages with avatar frames, banners, gaming status, and bio.', sortOrder: 4 },
  { code: 'friends', name: 'Friends', route: '/friends', phase: 1, status: 'active', description: 'Friend requests, connections directory, and mutual discovery.', sortOrder: 5 },
  { code: 'messages', name: 'Messaging', route: '/messages', phase: 2, status: 'foundation', description: 'Real-time WebSocket direct and group messaging backed by PostgreSQL.', sortOrder: 6 },
  { code: 'communities', name: 'Communities', route: '/communities', phase: 1, status: 'active', description: 'Public and private digital communities with membership roles.', sortOrder: 7 },
  { code: 'servers', name: 'Servers', route: '/servers', phase: 2, status: 'foundation', description: 'Structured multi-channel server workspaces with real-time text channels.', sortOrder: 8 },
  { code: 'groups', name: 'Groups', route: '/groups', phase: 2, status: 'foundation', description: 'Interest-focused discussion groups for creators, schools, and teams.', sortOrder: 9 },
  { code: 'gaming', name: 'Gaming', route: '/gaming', phase: 3, status: 'foundation', description: 'Gaming profiles, favorite titles, live status declarations, and squads.', sortOrder: 10 },
  { code: 'videos', name: 'Videos', route: '/videos', phase: 3, status: 'planned', description: 'Creator video channels, short reels, and media library architecture.', sortOrder: 11 },
  { code: 'marketplace', name: 'Marketplace', route: '/marketplace', phase: 4, status: 'foundation', description: 'Digital asset catalog with creator listings, filtering, and licensing.', sortOrder: 12 },
  { code: 'design_market', name: 'AYT Design Market', route: '/design-market', phase: 4, status: 'foundation', description: 'Profile frames, animated banners, and world culture background gallery.', sortOrder: 13 },
  { code: 'notifications', name: 'Notifications', route: '/notifications', phase: 1, status: 'active', description: 'Real-time alert center for replies, likes, friend requests, and platform news.', sortOrder: 14 },
  { code: 'search', name: 'Search', route: '/search', phase: 1, status: 'active', description: 'Global cross-entity search across members, posts, communities, and catalog.', sortOrder: 15 },
  { code: 'settings', name: 'Settings', route: '/settings', phase: 1, status: 'active', description: 'Per-user themes, accent colors, light/dark mode, RTL languages, and accessibility.', sortOrder: 16 },
  { code: 'library', name: 'User Library', route: '/library', phase: 1, status: 'active', description: 'Saved bookmarks, personal collections, and wallet ledger history.', sortOrder: 17 },
  { code: 'creator_studio', name: 'Creator Studio', route: '/creator-studio', phase: 4, status: 'foundation', description: 'Publish digital listings, manage posts, and review creator activity.', sortOrder: 18 },
  { code: 'admin', name: 'Administration', route: '/admin', phase: 1, status: 'active', description: 'Role-protected dashboard for module flags, reports, announcements, and audit logs.', sortOrder: 19 },
  { code: 'help', name: 'Help Center', route: '/help', phase: 1, status: 'active', description: 'Platform onboarding guide, architecture overview, and community standards.', sortOrder: 20 },
];

export const OFFICIAL_COMMUNITIES = [
  {
    slug: 'ayt-mnich-hq',
    name: 'AYT MNICH HQ',
    description: 'The official central headquarters for announcements, feedback, community introductions, and Part 01–05 updates.',
    category: 'platform',
    communityType: 'server',
    iconLabel: 'AM',
    accentColor: '#8b5cf6',
    isOfficial: true,
    channels: [
      { slug: 'welcome', name: 'welcome', channelType: 'text', topic: 'Introduce yourself to the AYT MNICH COMMUNITY ecosystem.', sortOrder: 1 },
      { slug: 'rules', name: 'rules', channelType: 'rules', topic: 'Respect, originality, safety, and constructive participation.', sortOrder: 2 },
      { slug: 'announcements', name: 'announcements', channelType: 'announcement', topic: 'Official platform milestones and development releases.', sortOrder: 3 },
      { slug: 'general', name: 'general', channelType: 'text', topic: 'Open real-time conversation for all members.', sortOrder: 4 },
      { slug: 'feedback', name: 'feedback', channelType: 'forum', topic: 'Share ideas and requests for upcoming platform parts.', sortOrder: 5 },
    ],
  },
  {
    slug: 'gaming-arena',
    name: 'Gaming Arena',
    description: 'Connect with Minecraft, Valorant, Fortnite, CS2, Rocket League, and mobile players across regions.',
    category: 'gaming',
    communityType: 'server',
    iconLabel: 'GA',
    accentColor: '#3b82f6',
    isOfficial: true,
    channels: [
      { slug: 'lobby', name: 'lobby', channelType: 'text', topic: 'Find teammates, share loadouts, and organize matches.', sortOrder: 1 },
      { slug: 'tournaments', name: 'tournaments', channelType: 'announcement', topic: 'Community brackets, custom lobbies, and match schedules.', sortOrder: 2 },
      { slug: 'clips-and-guides', name: 'clips-and-guides', channelType: 'forum', topic: 'Tips, builds, settings, and highlights.', sortOrder: 3 },
    ],
  },
  {
    slug: 'creators-guild',
    name: 'Creators Guild',
    description: 'Digital artists, designers, video editors, UI makers, and builders crafting assets for AYT Design Market.',
    category: 'creative',
    communityType: 'community',
    iconLabel: 'CG',
    accentColor: '#a855f7',
    isOfficial: true,
    channels: [
      { slug: 'showcase', name: 'showcase', channelType: 'text', topic: 'Post works in progress and gather constructive critique.', sortOrder: 1 },
      { slug: 'resources', name: 'resources', channelType: 'text', topic: 'Palettes, typography notes, templates, and creator tools.', sortOrder: 2 },
    ],
  },
  {
    slug: 'global-culture-circle',
    name: 'Global Culture Circle',
    description: 'A welcoming group celebrating languages, architecture, heritage, and creative traditions from around the world.',
    category: 'culture',
    communityType: 'group',
    iconLabel: 'GC',
    accentColor: '#06b6d4',
    isOfficial: true,
    channels: [
      { slug: 'general', name: 'general', channelType: 'text', topic: 'Share stories, photography, music links, and traditions.', sortOrder: 1 },
    ],
  },
];

export const OFFICIAL_CATALOG_ITEMS = [
  {
    slug: 'orbit-violet-frame',
    title: 'Orbit Violet Avatar Frame',
    description: 'Electric purple and deep indigo orbital ring frame prepared for profile customization.',
    category: 'frame',
    section: 'design_market',
    currency: 'coins',
    price: 350,
    previewGradient: 'from-violet-600 via-indigo-600 to-blue-500',
  },
  {
    slug: 'morocco-atlas-banner',
    title: 'Morocco Atlas Dusk Banner',
    description: 'Architectural archway silhouette inspired by Moroccan tile geometry and Atlas twilight hues.',
    category: 'country_bg',
    section: 'design_market',
    currency: 'coins',
    price: 450,
    previewGradient: 'from-rose-700 via-amber-600 to-indigo-900',
  },
  {
    slug: 'palestine-olive-sky-banner',
    title: 'Palestine Olive & Sky Banner',
    description: 'Artistic landscape-inspired palette featuring olive canopy tones, limestone arches, and Mediterranean horizon.',
    category: 'country_bg',
    section: 'design_market',
    currency: 'coins',
    price: 0,
    previewGradient: 'from-emerald-800 via-teal-700 to-slate-900',
  },
  {
    slug: 'tokyo-midnight-banner',
    title: 'Japan Midnight Lanterns Banner',
    description: 'Clean nocturnal cityscape gradient inspired by Kyoto timber and Tokyo blue-hour lighting.',
    category: 'country_bg',
    section: 'design_market',
    currency: 'coins',
    price: 500,
    previewGradient: 'from-indigo-950 via-blue-700 to-fuchsia-600',
  },
  {
    slug: 'creator-dashboard-kit',
    title: 'AYT Creator Overlay Pack',
    description: 'Starter card headers, lower thirds, and thumbnail frame layouts for streaming and tutorials.',
    category: 'overlay',
    section: 'marketplace',
    currency: 'coins',
    price: 600,
    previewGradient: 'from-blue-600 via-violet-600 to-purple-700',
  },
  {
    slug: 'midnight-obsidian-theme',
    title: 'Obsidian Horizon UI Theme',
    description: 'Refined low-glare navy surface pack tuned for extended community and gaming sessions.',
    category: 'theme',
    section: 'marketplace',
    currency: 'diamonds',
    price: 25,
    previewGradient: 'from-slate-950 via-indigo-950 to-blue-800',
  },
  {
    slug: 'andalusian-arch-pack',
    title: 'Al-Andalus Geometry Pack',
    description: 'Seamless star-lattice textures inspired by classical courtyard architecture in Spain and North Africa.',
    category: 'background',
    section: 'design_market',
    currency: 'coins',
    price: 420,
    previewGradient: 'from-amber-700 via-emerald-800 to-slate-950',
  },
  {
    slug: 'gaming-card-starter',
    title: 'Esports Identity Card Template',
    description: 'Clean dark card layout built for squad rosters, gaming tags, and tournament announcements.',
    category: 'template',
    section: 'marketplace',
    currency: 'coins',
    price: 300,
    previewGradient: 'from-cyan-600 via-blue-700 to-slate-900',
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensurePlatformSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      for (const mod of INITIAL_PLATFORM_MODULES) {
        await db
          .insert(platformModules)
          .values({ ...mod, isEnabled: true })
          .onConflictDoNothing({ target: platformModules.code });
      }

      for (const comm of OFFICIAL_COMMUNITIES) {
        const [inserted] = await db
          .insert(communities)
          .values({
            slug: comm.slug,
            name: comm.name,
            description: comm.description,
            category: comm.category,
            communityType: comm.communityType,
            iconLabel: comm.iconLabel,
            accentColor: comm.accentColor,
            isOfficial: comm.isOfficial,
            isPublic: true,
            memberCount: 0,
          })
          .onConflictDoNothing({ target: communities.slug })
          .returning();

        const [communityRow] = inserted
          ? [inserted]
          : await db.select().from(communities).where(eq(communities.slug, comm.slug)).limit(1);

        if (communityRow) {
          for (const ch of comm.channels) {
            await db
              .insert(channels)
              .values({
                communityId: communityRow.id,
                slug: ch.slug,
                name: ch.name,
                channelType: ch.channelType,
                topic: ch.topic,
                sortOrder: ch.sortOrder,
              })
              .onConflictDoNothing();
          }
        }
      }

      for (const item of OFFICIAL_CATALOG_ITEMS) {
        await db
          .insert(marketplaceItems)
          .values({
            slug: item.slug,
            title: item.title,
            description: item.description,
            category: item.category,
            section: item.section,
            currency: item.currency,
            price: item.price,
            previewGradient: item.previewGradient,
            license: 'standard',
            status: 'published',
          })
          .onConflictDoNothing({ target: marketplaceItems.slug });
      }

      const existingAnnouncements = await db.select({ id: announcements.id }).from(announcements).limit(1);
      if (existingAnnouncements.length === 0) {
        await db.insert(announcements).values([
          {
            title: 'Welcome to AYT MNICH COMMUNITY — Part 01 Foundation',
            body: 'The core platform shell, PostgreSQL database, Firebase authentication, 20 modular routes, theme & RTL customization, real-time messaging foundation, and role-protected administration console are live. Future modules for Stories, Video Channels, Voice Rooms, Paid Checkout, and AI Assistance are clearly scheduled across Parts 02–05.',
            category: 'release',
            isPinned: true,
          },
          {
            title: 'Permanent Posts & Data Ownership',
            body: 'Posts published to the Social Feed are permanent by default and remain stored in PostgreSQL until their author deletes them. Temporary story expiration will be introduced separately in an upcoming release.',
            category: 'architecture',
            isPinned: false,
          },
        ]);
      }
    } catch (error) {
      seedPromise = null;
      console.error('[Seed] Platform seed failed:', error);
    }
  })();
  return seedPromise;
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  name?: string | null;
  picture?: string | null;
}) {
  try {
    const email = params.email || '';
    const displayName = (params.name && params.name.trim()) || email.split('@')[0] || 'Member';
    const isAdmin = isInitialAdminEmail(email);

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    let userRecord: typeof users.$inferSelect;
    let isNew = false;

    if (existing.length > 0) {
      const [updated] = await db
        .update(users)
        .set({
          email,
          lastSeenAt: new Date(),
          ...(isAdmin && existing[0].role === 'member'
            ? { role: 'super_admin', isFounder: true, isVerified: true }
            : {}),
        })
        .where(eq(users.uid, params.uid))
        .returning();
      userRecord = updated;
    } else {
      isNew = true;
      const candidateUsername = buildBaseUsername(email, params.uid);
      const [created] = await db
        .insert(users)
        .values({
          uid: params.uid,
          username: candidateUsername,
          displayName,
          email,
          avatarUrl: params.picture ?? null,
          role: isAdmin ? 'super_admin' : 'member',
          isVerified: isAdmin,
          isFounder: isAdmin,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, lastSeenAt: new Date() },
        })
        .returning();
      userRecord = created;
    }

    // Ensure wallet exists with welcome bonus transaction (once)
    const existingWallet = await db
      .select()
      .from(wallets)
      .where(eq(wallets.userId, userRecord.id))
      .limit(1);

    let walletRecord = existingWallet[0];
    if (!walletRecord) {
      const [newWallet] = await db
        .insert(wallets)
        .values({ userId: userRecord.id, aytCoins: 500, diamonds: 0 })
        .onConflictDoNothing({ target: wallets.userId })
        .returning();

      if (newWallet) {
        walletRecord = newWallet;
        await db.insert(walletTransactions).values({
          walletId: newWallet.id,
          currency: 'coins',
          amount: 500,
          txType: 'welcome_bonus',
          description: 'AYT MNICH COMMUNITY welcome allocation',
        });
      } else {
        const [refetched] = await db.select().from(wallets).where(eq(wallets.userId, userRecord.id)).limit(1);
        walletRecord = refetched;
      }
    }

    if (isNew) {
      await db.insert(notifications).values({
        userId: userRecord.id,
        type: 'system',
        title: 'Welcome to AYT MNICH COMMUNITY',
        body: 'Your account is ready. Customize your theme, language, and profile or join an official server to get started.',
        linkPath: '/settings',
      });
      await db.insert(auditLogs).values({
        actorId: userRecord.id,
        action: 'user.registered',
        entityType: 'user',
        entityId: String(userRecord.id),
        details: { role: userRecord.role },
      });
    }

    return { user: userRecord, wallet: walletRecord };
  } catch (error) {
    throw sanitizeDbError('getOrCreateUser', error);
  }
}

export async function getUnreadNotificationCount(userId: number): Promise<number> {
  try {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));
    return row?.count ?? 0;
  } catch (error) {
    throw sanitizeDbError('getUnreadNotificationCount', error);
  }
}

export async function getBootstrapData() {
  try {
    await ensurePlatformSeeded();
    const [modules, pinnedAnnouncements, countsRow] = await Promise.all([
      db.select().from(platformModules).orderBy(platformModules.sortOrder),
      db.select().from(announcements).orderBy(desc(announcements.isPinned), desc(announcements.createdAt)).limit(6),
      db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM users) AS members,
          (SELECT count(*)::int FROM posts) AS posts,
          (SELECT count(*)::int FROM communities) AS communities,
          (SELECT count(*)::int FROM marketplace_items WHERE status = 'published') AS catalog_items
      `),
    ]);
    const stats = (countsRow.rows[0] ?? {}) as Record<string, number>;
    return {
      modules,
      announcements: pinnedAnnouncements,
      counts: {
        members: Number(stats.members ?? 0),
        posts: Number(stats.posts ?? 0),
        communities: Number(stats.communities ?? 0),
        catalogItems: Number(stats.catalog_items ?? 0),
      },
    };
  } catch (error) {
    throw sanitizeDbError('getBootstrapData', error);
  }
}

export async function listPosts(
  currentUserId: number | null,
  category?: string,
  options: { sort?: 'newest' | 'popular'; limit?: number; offset?: number; authorId?: number } = {},
) {
  try {
    const conditions = [eq(posts.visibility, 'public')];
    if (category && category !== 'all') {
      conditions.push(eq(posts.category, category));
    }
    if (options.authorId) {
      conditions.push(eq(posts.authorId, options.authorId));
    }

    const orderClause =
      options.sort === 'popular'
        ? [desc(posts.likesCount), desc(posts.commentsCount), desc(posts.createdAt)]
        : [desc(posts.isPinned), desc(posts.createdAt)];

    const limit = Math.min(Math.max(options.limit ?? 30, 1), 60);
    const offset = Math.max(options.offset ?? 0, 0);

    const rows = await db
      .select({
        id: posts.id,
        title: posts.title,
        content: posts.content,
        postType: posts.postType,
        category: posts.category,
        visibility: posts.visibility,
        isPermanent: posts.isPermanent,
        isPinned: posts.isPinned,
        tags: posts.tags,
        mediaUrl: posts.mediaUrl,
        mediaType: posts.mediaType,
        linkUrl: posts.linkUrl,
        shareSourceId: posts.shareSourceId,
        likesCount: posts.likesCount,
        commentsCount: posts.commentsCount,
        createdAt: posts.createdAt,
        communityId: posts.communityId,
        authorId: users.id,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorAvatarUrl: users.avatarUrl,
        authorIsVerified: users.isVerified,
        authorRole: users.role,
        communityName: communities.name,
        communitySlug: communities.slug,
      })
      .from(posts)
      .innerJoin(users, eq(posts.authorId, users.id))
      .leftJoin(communities, eq(posts.communityId, communities.id))
      .where(and(...conditions))
      .orderBy(...orderClause)
      .limit(limit)
      .offset(offset);

    const postIds = rows.map((r) => r.id);
    const pollsMap = new Map<
      number,
      { id: number; question: string; options: string[]; counts: number[]; totalVotes: number; myVote: number | null }
    >();

    if (postIds.length > 0) {
      const idSql = sql.join(postIds.map((id) => sql`${id}`), sql`, `);
      const polls = await db
        .select()
        .from(postPolls)
        .where(sql`${postPolls.postId} IN (${idSql})`);

      if (polls.length > 0) {
        const pollIdsSql = sql.join(polls.map((p) => sql`${p.id}`), sql`, `);
        const votes = await db
          .select({
            pollId: pollVotes.pollId,
            userId: pollVotes.userId,
            optionIndex: pollVotes.optionIndex,
          })
          .from(pollVotes)
          .where(sql`${pollVotes.pollId} IN (${pollIdsSql})`);

        for (const p of polls) {
          const opts = Array.isArray(p.options) ? p.options : [];
          const counts = opts.map(() => 0);
          let myVote: number | null = null;
          let totalVotes = 0;
          for (const v of votes) {
            if (v.pollId === p.id) {
              if (v.optionIndex >= 0 && v.optionIndex < counts.length) {
                counts[v.optionIndex] += 1;
                totalVotes += 1;
              }
              if (currentUserId && v.userId === currentUserId) {
                myVote = v.optionIndex;
              }
            }
          }
          pollsMap.set(p.postId, { id: p.id, question: p.question, options: opts, counts, totalVotes, myVote });
        }
      }
    }

    let likedIds = new Set<number>();
    let bookmarkedIds = new Set<number>();
    if (currentUserId) {
      const [likes, bms] = await Promise.all([
        db.select({ postId: postLikes.postId }).from(postLikes).where(eq(postLikes.userId, currentUserId)),
        db
          .select({ itemId: bookmarks.itemId })
          .from(bookmarks)
          .where(and(eq(bookmarks.userId, currentUserId), eq(bookmarks.itemType, 'post'))),
      ]);
      likedIds = new Set(likes.map((l) => l.postId));
      bookmarkedIds = new Set(bms.map((b) => b.itemId));
    }

    return rows.map((r) => ({
      ...r,
      likedByMe: likedIds.has(r.id),
      bookmarkedByMe: bookmarkedIds.has(r.id),
      poll: pollsMap.get(r.id) ?? null,
    }));
  } catch (error) {
    throw sanitizeDbError('listPosts', error);
  }
}

export async function listCommunities(typeFilter?: string, currentUserId?: number | null) {
  try {
    await ensurePlatformSeeded();
    const list = await db
      .select()
      .from(communities)
      .where(
        typeFilter && typeFilter !== 'all'
          ? eq(communities.communityType, typeFilter)
          : eq(communities.isPublic, true),
      )
      .orderBy(desc(communities.isOfficial), desc(communities.memberCount), communities.name);

    let joinedSet = new Set<number>();
    if (currentUserId) {
      const mems = await db
        .select({ communityId: communityMembers.communityId })
        .from(communityMembers)
        .where(eq(communityMembers.userId, currentUserId));
      joinedSet = new Set(mems.map((m) => m.communityId));
    }

    return list.map((c) => ({ ...c, isMember: joinedSet.has(c.id) }));
  } catch (error) {
    throw sanitizeDbError('listCommunities', error);
  }
}

export async function listChannelsForCommunity(communityId: number) {
  try {
    return await db
      .select()
      .from(channels)
      .where(eq(channels.communityId, communityId))
      .orderBy(channels.sortOrder, channels.name);
  } catch (error) {
    throw sanitizeDbError('listChannelsForCommunity', error);
  }
}

export async function listChannelMessages(channelId: number) {
  try {
    return await db
      .select({
        id: messages.id,
        channelId: messages.channelId,
        content: messages.content,
        isEdited: messages.isEdited,
        createdAt: messages.createdAt,
        senderId: users.id,
        senderUsername: users.username,
        senderDisplayName: users.displayName,
        senderAvatarUrl: users.avatarUrl,
        senderRole: users.role,
        senderIsVerified: users.isVerified,
      })
      .from(messages)
      .innerJoin(users, eq(messages.senderId, users.id))
      .where(eq(messages.channelId, channelId))
      .orderBy(messages.createdAt)
      .limit(100);
  } catch (error) {
    throw sanitizeDbError('listChannelMessages', error);
  }
}

export async function searchAll(queryText: string, typeFilter?: string) {
  try {
    const trimmed = queryText.trim();
    if (!trimmed) {
      return { users: [], posts: [], communities: [], catalog: [] };
    }
    const pattern = `%${trimmed}%`;
    const runUsers = !typeFilter || typeFilter === 'all' || typeFilter === 'users';
    const runPosts = !typeFilter || typeFilter === 'all' || typeFilter === 'posts';
    const runCommunities = !typeFilter || typeFilter === 'all' || typeFilter === 'communities';
    const runCatalog = !typeFilter || typeFilter === 'all' || typeFilter === 'marketplace';

    const [foundUsers, foundPosts, foundCommunities, foundCatalog] = await Promise.all([
      runUsers
        ? db
            .select({
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              avatarUrl: users.avatarUrl,
              bio: users.bio,
              role: users.role,
              isVerified: users.isVerified,
              gamingStatus: users.gamingStatus,
            })
            .from(users)
            .where(or(ilike(users.displayName, pattern), ilike(users.username, pattern), ilike(users.bio, pattern)))
            .limit(15)
        : Promise.resolve([]),
      runPosts
        ? db
            .select({
              id: posts.id,
              title: posts.title,
              content: posts.content,
              category: posts.category,
              createdAt: posts.createdAt,
              authorDisplayName: users.displayName,
              authorUsername: users.username,
            })
            .from(posts)
            .innerJoin(users, eq(posts.authorId, users.id))
            .where(
              and(
                eq(posts.visibility, 'public'),
                or(ilike(posts.content, pattern), ilike(posts.title, pattern), ilike(posts.category, pattern)),
              ),
            )
            .orderBy(desc(posts.createdAt))
            .limit(20)
        : Promise.resolve([]),
      runCommunities
        ? db
            .select()
            .from(communities)
            .where(
              and(
                eq(communities.isPublic, true),
                or(ilike(communities.name, pattern), ilike(communities.description, pattern), ilike(communities.category, pattern)),
              ),
            )
            .limit(15)
        : Promise.resolve([]),
      runCatalog
        ? db
            .select()
            .from(marketplaceItems)
            .where(
              and(
                eq(marketplaceItems.status, 'published'),
                or(ilike(marketplaceItems.title, pattern), ilike(marketplaceItems.description, pattern), ilike(marketplaceItems.category, pattern)),
              ),
            )
            .limit(20)
        : Promise.resolve([]),
    ]);

    return {
      users: foundUsers,
      posts: foundPosts,
      communities: foundCommunities,
      catalog: foundCatalog,
    };
  } catch (error) {
    throw sanitizeDbError('searchAll', error);
  }
}

export async function listFriendsForUser(userId: number) {
  try {
    const rows = await db
      .select({
        id: friendships.id,
        status: friendships.status,
        requesterId: friendships.requesterId,
        addresseeId: friendships.addresseeId,
        createdAt: friendships.createdAt,
      })
      .from(friendships)
      .where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)))
      .orderBy(desc(friendships.updatedAt));

    const otherIds = Array.from(
      new Set(rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId))),
    );
    const profiles = otherIds.length
      ? await db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            gamingStatus: users.gamingStatus,
            role: users.role,
            isVerified: users.isVerified,
            lastSeenAt: users.lastSeenAt,
          })
          .from(users)
          .where(sql`${users.id} IN (${sql.join(otherIds.map((id) => sql`${id}`), sql`, `)})`)
      : [];
    const profileMap = new Map(profiles.map((p) => [p.id, p]));

    return rows.map((r) => {
      const otherId = r.requesterId === userId ? r.addresseeId : r.requesterId;
      return {
        ...r,
        direction: r.requesterId === userId ? 'outgoing' : 'incoming',
        user: profileMap.get(otherId) ?? null,
      };
    });
  } catch (error) {
    throw sanitizeDbError('listFriendsForUser', error);
  }
}

export async function listDmThreadsForUser(userId: number) {
  try {
    const memberships = await db
      .select({ threadId: directThreadMembers.threadId })
      .from(directThreadMembers)
      .where(eq(directThreadMembers.userId, userId));
    if (memberships.length === 0) return [];
    const threadIds = memberships.map((m) => m.threadId);
    const idList = sql.join(threadIds.map((id) => sql`${id}`), sql`, `);

    const threads = await db
      .select()
      .from(directThreads)
      .where(sql`${directThreads.id} IN (${idList})`)
      .orderBy(desc(directThreads.createdAt));

    const allMembers = await db
      .select({
        threadId: directThreadMembers.threadId,
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(directThreadMembers)
      .innerJoin(users, eq(directThreadMembers.userId, users.id))
      .where(sql`${directThreadMembers.threadId} IN (${idList})`);

    const latestMsgs = await db
      .select({
        threadId: directMessages.threadId,
        content: directMessages.content,
        createdAt: directMessages.createdAt,
      })
      .from(directMessages)
      .where(sql`${directMessages.threadId} IN (${idList})`)
      .orderBy(desc(directMessages.createdAt));

    return threads.map((t) => {
      const members = allMembers.filter((m) => m.threadId === t.id);
      const lastMessage = latestMsgs.find((m) => m.threadId === t.id) ?? null;
      return { ...t, members, lastMessage };
    });
  } catch (error) {
    throw sanitizeDbError('listDmThreadsForUser', error);
  }
}

export async function getAdminOverview() {
  try {
    await ensurePlatformSeeded();
    const [countsResult, modules, recentReports, recentLogs, recentUsers, allAnnouncements] =
      await Promise.all([
        db.execute(sql`
          SELECT
            (SELECT count(*)::int FROM users) AS users,
            (SELECT count(*)::int FROM posts) AS posts,
            (SELECT count(*)::int FROM communities) AS communities,
            (SELECT count(*)::int FROM messages) AS channel_messages,
            (SELECT count(*)::int FROM direct_messages) AS direct_messages,
            (SELECT count(*)::int FROM marketplace_items) AS marketplace_items,
            (SELECT count(*)::int FROM reports WHERE status = 'open') AS open_reports
        `),
        db.select().from(platformModules).orderBy(platformModules.sortOrder),
        db.select().from(reports).orderBy(desc(reports.createdAt)).limit(25),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(30),
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            email: users.email,
            role: users.role,
            isVerified: users.isVerified,
            createdAt: users.createdAt,
            lastSeenAt: users.lastSeenAt,
          })
          .from(users)
          .orderBy(desc(users.createdAt))
          .limit(30),
        db.select().from(announcements).orderBy(desc(announcements.isPinned), desc(announcements.createdAt)),
      ]);
    const stats = (countsResult.rows[0] ?? {}) as Record<string, number>;
    return {
      stats: {
        users: Number(stats.users ?? 0),
        posts: Number(stats.posts ?? 0),
        communities: Number(stats.communities ?? 0),
        channelMessages: Number(stats.channel_messages ?? 0),
        directMessages: Number(stats.direct_messages ?? 0),
        marketplaceItems: Number(stats.marketplace_items ?? 0),
        openReports: Number(stats.open_reports ?? 0),
      },
      modules,
      reports: recentReports,
      auditLogs: recentLogs,
      users: recentUsers,
      announcements: allAnnouncements,
    };
  } catch (error) {
    throw sanitizeDbError('getAdminOverview', error);
  }
}

export {
  announcements,
  auditLogs,
  blockedUsers,
  bookmarks,
  cartItems,
  channels,
  commentReactions,
  communities,
  communityEvents,
  communityMembers,
  communityRoles,
  creatorDrafts,
  directMessages,
  directThreadMembers,
  directThreads,
  friendships,
  gameServerReviews,
  gameServerVotes,
  gameServers,
  games,
  gamingEvents,
  gamingIntegrations,
  gamingNews,
  gamingTeamMembers,
  gamingTeams,
  hashtags,
  loginHistory,
  marketplaceItems,
  marketplaceOrders,
  messages,
  notifications,
  pinnedItems,
  platformModules,
  pollVotes,
  postComments,
  postHashtags,
  postLikes,
  postMedia,
  postPolls,
  postReactions,
  postShares,
  posts,
  profileAchievements,
  recentSearches,
  recentVisits,
  reports,
  savedCollectionItems,
  savedCollections,
  savedProfileDesigns,
  serverBans,
  serverEmojis,
  serverInvitations,
  serverThreadReplies,
  serverThreads,
  serverWarnings,
  stories,
  storyViews,
  tournamentMatches,
  tournamentParticipants,
  tournaments,
  userAchievements,
  userFollowers,
  userGames,
  userMedia,
  userMentions,
  userSessions,
  users,
  videoEntries,
  videoLikes,
  voiceSessions,
  walletTransactions,
  wallets,
  abuseReports,
  accountRecoveryRequests,
  adminAuditLogs,
  adminPermissions,
  adminRolePermissions,
  adminRoles,
  adminUsers,
  advertisingCampaigns,
  analyticsEvents,
  automationLogs,
  automationRules,
  coinLedger,
  creatorEarnings,
  creatorStores,
  diamondLedger,
  discountCodes,
  emailVerificationTokens,
  loginAttempts,
  marketplaceCategories,
  marketplaceProducts,
  marketplaceReports,
  moderationActions,
  moderationReports,
  orderItems,
  passwordResetTokens,
  payoutRequests,
  platformSettings,
  productFavorites,
  productFiles,
  productMedia,
  productReviews,
  productVersions,
  recoveryCodes,
  rewardClaims,
  rewardRules,
  securityEvents,
  securityNotifications,
  sellerVerifications,
  shoppingCarts,
  storeFollowers,
  supportMessages,
  supportTickets,
  systemHealthChecks,
  systemNotifications,
  translationKeys,
  trustedDevices,
  twoFactorSettings,
  userAppeals,
  billingCustomers,
  billingSupportTickets,
  billingWebhookEvents,
  couponRedemptions,
  discountCoupons,
  invoices,
  paymentMethodsReferences,
  paymentTransactions,
  refunds,
  subscriptionBenefits,
  subscriptionEvents,
  subscriptionPlans,
  subscriptionUsage,
  userSubscriptions,
};
