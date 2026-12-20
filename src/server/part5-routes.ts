import crypto from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  channels,
  communities,
  communityMembers,
  communityRoles,
  messages,
  serverBans,
  serverEmojis,
  serverInvitations,
  serverThreadReplies,
  serverThreads,
  serverWarnings,
  users,
  voiceSessions,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { broadcastToRoom } from '../lib/ws-hub.ts';

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getDbUser(req: AuthRequest) {
  if (!req.user?.uid) return null;
  const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return u ?? null;
}

const DEFAULT_SERVER_ROLES = [
  { name: 'Owner', color: '#f59e0b', sortOrder: 1, permissions: ['manage_channels', 'manage_messages', 'manage_roles', 'manage_members', 'invite', 'mention_everyone', 'send_messages', 'attach_files'] },
  { name: 'Co-Owner', color: '#fb923c', sortOrder: 2, permissions: ['manage_channels', 'manage_messages', 'manage_roles', 'manage_members', 'invite', 'send_messages'] },
  { name: 'Administrator', color: '#ef4444', sortOrder: 3, permissions: ['manage_channels', 'manage_messages', 'manage_roles', 'manage_members', 'invite', 'send_messages'] },
  { name: 'Moderator', color: '#8b5cf6', sortOrder: 4, permissions: ['manage_messages', 'manage_members', 'invite', 'send_messages'] },
  { name: 'Manager', color: '#3b82f6', sortOrder: 5, permissions: ['invite', 'manage_messages', 'send_messages'] },
  { name: 'VIP', color: '#06b6d4', sortOrder: 6, permissions: ['send_messages', 'attach_files', 'embed_links', 'use_reactions'] },
  { name: 'Member', color: '#10b981', sortOrder: 7, permissions: ['send_messages', 'attach_files', 'use_reactions'] },
  { name: 'New Member', color: '#64748b', sortOrder: 8, permissions: ['send_messages', 'use_reactions'] },
  { name: 'Muted', color: '#475569', sortOrder: 9, permissions: [] },
];

async function isServerManager(communityId: number, user: { id: number; role: string }): Promise<boolean> {
  if (['super_admin', 'admin'].includes(user.role)) return true;
  const [comm] = await db.select({ ownerId: communities.ownerId }).from(communities).where(eq(communities.id, communityId)).limit(1);
  if (comm?.ownerId === user.id) return true;
  const [mem] = await db
    .select({ role: communityMembers.role })
    .from(communityMembers)
    .where(and(eq(communityMembers.communityId, communityId), eq(communityMembers.userId, user.id)))
    .limit(1);
  return Boolean(mem && ['owner', 'co-owner', 'admin', 'administrator', 'moderator', 'manager'].includes(mem.role.toLowerCase()));
}

async function ensureDefaultRoles(communityId: number) {
  const existing = await db.select({ id: communityRoles.id }).from(communityRoles).where(eq(communityRoles.communityId, communityId)).limit(1);
  if (existing.length > 0) return;
  for (const r of DEFAULT_SERVER_ROLES) {
    await db.insert(communityRoles).values({ communityId, ...r }).onConflictDoNothing();
  }
}

export function registerPart5Routes(app: Express) {
  // Server Discovery with category/language/search filters
  app.get('/api/servers/discover', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : null;
    const language = typeof req.query.language === 'string' && req.query.language !== 'all' ? req.query.language : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const type = typeof req.query.type === 'string' && req.query.type !== 'all' ? req.query.type : null;

    const filters = [eq(communities.isPublic, true), eq(communities.isArchived, false)];
    if (category) filters.push(eq(communities.category, category));
    if (language) filters.push(eq(communities.language, language));
    if (type) filters.push(eq(communities.communityType, type));
    if (q) filters.push(or(ilike(communities.name, `%${q}%`), ilike(communities.description, `%${q}%`))!);

    const list = await db.select().from(communities).where(and(...filters)).orderBy(desc(communities.isOfficial), desc(communities.memberCount), communities.name).limit(60);
    let joinedSet = new Set<number>();
    if (me) {
      const mems = await db.select({ cid: communityMembers.communityId }).from(communityMembers).where(eq(communityMembers.userId, me.id));
      joinedSet = new Set(mems.map((m) => m.cid));
    }
    res.json({ servers: list.map((s) => ({ ...s, isMember: joinedSet.has(s.id) })) });
  });

  // Full Create Server with default roles, rules, welcome message, and categorized channels
  app.post('/api/servers', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        name: z.string().trim().min(3).max(50),
        description: z.string().trim().max(400).optional(),
        category: z.string().trim().min(2).max(32).default('gaming'),
        communityType: z.enum(['server', 'community', 'group']).default('server'),
        language: z.enum(['en', 'ar', 'fr', 'es']).default('en'),
        isPublic: z.boolean().default(true),
        memberLimit: z.number().int().min(0).max(50000).default(0),
        rules: z.string().trim().max(1500).optional(),
        welcomeMessage: z.string().trim().max(400).optional(),
        themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#8b5cf6'),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid server settings.' });
        return;
      }
      const d = parsed.data;
      const slug = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'server'}-${Date.now() % 100000}`;
      const iconLabel = d.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'SV';

      const [created] = await db.insert(communities).values({
        slug,
        name: d.name,
        description: d.description ?? '',
        category: d.category,
        communityType: d.communityType,
        language: d.language,
        isPublic: d.isPublic,
        memberLimit: d.memberLimit,
        rules: d.rules || 'Be respectful, no spam, follow community guidelines.',
        welcomeMessage: d.welcomeMessage || `Welcome to ${d.name}!`,
        themeColor: d.themeColor,
        accentColor: d.themeColor,
        iconLabel,
        ownerId: me.id,
        memberCount: 1,
      }).returning();

      await db.insert(communityMembers).values({ communityId: created.id, userId: me.id, role: 'owner' });
      await ensureDefaultRoles(created.id);

      await db.insert(channels).values([
        { communityId: created.id, slug: 'welcome', name: 'welcome', channelType: 'welcome', categoryLabel: 'Information', topic: d.welcomeMessage || `Welcome to ${d.name}!`, sortOrder: 1 },
        { communityId: created.id, slug: 'rules', name: 'rules', channelType: 'rules', categoryLabel: 'Information', topic: d.rules || 'Server rules and guidelines.', sortOrder: 2 },
        { communityId: created.id, slug: 'announcements', name: 'announcements', channelType: 'announcement', categoryLabel: 'Information', topic: 'Official news and updates.', sortOrder: 3 },
        { communityId: created.id, slug: 'general', name: 'general', channelType: 'text', categoryLabel: 'Text Channels', topic: 'Main chat workspace.', sortOrder: 4 },
        { communityId: created.id, slug: 'gaming', name: 'gaming', channelType: 'text', categoryLabel: 'Text Channels', topic: 'Squad up and talk games.', sortOrder: 5 },
        { communityId: created.id, slug: 'forum', name: 'forum', channelType: 'forum', categoryLabel: 'Forums', topic: 'Structured community discussions.', sortOrder: 6 },
        { communityId: created.id, slug: 'general-voice', name: 'General Voice', channelType: 'voice', categoryLabel: 'Voice Channels', topic: 'Voice presence lobby (audio streaming requires TURN/WebRTC media server).', sortOrder: 7 },
      ]);

      await db.insert(auditLogs).values({ actorId: me.id, action: 'server.created', entityType: 'community', entityId: String(created.id), details: { name: created.name } });
      res.status(201).json({ server: { ...created, isMember: true } });
    } catch (error) {
      console.error('POST /api/servers failed:', error);
      res.status(500).json({ error: 'Unable to create server.' });
    }
  });

  // Update server settings (owner/admin only)
  app.patch('/api/servers/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) {
      res.status(403).json({ error: 'Manager permission required.' });
      return;
    }
    const parsed = z.object({
      name: z.string().trim().min(3).max(50).optional(),
      description: z.string().trim().max(400).optional(),
      rules: z.string().trim().max(1500).optional(),
      welcomeMessage: z.string().trim().max(400).optional(),
      themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      isPublic: z.boolean().optional(),
      memberLimit: z.number().int().min(0).max(50000).optional(),
      autoModKeywords: z.array(z.string().trim().max(30)).max(40).optional(),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid settings update.' }); return; }
    const [updated] = await db.update(communities).set({
      ...parsed.data,
      ...(parsed.data.themeColor ? { accentColor: parsed.data.themeColor } : {}),
    }).where(eq(communities.id, id)).returning();
    await db.insert(auditLogs).values({ actorId: me.id, action: 'server.updated', entityType: 'community', entityId: String(id), details: parsed.data });
    res.json({ server: updated });
  });

  // Server Roles & Permissions
  app.get('/api/servers/:id/roles', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    await ensureDefaultRoles(id);
    const list = await db.select().from(communityRoles).where(eq(communityRoles.communityId, id)).orderBy(communityRoles.sortOrder, communityRoles.name);
    res.json({ roles: list });
  });

  app.post('/api/servers/:id/roles', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Permission denied.' }); return; }
    const name = String(req.body?.name ?? '').trim();
    const color = /^#[0-9a-fA-F]{6}$/.test(req.body?.color) ? req.body.color : '#8b5cf6';
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions.map(String).slice(0, 20) : ['send_messages'];
    if (!name) { res.status(400).json({ error: 'Role name required.' }); return; }
    const [created] = await db.insert(communityRoles).values({ communityId: id, name, color, permissions, sortOrder: Number(req.body?.sortOrder ?? 10) }).returning();
    res.status(201).json({ role: created });
  });

  app.delete('/api/servers/:id/roles/:roleId', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    const roleId = parseId(req.params.roleId);
    if (!id || !roleId) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Permission denied.' }); return; }
    await db.delete(communityRoles).where(and(eq(communityRoles.id, roleId), eq(communityRoles.communityId, id)));
    res.json({ deleted: true });
  });

  // Assign role / kick / warn / timeout / ban / unban
  app.patch('/api/servers/:id/members/:userId/role', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    const userId = parseId(req.params.userId);
    if (!id || !userId) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Permission denied.' }); return; }
    const role = String(req.body?.role ?? 'member').slice(0, 32);
    await db.update(communityMembers).set({ role }).where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, userId)));
    await db.insert(auditLogs).values({ actorId: me.id, action: 'server.role_assigned', entityType: 'community', entityId: String(id), details: { userId, role } });
    res.json({ ok: true, role });
  });

  app.post('/api/servers/:id/moderation', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Moderator permission required.' }); return; }
    const parsed = z.object({
      userId: z.number().int().positive(),
      action: z.enum(['warning', 'timeout', 'kick', 'ban', 'unban']),
      reason: z.string().trim().max(400).default('Rule violation'),
      durationHours: z.number().int().min(0).max(720).optional(),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid moderation action.' }); return; }
    const { userId, action, reason, durationHours } = parsed.data;
    const expiresAt = durationHours && durationHours > 0 ? new Date(Date.now() + durationHours * 3600_000) : null;

    if (action === 'ban') {
      await db.insert(serverBans).values({ communityId: id, userId, bannedById: me.id, reason, expiresAt }).onConflictDoNothing();
      await db.delete(communityMembers).where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, userId)));
      await db.update(communities).set({ memberCount: sql`GREATEST(0, ${communities.memberCount} - 1)` }).where(eq(communities.id, id));
    } else if (action === 'unban') {
      await db.delete(serverBans).where(and(eq(serverBans.communityId, id), eq(serverBans.userId, userId)));
    } else if (action === 'kick') {
      await db.delete(communityMembers).where(and(eq(communityMembers.communityId, id), eq(communityMembers.userId, userId)));
      await db.update(communities).set({ memberCount: sql`GREATEST(0, ${communities.memberCount} - 1)` }).where(eq(communities.id, id));
      await db.insert(serverWarnings).values({ communityId: id, userId, moderatorId: me.id, actionType: 'kick', reason });
    } else {
      await db.insert(serverWarnings).values({ communityId: id, userId, moderatorId: me.id, actionType: action, reason, expiresAt });
    }
    await db.insert(auditLogs).values({ actorId: me.id, action: `server.mod_${action}`, entityType: 'community', entityId: String(id), details: { targetUserId: userId, reason } });
    res.json({ ok: true, action });
  });

  app.get('/api/servers/:id/moderation', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Moderator permission required.' }); return; }
    const [bans, warnings, logs] = await Promise.all([
      db.select({ id: serverBans.id, userId: users.id, username: users.username, displayName: users.displayName, reason: serverBans.reason, createdAt: serverBans.createdAt })
        .from(serverBans).innerJoin(users, eq(serverBans.userId, users.id)).where(eq(serverBans.communityId, id)),
      db.select({ id: serverWarnings.id, userId: users.id, username: users.username, displayName: users.displayName, actionType: serverWarnings.actionType, reason: serverWarnings.reason, createdAt: serverWarnings.createdAt })
        .from(serverWarnings).innerJoin(users, eq(serverWarnings.userId, users.id)).where(eq(serverWarnings.communityId, id)).orderBy(desc(serverWarnings.createdAt)).limit(30),
      db.select().from(auditLogs).where(and(eq(auditLogs.entityType, 'community'), eq(auditLogs.entityId, String(id)))).orderBy(desc(auditLogs.createdAt)).limit(30),
    ]);
    res.json({ bans, warnings, logs });
  });

  // Invitations
  app.get('/api/servers/:id/invites', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const list = await db.select().from(serverInvitations).where(eq(serverInvitations.communityId, id)).orderBy(desc(serverInvitations.createdAt));
    res.json({ invites: list });
  });

  app.post('/api/servers/:id/invites', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const singleUse = Boolean(req.body?.singleUse);
    const maxUses = singleUse ? 1 : Math.max(0, Number(req.body?.maxUses ?? 0));
    const expireHours = Number(req.body?.expireHours ?? 0);
    const expiresAt = expireHours > 0 ? new Date(Date.now() + expireHours * 3600_000) : null;
    const [created] = await db.insert(serverInvitations).values({ communityId: id, creatorId: me.id, code, maxUses, singleUse, expiresAt }).returning();
    res.status(201).json({ invite: created });
  });

  app.delete('/api/servers/:id/invites/:inviteId', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    const inviteId = parseId(req.params.inviteId);
    if (!id || !inviteId) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Permission denied.' }); return; }
    await db.update(serverInvitations).set({ isRevoked: true }).where(and(eq(serverInvitations.id, inviteId), eq(serverInvitations.communityId, id)));
    res.json({ revoked: true });
  });

  app.post('/api/invites/:code/join', requireAuth, async (req: AuthRequest, res) => {
    const code = req.params.code.trim().toUpperCase();
    const me = await getDbUser(req);
    if (!me) return;
    const [inv] = await db.select().from(serverInvitations).where(eq(serverInvitations.code, code)).limit(1);
    if (!inv || inv.isRevoked) { res.status(404).json({ error: 'Invite link is invalid or revoked.' }); return; }
    if (inv.expiresAt && inv.expiresAt < new Date()) { res.status(410).json({ error: 'Invite link has expired.' }); return; }
    if (inv.maxUses > 0 && inv.usesCount >= inv.maxUses) { res.status(410).json({ error: 'Invite link reached max uses.' }); return; }

    const [banned] = await db.select({ id: serverBans.id }).from(serverBans).where(and(eq(serverBans.communityId, inv.communityId), eq(serverBans.userId, me.id))).limit(1);
    if (banned) { res.status(403).json({ error: 'You are banned from this server.' }); return; }

    const [inserted] = await db.insert(communityMembers).values({ communityId: inv.communityId, userId: me.id, role: 'member' }).onConflictDoNothing().returning();
    if (inserted) {
      await db.update(communities).set({ memberCount: sql`${communities.memberCount} + 1` }).where(eq(communities.id, inv.communityId));
      await db.update(serverInvitations).set({ usesCount: sql`${serverInvitations.usesCount} + 1` }).where(eq(serverInvitations.id, inv.id));
    }
    res.json({ joined: true, communityId: inv.communityId });
  });

  // Channel Messages: Edit, Delete, Pin, React, Search
  app.patch('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
    if (!msg) { res.status(404).json({ error: 'Message not found.' }); return; }
    const [ch] = await db.select({ communityId: channels.communityId }).from(channels).where(eq(channels.id, msg.channelId)).limit(1);
    const mgr = ch ? await isServerManager(ch.communityId, me) : false;

    if (typeof req.body?.isPinned === 'boolean' && mgr) {
      const [updated] = await db.update(messages).set({ isPinned: req.body.isPinned }).where(eq(messages.id, id)).returning();
      res.json({ message: updated });
      return;
    }
    if (msg.senderId !== me.id) { res.status(403).json({ error: 'Only the sender can edit this message.' }); return; }
    const content = String(req.body?.content ?? '').trim();
    if (!content) { res.status(400).json({ error: 'Message cannot be empty.' }); return; }
    const [updated] = await db.update(messages).set({ content, isEdited: true }).where(eq(messages.id, id)).returning();
    broadcastToRoom(`channel:${msg.channelId}`, 'channel:message_updated', updated);
    res.json({ message: updated });
  });

  app.delete('/api/messages/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
    if (!msg) return;
    const [ch] = await db.select({ communityId: channels.communityId }).from(channels).where(eq(channels.id, msg.channelId)).limit(1);
    const mgr = ch ? await isServerManager(ch.communityId, me) : false;
    if (msg.senderId !== me.id && !mgr) { res.status(403).json({ error: 'Not authorized.' }); return; }
    await db.delete(messages).where(eq(messages.id, id));
    broadcastToRoom(`channel:${msg.channelId}`, 'channel:message_deleted', { id });
    res.json({ deleted: true });
  });

  app.post('/api/messages/:id/react', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    const emoji = String(req.body?.emoji ?? '👍').slice(0, 8);
    const [msg] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
    if (!msg) return;
    const rx = { ...(msg.reactionsJson ?? {}) } as Record<string, number[]>;
    const list = new Set(Array.isArray(rx[emoji]) ? rx[emoji] : []);
    if (list.has(me.id)) list.delete(me.id); else list.add(me.id);
    if (list.size === 0) delete rx[emoji]; else rx[emoji] = Array.from(list);
    await db.update(messages).set({ reactionsJson: rx }).where(eq(messages.id, id));
    res.json({ reactionsJson: rx });
  });

  // Threads & Forum Discussions
  app.get('/api/channels/:id/threads', async (req, res) => {
    const channelId = parseId(req.params.id);
    if (!channelId) return;
    const list = await db
      .select({
        id: serverThreads.id,
        title: serverThreads.title,
        content: serverThreads.content,
        category: serverThreads.category,
        isPinned: serverThreads.isPinned,
        repliesCount: serverThreads.repliesCount,
        createdAt: serverThreads.createdAt,
        authorUsername: users.username,
        authorDisplayName: users.displayName,
        authorAvatarUrl: users.avatarUrl,
      })
      .from(serverThreads)
      .innerJoin(users, eq(serverThreads.authorId, users.id))
      .where(eq(serverThreads.channelId, channelId))
      .orderBy(desc(serverThreads.isPinned), desc(serverThreads.createdAt));
    res.json({ threads: list });
  });

  app.post('/api/channels/:id/threads', requireAuth, async (req: AuthRequest, res) => {
    const channelId = parseId(req.params.id);
    if (!channelId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const title = String(req.body?.title ?? '').trim();
    const content = String(req.body?.content ?? '').trim();
    if (!title || !content) { res.status(400).json({ error: 'Title and content required.' }); return; }
    const [created] = await db.insert(serverThreads).values({ channelId, authorId: me.id, title, content, category: String(req.body?.category ?? 'discussion').slice(0, 24) }).returning();
    res.status(201).json({ thread: { ...created, authorUsername: me.username, authorDisplayName: me.displayName, authorAvatarUrl: me.avatarUrl } });
  });

  app.get('/api/threads/:id/replies', async (req, res) => {
    const threadId = parseId(req.params.id);
    if (!threadId) return;
    const replies = await db
      .select({ id: serverThreadReplies.id, content: serverThreadReplies.content, createdAt: serverThreadReplies.createdAt, authorDisplayName: users.displayName, authorUsername: users.username, authorAvatarUrl: users.avatarUrl })
      .from(serverThreadReplies)
      .innerJoin(users, eq(serverThreadReplies.authorId, users.id))
      .where(eq(serverThreadReplies.threadId, threadId))
      .orderBy(serverThreadReplies.createdAt);
    res.json({ replies });
  });

  app.post('/api/threads/:id/replies', requireAuth, async (req: AuthRequest, res) => {
    const threadId = parseId(req.params.id);
    if (!threadId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const content = String(req.body?.content ?? '').trim();
    if (!content) { res.status(400).json({ error: 'Reply cannot be empty.' }); return; }
    const [created] = await db.insert(serverThreadReplies).values({ threadId, authorId: me.id, content }).returning();
    await db.update(serverThreads).set({ repliesCount: sql`${serverThreads.repliesCount} + 1` }).where(eq(serverThreads.id, threadId));
    res.status(201).json({ reply: { ...created, authorDisplayName: me.displayName, authorUsername: me.username, authorAvatarUrl: me.avatarUrl } });
  });

  // Custom Server Emojis
  app.get('/api/servers/:id/emojis', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const list = await db.select().from(serverEmojis).where(eq(serverEmojis.communityId, id));
    res.json({ emojis: list });
  });

  app.post('/api/servers/:id/emojis', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me || !(await isServerManager(id, me))) { res.status(403).json({ error: 'Permission denied.' }); return; }
    const name = String(req.body?.name ?? '').trim().slice(0, 24);
    const symbol = String(req.body?.symbol ?? '').trim().slice(0, 8);
    if (!name || !symbol) { res.status(400).json({ error: 'Name and symbol required.' }); return; }
    const [created] = await db.insert(serverEmojis).values({ communityId: id, name, symbol }).returning();
    res.status(201).json({ emoji: created });
  });

  // Voice Channel Presence (honest signaling-ready state)
  app.get('/api/channels/:id/voice', async (req, res) => {
    const channelId = parseId(req.params.id);
    if (!channelId) return;
    const participants = await db
      .select({ id: voiceSessions.id, userId: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl, isMuted: voiceSessions.isMuted, isDeafened: voiceSessions.isDeafened, joinedAt: voiceSessions.joinedAt })
      .from(voiceSessions)
      .innerJoin(users, eq(voiceSessions.userId, users.id))
      .where(eq(voiceSessions.channelId, channelId));
    res.json({ participants, audioNote: 'Presence lobby is live via PostgreSQL/WebSocket. Live peer-to-peer audio streaming requires TURN/WebRTC media server credentials.' });
  });

  app.post('/api/channels/:id/voice/join', requireAuth, async (req: AuthRequest, res) => {
    const channelId = parseId(req.params.id);
    if (!channelId) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.insert(voiceSessions).values({ channelId, userId: me.id, isMuted: Boolean(req.body?.isMuted), isDeafened: Boolean(req.body?.isDeafened) })
      .onConflictDoUpdate({ target: [voiceSessions.channelId, voiceSessions.userId], set: { isMuted: Boolean(req.body?.isMuted), isDeafened: Boolean(req.body?.isDeafened) } });
    broadcastToRoom(`channel:${channelId}`, 'voice:updated', { channelId });
    res.json({ joined: true });
  });

  app.post('/api/channels/:id/voice/leave', requireAuth, async (req: AuthRequest, res) => {
    const channelId = parseId(req.params.id);
    if (!channelId) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(voiceSessions).where(and(eq(voiceSessions.channelId, channelId), eq(voiceSessions.userId, me.id)));
    broadcastToRoom(`channel:${channelId}`, 'voice:updated', { channelId });
    res.json({ left: true });
  });
}
