import crypto from 'node:crypto';
import type { Express, Request } from 'express';
import { z } from 'zod';
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  blockedUsers,
  bookmarks,
  communities,
  communityMembers,
  friendships,
  loginHistory,
  marketplaceItems,
  marketplaceOrders,
  notifications,
  postComments,
  postLikes,
  posts,
  profileAchievements,
  savedProfileDesigns,
  userAchievements,
  userFollowers,
  userMedia,
  userSessions,
  users,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';

// Lightweight sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: Request, bucket: string, maxRequests: number, windowMs: number): boolean {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? 'local').split(',')[0].trim();
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) return false;
  existing.count += 1;
  return true;
}

const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'official',
  'ayt', 'aytmnich', 'moderator', 'mod', 'staff', 'api', 'auth', 'settings',
  'profile', 'login', 'register', 'signup', 'signin', 'messages', 'feed',
]);

function safeHttpUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseDeviceLabel(ua: string): string {
  const s = ua.toLowerCase();
  const os = s.includes('iphone') ? 'iPhone'
    : s.includes('ipad') ? 'iPad'
      : s.includes('android') ? 'Android'
        : s.includes('mac') ? 'macOS'
          : s.includes('windows') ? 'Windows'
            : s.includes('linux') ? 'Linux'
              : 'Device';
  const browser = s.includes('edg/') ? 'Edge'
    : s.includes('chrome/') ? 'Chrome'
      : s.includes('firefox/') ? 'Firefox'
        : s.includes('safari/') ? 'Safari'
          : 'Browser';
  return `${browser} on ${os}`;
}

function maskIp(req: Request): string {
  const raw = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  if (!raw) return 'unknown';
  if (raw.includes('.')) {
    const parts = raw.split('.');
    return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : 'masked';
  }
  return `${raw.slice(0, 8)}…`;
}

// Validate image magic bytes from decoded base64 buffer
function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

const ACHIEVEMENT_CATALOG = [
  { code: 'pioneer', name: 'Community Pioneer', description: 'Created an AYT MNICH COMMUNITY account.', category: 'participation', iconKey: 'sparkles', points: 10, criteriaType: 'account_created', criteriaThreshold: 1 },
  { code: 'first_post', name: 'First Voice', description: 'Published your first permanent post.', category: 'creativity', iconKey: 'feather', points: 20, criteriaType: 'posts_count', criteriaThreshold: 1 },
  { code: 'prolific_writer', name: 'Storyteller', description: 'Published 5 or more community posts.', category: 'creativity', iconKey: 'book', points: 50, criteriaType: 'posts_count', criteriaThreshold: 5 },
  { code: 'first_friend', name: 'Connected', description: 'Added your first friend on the platform.', category: 'social', iconKey: 'users', points: 20, criteriaType: 'friends_count', criteriaThreshold: 1 },
  { code: 'social_circle', name: 'Circle Builder', description: 'Connected with 5 or more friends.', category: 'social', iconKey: 'heart', points: 50, criteriaType: 'friends_count', criteriaThreshold: 5 },
  { code: 'rising_star', name: 'Rising Presence', description: 'Reached 5 followers.', category: 'social', iconKey: 'star', points: 40, criteriaType: 'followers_count', criteriaThreshold: 5 },
  { code: 'community_member', name: 'Guild Member', description: 'Joined your first community or server.', category: 'community', iconKey: 'globe', points: 15, criteriaType: 'communities_count', criteriaThreshold: 1 },
  { code: 'community_explorer', name: 'Atlas Explorer', description: 'Joined 3 or more communities or servers.', category: 'community', iconKey: 'compass', points: 45, criteriaType: 'communities_count', criteriaThreshold: 3 },
  { code: 'gamer_ready', name: 'Player One', description: 'Set your self-declared gaming status.', category: 'gaming', iconKey: 'gamepad', points: 15, criteriaType: 'gaming_status', criteriaThreshold: 1 },
  { code: 'style_architect', name: 'Style Architect', description: 'Customized your bio and profile design.', category: 'creator', iconKey: 'palette', points: 25, criteriaType: 'profile_customized', criteriaThreshold: 1 },
  { code: 'market_patron', name: 'Design Patron', description: 'Completed your first Marketplace order.', category: 'marketplace', iconKey: 'shopping', points: 30, criteriaType: 'orders_count', criteriaThreshold: 1 },
  { code: 'founding_season', name: 'Founding Era', description: 'Participated during the Founding Era launch.', category: 'events', iconKey: 'award', points: 35, criteriaType: 'account_created', criteriaThreshold: 1 },
];

let achievementsSeeded = false;
async function ensureAchievementsSeeded() {
  if (achievementsSeeded) return;
  for (const a of ACHIEVEMENT_CATALOG) {
    await db
      .insert(profileAchievements)
      .values(a)
      .onConflictDoNothing({ target: profileAchievements.code });
  }
  achievementsSeeded = true;
}

export async function evaluateUserAchievements(userId: number) {
  await ensureAchievementsSeeded();
  const [userRow] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!userRow) return [];

  const [countsRes, allAchievements, alreadyEarned] = await Promise.all([
    db.execute(sql`
      SELECT
        (SELECT count(*)::int FROM posts WHERE author_id = ${userId}) AS posts_count,
        (SELECT count(*)::int FROM friendships WHERE status = 'accepted' AND (requester_id = ${userId} OR addressee_id = ${userId})) AS friends_count,
        (SELECT count(*)::int FROM community_members WHERE user_id = ${userId}) AS communities_count,
        (SELECT count(*)::int FROM marketplace_orders WHERE buyer_id = ${userId}) AS orders_count,
        (SELECT count(*)::int FROM user_followers WHERE following_id = ${userId} AND status = 'accepted') AS followers_count
    `),
    db.select().from(profileAchievements),
    db.select({ achievementId: userAchievements.achievementId }).from(userAchievements).where(eq(userAchievements.userId, userId)),
  ]);

  const counts = (countsRes.rows[0] ?? {}) as Record<string, number>;
  const earnedIds = new Set(alreadyEarned.map((r) => r.achievementId));

  const metrics: Record<string, number> = {
    account_created: 1,
    posts_count: Number(counts.posts_count ?? 0),
    friends_count: Number(counts.friends_count ?? 0),
    communities_count: Number(counts.communities_count ?? 0),
    orders_count: Number(counts.orders_count ?? 0),
    followers_count: Number(counts.followers_count ?? 0),
    gaming_status: userRow.gamingStatus && userRow.gamingStatus.trim().length > 0 ? 1 : 0,
    profile_customized: userRow.bio && userRow.bio.trim().length > 0 ? 1 : 0,
  };

  for (const ach of allAchievements) {
    if (earnedIds.has(ach.id)) continue;
    if ((metrics[ach.criteriaType] ?? 0) >= ach.criteriaThreshold) {
      await db
        .insert(userAchievements)
        .values({ userId, achievementId: ach.id })
        .onConflictDoNothing();
      earnedIds.add(ach.id);
    }
  }

  return db
    .select({
      id: profileAchievements.id,
      code: profileAchievements.code,
      name: profileAchievements.name,
      description: profileAchievements.description,
      category: profileAchievements.category,
      iconKey: profileAchievements.iconKey,
      points: profileAchievements.points,
      unlockedAt: userAchievements.unlockedAt,
    })
    .from(userAchievements)
    .innerJoin(profileAchievements, eq(userAchievements.achievementId, profileAchievements.id))
    .where(eq(userAchievements.userId, userId))
    .orderBy(desc(userAchievements.unlockedAt));
}

async function getDbUser(req: AuthRequest) {
  if (!req.user) return null;
  const [found] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return found ?? null;
}

function sanitizePublicUser(u: typeof users.$inferSelect, options: { showEmail?: boolean; showStatus?: boolean; showGaming?: boolean } = {}) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: options.showEmail ? u.email : undefined,
    avatarUrl: u.avatarUrl,
    bannerUrl: u.bannerUrl,
    bio: u.bio,
    role: u.role,
    isVerified: u.isVerified,
    isFounder: u.isFounder,
    country: u.country,
    language: u.language,
    profileFrame: u.profileFrame,
    countryBg: u.countryBg,
    profileDesign: u.profileDesign ?? {},
    statusMode: options.showStatus === false ? 'offline' : u.statusMode === 'invisible' ? 'offline' : u.statusMode,
    customStatus: options.showStatus === false ? '' : u.customStatus,
    gamingStatus: options.showGaming === false ? '' : u.gamingStatus,
    favoriteGames: options.showGaming === false ? [] : u.favoriteGames ?? [],
    interests: u.interests ?? [],
    socialLinks: u.socialLinks ?? {},
    isPrivate: u.isPrivate,
    createdAt: u.createdAt,
    lastSeenAt: u.lastSeenAt,
  };
}

export function registerPart3Routes(app: Express): void {
  ensureAchievementsSeeded().catch(() => {});

  // Username availability check (rate limited)
  app.get('/api/auth/check-username', async (req, res) => {
    if (!checkRateLimit(req, 'username-check', 30, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const raw = String(req.query['username'] ?? '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(raw)) {
      res.json({ available: false, reason: 'Use 3–24 lowercase letters, numbers, or underscores.' });
      return;
    }
    if (RESERVED_USERNAMES.has(raw)) {
      res.json({ available: false, reason: 'This username is reserved.' });
      return;
    }
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.username, raw)).limit(1);
    res.json({ available: existing.length === 0, reason: existing.length === 0 ? 'Username is available.' : 'Already taken.' });
  });

  // Complete registration details after Firebase creates credential
  app.post('/api/auth/complete-registration', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!checkRateLimit(req, 'complete-reg', 10, 60_000)) {
        res.status(429).json({ error: 'Too many attempts. Please wait a minute.' });
        return;
      }
      const schema = z.object({
        username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/, 'Invalid username format.'),
        displayName: z.string().trim().min(2).max(50).optional(),
        dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Please provide your date of birth.'),
        termsAccepted: z.literal(true, { message: 'You must accept the Terms of Service.' }),
        bio: z.string().trim().max(400).optional(),
        country: z.string().trim().max(60).optional(),
        language: z.enum(['en', 'ar', 'fr', 'es']).optional(),
        interests: z.array(z.string().trim().max(30)).max(12).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration data.' });
        return;
      }
      const data = parsed.data;
      if (RESERVED_USERNAMES.has(data.username)) {
        res.status(400).json({ error: 'That username is reserved.' });
        return;
      }
      // Enforce minimum age 13
      const dob = new Date(data.dateOfBirth);
      const ageYears = (Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000);
      if (Number.isNaN(dob.getTime()) || ageYears < 13 || ageYears > 120) {
        res.status(400).json({ error: 'You must be at least 13 years old to register.' });
        return;
      }

      const me = await getDbUser(req);
      if (!me) {
        res.status(404).json({ error: 'Account record not initialized.' });
        return;
      }
      const taken = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.username, data.username), ne(users.id, me.id)))
        .limit(1);
      if (taken.length > 0) {
        res.status(409).json({ error: 'Username is already taken.' });
        return;
      }

      const [updated] = await db
        .update(users)
        .set({
          username: data.username,
          displayName: data.displayName || me.displayName,
          dateOfBirth: data.dateOfBirth,
          termsAcceptedAt: new Date(),
          bio: data.bio ?? me.bio,
          country: data.country ?? me.country,
          language: data.language ?? me.language,
          interests: data.interests ?? me.interests,
          onboardingCompleted: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, me.id))
        .returning();

      await evaluateUserAchievements(me.id);
      await db.insert(auditLogs).values({
        actorId: me.id,
        action: 'user.profile_registered',
        entityType: 'user',
        entityId: String(me.id),
        details: { username: updated.username },
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('POST /api/auth/complete-registration failed:', error);
      res.status(500).json({ error: 'Registration completion failed.' });
    }
  });

  // Record session & login history (detects suspicious new devices)
  app.post('/api/auth/session', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      const method = typeof req.body?.method === 'string' ? req.body.method.slice(0, 24) : 'firebase';
      const existingToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
      const ua = String(req.headers['user-agent'] ?? '').slice(0, 240);
      const deviceLabel = parseDeviceLabel(ua);
      const ipHint = maskIp(req);

      if (existingToken && existingToken.length >= 24) {
        const [active] = await db
          .select()
          .from(userSessions)
          .where(and(eq(userSessions.userId, me.id), eq(userSessions.sessionToken, existingToken)))
          .limit(1);
        if (active) {
          if (!active.isActive) {
            res.status(401).json({ error: 'This session was revoked.', revoked: true });
            return;
          }
          await db
            .update(userSessions)
            .set({ lastActiveAt: new Date() })
            .where(eq(userSessions.id, active.id));
          res.json({ sessionToken: active.sessionToken, sessionId: active.id, revoked: false });
          return;
        }
      }

      // Check whether this device label was seen before
      const prevLogins = await db
        .select({ deviceLabel: loginHistory.deviceLabel })
        .from(loginHistory)
        .where(eq(loginHistory.userId, me.id))
        .limit(20);
      const isSuspicious = prevLogins.length > 0 && !prevLogins.some((p) => p.deviceLabel === deviceLabel);

      const sessionToken = crypto.randomBytes(24).toString('hex');
      const [created] = await db
        .insert(userSessions)
        .values({ userId: me.id, sessionToken, deviceLabel, userAgent: ua, ipHint, isActive: true, isSuspicious })
        .returning();

      await db.insert(loginHistory).values({
        userId: me.id,
        deviceLabel,
        userAgent: ua,
        ipHint,
        method,
        isSuspicious,
      });

      if (isSuspicious) {
        await db.insert(notifications).values({
          userId: me.id,
          type: 'security',
          title: 'New device sign-in detected',
          body: `Your account signed in from ${deviceLabel} (${ipHint}). Review active sessions in Security settings.`,
          linkPath: '/settings?section=security',
        });
      }

      res.status(201).json({ sessionToken, sessionId: created.id, isSuspicious, revoked: false });
    } catch (error) {
      console.error('POST /api/auth/session failed:', error);
      res.status(500).json({ error: 'Could not register session.' });
    }
  });

  app.get('/api/auth/sessions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const [sessions, history] = await Promise.all([
        db.select({
          id: userSessions.id,
          deviceLabel: userSessions.deviceLabel,
          ipHint: userSessions.ipHint,
          isActive: userSessions.isActive,
          isSuspicious: userSessions.isSuspicious,
          createdAt: userSessions.createdAt,
          lastActiveAt: userSessions.lastActiveAt,
          sessionToken: userSessions.sessionToken,
        }).from(userSessions).where(eq(userSessions.userId, me.id)).orderBy(desc(userSessions.lastActiveAt)).limit(20),
        db.select().from(loginHistory).where(eq(loginHistory.userId, me.id)).orderBy(desc(loginHistory.createdAt)).limit(25),
      ]);
      const currentToken = String(req.headers['x-ayt-session'] ?? '');
      res.json({
        sessions: sessions.map((s) => ({
          id: s.id,
          deviceLabel: s.deviceLabel,
          ipHint: s.ipHint,
          isActive: s.isActive,
          isSuspicious: s.isSuspicious,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          isCurrent: Boolean(currentToken && s.sessionToken === currentToken),
        })),
        history,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load sessions.' });
    }
  });

  app.delete('/api/auth/sessions/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db
      .update(userSessions)
      .set({ isActive: false })
      .where(and(eq(userSessions.id, id), eq(userSessions.userId, me.id)));
    res.json({ revoked: true });
  });

  app.post('/api/auth/sessions/revoke-others', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const currentToken = String(req.headers['x-ayt-session'] ?? '');
    if (currentToken) {
      await db
        .update(userSessions)
        .set({ isActive: false })
        .where(and(eq(userSessions.userId, me.id), ne(userSessions.sessionToken, currentToken)));
    } else {
      await db.update(userSessions).set({ isActive: false }).where(eq(userSessions.userId, me.id));
    }
    res.json({ revokedOthers: true });
  });

  // Soft-delete & recover account
  app.post('/api/account/delete', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    await db
      .update(users)
      .set({ deletedAt: new Date(), statusMode: 'offline', updatedAt: new Date() })
      .where(eq(users.id, me.id));
    await db.update(userSessions).set({ isActive: false }).where(eq(userSessions.userId, me.id));
    await db.insert(auditLogs).values({
      actorId: me.id,
      action: 'account.soft_deleted',
      entityType: 'user',
      entityId: String(me.id),
      details: {},
    });
    res.json({ deleted: true });
  });

  app.post('/api/account/recover', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    await db
      .update(users)
      .set({ deletedAt: null, statusMode: 'online', updatedAt: new Date() })
      .where(eq(users.id, me.id));
    await db.insert(auditLogs).values({
      actorId: me.id,
      action: 'account.recovered',
      entityType: 'user',
      entityId: String(me.id),
      details: {},
    });
    res.json({ recovered: true });
  });

  // Full Privacy-Enforced Profile Endpoint (13 tabs)
  app.get('/api/profile/:username', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const targetUsername = req.params.username.trim().toLowerCase();
      const [target] = await db
        .select()
        .from(users)
        .where(ilike(users.username, targetUsername))
        .limit(1);
      if (!target || target.deletedAt) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      const viewer = await getDbUser(req);
      const isSelf = Boolean(viewer && viewer.id === target.id);
      const isAdmin = Boolean(viewer && ['super_admin', 'admin', 'moderator'].includes(viewer.role));

      // Check block status
      let isBlocked = false;
      if (viewer && !isSelf) {
        const blk = await db
          .select({ id: blockedUsers.id })
          .from(blockedUsers)
          .where(
            or(
              and(eq(blockedUsers.blockerId, viewer.id), eq(blockedUsers.blockedId, target.id)),
              and(eq(blockedUsers.blockerId, target.id), eq(blockedUsers.blockedId, viewer.id)),
            ),
          )
          .limit(1);
        isBlocked = blk.length > 0;
      }

      // Check follow & friendship
      let isFollowing = false;
      let followStatus: string | null = null;
      let friendshipStatus: string | null = null;
      let friendshipId: number | null = null;
      let isFriend = false;
      if (viewer && !isSelf) {
        const [fRow, frRow] = await Promise.all([
          db
            .select()
            .from(userFollowers)
            .where(and(eq(userFollowers.followerId, viewer.id), eq(userFollowers.followingId, target.id)))
            .limit(1),
          db
            .select()
            .from(friendships)
            .where(
              or(
                and(eq(friendships.requesterId, viewer.id), eq(friendships.addresseeId, target.id)),
                and(eq(friendships.requesterId, target.id), eq(friendships.addresseeId, viewer.id)),
              ),
            )
            .limit(1),
        ]);
        if (fRow[0]) {
          followStatus = fRow[0].status;
          isFollowing = fRow[0].status === 'accepted';
        }
        if (frRow[0]) {
          friendshipId = frRow[0].id;
          friendshipStatus = frRow[0].status;
          isFriend = frRow[0].status === 'accepted';
        }
      }

      const prefs = target.privacyPrefs ?? {};
      const profileVis = String(prefs.profileVisibility ?? (target.isPrivate ? 'private' : 'public'));
      const canViewFull =
        isSelf || isAdmin || (!isBlocked && (profileVis === 'public' || (profileVis === 'friends' && isFriend) || isFollowing));

      const showStatus = isSelf || isAdmin || (canViewFull && prefs.showOnlineStatus !== false);
      const showGaming = isSelf || isAdmin || (canViewFull && prefs.showGamingActivity !== false);
      const canViewFollowers = isSelf || isAdmin || (canViewFull && prefs.followersVisibility !== 'private');
      const canViewFriends = isSelf || isAdmin || (canViewFull && prefs.friendsVisibility !== 'private');

      // Base counts
      const countsRes = await db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM user_followers WHERE following_id = ${target.id} AND status = 'accepted') AS followers_count,
          (SELECT count(*)::int FROM user_followers WHERE follower_id = ${target.id} AND status = 'accepted') AS following_count,
          (SELECT count(*)::int FROM friendships WHERE status = 'accepted' AND (requester_id = ${target.id} OR addressee_id = ${target.id})) AS friends_count,
          (SELECT count(*)::int FROM posts WHERE author_id = ${target.id}) AS posts_count,
          (SELECT count(*)::int FROM community_members WHERE user_id = ${target.id}) AS communities_count
      `);
      const statsRow = (countsRes.rows[0] ?? {}) as Record<string, number>;

      const achievements = await evaluateUserAchievements(target.id);

      let userPosts: Array<typeof posts.$inferSelect> = [];
      let photos: Array<{ id: number; dataUrl: string; caption: string | null; createdAt: Date }> = [];
      let likes: Array<{ id: number; title: string | null; content: string; createdAt: Date }> = [];
      let comments: Array<{ id: number; content: string; postId: number; createdAt: Date }> = [];
      let saved: Array<typeof bookmarks.$inferSelect> = [];
      let joinedCommunities: Array<typeof communities.$inferSelect> = [];
      let listings: Array<typeof marketplaceItems.$inferSelect> = [];
      let followerList: Array<{ id: number; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean }> = [];
      let followingList: Array<{ id: number; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean }> = [];

      if (canViewFull) {
        const [pRows, mediaRows, likeRows, commRows, cMemRows, listRows] = await Promise.all([
          db.select().from(posts).where(eq(posts.authorId, target.id)).orderBy(desc(posts.createdAt)).limit(30),
          db.select({ id: userMedia.id, dataUrl: userMedia.dataUrl, caption: userMedia.caption, createdAt: userMedia.createdAt })
            .from(userMedia)
            .where(and(eq(userMedia.userId, target.id), eq(userMedia.mediaType, 'photo')))
            .orderBy(desc(userMedia.createdAt))
            .limit(24),
          db.select({ id: posts.id, title: posts.title, content: posts.content, createdAt: postLikes.createdAt })
            .from(postLikes)
            .innerJoin(posts, eq(postLikes.postId, posts.id))
            .where(eq(postLikes.userId, target.id))
            .orderBy(desc(postLikes.createdAt))
            .limit(20),
          db.select({ id: postComments.id, content: postComments.content, postId: postComments.postId, createdAt: postComments.createdAt })
            .from(postComments)
            .where(eq(postComments.authorId, target.id))
            .orderBy(desc(postComments.createdAt))
            .limit(20),
          db.select({ community: communities })
            .from(communityMembers)
            .innerJoin(communities, eq(communityMembers.communityId, communities.id))
            .where(eq(communityMembers.userId, target.id))
            .limit(20),
          db.select().from(marketplaceItems).where(eq(marketplaceItems.sellerId, target.id)).orderBy(desc(marketplaceItems.createdAt)).limit(20),
        ]);
        userPosts = pRows;
        photos = mediaRows;
        likes = likeRows;
        comments = commRows;
        joinedCommunities = cMemRows.map((r) => r.community);
        listings = listRows;

        if (isSelf) {
          saved = await db.select().from(bookmarks).where(eq(bookmarks.userId, target.id)).orderBy(desc(bookmarks.createdAt)).limit(30);
        }
        if (canViewFollowers) {
          followerList = await db
            .select({ id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl, isVerified: users.isVerified })
            .from(userFollowers)
            .innerJoin(users, eq(userFollowers.followerId, users.id))
            .where(and(eq(userFollowers.followingId, target.id), eq(userFollowers.status, 'accepted')))
            .limit(30);
          followingList = await db
            .select({ id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl, isVerified: users.isVerified })
            .from(userFollowers)
            .innerJoin(users, eq(userFollowers.followingId, users.id))
            .where(and(eq(userFollowers.followerId, target.id), eq(userFollowers.status, 'accepted')))
            .limit(30);
        }
      }

      res.json({
        user: sanitizePublicUser(target, { showEmail: isSelf, showStatus, showGaming }),
        canViewFull,
        isSelf,
        relationship: { isFollowing, followStatus, friendshipStatus, friendshipId, isFriend, isBlocked },
        privacy: { canViewFollowers, canViewFriends, showStatus, showGaming },
        stats: {
          followers: Number(statsRow.followers_count ?? 0),
          following: Number(statsRow.following_count ?? 0),
          friends: Number(statsRow.friends_count ?? 0),
          posts: Number(statsRow.posts_count ?? 0),
          communities: Number(statsRow.communities_count ?? 0),
          achievementsPoints: achievements.reduce((sum, a) => sum + a.points, 0),
        },
        tabs: {
          posts: userPosts,
          photos,
          likes,
          comments,
          saved,
          communities: joinedCommunities.filter((c) => c.communityType !== 'server'),
          servers: joinedCommunities.filter((c) => c.communityType === 'server'),
          achievements,
          marketplace: listings,
          followers: followerList,
          following: followingList,
        },
      });
    } catch (error) {
      console.error('GET /api/profile/:username failed:', error);
      res.status(500).json({ error: 'Unable to load profile.' });
    }
  });

  // Update own profile, design config, status, privacy, and optional username change
  app.patch('/api/profile/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!checkRateLimit(req, 'profile-update', 25, 60_000)) {
        res.status(429).json({ error: 'Too many updates. Please wait a moment.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;

      const schema = z.object({
        displayName: z.string().trim().min(2).max(50).optional(),
        username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/).optional(),
        bio: z.string().trim().max(500).optional(),
        country: z.string().trim().max(60).optional(),
        statusMode: z.enum(['online', 'idle', 'dnd', 'invisible', 'offline']).optional(),
        customStatus: z.string().trim().max(80).optional(),
        gamingStatus: z.string().trim().max(80).optional(),
        favoriteGames: z.array(z.string().trim().max(40)).max(16).optional(),
        interests: z.array(z.string().trim().max(30)).max(16).optional(),
        socialLinks: z.record(z.string(), z.string().max(200)).optional(),
        profileFrame: z.string().trim().max(40).optional(),
        countryBg: z.string().trim().max(40).optional(),
        isPrivate: z.boolean().optional(),
        privacyPrefs: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
        profileDesign: z.record(z.string(), z.unknown()).optional(),
        avatarUrl: z.string().max(2_200_000).nullable().optional(),
        bannerUrl: z.string().max(2_200_000).nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update.' });
        return;
      }
      const d = parsed.data;
      const updatePatch: Record<string, unknown> = { updatedAt: new Date() };

      if (d.displayName !== undefined) updatePatch.displayName = d.displayName;
      if (d.bio !== undefined) updatePatch.bio = d.bio;
      if (d.country !== undefined) updatePatch.country = d.country;
      if (d.statusMode !== undefined) updatePatch.statusMode = d.statusMode;
      if (d.customStatus !== undefined) updatePatch.customStatus = d.customStatus;
      if (d.gamingStatus !== undefined) updatePatch.gamingStatus = d.gamingStatus;
      if (d.favoriteGames !== undefined) updatePatch.favoriteGames = d.favoriteGames;
      if (d.interests !== undefined) updatePatch.interests = d.interests;
      if (d.profileFrame !== undefined) updatePatch.profileFrame = d.profileFrame;
      if (d.countryBg !== undefined) updatePatch.countryBg = d.countryBg;
      if (d.isPrivate !== undefined) updatePatch.isPrivate = d.isPrivate;
      if (d.privacyPrefs !== undefined) updatePatch.privacyPrefs = { ...(me.privacyPrefs ?? {}), ...d.privacyPrefs };
      if (d.profileDesign !== undefined) updatePatch.profileDesign = d.profileDesign;

      if (d.socialLinks !== undefined) {
        const cleanedLinks: Record<string, string> = {};
        for (const [k, v] of Object.entries(d.socialLinks)) {
          const valid = safeHttpUrl(v);
          if (valid) cleanedLinks[k.slice(0, 24)] = valid;
        }
        updatePatch.socialLinks = cleanedLinks;
      }

      if (d.avatarUrl !== undefined) {
        updatePatch.avatarUrl = d.avatarUrl && (d.avatarUrl.startsWith('data:image/') || safeHttpUrl(d.avatarUrl))
          ? d.avatarUrl
          : null;
      }
      if (d.bannerUrl !== undefined) {
        updatePatch.bannerUrl = d.bannerUrl && (d.bannerUrl.startsWith('data:image/') || safeHttpUrl(d.bannerUrl))
          ? d.bannerUrl
          : null;
      }

      if (d.username && d.username !== me.username) {
        if (RESERVED_USERNAMES.has(d.username)) {
          res.status(400).json({ error: 'That username is reserved.' });
          return;
        }
        if (me.usernameChangedAt && Date.now() - me.usernameChangedAt.getTime() < 14 * 24 * 3600 * 1000) {
          res.status(429).json({ error: 'Usernames can only be changed once every 14 days.' });
          return;
        }
        const exists = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.username, d.username), ne(users.id, me.id)))
          .limit(1);
        if (exists.length > 0) {
          res.status(409).json({ error: 'That username is already taken.' });
          return;
        }
        updatePatch.username = d.username;
        updatePatch.usernameChangedAt = new Date();
      }

      const [updated] = await db.update(users).set(updatePatch).where(eq(users.id, me.id)).returning();
      await evaluateUserAchievements(me.id);
      await db.insert(auditLogs).values({
        actorId: me.id,
        action: 'profile.updated',
        entityType: 'user',
        entityId: String(me.id),
        details: { fields: Object.keys(updatePatch) },
      });
      res.json({ user: updated });
    } catch (error) {
      console.error('PATCH /api/profile/me failed:', error);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  // Saved Profile Designs
  app.get('/api/profile/designs', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const rows = await db
      .select()
      .from(savedProfileDesigns)
      .where(eq(savedProfileDesigns.userId, me.id))
      .orderBy(desc(savedProfileDesigns.createdAt));
    res.json({ designs: rows });
  });

  app.post('/api/profile/designs', requireAuth, async (req: AuthRequest, res) => {
    const parsed = z.object({
      name: z.string().trim().min(2).max(40),
      config: z.record(z.string(), z.unknown()),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please name your saved design.' });
      return;
    }
    const me = await getDbUser(req);
    if (!me) return;
    const [created] = await db
      .insert(savedProfileDesigns)
      .values({ userId: me.id, name: parsed.data.name, config: parsed.data.config })
      .returning();
    res.status(201).json({ design: created });
  });

  app.delete('/api/profile/designs/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db
      .delete(savedProfileDesigns)
      .where(and(eq(savedProfileDesigns.id, id), eq(savedProfileDesigns.userId, me.id)));
    res.json({ deleted: true });
  });

  // Secure Media Upload (JPEG / PNG / WEBP with magic bytes + size limit)
  app.post('/api/media/upload', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!checkRateLimit(req, 'media-upload', 12, 60_000)) {
        res.status(429).json({ error: 'Upload limit reached. Please wait a minute.' });
        return;
      }
      const parsed = z.object({
        mediaType: z.enum(['avatar', 'banner', 'photo']),
        dataUrl: z.string().min(30).max(2_200_000),
        caption: z.string().trim().max(160).optional(),
        setAsCurrent: z.boolean().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }
      const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(parsed.data.dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are accepted.' });
        return;
      }
      const mimeType = match[1];
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 1.5 * 1024 * 1024) {
        res.status(413).json({ error: 'Image must be 1.5 MB or smaller after resizing.' });
        return;
      }
      if (!verifyImageMagicBytes(buffer, mimeType)) {
        res.status(400).json({ error: 'Image signature validation failed.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;

      const [saved] = await db
        .insert(userMedia)
        .values({
          userId: me.id,
          mediaType: parsed.data.mediaType,
          dataUrl: parsed.data.dataUrl,
          mimeType,
          sizeBytes: buffer.length,
          caption: parsed.data.caption ?? '',
        })
        .returning();

      if (parsed.data.setAsCurrent) {
        if (parsed.data.mediaType === 'avatar') {
          await db.update(users).set({ avatarUrl: parsed.data.dataUrl, updatedAt: new Date() }).where(eq(users.id, me.id));
        } else if (parsed.data.mediaType === 'banner') {
          await db.update(users).set({ bannerUrl: parsed.data.dataUrl, updatedAt: new Date() }).where(eq(users.id, me.id));
        }
      }

      res.status(201).json({ media: { id: saved.id, mediaType: saved.mediaType, dataUrl: saved.dataUrl, sizeBytes: saved.sizeBytes } });
    } catch (error) {
      console.error('POST /api/media/upload failed:', error);
      res.status(500).json({ error: 'Media upload failed.' });
    }
  });

  app.get('/api/media/mine', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const rows = await db
      .select({ id: userMedia.id, mediaType: userMedia.mediaType, dataUrl: userMedia.dataUrl, caption: userMedia.caption, createdAt: userMedia.createdAt })
      .from(userMedia)
      .where(eq(userMedia.userId, me.id))
      .orderBy(desc(userMedia.createdAt))
      .limit(30);
    res.json({ media: rows });
  });

  app.delete('/api/media/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(userMedia).where(and(eq(userMedia.id, id), eq(userMedia.userId, me.id)));
    res.json({ deleted: true });
  });

  // Follow / Unfollow + Private Account Requests
  app.post('/api/users/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetId = parseId(req.params.id);
      if (!targetId) return;
      const me = await getDbUser(req);
      if (!me || me.id === targetId) {
        res.status(400).json({ error: 'Cannot follow yourself.' });
        return;
      }
      const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const status = target.isPrivate ? 'pending' : 'accepted';
      await db
        .insert(userFollowers)
        .values({ followerId: me.id, followingId: targetId, status })
        .onConflictDoNothing();

      await db.insert(notifications).values({
        userId: targetId,
        actorId: me.id,
        type: 'follow',
        title: status === 'pending' ? `${me.displayName} requested to follow you` : `${me.displayName} started following you`,
        body: `@${me.username}`,
        linkPath: `/profile/${me.username}`,
      });
      await evaluateUserAchievements(targetId);
      res.status(201).json({ status, isFollowing: status === 'accepted' });
    } catch {
      res.status(500).json({ error: 'Unable to follow user.' });
    }
  });

  app.delete('/api/users/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    const targetId = parseId(req.params.id);
    if (!targetId) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db
      .delete(userFollowers)
      .where(and(eq(userFollowers.followerId, me.id), eq(userFollowers.followingId, targetId)));
    res.json({ isFollowing: false, status: null });
  });

  app.get('/api/follow-requests', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const rows = await db
      .select({
        id: userFollowers.id,
        followerId: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        createdAt: userFollowers.createdAt,
      })
      .from(userFollowers)
      .innerJoin(users, eq(userFollowers.followerId, users.id))
      .where(and(eq(userFollowers.followingId, me.id), eq(userFollowers.status, 'pending')))
      .orderBy(desc(userFollowers.createdAt));
    res.json({ requests: rows });
  });

  app.post('/api/follow-requests/:id/respond', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const action = req.body?.action === 'accept' ? 'accept' : 'reject';
    const me = await getDbUser(req);
    if (!me) return;
    if (action === 'accept') {
      await db
        .update(userFollowers)
        .set({ status: 'accepted' })
        .where(and(eq(userFollowers.id, id), eq(userFollowers.followingId, me.id)));
      await evaluateUserAchievements(me.id);
    } else {
      await db
        .delete(userFollowers)
        .where(and(eq(userFollowers.id, id), eq(userFollowers.followingId, me.id)));
    }
    res.json({ action });
  });

  app.get('/api/achievements/catalog', async (_req, res) => {
    await ensureAchievementsSeeded();
    const list = await db.select().from(profileAchievements);
    res.json({ achievements: list });
  });
}
