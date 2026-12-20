import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  announcements,
  auditLogs,
  bookmarks,
  channels,
  communities,
  communityMembers,
  directMessages,
  directThreadMembers,
  directThreads,
  ensurePlatformSeeded,
  friendships,
  getAdminOverview,
  getBootstrapData,
  getOrCreateUser,
  getUnreadNotificationCount,
  listChannelMessages,
  listChannelsForCommunity,
  listCommunities,
  listDmThreadsForUser,
  listFriendsForUser,
  listPosts,
  marketplaceItems,
  messages,
  notifications,
  platformModules,
  postComments,
  postLikes,
  postPolls,
  posts,
  reports,
  searchAll,
  users,
  walletTransactions,
  wallets,
} from './src/db/queries.ts';
import { registerPart2Routes } from './src/server/part2-routes.ts';
import { registerPart3Routes } from './src/server/part3-routes.ts';
import { registerPart4Routes } from './src/server/part4-routes.ts';
import { registerPart5Routes } from './src/server/part5-routes.ts';
import { registerPart7Routes } from './src/server/part7-routes.ts';
import { registerPart8Routes } from './src/server/part8-routes.ts';
import { registerPart9Routes } from './src/server/part9-routes.ts';
import { registerPart10Routes } from './src/server/part10-routes.ts';
import { registerPart11Routes } from './src/server/part11-routes.ts';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { broadcastToRoom, broadcastToUser, initWebSocketHub } from './src/lib/ws-hub.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function syncUserFromReq(req: AuthRequest) {
  if (!req.user) return null;
  const { user, wallet } = await getOrCreateUser({
    uid: req.user.uid,
    email: req.user.email ?? '',
    name: (req.user['name'] as string | undefined) ?? null,
    picture: (req.user['picture'] as string | undefined) ?? null,
  });
  return { user, wallet };
}

function parseIntId(raw: string): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function safeUrl(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(
    express.json({
      limit: '3mb',
      verify: (req, _res, buf) => {
        if (req.url?.startsWith('/api/billing/webhook/')) {
          (req as typeof req & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
        }
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ayt-mnich-community' });
  });

  app.get('/api/bootstrap', async (_req, res) => {
    try {
      const data = await getBootstrapData();
      res.json(data);
    } catch (error) {
      console.error('Bootstrap error:', error);
      res.status(500).json({ error: 'Failed to load platform overview.' });
    }
  });

  // Current authenticated user + wallet + unread notifications
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const [unreadCount, txRows] = await Promise.all([
        getUnreadNotificationCount(synced.user.id),
        synced.wallet
          ? db
              .select()
              .from(walletTransactions)
              .where(eq(walletTransactions.walletId, synced.wallet.id))
              .orderBy(desc(walletTransactions.createdAt))
              .limit(20)
          : Promise.resolve([]),
      ]);
      res.json({
        user: synced.user,
        wallet: synced.wallet,
        transactions: txRows,
        unreadNotifications: unreadCount,
      });
    } catch (error) {
      console.error('GET /api/me failed:', error);
      res.status(500).json({ error: 'Failed to load your account.' });
    }
  });

  const updateProfileSchema = z.object({
    displayName: z.string().trim().min(2).max(48).optional(),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,24}$/, 'Username must be 3–24 letters, numbers, or underscores.')
      .optional(),
    bio: z.string().trim().max(400).optional(),
    themePreset: z
      .enum([
        'obsidian',
        'midnight',
        'aurora',
        'crimson',
        'emerald',
        'morocco',
        'palestine',
        'japan',
        'france',
        'germany',
        'spain',
        'turkey',
        'usa',
        'uk',
        'brazil',
        'china',
        'korea',
      ])
      .optional(),
    colorMode: z.enum(['dark', 'light']).optional(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    language: z.enum(['en', 'ar', 'fr', 'es', 'de', 'pt', 'tr', 'ja', 'ko', 'zh']).optional(),
    reducedMotion: z.boolean().optional(),
    fontScale: z.enum(['compact', 'normal', 'large']).optional(),
    profileFrame: z.enum(['orbit', 'electric', 'prism', 'minimal']).optional(),
    countryBg: z.string().trim().max(40).optional(),
    gamingStatus: z.string().trim().max(80).optional(),
    favoriteGames: z.array(z.string().trim().max(40)).max(12).optional(),
    socialLinks: z.record(z.string(), z.string().trim().max(200)).optional(),
    dashboardPrefs: z.record(z.string(), z.boolean()).optional(),
    privacyPrefs: z.record(z.string(), z.union([z.string().max(60), z.boolean()])).optional(),
    onboardingCompleted: z.boolean().optional(),
  });

  app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
        return;
      }
      const data = parsed.data;
      if (data.username && data.username !== synced.user.username) {
        const conflict = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, data.username))
          .limit(1);
        if (conflict.length > 0) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
      }
      const [updated] = await db
        .update(users)
        .set({
          ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
          ...(data.username !== undefined ? { username: data.username } : {}),
          ...(data.bio !== undefined ? { bio: data.bio } : {}),
          ...(data.themePreset !== undefined ? { themePreset: data.themePreset } : {}),
          ...(data.colorMode !== undefined ? { colorMode: data.colorMode } : {}),
          ...(data.accentColor !== undefined ? { accentColor: data.accentColor } : {}),
          ...(data.language !== undefined ? { language: data.language } : {}),
          ...(data.reducedMotion !== undefined ? { reducedMotion: data.reducedMotion } : {}),
          ...(data.fontScale !== undefined ? { fontScale: data.fontScale } : {}),
          ...(data.profileFrame !== undefined ? { profileFrame: data.profileFrame } : {}),
          ...(data.countryBg !== undefined ? { countryBg: data.countryBg } : {}),
          ...(data.gamingStatus !== undefined ? { gamingStatus: data.gamingStatus } : {}),
          ...(data.favoriteGames !== undefined ? { favoriteGames: data.favoriteGames } : {}),
          ...(data.socialLinks !== undefined ? { socialLinks: data.socialLinks } : {}),
          ...(data.dashboardPrefs !== undefined ? { dashboardPrefs: data.dashboardPrefs } : {}),
          ...(data.privacyPrefs !== undefined ? { privacyPrefs: data.privacyPrefs } : {}),
          ...(data.onboardingCompleted !== undefined ? { onboardingCompleted: data.onboardingCompleted } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, synced.user.id))
        .returning();
      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /api/me failed:', error);
      res.status(500).json({ error: 'Failed to save your preferences.' });
    }
  });

  // Public members directory & profile lookup
  app.get('/api/users', async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bio: users.bio,
          role: users.role,
          isVerified: users.isVerified,
          isFounder: users.isFounder,
          profileFrame: users.profileFrame,
          gamingStatus: users.gamingStatus,
          favoriteGames: users.favoriteGames,
          createdAt: users.createdAt,
          lastSeenAt: users.lastSeenAt,
        })
        .from(users)
        .orderBy(desc(users.lastSeenAt))
        .limit(50);
      res.json({ users: rows });
    } catch (error) {
      console.error('GET /api/users failed:', error);
      res.status(500).json({ error: 'Failed to load members.' });
    }
  });

  app.get('/api/users/:username', async (req, res) => {
    try {
      const username = String(req.params.username ?? '').trim().toLowerCase();
      if (!username) {
        res.status(400).json({ error: 'Invalid username.' });
        return;
      }
      const [found] = await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
          bio: users.bio,
          role: users.role,
          isVerified: users.isVerified,
          isFounder: users.isFounder,
          profileFrame: users.profileFrame,
          countryBg: users.countryBg,
          accentColor: users.accentColor,
          gamingStatus: users.gamingStatus,
          favoriteGames: users.favoriteGames,
          socialLinks: users.socialLinks,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.username, username))
        .limit(1);

      if (!found) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }
      const memberPosts = await db
        .select()
        .from(posts)
        .where(and(eq(posts.authorId, found.id), eq(posts.visibility, 'public')))
        .orderBy(desc(posts.createdAt))
        .limit(20);
      res.json({ user: found, posts: memberPosts });
    } catch (error) {
      console.error('GET /api/users/:username failed:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  // Social Feed (Permanent posts by default)
  app.get('/api/posts', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const category = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
      const sort = req.query['sort'] === 'popular' ? 'popular' : 'newest';
      const limit = Number(req.query['limit'] ?? 20);
      const offset = Number(req.query['offset'] ?? 0);
      const authorId = req.query['authorId'] ? Number(req.query['authorId']) : undefined;
      let userId: number | null = null;
      if (req.user) {
        const [u] = await db.select({ id: users.id }).from(users).where(eq(users.uid, req.user.uid)).limit(1);
        userId = u?.id ?? null;
      }
      const rows = await listPosts(userId, category, {
        sort,
        limit: Number.isFinite(limit) ? limit : 20,
        offset: Number.isFinite(offset) ? offset : 0,
        authorId: authorId && Number.isInteger(authorId) && authorId > 0 ? authorId : undefined,
      });
      res.json({ posts: rows });
    } catch (error) {
      console.error('GET /api/posts failed:', error);
      res.status(500).json({ error: 'Failed to load feed.' });
    }
  });

  const createPostSchema = z.object({
    title: z.string().trim().max(120).optional(),
    content: z.string().trim().min(1).max(3000),
    postType: z.enum(['text', 'announcement', 'gaming', 'design', 'question']).default('text'),
    category: z.enum(['general', 'gaming', 'design', 'tech', 'culture', 'community']).default('general'),
    communityId: z.number().int().positive().nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(24)).max(6).optional(),
    mediaUrl: z.string().trim().max(500).optional(),
    mediaType: z.enum(['none', 'image', 'video', 'link', 'poll']).default('none'),
    linkUrl: z.string().trim().max(500).optional(),
    shareSourceId: z.number().int().positive().optional(),
    poll: z
      .object({
        question: z.string().trim().min(3).max(160),
        options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
      })
      .optional(),
  });

  app.post('/api/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const parsed = createPostSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid post content.' });
        return;
      }
      const data = parsed.data;
      const effectiveMediaType = data.poll ? 'poll' : data.mediaType;
      const [created] = await db
        .insert(posts)
        .values({
          authorId: synced.user.id,
          communityId: data.communityId ?? null,
          title: data.title || null,
          content: data.content,
          postType: data.postType,
          category: data.category,
          tags: data.tags ?? [],
          mediaUrl: safeUrl(data.mediaUrl),
          mediaType: effectiveMediaType,
          linkUrl: safeUrl(data.linkUrl),
          shareSourceId: data.shareSourceId ?? null,
          isPermanent: true,
          visibility: 'public',
        })
        .returning();

      let pollPayload: {
        id: number;
        question: string;
        options: string[];
        counts: number[];
        totalVotes: number;
        myVote: number | null;
      } | null = null;
      if (data.poll) {
        const [p] = await db
          .insert(postPolls)
          .values({ postId: created.id, question: data.poll.question, options: data.poll.options })
          .returning();
        pollPayload = {
          id: p.id,
          question: p.question,
          options: p.options,
          counts: p.options.map(() => 0),
          totalVotes: 0,
          myVote: null,
        };
      }

      const fullPost = {
        ...created,
        authorUsername: synced.user.username,
        authorDisplayName: synced.user.displayName,
        authorAvatarUrl: synced.user.avatarUrl,
        authorIsVerified: synced.user.isVerified,
        authorRole: synced.user.role,
        likedByMe: false,
        bookmarkedByMe: false,
        poll: pollPayload,
      };
      broadcastToRoom('global', 'feed:post_created', fullPost);
      res.status(201).json({ post: fullPost });
    } catch (error) {
      console.error('POST /api/posts failed:', error);
      res.status(500).json({ error: 'Failed to publish post.' });
    }
  });

  app.post('/api/posts/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = parseIntId(req.params.id);
      if (!postId) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;

      const existing = await db
        .select()
        .from(postLikes)
        .where(and(eq(postLikes.postId, postId), eq(postLikes.userId, synced.user.id)))
        .limit(1);

      let liked = false;
      if (existing.length > 0) {
        await db.delete(postLikes).where(eq(postLikes.id, existing[0].id));
        await db
          .update(posts)
          .set({ likesCount: sql`GREATEST(0, ${posts.likesCount} - 1)` })
          .where(eq(posts.id, postId));
      } else {
        await db.insert(postLikes).values({ postId, userId: synced.user.id }).onConflictDoNothing();
        await db
          .update(posts)
          .set({ likesCount: sql`${posts.likesCount} + 1` })
          .where(eq(posts.id, postId));
        liked = true;
      }
      const [updated] = await db.select({ likesCount: posts.likesCount }).from(posts).where(eq(posts.id, postId)).limit(1);
      res.json({ liked, likesCount: updated?.likesCount ?? 0 });
    } catch (error) {
      console.error('POST /api/posts/:id/like failed:', error);
      res.status(500).json({ error: 'Failed to update like.' });
    }
  });

  app.get('/api/posts/:id/comments', async (req, res) => {
    try {
      const postId = parseIntId(req.params.id);
      if (!postId) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const rows = await db
        .select({
          id: postComments.id,
          content: postComments.content,
          createdAt: postComments.createdAt,
          authorId: users.id,
          authorUsername: users.username,
          authorDisplayName: users.displayName,
          authorAvatarUrl: users.avatarUrl,
          authorIsVerified: users.isVerified,
        })
        .from(postComments)
        .innerJoin(users, eq(postComments.authorId, users.id))
        .where(eq(postComments.postId, postId))
        .orderBy(postComments.createdAt);
      res.json({ comments: rows });
    } catch (error) {
      console.error('GET comments failed:', error);
      res.status(500).json({ error: 'Failed to load comments.' });
    }
  });

  app.post('/api/posts/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = parseIntId(req.params.id);
      if (!postId) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const parsed = z.object({ content: z.string().trim().min(1).max(1200) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a comment.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;

      const [postRow] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!postRow) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }

      const [comment] = await db
        .insert(postComments)
        .values({ postId, authorId: synced.user.id, content: parsed.data.content })
        .returning();

      await db
        .update(posts)
        .set({ commentsCount: sql`${posts.commentsCount} + 1` })
        .where(eq(posts.id, postId));

      if (postRow.authorId !== synced.user.id) {
        const [author] = await db.select({ uid: users.uid }).from(users).where(eq(users.id, postRow.authorId)).limit(1);
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: postRow.authorId,
            actorId: synced.user.id,
            type: 'comment',
            title: `${synced.user.displayName} commented on your post`,
            body: parsed.data.content.slice(0, 120),
            linkPath: '/feed',
          })
          .returning();
        if (author?.uid) {
          broadcastToUser(author.uid, 'notification:new', notif);
        }
      }

      res.status(201).json({
        comment: {
          ...comment,
          authorUsername: synced.user.username,
          authorDisplayName: synced.user.displayName,
          authorAvatarUrl: synced.user.avatarUrl,
          authorIsVerified: synced.user.isVerified,
        },
      });
    } catch (error) {
      console.error('POST comment failed:', error);
      res.status(500).json({ error: 'Failed to post comment.' });
    }
  });

  app.delete('/api/posts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = parseIntId(req.params.id);
      if (!postId) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Post not found.' });
        return;
      }
      const isAdmin = ['super_admin', 'admin', 'moderator'].includes(synced.user.role);
      if (existing.authorId !== synced.user.id && !isAdmin) {
        res.status(403).json({ error: 'You can only delete your own posts.' });
        return;
      }
      await db.delete(posts).where(eq(posts.id, postId));
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE post failed:', error);
      res.status(500).json({ error: 'Failed to delete post.' });
    }
  });

  // Communities, Servers, Groups & Channels
  app.get('/api/communities', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const typeFilter = typeof req.query['type'] === 'string' ? req.query['type'] : undefined;
      let userId: number | null = null;
      if (req.user) {
        const [u] = await db.select({ id: users.id }).from(users).where(eq(users.uid, req.user.uid)).limit(1);
        userId = u?.id ?? null;
      }
      const list = await listCommunities(typeFilter, userId);
      res.json({ communities: list });
    } catch (error) {
      console.error('GET /api/communities failed:', error);
      res.status(500).json({ error: 'Failed to load communities.' });
    }
  });

  const createCommunitySchema = z.object({
    name: z.string().trim().min(3).max(50),
    description: z.string().trim().max(300).optional(),
    category: z.enum(['general', 'gaming', 'creative', 'tech', 'culture', 'education']).default('general'),
    communityType: z.enum(['community', 'server', 'group']).default('community'),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  });

  app.post('/api/communities', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const parsed = createCommunitySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid community details.' });
        return;
      }
      const baseSlug = parsed.data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32);
      const slug = `${baseSlug || 'community'}-${Math.floor(Date.now() % 10000)}`;
      const initials = parsed.data.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('') || 'AM';

      const [created] = await db
        .insert(communities)
        .values({
          slug,
          name: parsed.data.name,
          description: parsed.data.description ?? '',
          category: parsed.data.category,
          communityType: parsed.data.communityType,
          iconLabel: initials,
          accentColor: parsed.data.accentColor ?? '#8b5cf6',
          ownerId: synced.user.id,
          isOfficial: false,
          isPublic: true,
          memberCount: 1,
        })
        .returning();

      await db.insert(communityMembers).values({
        communityId: created.id,
        userId: synced.user.id,
        role: 'owner',
      });
      await db.insert(channels).values([
        {
          communityId: created.id,
          slug: 'general',
          name: 'general',
          channelType: 'text',
          topic: `Main discussion channel for ${created.name}.`,
          sortOrder: 1,
        },
        {
          communityId: created.id,
          slug: 'announcements',
          name: 'announcements',
          channelType: 'announcement',
          topic: 'Important updates from community organizers.',
          sortOrder: 2,
        },
      ]);

      res.status(201).json({ community: { ...created, isMember: true } });
    } catch (error) {
      console.error('POST /api/communities failed:', error);
      res.status(500).json({ error: 'Failed to create community.' });
    }
  });

  app.post('/api/communities/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseIntId(req.params.id);
      if (!communityId) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const existing = await db
        .select()
        .from(communityMembers)
        .where(and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, synced.user.id)))
        .limit(1);

      let joined = false;
      if (existing.length > 0) {
        await db.delete(communityMembers).where(eq(communityMembers.id, existing[0].id));
        await db
          .update(communities)
          .set({ memberCount: sql`GREATEST(0, ${communities.memberCount} - 1)` })
          .where(eq(communities.id, communityId));
      } else {
        await db
          .insert(communityMembers)
          .values({ communityId, userId: synced.user.id, role: 'member' })
          .onConflictDoNothing();
        await db
          .update(communities)
          .set({ memberCount: sql`${communities.memberCount} + 1` })
          .where(eq(communities.id, communityId));
        joined = true;
      }
      const [updated] = await db.select({ memberCount: communities.memberCount }).from(communities).where(eq(communities.id, communityId)).limit(1);
      res.json({ isMember: joined, memberCount: updated?.memberCount ?? 0 });
    } catch (error) {
      console.error('POST join community failed:', error);
      res.status(500).json({ error: 'Failed to update membership.' });
    }
  });

  app.get('/api/communities/:id/channels', async (req, res) => {
    try {
      const communityId = parseIntId(req.params.id);
      if (!communityId) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const list = await listChannelsForCommunity(communityId);
      res.json({ channels: list });
    } catch (error) {
      console.error('GET channels failed:', error);
      res.status(500).json({ error: 'Failed to load channels.' });
    }
  });

  app.post('/api/communities/:id/channels', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseIntId(req.params.id);
      if (!communityId) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const [comm] = await db.select().from(communities).where(eq(communities.id, communityId)).limit(1);
      if (!comm) {
        res.status(404).json({ error: 'Community not found.' });
        return;
      }
      const isAdmin = ['super_admin', 'admin'].includes(synced.user.role);
      if (comm.ownerId !== synced.user.id && !isAdmin) {
        res.status(403).json({ error: 'Only the server owner or an administrator can add channels.' });
        return;
      }
      const parsed = z
        .object({
          name: z.string().trim().min(2).max(32),
          channelType: z.enum(['text', 'announcement', 'rules', 'forum', 'voice']).default('text'),
          topic: z.string().trim().max(180).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid channel name.' });
        return;
      }
      const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const [created] = await db
        .insert(channels)
        .values({
          communityId,
          slug: slug || `ch-${Date.now()}`,
          name: parsed.data.name,
          channelType: parsed.data.channelType,
          topic: parsed.data.topic ?? '',
        })
        .returning();
      res.status(201).json({ channel: created });
    } catch (error) {
      console.error('POST channel failed:', error);
      res.status(500).json({ error: 'Failed to create channel.' });
    }
  });

  app.get('/api/channels/:id/messages', async (req, res) => {
    try {
      const channelId = parseIntId(req.params.id);
      if (!channelId) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const rows = await listChannelMessages(channelId);
      res.json({ messages: rows });
    } catch (error) {
      console.error('GET messages failed:', error);
      res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  app.post('/api/channels/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = parseIntId(req.params.id);
      if (!channelId) {
        res.status(400).json({ error: 'Invalid channel ID.' });
        return;
      }
      const parsed = z.object({ content: z.string().trim().min(1).max(2000) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;

      const [created] = await db
        .insert(messages)
        .values({ channelId, senderId: synced.user.id, content: parsed.data.content })
        .returning();

      const payload = {
        id: created.id,
        channelId: created.channelId,
        content: created.content,
        isEdited: created.isEdited,
        createdAt: created.createdAt,
        senderId: synced.user.id,
        senderUsername: synced.user.username,
        senderDisplayName: synced.user.displayName,
        senderAvatarUrl: synced.user.avatarUrl,
        senderRole: synced.user.role,
        senderIsVerified: synced.user.isVerified,
      };
      broadcastToRoom(`channel:${channelId}`, 'channel:message', payload);
      res.status(201).json({ message: payload });
    } catch (error) {
      console.error('POST message failed:', error);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  // Friends
  app.get('/api/friends', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const list = await listFriendsForUser(synced.user.id);
      res.json({ friendships: list });
    } catch (error) {
      console.error('GET /api/friends failed:', error);
      res.status(500).json({ error: 'Failed to load friends.' });
    }
  });

  app.post('/api/friends/request', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({ addresseeId: z.number().int().positive() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid member selected.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      if (parsed.data.addresseeId === synced.user.id) {
        res.status(400).json({ error: 'You cannot send a friend request to yourself.' });
        return;
      }
      const [created] = await db
        .insert(friendships)
        .values({ requesterId: synced.user.id, addresseeId: parsed.data.addresseeId, status: 'pending' })
        .onConflictDoNothing()
        .returning();

      const [target] = await db.select({ uid: users.uid }).from(users).where(eq(users.id, parsed.data.addresseeId)).limit(1);
      if (created && target) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: parsed.data.addresseeId,
            actorId: synced.user.id,
            type: 'friend_request',
            title: `${synced.user.displayName} sent you a friend request`,
            linkPath: '/friends',
          })
          .returning();
        broadcastToUser(target.uid, 'notification:new', notif);
      }
      res.status(201).json({ friendship: created ?? null });
    } catch (error) {
      console.error('POST friend request failed:', error);
      res.status(500).json({ error: 'Failed to send friend request.' });
    }
  });

  app.patch('/api/friends/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid request ID.' });
        return;
      }
      const parsed = z.object({ status: z.enum(['accepted', 'declined']) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
      if (!row || row.addresseeId !== synced.user.id) {
        res.status(403).json({ error: 'You cannot modify this request.' });
        return;
      }
      const [updated] = await db
        .update(friendships)
        .set({ status: parsed.data.status, updatedAt: new Date() })
        .where(eq(friendships.id, id))
        .returning();
      res.json({ friendship: updated });
    } catch (error) {
      console.error('PATCH friend request failed:', error);
      res.status(500).json({ error: 'Failed to respond to friend request.' });
    }
  });

  // Direct Messages
  app.get('/api/dm/threads', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const threads = await listDmThreadsForUser(synced.user.id);
      res.json({ threads });
    } catch (error) {
      console.error('GET /api/dm/threads failed:', error);
      res.status(500).json({ error: 'Failed to load conversations.' });
    }
  });

  app.post('/api/dm/threads', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          targetUserId: z.number().int().positive(),
          title: z.string().trim().max(60).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please select a member to message.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      if (parsed.data.targetUserId === synced.user.id) {
        res.status(400).json({ error: 'Select another member to start a conversation.' });
        return;
      }

      const [thread] = await db
        .insert(directThreads)
        .values({ title: parsed.data.title ?? null, isGroup: false })
        .returning();
      await db.insert(directThreadMembers).values([
        { threadId: thread.id, userId: synced.user.id },
        { threadId: thread.id, userId: parsed.data.targetUserId },
      ]);
      res.status(201).json({ thread });
    } catch (error) {
      console.error('POST /api/dm/threads failed:', error);
      res.status(500).json({ error: 'Failed to start conversation.' });
    }
  });

  app.get('/api/dm/threads/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const threadId = parseIntId(req.params.id);
      if (!threadId) {
        res.status(400).json({ error: 'Invalid thread ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const membership = await db
        .select()
        .from(directThreadMembers)
        .where(and(eq(directThreadMembers.threadId, threadId), eq(directThreadMembers.userId, synced.user.id)))
        .limit(1);
      if (membership.length === 0) {
        res.status(403).json({ error: 'Access denied to this conversation.' });
        return;
      }
      const rows = await db
        .select({
          id: directMessages.id,
          threadId: directMessages.threadId,
          content: directMessages.content,
          createdAt: directMessages.createdAt,
          senderId: users.id,
          senderDisplayName: users.displayName,
          senderUsername: users.username,
          senderAvatarUrl: users.avatarUrl,
        })
        .from(directMessages)
        .innerJoin(users, eq(directMessages.senderId, users.id))
        .where(eq(directMessages.threadId, threadId))
        .orderBy(directMessages.createdAt);
      res.json({ messages: rows });
    } catch (error) {
      console.error('GET dm messages failed:', error);
      res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  app.post('/api/dm/threads/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const threadId = parseIntId(req.params.id);
      if (!threadId) {
        res.status(400).json({ error: 'Invalid thread ID.' });
        return;
      }
      const parsed = z.object({ content: z.string().trim().min(1).max(2000) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const membership = await db
        .select()
        .from(directThreadMembers)
        .where(and(eq(directThreadMembers.threadId, threadId), eq(directThreadMembers.userId, synced.user.id)))
        .limit(1);
      if (membership.length === 0) {
        res.status(403).json({ error: 'Access denied to this conversation.' });
        return;
      }

      const [created] = await db
        .insert(directMessages)
        .values({ threadId, senderId: synced.user.id, content: parsed.data.content })
        .returning();

      const payload = {
        ...created,
        senderDisplayName: synced.user.displayName,
        senderUsername: synced.user.username,
        senderAvatarUrl: synced.user.avatarUrl,
      };
      broadcastToRoom(`dm:${threadId}`, 'dm:message', payload);
      res.status(201).json({ message: payload });
    } catch (error) {
      console.error('POST dm message failed:', error);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  // Marketplace & AYT Design Market
  app.get('/api/marketplace', async (req, res) => {
    try {
      await ensurePlatformSeeded();
      const section = typeof req.query['section'] === 'string' ? req.query['section'] : undefined;
      const category = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
      const filters = [eq(marketplaceItems.status, 'published')];
      if (section && section !== 'all') filters.push(eq(marketplaceItems.section, section));
      if (category && category !== 'all') filters.push(eq(marketplaceItems.category, category));

      const rows = await db
        .select({
          id: marketplaceItems.id,
          slug: marketplaceItems.slug,
          title: marketplaceItems.title,
          description: marketplaceItems.description,
          category: marketplaceItems.category,
          section: marketplaceItems.section,
          currency: marketplaceItems.currency,
          price: marketplaceItems.price,
          previewGradient: marketplaceItems.previewGradient,
          license: marketplaceItems.license,
          downloadsCount: marketplaceItems.downloadsCount,
          createdAt: marketplaceItems.createdAt,
          sellerDisplayName: users.displayName,
          sellerUsername: users.username,
        })
        .from(marketplaceItems)
        .leftJoin(users, eq(marketplaceItems.sellerId, users.id))
        .where(and(...filters))
        .orderBy(desc(marketplaceItems.createdAt));
      res.json({ items: rows });
    } catch (error) {
      console.error('GET /api/marketplace failed:', error);
      res.status(500).json({ error: 'Failed to load catalog.' });
    }
  });

  const createListingSchema = z.object({
    title: z.string().trim().min(3).max(80),
    description: z.string().trim().min(10).max(500),
    category: z.enum(['banner', 'frame', 'country_bg', 'background', 'theme', 'overlay', 'template']),
    section: z.enum(['marketplace', 'design_market']).default('design_market'),
    currency: z.enum(['coins', 'diamonds']).default('coins'),
    price: z.number().int().min(0).max(100000),
    previewGradient: z.string().trim().max(120).optional(),
  });

  app.post('/api/marketplace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const parsed = createListingSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid listing details.' });
        return;
      }
      const slug = `${parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)}-${Date.now() % 100000}`;
      const [created] = await db
        .insert(marketplaceItems)
        .values({
          sellerId: synced.user.id,
          slug,
          title: parsed.data.title,
          description: parsed.data.description,
          category: parsed.data.category,
          section: parsed.data.section,
          currency: parsed.data.currency,
          price: parsed.data.price,
          previewGradient: parsed.data.previewGradient || 'from-violet-600 via-indigo-600 to-blue-500',
          status: 'published',
        })
        .returning();
      res.status(201).json({ item: created });
    } catch (error) {
      console.error('POST /api/marketplace failed:', error);
      res.status(500).json({ error: 'Failed to publish listing.' });
    }
  });

  // Bookmarks / User Library
  app.get('/api/bookmarks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const rows = await db
        .select()
        .from(bookmarks)
        .where(eq(bookmarks.userId, synced.user.id))
        .orderBy(desc(bookmarks.createdAt));
      res.json({ bookmarks: rows });
    } catch (error) {
      console.error('GET /api/bookmarks failed:', error);
      res.status(500).json({ error: 'Failed to load library.' });
    }
  });

  app.post('/api/bookmarks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          itemType: z.enum(['post', 'community', 'marketplace_item']),
          itemId: z.number().int().positive(),
          title: z.string().trim().min(1).max(160),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid bookmark request.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const existing = await db
        .select()
        .from(bookmarks)
        .where(
          and(
            eq(bookmarks.userId, synced.user.id),
            eq(bookmarks.itemType, parsed.data.itemType),
            eq(bookmarks.itemId, parsed.data.itemId),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
        res.json({ saved: false });
        return;
      }
      const [created] = await db
        .insert(bookmarks)
        .values({ userId: synced.user.id, ...parsed.data })
        .returning();
      res.status(201).json({ saved: true, bookmark: created });
    } catch (error) {
      console.error('POST /api/bookmarks failed:', error);
      res.status(500).json({ error: 'Failed to save item.' });
    }
  });

  app.delete('/api/bookmarks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid bookmark ID.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      await db.delete(bookmarks).where(and(eq(bookmarks.id, id), eq(bookmarks.userId, synced.user.id)));
      res.json({ deleted: true });
    } catch (error) {
      console.error('DELETE bookmark failed:', error);
      res.status(500).json({ error: 'Failed to remove item.' });
    }
  });

  // Notifications
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, synced.user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      res.json({ notifications: rows });
    } catch (error) {
      console.error('GET /api/notifications failed:', error);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, synced.user.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('POST read-all failed:', error);
      res.status(500).json({ error: 'Failed to update notifications.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntId(req.params.id);
      if (!id) return;
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, synced.user.id)));
      res.json({ ok: true });
    } catch (error) {
      console.error('PATCH notification failed:', error);
      res.status(500).json({ error: 'Failed to update notification.' });
    }
  });

  // Global search
  app.get('/api/search', async (req, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const type = typeof req.query['type'] === 'string' ? req.query['type'] : undefined;
      const results = await searchAll(q, type);
      res.json(results);
    } catch (error) {
      console.error('GET /api/search failed:', error);
      res.status(500).json({ error: 'Search failed. Please try again.' });
    }
  });

  // Reports
  app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          targetType: z.enum(['post', 'user', 'community', 'marketplace_item']),
          targetId: z.number().int().positive(),
          reason: z.string().trim().min(5).max(500),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide a brief reason for your report.' });
        return;
      }
      const synced = await syncUserFromReq(req);
      if (!synced) return;
      const [created] = await db
        .insert(reports)
        .values({ reporterId: synced.user.id, ...parsed.data })
        .returning();
      res.status(201).json({ report: created });
    } catch (error) {
      console.error('POST /api/reports failed:', error);
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  // Admin dashboard (RBAC protected)
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole('super_admin', 'admin', 'moderator'),
    async (_req, res) => {
      try {
        const overview = await getAdminOverview();
        res.json(overview);
      } catch (error) {
        console.error('GET /api/admin/overview failed:', error);
        res.status(500).json({ error: 'Failed to load administration overview.' });
      }
    },
  );

  app.patch(
    '/api/admin/modules/:id',
    requireAuth,
    requireRole('super_admin', 'admin'),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntId(req.params.id);
        if (!id) {
          res.status(400).json({ error: 'Invalid module ID.' });
          return;
        }
        const parsed = z
          .object({
            isEnabled: z.boolean().optional(),
            status: z.enum(['active', 'foundation', 'planned']).optional(),
          })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid update.' });
          return;
        }
        const [updated] = await db
          .update(platformModules)
          .set(parsed.data)
          .where(eq(platformModules.id, id))
          .returning();
        await db.insert(auditLogs).values({
          actorId: req.dbUser?.id ?? null,
          action: 'module.updated',
          entityType: 'platform_module',
          entityId: String(id),
          details: parsed.data,
        });
        res.json({ module: updated });
      } catch (error) {
        console.error('PATCH module failed:', error);
        res.status(500).json({ error: 'Failed to update module.' });
      }
    },
  );

  app.post(
    '/api/admin/announcements',
    requireAuth,
    requireRole('super_admin', 'admin'),
    async (req: AuthRequest, res) => {
      try {
        const parsed = z
          .object({
            title: z.string().trim().min(3).max(120),
            body: z.string().trim().min(5).max(1500),
            category: z.enum(['platform', 'release', 'community', 'architecture']).default('platform'),
            isPinned: z.boolean().default(false),
          })
          .safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Please complete the announcement title and message.' });
          return;
        }
        const [created] = await db
          .insert(announcements)
          .values({ ...parsed.data, authorId: req.dbUser?.id ?? null })
          .returning();
        await db.insert(auditLogs).values({
          actorId: req.dbUser?.id ?? null,
          action: 'announcement.created',
          entityType: 'announcement',
          entityId: String(created.id),
          details: { title: created.title },
        });
        res.status(201).json({ announcement: created });
      } catch (error) {
        console.error('POST announcement failed:', error);
        res.status(500).json({ error: 'Failed to publish announcement.' });
      }
    },
  );

  app.patch(
    '/api/admin/reports/:id',
    requireAuth,
    requireRole('super_admin', 'admin', 'moderator'),
    async (req: AuthRequest, res) => {
      try {
        const id = parseIntId(req.params.id);
        if (!id) return;
        const parsed = z.object({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']) }).safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid status.' });
          return;
        }
        const [updated] = await db
          .update(reports)
          .set({ status: parsed.data.status })
          .where(eq(reports.id, id))
          .returning();
        res.json({ report: updated });
      } catch (error) {
        console.error('PATCH report failed:', error);
        res.status(500).json({ error: 'Failed to update report.' });
      }
    },
  );

  // Mount Part 02, 03, 04, 05, 07, 08, 09, and 10 extended API routes
  registerPart2Routes(app);
  registerPart3Routes(app);
  registerPart4Routes(app);
  registerPart5Routes(app);
  registerPart7Routes(app);
  registerPart8Routes(app);
  registerPart9Routes(app);
  registerPart10Routes(app);
  registerPart11Routes(app);

  // Lazy non-blocking seed
  ensurePlatformSeeded().catch(() => {});

  const httpServer = http.createServer(app);
  initWebSocketHub(httpServer);

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AYT MNICH COMMUNITY server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Fatal server startup error:', error);
  process.exit(1);
});
