import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, gt, ilike, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  blockedUsers,
  bookmarks,
  commentReactions,
  communities,
  communityMembers,
  creatorDrafts,
  friendships,
  hashtags,
  marketplaceItems,
  notifications,
  pollVotes,
  postComments,
  postHashtags,
  postPolls,
  postReactions,
  postShares,
  posts,
  savedCollectionItems,
  savedCollections,
  stories,
  storyViews,
  userFollowers,
  userMentions,
  users,
  videoEntries,
  videoLikes,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { broadcastToRoom, broadcastToUser } from '../lib/ws-hub.ts';

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function safeUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

const REACTION_TYPES = ['like', 'love', 'laugh', 'wow', 'sad', 'support'] as const;

async function getDbUser(req: AuthRequest) {
  if (!req.user?.uid) return null;
  const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return u ?? null;
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#([a-zA-Z0-9_]{2,28})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 8);
}

function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-zA-Z0-9_]{3,24})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 8);
}

async function indexHashtagsAndMentions(params: {
  postId?: number;
  commentId?: number;
  text: string;
  extraTags?: string[];
  actorId: number;
  actorName: string;
}) {
  const tagSet = new Set([
    ...extractHashtags(params.text),
    ...(params.extraTags ?? []).map((t) => t.replace(/^#/, '').toLowerCase()).filter((t) => t.length >= 2),
  ]);
  if (params.postId && tagSet.size > 0) {
    for (const tag of tagSet) {
      const [existing] = await db.select().from(hashtags).where(eq(hashtags.tag, tag)).limit(1);
      const row = existing
        ? (await db.update(hashtags).set({ postsCount: sql`${hashtags.postsCount} + 1` }).where(eq(hashtags.id, existing.id)).returning())[0]
        : (await db.insert(hashtags).values({ tag, postsCount: 1 }).onConflictDoNothing().returning())[0];
      if (row) {
        await db.insert(postHashtags).values({ postId: params.postId, hashtagId: row.id }).onConflictDoNothing();
      }
    }
  }

  const mentions = extractMentions(params.text);
  for (const uname of mentions) {
    const [target] = await db.select({ id: users.id, uid: users.uid }).from(users).where(ilike(users.username, uname)).limit(1);
    if (!target || target.id === params.actorId) continue;
    await db.insert(userMentions).values({
      postId: params.postId ?? null,
      commentId: params.commentId ?? null,
      mentionedUserId: target.id,
      actorId: params.actorId,
    });
    const [notif] = await db.insert(notifications).values({
      userId: target.id,
      actorId: params.actorId,
      type: 'mention',
      title: `${params.actorName} mentioned you`,
      body: params.text.slice(0, 120),
      linkPath: '/feed',
    }).returning();
    if (target.uid) broadcastToUser(target.uid, 'notification:new', notif);
  }
}

export function registerPart4Routes(app: Express) {
  // Rich Social Feed with transparent recommendation, visibility enforcement, reactions & polls
  app.get('/api/social/feed', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      const tab = typeof req.query.tab === 'string' ? req.query.tab : 'recommended';
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase().replace(/^#/, '') : '';
      const communityId = req.query.communityId ? Number(req.query.communityId) : null;
      const limit = Math.min(Math.max(Number(req.query.limit ?? 25), 1), 60);
      const offset = Math.max(Number(req.query.offset ?? 0), 0);

      let followingIds = new Set<number>();
      let friendIds = new Set<number>();
      let myCommunityIds = new Set<number>();
      let blockedIds = new Set<number>();
      let savedPostIds = new Set<number>();

      if (me) {
        const [foll, frs, comms, blocks, saves] = await Promise.all([
          db.select({ id: userFollowers.followingId }).from(userFollowers).where(and(eq(userFollowers.followerId, me.id), eq(userFollowers.status, 'accepted'))),
          db.select({ req: friendships.requesterId, addr: friendships.addresseeId }).from(friendships).where(and(eq(friendships.status, 'accepted'), or(eq(friendships.requesterId, me.id), eq(friendships.addresseeId, me.id)))),
          db.select({ cid: communityMembers.communityId }).from(communityMembers).where(eq(communityMembers.userId, me.id)),
          db.select({ bid: blockedUsers.blockedId }).from(blockedUsers).where(eq(blockedUsers.blockerId, me.id)),
          db.select({ itemId: bookmarks.itemId }).from(bookmarks).where(and(eq(bookmarks.userId, me.id), eq(bookmarks.itemType, 'post'))),
        ]);
        followingIds = new Set(foll.map((r) => r.id));
        friendIds = new Set(frs.map((r) => (r.req === me.id ? r.addr : r.req)));
        myCommunityIds = new Set(comms.map((r) => r.cid));
        blockedIds = new Set(blocks.map((r) => r.bid));
        savedPostIds = new Set(saves.map((r) => r.itemId));
      }

      const rawRows = await db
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
          sharesCount: posts.sharesCount,
          reactionsSummary: posts.reactionsSummary,
          contentWarning: posts.contentWarning,
          commentsDisabled: posts.commentsDisabled,
          editHistory: posts.editHistory,
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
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
        .where(and(eq(posts.isDeleted, false), or(isNull(posts.scheduledAt), lte(posts.scheduledAt, new Date()))))
        .orderBy(desc(posts.isPinned), desc(posts.createdAt))
        .limit(120);

      // Server-side visibility & block enforcement
      let filtered = rawRows.filter((p) => {
        if (blockedIds.has(p.authorId)) return false;
        if (p.visibility === 'public') return true;
        if (!me) return false;
        if (p.authorId === me.id) return true;
        if (p.visibility === 'followers') return followingIds.has(p.authorId) || friendIds.has(p.authorId);
        if (p.visibility === 'friends') return friendIds.has(p.authorId);
        if (p.visibility === 'community' && p.communityId) return myCommunityIds.has(p.communityId);
        return false; // private
      });

      if (category && category !== 'all') filtered = filtered.filter((p) => p.category === category);
      if (tag) {
        filtered = filtered.filter((p) => {
          const tags = Array.isArray(p.tags) ? p.tags.map((t) => t.toLowerCase().replace(/^#/, '')) : [];
          return tags.includes(tag) || p.content.toLowerCase().includes(`#${tag}`);
        });
      }
      if (communityId) filtered = filtered.filter((p) => p.communityId === communityId);

      if (tab === 'following') {
        filtered = filtered.filter((p) => (me && p.authorId === me.id) || followingIds.has(p.authorId));
      } else if (tab === 'friends') {
        filtered = filtered.filter((p) => (me && p.authorId === me.id) || friendIds.has(p.authorId));
      } else if (tab === 'community') {
        filtered = filtered.filter((p) => p.communityId !== null && (!me || myCommunityIds.has(p.communityId)));
      } else if (tab === 'saved') {
        filtered = filtered.filter((p) => savedPostIds.has(p.id));
      } else if (tab === 'popular' || tab === 'trending') {
        filtered.sort((a, b) => (b.likesCount * 2 + b.commentsCount * 3 + b.sharesCount * 2) - (a.likesCount * 2 + a.commentsCount * 3 + a.sharesCount * 2));
      } else if (tab === 'recommended') {
        const myInterests = new Set(((me?.interests as string[] | undefined) ?? []).map((i) => i.toLowerCase()));
        const score = (p: (typeof filtered)[number]) => {
          let s = 0;
          if (p.isPinned) s += 12;
          if (followingIds.has(p.authorId)) s += 8;
          if (friendIds.has(p.authorId)) s += 10;
          if (p.communityId && myCommunityIds.has(p.communityId)) s += 6;
          if (myInterests.has(p.category.toLowerCase())) s += 5;
          const ageHours = (Date.now() - new Date(p.createdAt).getTime()) / 3600_000;
          s += Math.max(0, 10 - ageHours * 0.2);
          s += Math.min(8, p.likesCount + p.commentsCount);
          return s;
        };
        filtered.sort((a, b) => score(b) - score(a));
      }

      const paged = filtered.slice(offset, offset + limit);
      const postIds = paged.map((p) => p.id);

      const myReactionsMap = new Map<number, string>();
      const pollsMap = new Map<number, { id: number; question: string; options: string[]; counts: number[]; totalVotes: number; myVote: number | null }>();
      const quotedMap = new Map<number, { id: number; content: string; authorDisplayName: string; authorUsername: string; createdAt: Date }>();

      if (postIds.length > 0) {
        const idSql = sql.join(postIds.map((id) => sql`${id}`), sql`, `);
        const [rxRows, pollRows] = await Promise.all([
          me ? db.select({ postId: postReactions.postId, reaction: postReactions.reaction }).from(postReactions).where(and(eq(postReactions.userId, me.id), sql`${postReactions.postId} IN (${idSql})`)) : Promise.resolve([]),
          db.select().from(postPolls).where(sql`${postPolls.postId} IN (${idSql})`),
        ]);
        for (const r of rxRows) myReactionsMap.set(r.postId, r.reaction);

        if (pollRows.length > 0) {
          const pollIdsSql = sql.join(pollRows.map((p) => sql`${p.id}`), sql`, `);
          const votes = await db.select().from(pollVotes).where(sql`${pollVotes.pollId} IN (${pollIdsSql})`);
          for (const p of pollRows) {
            const opts = Array.isArray(p.options) ? p.options : [];
            const counts = opts.map(() => 0);
            let totalVotes = 0;
            let myVote: number | null = null;
            for (const v of votes) {
              if (v.pollId === p.id) {
                if (v.optionIndex >= 0 && v.optionIndex < counts.length) { counts[v.optionIndex] += 1; totalVotes += 1; }
                if (me && v.userId === me.id) myVote = v.optionIndex;
              }
            }
            pollsMap.set(p.postId, { id: p.id, question: p.question, options: opts, counts, totalVotes, myVote });
          }
        }

        const sourceIds = Array.from(new Set(paged.map((p) => p.shareSourceId).filter((v): v is number => Boolean(v))));
        if (sourceIds.length > 0) {
          const sSql = sql.join(sourceIds.map((id) => sql`${id}`), sql`, `);
          const qRows = await db
            .select({ id: posts.id, content: posts.content, createdAt: posts.createdAt, authorDisplayName: users.displayName, authorUsername: users.username })
            .from(posts)
            .innerJoin(users, eq(posts.authorId, users.id))
            .where(sql`${posts.id} IN (${sSql})`);
          for (const q of qRows) quotedMap.set(q.id, q);
        }
      }

      res.json({
        posts: paged.map((p) => ({
          ...p,
          likedByMe: myReactionsMap.has(p.id),
          myReaction: myReactionsMap.get(p.id) ?? null,
          bookmarkedByMe: savedPostIds.has(p.id),
          poll: pollsMap.get(p.id) ?? null,
          quotedPost: p.shareSourceId ? quotedMap.get(p.shareSourceId) ?? null : null,
        })),
        total: filtered.length,
        hasMore: offset + limit < filtered.length,
        recommendationNote: tab === 'recommended' ? 'Ranked transparently by followed creators, friends, joined communities, interests, and freshness.' : null,
      });
    } catch (error) {
      console.error('GET /api/social/feed failed:', error);
      res.status(500).json({ error: 'Unable to load social feed.' });
    }
  });

  // Enhanced Create Post with visibility, contentWarning, commentsDisabled, hashtags & mentions
  app.post('/api/social/posts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        title: z.string().trim().max(120).optional(),
        content: z.string().trim().min(1).max(4000),
        postType: z.enum(['text', 'image', 'video', 'gif', 'link', 'poll', 'question', 'announcement', 'gaming', 'design', 'community']).default('text'),
        category: z.enum(['general', 'gaming', 'design', 'tech', 'culture', 'community']).default('general'),
        visibility: z.enum(['public', 'followers', 'friends', 'private', 'community']).default('public'),
        communityId: z.number().int().positive().nullable().optional(),
        tags: z.array(z.string().trim().min(1).max(28)).max(10).optional(),
        mediaUrl: z.string().trim().max(500).optional(),
        mediaType: z.enum(['none', 'image', 'video', 'link', 'poll']).default('none'),
        linkUrl: z.string().trim().max(500).optional(),
        contentWarning: z.string().trim().max(120).optional(),
        commentsDisabled: z.boolean().optional(),
        isPinned: z.boolean().optional(),
        shareSourceId: z.number().int().positive().optional(),
        scheduledAt: z.string().optional(),
        poll: z.object({
          question: z.string().trim().min(3).max(160),
          options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
        }).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid post payload.' });
        return;
      }
      const d = parsed.data;
      const allTags = Array.from(new Set([...(d.tags ?? []).map((t) => t.replace(/^#/, '').toLowerCase()), ...extractHashtags(d.content)])).slice(0, 10);
      const sched = d.scheduledAt && !Number.isNaN(Date.parse(d.scheduledAt)) ? new Date(d.scheduledAt) : null;

      const [created] = await db.insert(posts).values({
        authorId: me.id,
        communityId: d.communityId ?? null,
        title: d.title || null,
        content: d.content,
        postType: d.postType,
        category: d.category,
        visibility: d.visibility,
        tags: allTags,
        mediaUrl: safeUrl(d.mediaUrl),
        mediaType: d.poll ? 'poll' : d.mediaType,
        linkUrl: safeUrl(d.linkUrl),
        contentWarning: d.contentWarning ?? '',
        commentsDisabled: Boolean(d.commentsDisabled),
        isPinned: Boolean(d.isPinned),
        isPermanent: true,
        shareSourceId: d.shareSourceId ?? null,
        scheduledAt: sched,
      }).returning();

      if (d.poll) {
        await db.insert(postPolls).values({ postId: created.id, question: d.poll.question, options: d.poll.options });
      }
      if (d.shareSourceId) {
        await db.insert(postShares).values({ postId: d.shareSourceId, userId: me.id, shareType: 'quote', commentary: d.content.slice(0, 300) });
        await db.update(posts).set({ sharesCount: sql`${posts.sharesCount} + 1` }).where(eq(posts.id, d.shareSourceId));
      }
      await indexHashtagsAndMentions({ postId: created.id, text: d.content, extraTags: allTags, actorId: me.id, actorName: me.displayName });

      const payload = {
        ...created,
        authorUsername: me.username,
        authorDisplayName: me.displayName,
        authorAvatarUrl: me.avatarUrl,
        authorIsVerified: me.isVerified,
        authorRole: me.role,
        likedByMe: false,
        myReaction: null,
        bookmarkedByMe: false,
      };
      if (created.visibility === 'public' && !sched) {
        broadcastToRoom('global', 'feed:post_created', payload);
      }
      res.status(201).json({ post: payload });
    } catch (error) {
      console.error('POST /api/social/posts failed:', error);
      res.status(500).json({ error: 'Unable to publish post.' });
    }
  });

  // Edit Post with editHistory tracking
  app.patch('/api/posts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const me = await getDbUser(req);
      if (!me) return;
      const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
      if (!existing) { res.status(404).json({ error: 'Post not found.' }); return; }
      const isAdmin = ['super_admin', 'admin', 'moderator'].includes(me.role);
      if (existing.authorId !== me.id && !isAdmin) {
        res.status(403).json({ error: 'Only the author can edit this post.' });
        return;
      }
      const parsed = z.object({
        title: z.string().trim().max(120).optional(),
        content: z.string().trim().min(1).max(4000).optional(),
        visibility: z.enum(['public', 'followers', 'friends', 'private', 'community']).optional(),
        commentsDisabled: z.boolean().optional(),
        isPinned: z.boolean().optional(),
        contentWarning: z.string().trim().max(120).optional(),
      }).safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: 'Invalid post edit.' }); return; }

      const prevHistory = Array.isArray(existing.editHistory) ? existing.editHistory : [];
      const nextHistory = parsed.data.content && parsed.data.content !== existing.content
        ? [...prevHistory.slice(-9), { content: existing.content, editedAt: new Date().toISOString() }]
        : prevHistory;

      const [updated] = await db.update(posts).set({
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.content !== undefined ? { content: parsed.data.content } : {}),
        ...(parsed.data.visibility !== undefined ? { visibility: parsed.data.visibility } : {}),
        ...(parsed.data.commentsDisabled !== undefined ? { commentsDisabled: parsed.data.commentsDisabled } : {}),
        ...(parsed.data.isPinned !== undefined ? { isPinned: parsed.data.isPinned } : {}),
        ...(parsed.data.contentWarning !== undefined ? { contentWarning: parsed.data.contentWarning } : {}),
        editHistory: nextHistory,
        updatedAt: new Date(),
      }).where(eq(posts.id, id)).returning();

      res.json({ post: updated });
    } catch {
      res.status(500).json({ error: 'Could not update post.' });
    }
  });

  // Restore soft-deleted post
  app.post('/api/posts/:id/restore', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
    if (!existing || existing.authorId !== me.id) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const [restored] = await db.update(posts).set({ isDeleted: false, updatedAt: new Date() }).where(eq(posts.id, id)).returning();
    res.json({ post: restored });
  });

  // 6-Reaction System (unique per user per post)
  app.post('/api/posts/:id/react', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = parseId(req.params.id);
      if (!postId) return;
      const reaction = REACTION_TYPES.includes(req.body?.reaction) ? req.body.reaction : 'like';
      const me = await getDbUser(req);
      if (!me) return;

      const [existing] = await db.select().from(postReactions).where(and(eq(postReactions.postId, postId), eq(postReactions.userId, me.id))).limit(1);
      let myReaction: string | null = reaction;

      if (existing && existing.reaction === reaction) {
        await db.delete(postReactions).where(eq(postReactions.id, existing.id));
        myReaction = null;
      } else if (existing) {
        await db.update(postReactions).set({ reaction }).where(eq(postReactions.id, existing.id));
      } else {
        await db.insert(postReactions).values({ postId, userId: me.id, reaction });
      }

      const allRx = await db.select({ reaction: postReactions.reaction }).from(postReactions).where(eq(postReactions.postId, postId));
      const summary: Record<string, number> = {};
      for (const r of allRx) summary[r.reaction] = (summary[r.reaction] ?? 0) + 1;
      await db.update(posts).set({ likesCount: allRx.length, reactionsSummary: summary }).where(eq(posts.id, postId));
      res.json({ myReaction, likesCount: allRx.length, reactionsSummary: summary });
    } catch {
      res.status(500).json({ error: 'Failed to update reaction.' });
    }
  });

  // Share tracking
  app.post('/api/posts/:id/share', requireAuth, async (req: AuthRequest, res) => {
    const postId = parseId(req.params.id);
    if (!postId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const shareType = ['repost', 'quote', 'copy', 'dm', 'community'].includes(req.body?.shareType) ? req.body.shareType : 'copy';
    await db.insert(postShares).values({ postId, userId: me.id, shareType, commentary: String(req.body?.commentary ?? '').slice(0, 300) });
    const [updated] = await db.update(posts).set({ sharesCount: sql`${posts.sharesCount} + 1` }).where(eq(posts.id, postId)).returning({ sharesCount: posts.sharesCount });
    res.json({ sharesCount: updated?.sharesCount ?? 0 });
  });

  // Nested Comments CRUD + pin + like
  app.get('/api/posts/:id/comments-full', optionalAuth, async (req: AuthRequest, res) => {
    const postId = parseId(req.params.id);
    if (!postId) return;
    const me = await getDbUser(req);
    const sort = req.query.sort === 'popular' ? 'popular' : 'oldest';
    const order = sort === 'popular'
      ? [desc(postComments.isPinned), desc(postComments.likesCount), postComments.createdAt]
      : [desc(postComments.isPinned), postComments.createdAt];

    const rows = await db
      .select({
        id: postComments.id,
        postId: postComments.postId,
        parentId: postComments.parentId,
        content: postComments.content,
        isPinned: postComments.isPinned,
        isEdited: postComments.isEdited,
        likesCount: postComments.likesCount,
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
      .orderBy(...order);

    let likedIds = new Set<number>();
    if (me && rows.length > 0) {
      const cSql = sql.join(rows.map((r) => sql`${r.id}`), sql`, `);
      const likes = await db.select({ commentId: commentReactions.commentId }).from(commentReactions).where(and(eq(commentReactions.userId, me.id), sql`${commentReactions.commentId} IN (${cSql})`));
      likedIds = new Set(likes.map((l) => l.commentId));
    }
    res.json({ comments: rows.map((r) => ({ ...r, likedByMe: likedIds.has(r.id) })) });
  });

  app.post('/api/posts/:id/comments-full', requireAuth, async (req: AuthRequest, res) => {
    const postId = parseId(req.params.id);
    if (!postId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [postRow] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!postRow) { res.status(404).json({ error: 'Post not found.' }); return; }
    if (postRow.commentsDisabled && postRow.authorId !== me.id) {
      res.status(403).json({ error: 'Comments are disabled on this post.' });
      return;
    }
    const content = String(req.body?.content ?? '').trim();
    const parentId = req.body?.parentId ? Number(req.body.parentId) : null;
    if (!content || content.length > 1500) {
      res.status(400).json({ error: 'Comment must be 1–1500 characters.' });
      return;
    }
    const [created] = await db.insert(postComments).values({ postId, authorId: me.id, content, parentId: parentId || null }).returning();
    await db.update(posts).set({ commentsCount: sql`${posts.commentsCount} + 1` }).where(eq(posts.id, postId));
    await indexHashtagsAndMentions({ postId, commentId: created.id, text: content, actorId: me.id, actorName: me.displayName });
    res.status(201).json({
      comment: { ...created, authorUsername: me.username, authorDisplayName: me.displayName, authorAvatarUrl: me.avatarUrl, authorIsVerified: me.isVerified, likedByMe: false },
    });
  });

  app.patch('/api/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [c] = await db.select().from(postComments).where(eq(postComments.id, id)).limit(1);
    if (!c) { res.status(404).json({ error: 'Comment not found.' }); return; }
    const [p] = await db.select({ authorId: posts.authorId }).from(posts).where(eq(posts.id, c.postId)).limit(1);

    if (typeof req.body?.isPinned === 'boolean' && p?.authorId === me.id) {
      const [updated] = await db.update(postComments).set({ isPinned: req.body.isPinned }).where(eq(postComments.id, id)).returning();
      res.json({ comment: updated });
      return;
    }
    if (c.authorId !== me.id) { res.status(403).json({ error: 'Only the author can edit this comment.' }); return; }
    const content = String(req.body?.content ?? '').trim();
    if (!content) { res.status(400).json({ error: 'Comment cannot be empty.' }); return; }
    const [updated] = await db.update(postComments).set({ content, isEdited: true }).where(eq(postComments.id, id)).returning();
    res.json({ comment: updated });
  });

  app.delete('/api/comments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [c] = await db.select().from(postComments).where(eq(postComments.id, id)).limit(1);
    if (!c) return;
    const isAdmin = ['super_admin', 'admin', 'moderator'].includes(me.role);
    if (c.authorId !== me.id && !isAdmin) { res.status(403).json({ error: 'Not authorized.' }); return; }
    await db.delete(postComments).where(eq(postComments.id, id));
    await db.update(posts).set({ commentsCount: sql`GREATEST(0, ${posts.commentsCount} - 1)` }).where(eq(posts.id, c.postId));
    res.json({ deleted: true });
  });

  app.post('/api/comments/:id/like', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(commentReactions).where(and(eq(commentReactions.commentId, id), eq(commentReactions.userId, me.id))).limit(1);
    let liked = false;
    if (existing) {
      await db.delete(commentReactions).where(eq(commentReactions.id, existing.id));
    } else {
      await db.insert(commentReactions).values({ commentId: id, userId: me.id, reaction: 'like' });
      liked = true;
    }
    const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(commentReactions).where(eq(commentReactions.commentId, id));
    await db.update(postComments).set({ likesCount: cnt?.n ?? 0 }).where(eq(postComments.id, id));
    res.json({ liked, likesCount: cnt?.n ?? 0 });
  });

  // Trending Hashtags
  app.get('/api/hashtags/trending', async (_req, res) => {
    const rows = await db.select().from(hashtags).orderBy(desc(hashtags.postsCount)).limit(16);
    res.json({ hashtags: rows });
  });

  // Temporary Stories System (24h / 48h / 72h / 168h)
  app.get('/api/stories', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const now = new Date();
    const rows = await db
      .select({
        id: stories.id,
        storyType: stories.storyType,
        mediaUrl: stories.mediaUrl,
        caption: stories.caption,
        bgGradient: stories.bgGradient,
        musicLink: stories.musicLink,
        stickers: stories.stickers,
        visibility: stories.visibility,
        durationHours: stories.durationHours,
        viewsCount: stories.viewsCount,
        expiresAt: stories.expiresAt,
        createdAt: stories.createdAt,
        authorId: users.id,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorAvatarUrl: users.avatarUrl,
      })
      .from(stories)
      .innerJoin(users, eq(stories.authorId, users.id))
      .where(and(eq(stories.isArchived, false), gt(stories.expiresAt, now)))
      .orderBy(desc(stories.createdAt))
      .limit(50);

    let viewedIds = new Set<number>();
    if (me && rows.length > 0) {
      const sSql = sql.join(rows.map((r) => sql`${r.id}`), sql`, `);
      const views = await db.select({ storyId: storyViews.storyId }).from(storyViews).where(and(eq(storyViews.viewerId, me.id), sql`${storyViews.storyId} IN (${sSql})`));
      viewedIds = new Set(views.map((v) => v.storyId));
    }
    res.json({ stories: rows.map((r) => ({ ...r, viewedByMe: viewedIds.has(r.id) })) });
  });

  app.post('/api/stories', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      storyType: z.enum(['text', 'image', 'video', 'music']).default('text'),
      caption: z.string().trim().max(260).optional(),
      mediaUrl: z.string().trim().max(500).optional(),
      musicLink: z.string().trim().max(300).optional(),
      bgGradient: z.string().trim().max(80).optional(),
      stickers: z.array(z.string().trim().max(12)).max(6).optional(),
      visibility: z.enum(['public', 'followers', 'friends']).default('public'),
      durationHours: z.enum(['24', '48', '72', '168']).or(z.number()).optional(),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid story data.' }); return; }
    const hrs = [24, 48, 72, 168].includes(Number(parsed.data.durationHours)) ? Number(parsed.data.durationHours) : 24;
    const expiresAt = new Date(Date.now() + hrs * 3600_000);
    const [created] = await db.insert(stories).values({
      authorId: me.id,
      storyType: parsed.data.storyType,
      caption: parsed.data.caption ?? '',
      mediaUrl: safeUrl(parsed.data.mediaUrl),
      musicLink: safeUrl(parsed.data.musicLink),
      bgGradient: parsed.data.bgGradient || 'from-violet-700 via-indigo-700 to-blue-700',
      stickers: parsed.data.stickers ?? [],
      visibility: parsed.data.visibility,
      durationHours: hrs,
      expiresAt,
    }).returning();
    res.status(201).json({ story: created });
  });

  app.post('/api/stories/:id/view', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [inserted] = await db.insert(storyViews).values({ storyId: id, viewerId: me.id }).onConflictDoNothing().returning();
    if (inserted) {
      await db.update(stories).set({ viewsCount: sql`${stories.viewsCount} + 1` }).where(eq(stories.id, id));
    }
    res.json({ viewed: true });
  });

  app.delete('/api/stories/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(stories).where(and(eq(stories.id, id), eq(stories.authorId, me.id)));
    res.json({ deleted: true });
  });

  app.get('/api/stories/archive', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const rows = await db.select().from(stories).where(eq(stories.authorId, me.id)).orderBy(desc(stories.createdAt)).limit(40);
    res.json({ archive: rows });
  });

  // Short Videos Feed & Upload
  app.get('/api/videos', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : null;
    const rows = await db
      .select({
        id: videoEntries.id,
        title: videoEntries.title,
        description: videoEntries.description,
        category: videoEntries.category,
        videoUrl: videoEntries.videoUrl,
        thumbnailUrl: videoEntries.thumbnailUrl,
        captionText: videoEntries.captionText,
        tags: videoEntries.tags,
        processingStatus: videoEntries.processingStatus,
        likesCount: videoEntries.likesCount,
        viewsCount: videoEntries.viewsCount,
        createdAt: videoEntries.createdAt,
        creatorId: users.id,
        creatorUsername: users.username,
        creatorDisplayName: users.displayName,
        creatorAvatarUrl: users.avatarUrl,
        creatorIsVerified: users.isVerified,
      })
      .from(videoEntries)
      .innerJoin(users, eq(videoEntries.creatorId, users.id))
      .where(category ? eq(videoEntries.category, category) : undefined)
      .orderBy(desc(videoEntries.createdAt))
      .limit(40);

    let likedIds = new Set<number>();
    if (me && rows.length > 0) {
      const vSql = sql.join(rows.map((r) => sql`${r.id}`), sql`, `);
      const likes = await db.select({ videoId: videoLikes.videoId }).from(videoLikes).where(and(eq(videoLikes.userId, me.id), sql`${videoLikes.videoId} IN (${vSql})`));
      likedIds = new Set(likes.map((l) => l.videoId));
    }
    res.json({ videos: rows.map((r) => ({ ...r, likedByMe: likedIds.has(r.id) })) });
  });

  app.post('/api/videos', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      title: z.string().trim().min(2).max(100),
      description: z.string().trim().max(600).optional(),
      category: z.enum(['gaming', 'design', 'tutorial', 'culture', 'music', 'community']).default('gaming'),
      videoUrl: z.string().trim().url('Provide a valid https video URL.'),
      thumbnailUrl: z.string().trim().max(500).optional(),
      captionText: z.string().trim().max(300).optional(),
      tags: z.array(z.string().trim().max(24)).max(8).optional(),
    }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid video details.' });
      return;
    }
    const vUrl = safeUrl(parsed.data.videoUrl);
    if (!vUrl) { res.status(400).json({ error: 'Only http/https video URLs are allowed.' }); return; }
    const [created] = await db.insert(videoEntries).values({
      creatorId: me.id,
      title: parsed.data.title,
      description: parsed.data.description ?? '',
      category: parsed.data.category,
      videoUrl: vUrl,
      thumbnailUrl: safeUrl(parsed.data.thumbnailUrl),
      captionText: parsed.data.captionText ?? '',
      tags: parsed.data.tags ?? [],
      processingStatus: 'ready',
    }).returning();
    res.status(201).json({ video: created });
  });

  app.post('/api/videos/:id/like', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(videoLikes).where(and(eq(videoLikes.videoId, id), eq(videoLikes.userId, me.id))).limit(1);
    let liked = false;
    if (existing) await db.delete(videoLikes).where(eq(videoLikes.id, existing.id));
    else { await db.insert(videoLikes).values({ videoId: id, userId: me.id }); liked = true; }
    const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(videoLikes).where(eq(videoLikes.videoId, id));
    await db.update(videoEntries).set({ likesCount: cnt?.n ?? 0 }).where(eq(videoEntries.id, id));
    res.json({ liked, likesCount: cnt?.n ?? 0 });
  });

  // Saved Content Collections (private folders)
  app.get('/api/collections', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const cols = await db.select().from(savedCollections).where(eq(savedCollections.userId, me.id)).orderBy(desc(savedCollections.createdAt));
    const items = cols.length > 0
      ? await db
          .select({ collectionId: savedCollectionItems.collectionId, postId: posts.id, title: posts.title, content: posts.content, category: posts.category, addedAt: savedCollectionItems.addedAt })
          .from(savedCollectionItems)
          .innerJoin(posts, eq(savedCollectionItems.postId, posts.id))
          .where(sql`${savedCollectionItems.collectionId} IN (${sql.join(cols.map((c) => sql`${c.id}`), sql`, `)})`)
      : [];
    res.json({ collections: cols.map((c) => ({ ...c, items: items.filter((i) => i.collectionId === c.id) })) });
  });

  app.post('/api/collections', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const name = String(req.body?.name ?? '').trim();
    if (!name || name.length > 60) { res.status(400).json({ error: 'Collection name is required.' }); return; }
    const [created] = await db.insert(savedCollections).values({
      userId: me.id,
      name,
      description: String(req.body?.description ?? '').slice(0, 180),
      isPrivate: req.body?.isPrivate !== false,
    }).returning();
    res.status(201).json({ collection: { ...created, items: [] } });
  });

  app.patch('/api/collections/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const name = String(req.body?.name ?? '').trim();
    if (!name) { res.status(400).json({ error: 'Name required.' }); return; }
    const [updated] = await db.update(savedCollections).set({ name }).where(and(eq(savedCollections.id, id), eq(savedCollections.userId, me.id))).returning();
    res.json({ collection: updated });
  });

  app.delete('/api/collections/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(savedCollections).where(and(eq(savedCollections.id, id), eq(savedCollections.userId, me.id)));
    res.json({ deleted: true });
  });

  app.post('/api/collections/:id/items', requireAuth, async (req: AuthRequest, res) => {
    const collectionId = parseId(req.params.id);
    const postId = Number(req.body?.postId);
    if (!collectionId || !Number.isInteger(postId) || postId <= 0) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [col] = await db.select().from(savedCollections).where(and(eq(savedCollections.id, collectionId), eq(savedCollections.userId, me.id))).limit(1);
    if (!col) { res.status(404).json({ error: 'Collection not found.' }); return; }
    await db.insert(savedCollectionItems).values({ collectionId, postId }).onConflictDoNothing();
    res.status(201).json({ added: true });
  });

  // Creator Drafts & Real PostgreSQL Analytics
  app.get('/api/creator/drafts', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const drafts = await db.select().from(creatorDrafts).where(eq(creatorDrafts.authorId, me.id)).orderBy(desc(creatorDrafts.updatedAt));
    res.json({ drafts });
  });

  app.post('/api/creator/drafts', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const [created] = await db.insert(creatorDrafts).values({
      authorId: me.id,
      title: String(req.body?.title ?? '').slice(0, 120),
      content: String(req.body?.content ?? '').slice(0, 4000),
      postType: String(req.body?.postType ?? 'text'),
      category: String(req.body?.category ?? 'general'),
      visibility: String(req.body?.visibility ?? 'public'),
      contentWarning: String(req.body?.contentWarning ?? '').slice(0, 120),
      scheduledAt: req.body?.scheduledAt && !Number.isNaN(Date.parse(req.body.scheduledAt)) ? new Date(req.body.scheduledAt) : null,
    }).returning();
    res.status(201).json({ draft: created });
  });

  app.delete('/api/creator/drafts/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(creatorDrafts).where(and(eq(creatorDrafts.id, id), eq(creatorDrafts.authorId, me.id)));
    res.json({ deleted: true });
  });

  app.get('/api/creator/analytics', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const [statsRow, recentPosts, listings] = await Promise.all([
      db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM posts WHERE author_id = ${me.id} AND is_deleted = false) AS total_posts,
          (SELECT COALESCE(sum(likes_count), 0)::int FROM posts WHERE author_id = ${me.id} AND is_deleted = false) AS total_reactions,
          (SELECT COALESCE(sum(comments_count), 0)::int FROM posts WHERE author_id = ${me.id} AND is_deleted = false) AS total_comments,
          (SELECT COALESCE(sum(shares_count), 0)::int FROM posts WHERE author_id = ${me.id} AND is_deleted = false) AS total_shares,
          (SELECT count(*)::int FROM user_followers WHERE following_id = ${me.id} AND status = 'accepted') AS followers,
          (SELECT count(*)::int FROM video_entries WHERE creator_id = ${me.id}) AS total_videos,
          (SELECT count(*)::int FROM creator_drafts WHERE author_id = ${me.id}) AS total_drafts
      `),
      db.select({ id: posts.id, title: posts.title, content: posts.content, likesCount: posts.likesCount, commentsCount: posts.commentsCount, sharesCount: posts.sharesCount, createdAt: posts.createdAt })
        .from(posts).where(and(eq(posts.authorId, me.id), eq(posts.isDeleted, false))).orderBy(desc(posts.createdAt)).limit(10),
      db.select().from(marketplaceItems).where(eq(marketplaceItems.sellerId, me.id)).orderBy(desc(marketplaceItems.createdAt)).limit(10),
    ]);
    const r = (statsRow.rows[0] ?? {}) as Record<string, number>;
    await db.insert(auditLogs).values({ actorId: me.id, action: 'creator.analytics_viewed', entityType: 'user', entityId: String(me.id), details: {} }).catch(() => {});
    res.json({
      stats: {
        totalPosts: Number(r.total_posts ?? 0),
        totalReactions: Number(r.total_reactions ?? 0),
        totalComments: Number(r.total_comments ?? 0),
        totalShares: Number(r.total_shares ?? 0),
        followers: Number(r.followers ?? 0),
        totalVideos: Number(r.total_videos ?? 0),
        totalDrafts: Number(r.total_drafts ?? 0),
      },
      recentPosts,
      listings,
    });
  });
}
