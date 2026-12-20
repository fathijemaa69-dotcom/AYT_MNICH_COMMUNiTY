import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  gameServerReviews,
  gameServerVotes,
  gameServers,
  games,
  gamingEvents,
  gamingIntegrations,
  gamingNews,
  gamingTeamMembers,
  gamingTeams,
  tournamentMatches,
  tournamentParticipants,
  tournaments,
  userAchievements,
  userGames,
  users,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.ts';

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getDbUser(req: AuthRequest) {
  if (!req.user?.uid) return null;
  const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return u ?? null;
}

const SEED_GAMES = [
  { slug: 'minecraft', title: 'Minecraft', genre: 'Sandbox', platforms: ['PC', 'Console', 'Mobile'], description: 'Build, survive, and explore infinite procedural worlds across Java and Bedrock editions.', officialUrl: 'https://www.minecraft.net', coverGradient: 'from-emerald-700 via-green-600 to-lime-500', isFeatured: true },
  { slug: 'roblox', title: 'Roblox', genre: 'Sandbox', platforms: ['PC', 'Mobile', 'Console'], description: 'Massive user-created platform of multiplayer experiences, obbies, roleplay, and minigames.', officialUrl: 'https://www.roblox.com', coverGradient: 'from-rose-700 via-red-600 to-slate-900', isFeatured: true },
  { slug: 'valorant', title: 'Valorant', genre: 'FPS', platforms: ['PC', 'Console'], description: '5v5 character-based tactical shooter emphasizing precision gunplay and agent abilities.', officialUrl: 'https://playvalorant.com', coverGradient: 'from-red-600 via-rose-600 to-indigo-900', isFeatured: true },
  { slug: 'fortnite', title: 'Fortnite', genre: 'Battle Royale', platforms: ['PC', 'Console', 'Mobile'], description: 'Battle Royale, Zero Build, Creative islands, and live seasonal collaborations.', officialUrl: 'https://www.fortnite.com', coverGradient: 'from-blue-600 via-cyan-500 to-violet-600', isFeatured: true },
  { slug: 'cs2', title: 'Counter-Strike 2', genre: 'FPS', platforms: ['PC'], description: 'Competitive tactical shooter built on Source 2 with premier ranked matchmaking.', officialUrl: 'https://www.counter-strike.net', coverGradient: 'from-amber-600 via-orange-600 to-slate-900', isFeatured: false },
  { slug: 'rocket-league', title: 'Rocket League', genre: 'Sports', platforms: ['PC', 'Console'], description: 'High-octane vehicular soccer combining arcade mechanics and ranked competition.', officialUrl: 'https://www.rocketleague.com', coverGradient: 'from-sky-600 via-blue-700 to-orange-500', isFeatured: false },
  { slug: 'genshin-impact', title: 'Genshin Impact', genre: 'RPG', platforms: ['PC', 'Console', 'Mobile'], description: 'Open-world elemental action RPG set across the seven nations of Teyvat.', officialUrl: 'https://genshin.hoyoverse.com', coverGradient: 'from-indigo-600 via-violet-500 to-teal-400', isFeatured: false },
  { slug: 'stardew-valley', title: 'Stardew Valley', genre: 'Simulation', platforms: ['PC', 'Console', 'Mobile'], description: 'Cozy farming, crafting, fishing, and co-op life simulator.', officialUrl: 'https://www.stardewvalley.net', coverGradient: 'from-amber-500 via-emerald-600 to-cyan-700', isFeatured: false },
  { slug: 'ea-fc', title: 'EA Sports FC', genre: 'Sports', platforms: ['PC', 'Console'], description: 'Global football simulation featuring Ultimate Team, Clubs, and Career modes.', officialUrl: 'https://www.ea.com/games/ea-sports-fc', coverGradient: 'from-emerald-600 via-slate-800 to-indigo-900', isFeatured: false },
  { slug: 'terraria', title: 'Terraria', genre: 'Survival', platforms: ['PC', 'Console', 'Mobile'], description: '2D sandbox adventure packed with crafting, boss battles, and exploration.', officialUrl: 'https://terraria.org', coverGradient: 'from-green-700 via-teal-700 to-slate-900', isFeatured: false },
];

let seededGaming = false;
async function ensureGamingSeeded() {
  if (seededGaming) return;
  seededGaming = true;
  try {
    for (const g of SEED_GAMES) {
      await db.insert(games).values(g).onConflictDoNothing({ target: games.slug });
    }
    const existingNews = await db.select({ id: gamingNews.id }).from(gamingNews).limit(1);
    if (existingNews.length === 0) {
      await db.insert(gamingNews).values([
        {
          title: 'AYT MNICH Gaming Hub Launch',
          summary: 'Browse the Game Library, link manual gaming handles honestly, list community Minecraft/Roblox servers, form teams, and organize tournaments.',
          sourceType: 'official',
          gameSlug: 'general',
        },
        {
          title: 'Honest Activity Status Policy',
          summary: 'Manual gaming statuses are clearly badged as Manual Status. Live external player counts and uptime are never fabricated.',
          sourceType: 'official',
          gameSlug: 'general',
        },
      ]);
    }
  } catch (error) {
    seededGaming = false;
    console.error('[Gaming seed] failed:', error);
  }
}

export function registerPart7Routes(app: Express) {
  // Game Library
  app.get('/api/games', optionalAuth, async (req: AuthRequest, res) => {
    await ensureGamingSeeded();
    const me = await getDbUser(req);
    const genre = typeof req.query.genre === 'string' && req.query.genre !== 'all' ? req.query.genre : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const list = await db
      .select()
      .from(games)
      .where(
        genre && q
          ? and(eq(games.genre, genre), ilike(games.title, `%${q}%`))
          : genre
            ? eq(games.genre, genre)
            : q
              ? ilike(games.title, `%${q}%`)
              : undefined,
      )
      .orderBy(desc(games.isFeatured), games.title);

    let favSet = new Set<number>();
    if (me) {
      const favs = await db.select({ gameId: userGames.gameId }).from(userGames).where(eq(userGames.userId, me.id));
      favSet = new Set(favs.map((f) => f.gameId));
    }
    res.json({ games: list.map((g) => ({ ...g, isFavorite: favSet.has(g.id) })) });
  });

  app.post('/api/games/:id/favorite', requireAuth, async (req: AuthRequest, res) => {
    const gameId = parseId(req.params.id);
    if (!gameId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(userGames).where(and(eq(userGames.userId, me.id), eq(userGames.gameId, gameId))).limit(1);
    if (existing) {
      await db.delete(userGames).where(eq(userGames.id, existing.id));
      res.json({ isFavorite: false });
      return;
    }
    await db.insert(userGames).values({
      userId: me.id,
      gameId,
      platform: String(req.body?.platform ?? 'PC').slice(0, 24),
      gamertag: String(req.body?.gamertag ?? '').slice(0, 48),
      isFavorite: true,
    });
    res.status(201).json({ isFavorite: true });
  });

  // Honest Manual Activity Status
  app.patch('/api/gaming/status', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const status = String(req.body?.gamingStatus ?? '').trim().slice(0, 80);
    await db.update(users).set({ gamingStatus: status, updatedAt: new Date() }).where(eq(users.id, me.id));
    res.json({ gamingStatus: status, source: 'manual' });
  });

  // Honest External Gaming Integrations (never stores passwords; flags API-unverified handles)
  app.get('/api/gaming/integrations', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const list = await db.select().from(gamingIntegrations).where(eq(gamingIntegrations.userId, me.id));
    res.json({ integrations: list });
  });

  app.post('/api/gaming/integrations', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      provider: z.enum(['minecraft_java', 'minecraft_bedrock', 'roblox', 'steam', 'discord', 'epic', 'xbox', 'playstation', 'twitch']),
      handle: z.string().trim().min(2).max(60),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Provide a valid provider and username/handle.' }); return; }
    const [row] = await db
      .insert(gamingIntegrations)
      .values({
        userId: me.id,
        provider: parsed.data.provider,
        handle: parsed.data.handle,
        isVerified: false,
        syncEnabled: false,
        statusNote: 'Self-declared handle linked. Live API verification requires provider OAuth keys.',
      })
      .onConflictDoUpdate({
        target: [gamingIntegrations.userId, gamingIntegrations.provider],
        set: { handle: parsed.data.handle, isVerified: false, connectedAt: new Date() },
      })
      .returning();
    res.status(201).json({ integration: row });
  });

  app.delete('/api/gaming/integrations/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = parseId(req.params.id);
    if (!id) return;
    const me = await getDbUser(req);
    if (!me) return;
    await db.delete(gamingIntegrations).where(and(eq(gamingIntegrations.id, id), eq(gamingIntegrations.userId, me.id)));
    res.json({ deleted: true });
  });

  // Minecraft & Roblox Server Directory (never fabricates live player counts or uptime)
  app.get('/api/game-servers', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const gameSlug = typeof req.query.game === 'string' && req.query.game !== 'all' ? req.query.game : null;
    const category = typeof req.query.category === 'string' && req.query.category !== 'all' ? req.query.category : null;

    const list = await db
      .select({
        id: gameServers.id,
        gameSlug: gameServers.gameSlug,
        name: gameServers.name,
        address: gameServers.address,
        version: gameServers.version,
        category: gameServers.category,
        edition: gameServers.edition,
        description: gameServers.description,
        website: gameServers.website,
        votesCount: gameServers.votesCount,
        isVerified: gameServers.isVerified,
        createdAt: gameServers.createdAt,
        ownerUsername: users.username,
        ownerDisplayName: users.displayName,
      })
      .from(gameServers)
      .leftJoin(users, eq(gameServers.ownerId, users.id))
      .where(
        gameSlug && category
          ? and(eq(gameServers.gameSlug, gameSlug), eq(gameServers.category, category))
          : gameSlug
            ? eq(gameServers.gameSlug, gameSlug)
            : category
              ? eq(gameServers.category, category)
              : undefined,
      )
      .orderBy(desc(gameServers.votesCount), desc(gameServers.createdAt));

    let votedSet = new Set<number>();
    if (me && list.length > 0) {
      const sSql = sql.join(list.map((s) => sql`${s.id}`), sql`, `);
      const votes = await db.select({ serverId: gameServerVotes.serverId }).from(gameServerVotes).where(and(eq(gameServerVotes.userId, me.id), sql`${gameServerVotes.serverId} IN (${sSql})`));
      votedSet = new Set(votes.map((v) => v.serverId));
    }
    res.json({ servers: list.map((s) => ({ ...s, votedByMe: votedSet.has(s.id) })) });
  });

  app.post('/api/game-servers', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      gameSlug: z.enum(['minecraft', 'roblox', 'valorant', 'cs2', 'terraria', 'other']).default('minecraft'),
      name: z.string().trim().min(3).max(60),
      address: z.string().trim().min(3).max(120),
      version: z.string().trim().max(32).default('Latest'),
      category: z.enum(['Survival', 'PvP', 'Roleplay', 'Creative', 'Minigames', 'Competitive']).default('Survival'),
      edition: z.enum(['Java', 'Bedrock', 'Crossplay', 'Roblox', 'PC']).default('Java'),
      description: z.string().trim().max(500).optional(),
      website: z.string().trim().max(200).optional(),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid server listing.' }); return; }
    const [created] = await db.insert(gameServers).values({ ...parsed.data, ownerId: me.id, isVerified: false }).returning();
    res.status(201).json({ server: created });
  });

  app.post('/api/game-servers/:id/vote', requireAuth, async (req: AuthRequest, res) => {
    const serverId = parseId(req.params.id);
    if (!serverId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(gameServerVotes).where(and(eq(gameServerVotes.serverId, serverId), eq(gameServerVotes.userId, me.id))).limit(1);
    if (existing) {
      await db.delete(gameServerVotes).where(eq(gameServerVotes.id, existing.id));
    } else {
      await db.insert(gameServerVotes).values({ serverId, userId: me.id });
    }
    const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(gameServerVotes).where(eq(gameServerVotes.serverId, serverId));
    await db.update(gameServers).set({ votesCount: cnt?.n ?? 0 }).where(eq(gameServers.id, serverId));
    res.json({ voted: !existing, votesCount: cnt?.n ?? 0 });
  });

  app.post('/api/game-servers/:id/reviews', requireAuth, async (req: AuthRequest, res) => {
    const serverId = parseId(req.params.id);
    if (!serverId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const rating = Math.min(5, Math.max(1, Number(req.body?.rating ?? 5)));
    const content = String(req.body?.content ?? '').trim().slice(0, 400);
    if (!content) { res.status(400).json({ error: 'Review text required.' }); return; }
    const [created] = await db.insert(gameServerReviews).values({ serverId, authorId: me.id, rating, content }).returning();
    res.status(201).json({ review: created });
  });

  // Gaming Teams
  app.get('/api/gaming/teams', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const list = await db
      .select({
        id: gamingTeams.id,
        slug: gamingTeams.slug,
        name: gamingTeams.name,
        gameSlug: gamingTeams.gameSlug,
        description: gamingTeams.description,
        accentColor: gamingTeams.accentColor,
        leaderId: gamingTeams.leaderId,
        isRecruiting: gamingTeams.isRecruiting,
        createdAt: gamingTeams.createdAt,
        leaderDisplayName: users.displayName,
        leaderUsername: users.username,
      })
      .from(gamingTeams)
      .innerJoin(users, eq(gamingTeams.leaderId, users.id))
      .orderBy(desc(gamingTeams.createdAt));

    const mems = await db.select().from(gamingTeamMembers);
    res.json({
      teams: list.map((t) => {
        const tm = mems.filter((m) => m.teamId === t.id);
        return { ...t, membersCount: tm.length, isMember: me ? tm.some((m) => m.userId === me.id) : false };
      }),
    });
  });

  app.post('/api/gaming/teams', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      name: z.string().trim().min(3).max(50),
      gameSlug: z.string().trim().max(32).default('general'),
      description: z.string().trim().max(300).optional(),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#8b5cf6'),
    }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid team details.' }); return; }
    const slug = `${parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}-${Date.now() % 10000}`;
    const [created] = await db.insert(gamingTeams).values({ ...parsed.data, slug, leaderId: me.id }).returning();
    await db.insert(gamingTeamMembers).values({ teamId: created.id, userId: me.id, role: 'leader' });
    res.status(201).json({ team: { ...created, membersCount: 1, isMember: true } });
  });

  app.post('/api/gaming/teams/:id/join', requireAuth, async (req: AuthRequest, res) => {
    const teamId = parseId(req.params.id);
    if (!teamId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [existing] = await db.select().from(gamingTeamMembers).where(and(eq(gamingTeamMembers.teamId, teamId), eq(gamingTeamMembers.userId, me.id))).limit(1);
    if (existing) {
      await db.delete(gamingTeamMembers).where(eq(gamingTeamMembers.id, existing.id));
      res.json({ isMember: false });
      return;
    }
    await db.insert(gamingTeamMembers).values({ teamId, userId: me.id, role: 'member' });
    res.status(201).json({ isMember: true });
  });

  // Tournaments & Bracket Generation
  app.get('/api/tournaments', optionalAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    const list = await db
      .select({
        id: tournaments.id,
        organizerId: tournaments.organizerId,
        title: tournaments.title,
        gameSlug: tournaments.gameSlug,
        description: tournaments.description,
        rules: tournaments.rules,
        format: tournaments.format,
        maxParticipants: tournaments.maxParticipants,
        status: tournaments.status,
        startsAt: tournaments.startsAt,
        createdAt: tournaments.createdAt,
        organizerName: users.displayName,
      })
      .from(tournaments)
      .leftJoin(users, eq(tournaments.organizerId, users.id))
      .orderBy(desc(tournaments.createdAt));

    const parts = await db
      .select({ tournamentId: tournamentParticipants.tournamentId, userId: tournamentParticipants.userId, wins: tournamentParticipants.wins, losses: tournamentParticipants.losses, displayName: users.displayName, username: users.username })
      .from(tournamentParticipants)
      .innerJoin(users, eq(tournamentParticipants.userId, users.id));
    const matches = await db.select().from(tournamentMatches).orderBy(tournamentMatches.round, tournamentMatches.id);

    res.json({
      tournaments: list.map((t) => {
        const tp = parts.filter((p) => p.tournamentId === t.id);
        return {
          ...t,
          participants: tp,
          matches: matches.filter((m) => m.tournamentId === t.id),
          isRegistered: me ? tp.some((p) => p.userId === me.id) : false,
        };
      }),
    });
  });

  app.post('/api/tournaments', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      title: z.string().trim().min(3).max(80),
      gameSlug: z.string().trim().max(32).default('minecraft'),
      description: z.string().trim().max(400).optional(),
      rules: z.string().trim().max(600).optional(),
      format: z.enum(['single_elimination', 'double_elimination', 'round_robin']).default('single_elimination'),
      maxParticipants: z.number().int().min(2).max(128).default(16),
      startsAt: z.string(),
    }).safeParse(req.body);
    if (!parsed.success || Number.isNaN(Date.parse(parsed.data.startsAt))) {
      res.status(400).json({ error: 'Provide a valid title and start date.' });
      return;
    }
    const [created] = await db.insert(tournaments).values({
      ...parsed.data,
      organizerId: me.id,
      startsAt: new Date(parsed.data.startsAt),
      status: 'registration',
    }).returning();
    res.status(201).json({ tournament: created });
  });

  app.post('/api/tournaments/:id/register', requireAuth, async (req: AuthRequest, res) => {
    const tournamentId = parseId(req.params.id);
    if (!tournamentId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
    if (!t) { res.status(404).json({ error: 'Tournament not found.' }); return; }
    const [existing] = await db.select().from(tournamentParticipants).where(and(eq(tournamentParticipants.tournamentId, tournamentId), eq(tournamentParticipants.userId, me.id))).limit(1);
    if (existing) {
      await db.delete(tournamentParticipants).where(eq(tournamentParticipants.id, existing.id));
      res.json({ isRegistered: false });
      return;
    }
    const [cnt] = await db.select({ n: sql<number>`count(*)::int` }).from(tournamentParticipants).where(eq(tournamentParticipants.tournamentId, tournamentId));
    if ((cnt?.n ?? 0) >= t.maxParticipants) { res.status(409).json({ error: 'Tournament is full.' }); return; }
    await db.insert(tournamentParticipants).values({ tournamentId, userId: me.id });
    res.status(201).json({ isRegistered: true });
  });

  app.post('/api/tournaments/:id/generate-bracket', requireAuth, async (req: AuthRequest, res) => {
    const tournamentId = parseId(req.params.id);
    if (!tournamentId) return;
    const me = await getDbUser(req);
    if (!me) return;
    const [t] = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
    if (!t || (t.organizerId !== me.id && !['super_admin', 'admin'].includes(me.role))) {
      res.status(403).json({ error: 'Only the organizer can generate brackets.' });
      return;
    }
    const parts = await db.select().from(tournamentParticipants).where(eq(tournamentParticipants.tournamentId, tournamentId));
    if (parts.length < 2) { res.status(400).json({ error: 'Need at least 2 registered participants.' }); return; }
    await db.delete(tournamentMatches).where(eq(tournamentMatches.tournamentId, tournamentId));
    for (let i = 0; i < parts.length; i += 2) {
      await db.insert(tournamentMatches).values({
        tournamentId,
        round: 1,
        playerOneId: parts[i].userId,
        playerTwoId: parts[i + 1]?.userId ?? null,
        winnerId: parts[i + 1] ? null : parts[i].userId,
        status: parts[i + 1] ? 'scheduled' : 'completed',
      });
    }
    await db.update(tournaments).set({ status: 'in_progress' }).where(eq(tournaments.id, tournamentId));
    res.json({ ok: true });
  });

  // Gaming Events & News
  app.get('/api/gaming/events', async (_req, res) => {
    const list = await db.select().from(gamingEvents).orderBy(gamingEvents.startsAt).limit(30);
    res.json({ events: list });
  });

  app.post('/api/gaming/events', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const parsed = z.object({
      title: z.string().trim().min(3).max(80),
      gameSlug: z.string().trim().max(32).default('general'),
      eventType: z.string().trim().max(32).default('community_match'),
      description: z.string().trim().max(300).optional(),
      startsAt: z.string(),
    }).safeParse(req.body);
    if (!parsed.success || Number.isNaN(Date.parse(parsed.data.startsAt))) { res.status(400).json({ error: 'Invalid event details.' }); return; }
    const [created] = await db.insert(gamingEvents).values({ ...parsed.data, creatorId: me.id, startsAt: new Date(parsed.data.startsAt) }).returning();
    res.status(201).json({ event: created });
  });

  app.get('/api/gaming/news', async (_req, res) => {
    await ensureGamingSeeded();
    const list = await db
      .select({ id: gamingNews.id, title: gamingNews.title, summary: gamingNews.summary, sourceType: gamingNews.sourceType, sourceUrl: gamingNews.sourceUrl, gameSlug: gamingNews.gameSlug, createdAt: gamingNews.createdAt, authorDisplayName: users.displayName })
      .from(gamingNews)
      .leftJoin(users, eq(gamingNews.authorId, users.id))
      .orderBy(desc(gamingNews.createdAt))
      .limit(25);
    res.json({ news: list });
  });

  app.post('/api/gaming/news', requireAuth, async (req: AuthRequest, res) => {
    const me = await getDbUser(req);
    if (!me) return;
    const isAdmin = ['super_admin', 'admin', 'moderator'].includes(me.role);
    const title = String(req.body?.title ?? '').trim().slice(0, 120);
    const summary = String(req.body?.summary ?? '').trim().slice(0, 600);
    if (!title || !summary) { res.status(400).json({ error: 'Title and summary required.' }); return; }
    const [created] = await db.insert(gamingNews).values({
      authorId: me.id,
      title,
      summary,
      sourceType: isAdmin && req.body?.sourceType === 'official' ? 'official' : 'community',
      gameSlug: String(req.body?.gameSlug ?? 'general').slice(0, 32),
    }).returning();
    res.status(201).json({ news: created });
  });

  // Transparent DB-backed Leaderboards (no fabricated metrics)
  app.get('/api/gaming/leaderboards', async (_req, res) => {
    const rows = await db.execute(sql`
      SELECT
        u.id,
        u.username,
        u.display_name,
        u.avatar_url,
        u.is_verified,
        (SELECT count(*)::int FROM user_achievements ua WHERE ua.user_id = u.id) AS achievements_count,
        (SELECT count(*)::int FROM posts p WHERE p.author_id = u.id AND p.is_deleted = false) AS posts_count,
        (SELECT COALESCE(sum(tp.wins), 0)::int FROM tournament_participants tp WHERE tp.user_id = u.id) AS tournament_wins
      FROM users u
      WHERE u.deleted_at IS NULL
      ORDER BY tournament_wins DESC, achievements_count DESC, posts_count DESC
      LIMIT 20
    `);
    res.json({
      formula: 'Ranked strictly by real PostgreSQL counts: Tournament Wins > Unlocked Achievements > Published Posts.',
      leaders: rows.rows.map((r) => {
        const row = r as Record<string, unknown>;
        return {
          id: Number(row.id),
          username: String(row.username),
          displayName: String(row.display_name),
          avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
          isVerified: Boolean(row.is_verified),
          achievementsCount: Number(row.achievements_count ?? 0),
          postsCount: Number(row.posts_count ?? 0),
          tournamentWins: Number(row.tournament_wins ?? 0),
        };
      }),
    });
  });
}
