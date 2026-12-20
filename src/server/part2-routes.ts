import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  blockedUsers,
  bookmarks,
  cartItems,
  communities,
  communityEvents,
  communityMembers,
  communityRoles,
  friendships,
  listPosts,
  marketplaceItems,
  marketplaceOrders,
  notifications,
  pinnedItems,
  pollVotes,
  postPolls,
  posts,
  recentSearches,
  recentVisits,
  users,
  walletTransactions,
  wallets,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getDbUser(req: AuthRequest) {
  if (!req.user) return null;
  const [found] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return found ?? null;
}

export function registerPart2Routes(app: Express): void {
  // Personalized Home Dashboard aggregate
  app.get('/api/dashboard', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      const [recentPosts, recommendedCommunities, recentMembers, catalogRecs] = await Promise.all([
        listPosts(me?.id ?? null, 'all', { sort: 'newest', limit: 6 }),
        db
          .select()
          .from(communities)
          .where(eq(communities.isPublic, true))
          .orderBy(desc(communities.isOfficial), desc(communities.memberCount))
          .limit(6),
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            profileFrame: users.profileFrame,
            gamingStatus: users.gamingStatus,
            isVerified: users.isVerified,
            lastSeenAt: users.lastSeenAt,
          })
          .from(users)
          .orderBy(desc(users.lastSeenAt))
          .limit(8),
        db
          .select()
          .from(marketplaceItems)
          .where(eq(marketplaceItems.status, 'published'))
          .orderBy(desc(marketplaceItems.createdAt))
          .limit(4),
      ]);

      // Trending hashtags computed from actual posts
      const tagCounts = new Map<string, number>();
      const tagRows = await db.select({ tags: posts.tags }).from(posts).limit(100);
      for (const row of tagRows) {
        if (Array.isArray(row.tags)) {
          for (const t of row.tags) {
            const clean = String(t).trim().toLowerCase();
            if (clean) tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
          }
        }
      }
      const trendingTags = Array.from(tagCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([tag, count]) => ({ tag, count }));

      let pinned: Array<typeof pinnedItems.$inferSelect> = [];
      let visits: Array<typeof recentVisits.$inferSelect> = [];
      let recentNotifs: Array<typeof notifications.$inferSelect> = [];
      let savedShortcuts: Array<typeof bookmarks.$inferSelect> = [];
      let friendsCount = 0;

      if (me) {
        const [pRows, vRows, nRows, bRows, fRows] = await Promise.all([
          db.select().from(pinnedItems).where(eq(pinnedItems.userId, me.id)).orderBy(desc(pinnedItems.createdAt)).limit(12),
          db.select().from(recentVisits).where(eq(recentVisits.userId, me.id)).orderBy(desc(recentVisits.visitedAt)).limit(8),
          db.select().from(notifications).where(eq(notifications.userId, me.id)).orderBy(desc(notifications.createdAt)).limit(5),
          db.select().from(bookmarks).where(eq(bookmarks.userId, me.id)).orderBy(desc(bookmarks.createdAt)).limit(5),
          db
            .select({ count: sql<number>`count(*)::int` })
            .from(friendships)
            .where(
              and(
                eq(friendships.status, 'accepted'),
                sql`(${friendships.requesterId} = ${me.id} OR ${friendships.addresseeId} = ${me.id})`,
              ),
            ),
        ]);
        pinned = pRows;
        visits = vRows;
        recentNotifs = nRows;
        savedShortcuts = bRows;
        friendsCount = Number(fRows[0]?.count ?? 0);
      }

      res.json({
        recentPosts,
        recommendedCommunities,
        recentMembers,
        gamingMembers: recentMembers.filter((m) => Boolean(m.gamingStatus?.trim())),
        catalogRecs,
        trendingTags,
        pinned,
        visits,
        recentNotifications: recentNotifs,
        savedShortcuts,
        friendsCount,
      });
    } catch (error) {
      console.error('GET /api/dashboard failed:', error);
      res.status(500).json({ error: 'Failed to load dashboard.' });
    }
  });

  // Aggregated Explore discovery endpoint
  app.get('/api/explore', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      const sort = req.query['sort'] === 'newest' ? 'newest' : 'popular';
      const [trendingPosts, creators, allCommunities, designs, products] = await Promise.all([
        listPosts(me?.id ?? null, 'all', { sort, limit: 12 }),
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            bio: users.bio,
            isVerified: users.isVerified,
            role: users.role,
            profileFrame: users.profileFrame,
          })
          .from(users)
          .orderBy(desc(users.isVerified), desc(users.lastSeenAt))
          .limit(8),
        db
          .select()
          .from(communities)
          .where(eq(communities.isPublic, true))
          .orderBy(desc(communities.isOfficial), desc(communities.memberCount))
          .limit(12),
        db
          .select()
          .from(marketplaceItems)
          .where(and(eq(marketplaceItems.status, 'published'), eq(marketplaceItems.section, 'design_market')))
          .orderBy(desc(marketplaceItems.createdAt))
          .limit(8),
        db
          .select()
          .from(marketplaceItems)
          .where(and(eq(marketplaceItems.status, 'published'), eq(marketplaceItems.section, 'marketplace')))
          .orderBy(desc(marketplaceItems.createdAt))
          .limit(8),
      ]);

      const tagCounts = new Map<string, number>();
      for (const p of trendingPosts) {
        if (Array.isArray(p.tags)) {
          for (const tag of p.tags) {
            const key = String(tag).trim().toLowerCase();
            if (key) tagCounts.set(key, (tagCounts.get(key) ?? 0) + 1);
          }
        }
      }
      const trendingHashtags = Array.from(tagCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([tag, count]) => ({ tag, count }));

      res.json({
        posts: trendingPosts,
        creators,
        communities: allCommunities.filter((c) => c.communityType !== 'server'),
        gamingServers: allCommunities.filter((c) => c.communityType === 'server'),
        designs,
        products,
        trendingHashtags,
      });
    } catch (error) {
      console.error('GET /api/explore failed:', error);
      res.status(500).json({ error: 'Failed to load explore feed.' });
    }
  });

  // Poll voting
  app.post('/api/polls/:id/vote', requireAuth, async (req: AuthRequest, res) => {
    try {
      const pollId = parseId(req.params.id);
      if (!pollId) {
        res.status(400).json({ error: 'Invalid poll ID.' });
        return;
      }
      const parsed = z.object({ optionIndex: z.number().int().min(0).max(9) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid poll option.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      const [poll] = await db.select().from(postPolls).where(eq(postPolls.id, pollId)).limit(1);
      if (!poll || parsed.data.optionIndex >= poll.options.length) {
        res.status(404).json({ error: 'Poll option not found.' });
        return;
      }
      await db
        .insert(pollVotes)
        .values({ pollId, userId: me.id, optionIndex: parsed.data.optionIndex })
        .onConflictDoUpdate({
          target: [pollVotes.pollId, pollVotes.userId],
          set: { optionIndex: parsed.data.optionIndex },
        });

      const votes = await db.select({ optionIndex: pollVotes.optionIndex }).from(pollVotes).where(eq(pollVotes.pollId, pollId));
      const counts = poll.options.map(() => 0);
      for (const v of votes) {
        if (v.optionIndex >= 0 && v.optionIndex < counts.length) counts[v.optionIndex] += 1;
      }
      res.json({
        poll: {
          id: poll.id,
          question: poll.question,
          options: poll.options,
          counts,
          totalVotes: votes.length,
          myVote: parsed.data.optionIndex,
        },
      });
    } catch (error) {
      console.error('POST /api/polls/:id/vote failed:', error);
      res.status(500).json({ error: 'Failed to submit vote.' });
    }
  });

  // Pinned items & sidebar shortcuts
  app.get('/api/pinned', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) {
        res.json({ items: [] });
        return;
      }
      const items = await db
        .select()
        .from(pinnedItems)
        .where(eq(pinnedItems.userId, me.id))
        .orderBy(desc(pinnedItems.createdAt));
      res.json({ items });
    } catch (error) {
      console.error('GET /api/pinned failed:', error);
      res.status(500).json({ error: 'Failed to load pinned items.' });
    }
  });

  app.post('/api/pinned/toggle', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          itemType: z.enum(['community', 'server', 'shortcut']),
          targetKey: z.string().trim().min(1).max(80),
          label: z.string().trim().min(1).max(60),
          route: z.string().trim().min(1).max(160).refine((r) => r.startsWith('/')),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid pin item.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      const existing = await db
        .select()
        .from(pinnedItems)
        .where(
          and(
            eq(pinnedItems.userId, me.id),
            eq(pinnedItems.itemType, parsed.data.itemType),
            eq(pinnedItems.targetKey, parsed.data.targetKey),
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        await db.delete(pinnedItems).where(eq(pinnedItems.id, existing[0].id));
        res.json({ pinned: false });
        return;
      }
      const [created] = await db
        .insert(pinnedItems)
        .values({ userId: me.id, ...parsed.data })
        .returning();
      res.status(201).json({ pinned: true, item: created });
    } catch (error) {
      console.error('POST /api/pinned/toggle failed:', error);
      res.status(500).json({ error: 'Failed to update pin.' });
    }
  });

  // Recently visited pages & profiles
  app.get('/api/visits', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) {
        res.json({ visits: [] });
        return;
      }
      const rows = await db
        .select()
        .from(recentVisits)
        .where(eq(recentVisits.userId, me.id))
        .orderBy(desc(recentVisits.visitedAt))
        .limit(12);
      res.json({ visits: rows });
    } catch (error) {
      console.error('GET /api/visits failed:', error);
      res.status(500).json({ error: 'Failed to load visit history.' });
    }
  });

  app.post('/api/visits', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          visitType: z.enum(['page', 'profile', 'community', 'server']),
          targetKey: z.string().trim().min(1).max(80),
          title: z.string().trim().min(1).max(80),
          route: z.string().trim().min(1).max(160).refine((r) => r.startsWith('/')),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid visit.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      await db
        .delete(recentVisits)
        .where(and(eq(recentVisits.userId, me.id), eq(recentVisits.targetKey, parsed.data.targetKey)));
      const [created] = await db
        .insert(recentVisits)
        .values({ userId: me.id, ...parsed.data })
        .returning();
      res.status(201).json({ visit: created });
    } catch (error) {
      console.error('POST /api/visits failed:', error);
      res.status(500).json({ error: 'Failed to record visit.' });
    }
  });

  // Recent Searches
  app.get('/api/search/recent', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) {
        res.json({ searches: [] });
        return;
      }
      const rows = await db
        .select()
        .from(recentSearches)
        .where(eq(recentSearches.userId, me.id))
        .orderBy(desc(recentSearches.createdAt))
        .limit(8);
      res.json({ searches: rows });
    } catch {
      res.json({ searches: [] });
    }
  });

  app.post('/api/search/recent', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({ query: z.string().trim().min(2).max(80) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid query.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      await db
        .delete(recentSearches)
        .where(and(eq(recentSearches.userId, me.id), eq(recentSearches.query, parsed.data.query)));
      const [created] = await db
        .insert(recentSearches)
        .values({ userId: me.id, query: parsed.data.query })
        .returning();
      res.status(201).json({ search: created });
    } catch {
      res.status(500).json({ error: 'Failed to save search.' });
    }
  });

  app.delete('/api/search/recent', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      await db.delete(recentSearches).where(eq(recentSearches.userId, me.id));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to clear search history.' });
    }
  });

  // Friends removal & Blocked users
  app.delete('/api/friends/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid friendship ID.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      const [row] = await db.select().from(friendships).where(eq(friendships.id, id)).limit(1);
      if (!row || (row.requesterId !== me.id && row.addresseeId !== me.id)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      await db.delete(friendships).where(eq(friendships.id, id));
      res.json({ removed: true });
    } catch (error) {
      console.error('DELETE /api/friends/:id failed:', error);
      res.status(500).json({ error: 'Failed to remove friend.' });
    }
  });

  app.get('/api/blocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select({
          id: blockedUsers.id,
          blockedId: blockedUsers.blockedId,
          createdAt: blockedUsers.createdAt,
          username: users.username,
          displayName: users.displayName,
          avatarUrl: users.avatarUrl,
        })
        .from(blockedUsers)
        .innerJoin(users, eq(blockedUsers.blockedId, users.id))
        .where(eq(blockedUsers.blockerId, me.id))
        .orderBy(desc(blockedUsers.createdAt));
      res.json({ blocks: rows });
    } catch (error) {
      console.error('GET /api/blocks failed:', error);
      res.status(500).json({ error: 'Failed to load blocked users.' });
    }
  });

  app.post('/api/blocks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({ blockedId: z.number().int().positive() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me || parsed.data.blockedId === me.id) {
        res.status(400).json({ error: 'Cannot block yourself.' });
        return;
      }
      await db
        .insert(blockedUsers)
        .values({ blockerId: me.id, blockedId: parsed.data.blockedId })
        .onConflictDoNothing();
      // Remove any existing friendship between them
      await db
        .delete(friendships)
        .where(
          sql`(${friendships.requesterId} = ${me.id} AND ${friendships.addresseeId} = ${parsed.data.blockedId}) OR (${friendships.requesterId} = ${parsed.data.blockedId} AND ${friendships.addresseeId} = ${me.id})`,
        );
      res.status(201).json({ blocked: true });
    } catch (error) {
      console.error('POST /api/blocks failed:', error);
      res.status(500).json({ error: 'Failed to block user.' });
    }
  });

  app.delete('/api/blocks/:blockedId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const blockedId = parseId(req.params.blockedId);
      if (!blockedId) return;
      const me = await getDbUser(req);
      if (!me) return;
      await db
        .delete(blockedUsers)
        .where(and(eq(blockedUsers.blockerId, me.id), eq(blockedUsers.blockedId, blockedId)));
      res.json({ unblocked: true });
    } catch {
      res.status(500).json({ error: 'Failed to unblock user.' });
    }
  });

  // Community & Server Details (Members, Events, Roles, Settings)
  app.get('/api/communities/:id/details', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseId(req.params.id);
      if (!communityId) {
        res.status(400).json({ error: 'Invalid community ID.' });
        return;
      }
      const [comm] = await db.select().from(communities).where(eq(communities.id, communityId)).limit(1);
      if (!comm) {
        res.status(404).json({ error: 'Community not found.' });
        return;
      }
      const [members, events, roles, commPosts] = await Promise.all([
        db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            avatarUrl: users.avatarUrl,
            isVerified: users.isVerified,
            role: communityMembers.role,
            joinedAt: communityMembers.joinedAt,
          })
          .from(communityMembers)
          .innerJoin(users, eq(communityMembers.userId, users.id))
          .where(eq(communityMembers.communityId, communityId))
          .orderBy(desc(communityMembers.joinedAt))
          .limit(50),
        db
          .select()
          .from(communityEvents)
          .where(eq(communityEvents.communityId, communityId))
          .orderBy(communityEvents.startsAt)
          .limit(20),
        db
          .select()
          .from(communityRoles)
          .where(eq(communityRoles.communityId, communityId))
          .orderBy(communityRoles.sortOrder, communityRoles.name),
        db
          .select({
            id: posts.id,
            title: posts.title,
            content: posts.content,
            createdAt: posts.createdAt,
            authorDisplayName: users.displayName,
            authorUsername: users.username,
          })
          .from(posts)
          .innerJoin(users, eq(posts.authorId, users.id))
          .where(eq(posts.communityId, communityId))
          .orderBy(desc(posts.createdAt))
          .limit(20),
      ]);
      res.json({ community: comm, members, events, roles, posts: commPosts });
    } catch (error) {
      console.error('GET community details failed:', error);
      res.status(500).json({ error: 'Failed to load community details.' });
    }
  });

  app.patch('/api/communities/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseId(req.params.id);
      if (!communityId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const [comm] = await db.select().from(communities).where(eq(communities.id, communityId)).limit(1);
      if (!comm) {
        res.status(404).json({ error: 'Community not found.' });
        return;
      }
      if (comm.ownerId !== me.id && !['super_admin', 'admin'].includes(me.role)) {
        res.status(403).json({ error: 'Only owners or administrators can update settings.' });
        return;
      }
      const parsed = z
        .object({
          name: z.string().trim().min(3).max(50).optional(),
          description: z.string().trim().max(300).optional(),
          accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid settings.' });
        return;
      }
      const [updated] = await db
        .update(communities)
        .set(parsed.data)
        .where(eq(communities.id, communityId))
        .returning();
      res.json({ community: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update community settings.' });
    }
  });

  app.post('/api/communities/:id/events', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseId(req.params.id);
      if (!communityId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z
        .object({
          title: z.string().trim().min(3).max(80),
          description: z.string().trim().max(400).optional(),
          location: z.string().trim().max(80).optional(),
          startsAt: z.string().min(10),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please provide an event title and date.' });
        return;
      }
      const dateVal = new Date(parsed.data.startsAt);
      if (Number.isNaN(dateVal.getTime())) {
        res.status(400).json({ error: 'Invalid event date.' });
        return;
      }
      const [created] = await db
        .insert(communityEvents)
        .values({
          communityId,
          creatorId: me.id,
          title: parsed.data.title,
          description: parsed.data.description ?? '',
          location: parsed.data.location ?? 'Online',
          startsAt: dateVal,
        })
        .returning();
      res.status(201).json({ event: created });
    } catch {
      res.status(500).json({ error: 'Failed to create event.' });
    }
  });

  app.post('/api/communities/:id/roles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const communityId = parseId(req.params.id);
      if (!communityId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const [comm] = await db.select().from(communities).where(eq(communities.id, communityId)).limit(1);
      if (!comm || (comm.ownerId !== me.id && !['super_admin', 'admin'].includes(me.role))) {
        res.status(403).json({ error: 'Only owners or administrators can manage roles.' });
        return;
      }
      const parsed = z
        .object({
          name: z.string().trim().min(2).max(32),
          color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#8b5cf6'),
          permissions: z.array(z.string().trim().max(40)).max(10).default([]),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid role definition.' });
        return;
      }
      const [created] = await db
        .insert(communityRoles)
        .values({ communityId, ...parsed.data })
        .returning();
      res.status(201).json({ role: created });
    } catch {
      res.status(500).json({ error: 'Role name may already exist.' });
    }
  });

  // Marketplace Cart, Orders & Seller Listings
  app.get('/api/cart', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select({
          id: cartItems.id,
          itemId: cartItems.itemId,
          quantity: cartItems.quantity,
          title: marketplaceItems.title,
          category: marketplaceItems.category,
          currency: marketplaceItems.currency,
          price: marketplaceItems.price,
          previewGradient: marketplaceItems.previewGradient,
        })
        .from(cartItems)
        .innerJoin(marketplaceItems, eq(cartItems.itemId, marketplaceItems.id))
        .where(eq(cartItems.userId, me.id));
      res.json({ items: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load shopping cart.' });
    }
  });

  app.post('/api/cart', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({ itemId: z.number().int().positive() }).safeParse(req.body);
      if (!parsed.success) return;
      const me = await getDbUser(req);
      if (!me) return;
      await db
        .insert(cartItems)
        .values({ userId: me.id, itemId: parsed.data.itemId, quantity: 1 })
        .onConflictDoNothing();
      res.status(201).json({ added: true });
    } catch {
      res.status(500).json({ error: 'Failed to add item to cart.' });
    }
  });

  app.delete('/api/cart/:itemId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const itemId = parseId(req.params.itemId);
      if (!itemId) return;
      const me = await getDbUser(req);
      if (!me) return;
      await db.delete(cartItems).where(and(eq(cartItems.userId, me.id), eq(cartItems.itemId, itemId)));
      res.json({ removed: true });
    } catch {
      res.status(500).json({ error: 'Failed to remove item from cart.' });
    }
  });

  app.post('/api/cart/checkout', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;

      const cartRows = await db
        .select({
          cartId: cartItems.id,
          itemId: marketplaceItems.id,
          title: marketplaceItems.title,
          currency: marketplaceItems.currency,
          price: marketplaceItems.price,
        })
        .from(cartItems)
        .innerJoin(marketplaceItems, eq(cartItems.itemId, marketplaceItems.id))
        .where(eq(cartItems.userId, me.id));

      if (cartRows.length === 0) {
        res.status(400).json({ error: 'Your cart is empty.' });
        return;
      }

      const totalCoins = cartRows.filter((i) => i.currency === 'coins').reduce((s, i) => s + i.price, 0);
      const totalDiamonds = cartRows.filter((i) => i.currency === 'diamonds').reduce((s, i) => s + i.price, 0);

      const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, me.id)).limit(1);
      if (!wallet) {
        res.status(400).json({ error: 'Wallet not initialized.' });
        return;
      }
      if (wallet.aytCoins < totalCoins) {
        res.status(400).json({ error: `Not enough AYT Coins. Need ${totalCoins}, you have ${wallet.aytCoins}.` });
        return;
      }
      if (wallet.diamonds < totalDiamonds) {
        res.status(400).json({ error: `Not enough Diamonds. Need ${totalDiamonds}, you have ${wallet.diamonds}.` });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(wallets)
          .set({
            aytCoins: sql`${wallets.aytCoins} - ${totalCoins}`,
            diamonds: sql`${wallets.diamonds} - ${totalDiamonds}`,
            updatedAt: new Date(),
          })
          .where(eq(wallets.id, wallet.id));

        for (const item of cartRows) {
          await tx.insert(marketplaceOrders).values({
            buyerId: me.id,
            itemId: item.itemId,
            currency: item.currency,
            amount: item.price,
            status: 'completed',
          });
          await tx
            .update(marketplaceItems)
            .set({ downloadsCount: sql`${marketplaceItems.downloadsCount} + 1` })
            .where(eq(marketplaceItems.id, item.itemId));
          if (item.price > 0) {
            await tx.insert(walletTransactions).values({
              walletId: wallet.id,
              currency: item.currency,
              amount: -item.price,
              txType: 'purchase',
              description: `Acquired ${item.title}`,
            });
          }
        }
        await tx.delete(cartItems).where(eq(cartItems.userId, me.id));
      });

      const [updatedWallet] = await db.select().from(wallets).where(eq(wallets.id, wallet.id)).limit(1);
      res.json({ ok: true, ordersCreated: cartRows.length, wallet: updatedWallet });
    } catch (error) {
      console.error('Checkout failed:', error);
      res.status(500).json({ error: 'Checkout failed. No funds were deducted.' });
    }
  });

  app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select({
          id: marketplaceOrders.id,
          currency: marketplaceOrders.currency,
          amount: marketplaceOrders.amount,
          status: marketplaceOrders.status,
          createdAt: marketplaceOrders.createdAt,
          itemId: marketplaceItems.id,
          title: marketplaceItems.title,
          category: marketplaceItems.category,
          previewGradient: marketplaceItems.previewGradient,
        })
        .from(marketplaceOrders)
        .innerJoin(marketplaceItems, eq(marketplaceOrders.itemId, marketplaceItems.id))
        .where(eq(marketplaceOrders.buyerId, me.id))
        .orderBy(desc(marketplaceOrders.createdAt));
      res.json({ orders: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load orders.' });
    }
  });

  app.get('/api/marketplace/mine', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select()
        .from(marketplaceItems)
        .where(eq(marketplaceItems.sellerId, me.id))
        .orderBy(desc(marketplaceItems.createdAt));
      res.json({ items: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load your listings.' });
    }
  });
}
