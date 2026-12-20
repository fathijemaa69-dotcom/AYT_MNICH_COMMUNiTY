import crypto from 'crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminAuditLogs,
  adminPermissions,
  adminRolePermissions,
  adminRoles,
  adminUsers,
  advertisingCampaigns,
  automationLogs,
  automationRules,
  coinLedger,
  communities,
  creatorEarnings,
  creatorStores,
  diamondLedger,
  marketplaceCategories,
  marketplaceProducts,
  marketplaceReports,
  moderationActions,
  moderationReports,
  orderItems,
  payoutRequests,
  platformSettings,
  posts,
  rewardRules,
  securityEvents,
  sellerVerifications,
  supportMessages,
  supportTickets,
  systemHealthChecks,
  systemNotifications,
  translationKeys,
  userAppeals,
  users,
  walletTransactions,
  wallets,
} from '../db/queries.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';

const DEFAULT_ROLES = [
  { slug: 'owner', name: 'Founder / Owner', description: 'Unrestricted platform ownership and governance.', hierarchyLevel: 100 },
  { slug: 'co_owner', name: 'Co-Owner', description: 'Full platform control except deleting owner role.', hierarchyLevel: 95 },
  { slug: 'super_admin', name: 'Super Administrator', description: 'Manages roles, security, settings, and all modules.', hierarchyLevel: 90 },
  { slug: 'admin', name: 'Administrator', description: 'General platform administration and moderation.', hierarchyLevel: 75 },
  { slug: 'moderator', name: 'Moderator', description: 'Reviews reports, appeals, and enforces community rules.', hierarchyLevel: 50 },
  { slug: 'community_manager', name: 'Community Manager', description: 'Oversees communities, servers, events, and announcements.', hierarchyLevel: 45 },
  { slug: 'marketplace_manager', name: 'Marketplace Manager', description: 'Manages categories, sellers, listings, reports, and payouts.', hierarchyLevel: 45 },
  { slug: 'support_agent', name: 'Support Agent', description: 'Handles user support tickets and private inquiries.', hierarchyLevel: 30 },
  { slug: 'analyst', name: 'Analyst', description: 'Read-only access to aggregated analytics and reports.', hierarchyLevel: 10 },
];

const DEFAULT_PERMISSIONS = [
  { code: 'users.manage', name: 'Manage Users', module: 'users' },
  { code: 'moderation.review', name: 'Review Moderation & Appeals', module: 'moderation' },
  { code: 'servers.manage', name: 'Manage Servers & Communities', module: 'servers' },
  { code: 'marketplace.manage', name: 'Manage Marketplace & Payouts', module: 'marketplace' },
  { code: 'economy.adjust', name: 'Inspect & Adjust Virtual Currencies', module: 'economy' },
  { code: 'analytics.view', name: 'View Platform Analytics', module: 'analytics' },
  { code: 'security.manage', name: 'Manage Security & Incidents', module: 'security' },
  { code: 'settings.manage', name: 'Update Platform Settings', module: 'settings' },
  { code: 'notifications.send', name: 'Send System Announcements', module: 'notifications' },
  { code: 'ads.manage', name: 'Manage Ad Campaigns', module: 'ads' },
  { code: 'translations.manage', name: 'Manage Translations', module: 'translations' },
  { code: 'automation.manage', name: 'Manage Automation Rules', module: 'automation' },
  { code: 'support.respond', name: 'Respond to Support Tickets', module: 'support' },
  { code: 'roles.manage', name: 'Manage Admin Roles & Hierarchy', module: 'roles' },
];

const DEFAULT_AUTOMATIONS = [
  {
    code: 'welcome_workflow',
    name: 'Welcome Notification Workflow',
    description: 'Sends an orientation notification when a new member completes signup.',
    triggerEvent: 'user.registered',
    actionType: 'send_notification',
    isEnabled: true,
  },
  {
    code: 'spam_detection_queue',
    name: 'Spam Signal Moderation Routing',
    description: 'Routes repeated spam signals and rapid comment flags into the moderation queue.',
    triggerEvent: 'content.spam_signal',
    actionType: 'enqueue_moderation',
    isEnabled: true,
  },
  {
    code: 'marketplace_review_alert',
    name: 'Marketplace Copyright Claim Alert',
    description: 'Prioritizes copyright and fraud claims for Marketplace Manager review.',
    triggerEvent: 'market.report_created',
    actionType: 'elevate_priority',
    isEnabled: true,
  },
  {
    code: 'backup_reminder',
    name: 'Database Backup Readiness Check',
    description: 'Logs scheduled backup reminders in the admin audit trail.',
    triggerEvent: 'schedule.daily',
    actionType: 'log_reminder',
    isEnabled: false,
  },
];

let part9Seeded = false;
async function ensurePart9Seeded() {
  if (part9Seeded) return;
  try {
    for (const role of DEFAULT_ROLES) {
      await db.insert(adminRoles).values({ ...role, isSystem: true }).onConflictDoNothing();
    }
    for (const perm of DEFAULT_PERMISSIONS) {
      await db.insert(adminPermissions).values(perm).onConflictDoNothing();
    }
    for (const auto of DEFAULT_AUTOMATIONS) {
      await db.insert(automationRules).values(auto).onConflictDoNothing();
    }

    const defaultSettings: Array<{ key: string; category: string; valueJson: Record<string, unknown> }> = [
      {
        key: 'platform_identity',
        category: 'general',
        valueJson: {
          platformName: 'AYT MNICH COMMUNITY',
          defaultTheme: 'obsidian',
          maintenanceMode: false,
          registrationEnabled: true,
          uploadMaxMb: 50,
          defaultLanguage: 'en',
        },
      },
      {
        key: 'marketplace_config',
        category: 'marketplace',
        valueJson: {
          commissionRatePct: 10,
          requireSellerVerificationForPayout: true,
          allowedFormats: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'pdf', 'zip', 'svg', 'psd'],
        },
      },
      {
        key: 'security_policies',
        category: 'security',
        valueJson: {
          authRateLimitPerMin: 20,
          recommendAdmin2fa: true,
          blockSuspiciousUploads: true,
          dataRetentionDays: 365,
        },
      },
    ];
    for (const s of defaultSettings) {
      await db.insert(platformSettings).values(s).onConflictDoNothing();
    }
    part9Seeded = true;
  } catch (err) {
    console.error('Part 9 seed warning:', err);
  }
}

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function safeUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

async function getAdminLevel(user: typeof users.$inferSelect): Promise<number> {
  if (user.isFounder || user.role === 'super_admin') return 100;
  const [au] = await db
    .select({ level: adminRoles.hierarchyLevel })
    .from(adminUsers)
    .innerJoin(adminRoles, eq(adminUsers.roleId, adminRoles.id))
    .where(and(eq(adminUsers.userId, user.id), eq(adminUsers.isActive, true)))
    .limit(1);
  if (au) return au.level;
  if (user.role === 'admin') return 75;
  if (user.role === 'moderator') return 50;
  return 0;
}

async function logAdminAudit(
  actor: typeof users.$inferSelect | undefined,
  action: string,
  targetType: string,
  targetId: string,
  reason: string,
  previousState: Record<string, unknown> = {},
  newState: Record<string, unknown> = {},
) {
  await db.insert(adminAuditLogs).values({
    actorId: actor?.id ?? null,
    actorEmail: actor?.email ?? '',
    actorRole: actor?.role ?? '',
    action,
    targetType,
    targetId,
    reason,
    previousState,
    newState,
  });
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function registerPart9Routes(app: Express): void {
  ensurePart9Seeded().catch(() => {});

  // 1. User Management (search, verify, suspend, restore, warn)
  app.get('/api/admin/users', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const rows = await db
        .select({
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          email: users.email,
          role: users.role,
          isVerified: users.isVerified,
          isFounder: users.isFounder,
          isPrivate: users.isPrivate,
          deletedAt: users.deletedAt,
          createdAt: users.createdAt,
          lastSeenAt: users.lastSeenAt,
        })
        .from(users)
        .where(
          q
            ? or(ilike(users.username, `%${q}%`), ilike(users.displayName, `%${q}%`), ilike(users.email, `%${q}%`))
            : undefined,
        )
        .orderBy(desc(users.createdAt))
        .limit(100);
      res.json({ users: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  app.post('/api/admin/users/:id/action', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const targetId = parseId(req.params.id);
      if (!targetId) return;
      const parsed = z.object({
        action: z.enum(['verify', 'unverify', 'suspend', 'restore', 'warn', 'promote_mod', 'demote_member']),
        reason: z.string().trim().min(3).max(500),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'A clear reason is required for administrative user actions.' });
        return;
      }

      const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const actorLevel = await getAdminLevel(req.dbUser!);
      const targetLevel = await getAdminLevel(target);
      if (targetLevel >= actorLevel && target.id !== req.dbUser!.id && actorLevel < 100) {
        res.status(403).json({ error: 'Cannot perform actions on an account with equal or higher privileges.' });
        return;
      }

      const prev = { role: target.role, isVerified: target.isVerified, deletedAt: target.deletedAt };
      if (parsed.data.action === 'verify') {
        await db.update(users).set({ isVerified: true }).where(eq(users.id, targetId));
      } else if (parsed.data.action === 'unverify') {
        await db.update(users).set({ isVerified: false }).where(eq(users.id, targetId));
      } else if (parsed.data.action === 'suspend') {
        await db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, targetId));
      } else if (parsed.data.action === 'restore') {
        await db.update(users).set({ deletedAt: null }).where(eq(users.id, targetId));
      } else if (parsed.data.action === 'promote_mod' && actorLevel >= 75) {
        await db.update(users).set({ role: 'moderator' }).where(eq(users.id, targetId));
      } else if (parsed.data.action === 'demote_member' && actorLevel >= 75 && !target.isFounder) {
        await db.update(users).set({ role: 'member' }).where(eq(users.id, targetId));
      }

      await db.insert(moderationActions).values({
        moderatorId: req.dbUser!.id,
        targetUserId: targetId,
        targetType: 'user',
        targetId,
        actionType: parsed.data.action,
        reason: parsed.data.reason,
      });

      await logAdminAudit(req.dbUser, `user.${parsed.data.action}`, 'user', String(targetId), parsed.data.reason, prev, { action: parsed.data.action });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to apply user action.' });
    }
  });

  // 2. Admin Roles & Custom Role Creation (hierarchy enforced)
  app.get('/api/admin/roles', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      await ensurePart9Seeded();
      const [roles, perms, rolePerms, assignments] = await Promise.all([
        db.select().from(adminRoles).orderBy(desc(adminRoles.hierarchyLevel)),
        db.select().from(adminPermissions).orderBy(adminPermissions.module, adminPermissions.code),
        db.select().from(adminRolePermissions),
        db
          .select({
            id: adminUsers.id,
            userId: adminUsers.userId,
            roleId: adminUsers.roleId,
            require2fa: adminUsers.require2fa,
            username: users.username,
            displayName: users.displayName,
            roleName: adminRoles.name,
          })
          .from(adminUsers)
          .innerJoin(users, eq(adminUsers.userId, users.id))
          .innerJoin(adminRoles, eq(adminUsers.roleId, adminRoles.id)),
      ]);
      res.json({ roles, permissions: perms, rolePermissions: rolePerms, assignments });
    } catch {
      res.status(500).json({ error: 'Failed to load RBAC roles.' });
    }
  });

  app.post('/api/admin/roles', requireAuth, requireRole('super_admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        name: z.string().trim().min(3).max(48),
        description: z.string().trim().max(240).optional(),
        hierarchyLevel: z.number().int().min(5).max(89),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid role definition (hierarchy must be 5–89).' });
        return;
      }
      const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32);
      const [created] = await db
        .insert(adminRoles)
        .values({ slug: slug || `role_${Date.now()}`, name: parsed.data.name, description: parsed.data.description ?? '', hierarchyLevel: parsed.data.hierarchyLevel, isSystem: false })
        .returning();
      await logAdminAudit(req.dbUser, 'role.created', 'admin_role', String(created.id), 'Created custom administrator role', {}, { name: created.name, level: created.hierarchyLevel });
      res.status(201).json({ role: created });
    } catch {
      res.status(409).json({ error: 'Role name or slug already exists.' });
    }
  });

  // 3. Unified Content Moderation & Appeals (protects private DMs unless reported)
  app.get('/api/admin/moderation', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (_req, res) => {
    try {
      const [reportsList, appealsList, actionsList, marketReps] = await Promise.all([
        db.select().from(moderationReports).orderBy(desc(moderationReports.createdAt)).limit(60),
        db
          .select({
            id: userAppeals.id,
            userId: userAppeals.userId,
            subject: userAppeals.subject,
            statement: userAppeals.statement,
            status: userAppeals.status,
            reviewNote: userAppeals.reviewNote,
            createdAt: userAppeals.createdAt,
            username: users.username,
          })
          .from(userAppeals)
          .innerJoin(users, eq(userAppeals.userId, users.id))
          .orderBy(desc(userAppeals.createdAt))
          .limit(40),
        db.select().from(moderationActions).orderBy(desc(moderationActions.createdAt)).limit(50),
        db.select().from(marketplaceReports).orderBy(desc(marketplaceReports.createdAt)).limit(40),
      ]);
      res.json({
        reports: reportsList,
        appeals: appealsList,
        actions: actionsList,
        marketplaceReports: marketReps,
        privacyNotice: 'Private messages and private server content are never browsable here unless explicitly reported by a participant.',
      });
    } catch {
      res.status(500).json({ error: 'Failed to load moderation queue.' });
    }
  });

  app.post('/api/admin/moderation/reports/:id/resolve', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const parsed = z.object({
        status: z.enum(['reviewing', 'resolved', 'dismissed']),
        note: z.string().trim().min(2).max(500),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a status and resolution note.' });
        return;
      }
      const [updated] = await db
        .update(moderationReports)
        .set({ status: parsed.data.status, resolutionNote: parsed.data.note, assignedToId: req.dbUser!.id, updatedAt: new Date() })
        .where(eq(moderationReports.id, id))
        .returning();
      await logAdminAudit(req.dbUser, 'moderation.report_updated', 'moderation_report', String(id), parsed.data.note, {}, { status: parsed.data.status });
      res.json({ report: updated });
    } catch {
      res.status(500).json({ error: 'Failed to resolve report.' });
    }
  });

  app.post('/api/appeals', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [me] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
      if (!me) return;
      const parsed = z.object({
        subject: z.string().trim().min(4).max(100),
        statement: z.string().trim().min(10).max(1200),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please explain your appeal clearly.' });
        return;
      }
      const [created] = await db.insert(userAppeals).values({ userId: me.id, ...parsed.data }).returning();
      res.status(201).json({ appeal: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit appeal.' });
    }
  });

  app.patch('/api/admin/appeals/:id', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const parsed = z.object({
        status: z.enum(['reviewing', 'upheld', 'overturned']),
        reviewNote: z.string().trim().min(2).max(500),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const [updated] = await db
        .update(userAppeals)
        .set({ status: parsed.data.status, reviewNote: parsed.data.reviewNote, reviewerId: req.dbUser!.id, updatedAt: new Date() })
        .where(eq(userAppeals.id, id))
        .returning();
      await logAdminAudit(req.dbUser, 'appeal.reviewed', 'user_appeal', String(id), parsed.data.reviewNote, {}, { status: parsed.data.status });
      res.json({ appeal: updated });
    } catch {
      res.status(500).json({ error: 'Failed to review appeal.' });
    }
  });

  // 4. Marketplace Admin (seller verifications, payouts, categories, products)
  app.get('/api/admin/marketplace', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const [verifs, payouts, reports, products, stores, categories] = await Promise.all([
        db
          .select({
            id: sellerVerifications.id,
            userId: sellerVerifications.userId,
            portfolioUrl: sellerVerifications.portfolioUrl,
            statement: sellerVerifications.statement,
            status: sellerVerifications.status,
            createdAt: sellerVerifications.createdAt,
            username: users.username,
          })
          .from(sellerVerifications)
          .innerJoin(users, eq(sellerVerifications.userId, users.id))
          .orderBy(desc(sellerVerifications.createdAt)),
        db
          .select({
            id: payoutRequests.id,
            sellerId: payoutRequests.sellerId,
            currency: payoutRequests.currency,
            amount: payoutRequests.amount,
            destinationLabel: payoutRequests.destinationLabel,
            status: payoutRequests.status,
            reviewNote: payoutRequests.reviewNote,
            createdAt: payoutRequests.createdAt,
            username: users.username,
          })
          .from(payoutRequests)
          .innerJoin(users, eq(payoutRequests.sellerId, users.id))
          .orderBy(desc(payoutRequests.createdAt)),
        db.select().from(marketplaceReports).orderBy(desc(marketplaceReports.createdAt)).limit(50),
        db.select().from(marketplaceProducts).orderBy(desc(marketplaceProducts.publishedAt)).limit(60),
        db.select().from(creatorStores).orderBy(desc(creatorStores.createdAt)).limit(40),
        db.select().from(marketplaceCategories).orderBy(marketplaceCategories.sortOrder),
      ]);
      res.json({ verifications: verifs, payouts, reports, products, stores, categories });
    } catch {
      res.status(500).json({ error: 'Failed to load marketplace admin data.' });
    }
  });

  app.patch('/api/admin/seller-verifications/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const parsed = z.object({ status: z.enum(['approved', 'rejected']), reviewNote: z.string().trim().max(400).optional() }).safeParse(req.body);
      if (!parsed.success) return;
      const [updated] = await db
        .update(sellerVerifications)
        .set({ status: parsed.data.status, reviewNote: parsed.data.reviewNote ?? '', reviewedById: req.dbUser!.id, updatedAt: new Date() })
        .where(eq(sellerVerifications.id, id))
        .returning();
      if (updated && parsed.data.status === 'approved') {
        await db.update(creatorStores).set({ isVerified: true }).where(eq(creatorStores.ownerId, updated.userId));
      }
      await logAdminAudit(req.dbUser, `seller_verification.${parsed.data.status}`, 'seller_verification', String(id), parsed.data.reviewNote ?? '');
      res.json({ verification: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update seller verification.' });
    }
  });

  // 5. Virtual Currency Admin (explicitly audited adjustments — never silent!)
  app.get('/api/admin/economy', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const [coins, diamonds, rules, earningsAgg] = await Promise.all([
        db.select().from(coinLedger).orderBy(desc(coinLedger.createdAt)).limit(50),
        db.select().from(diamondLedger).orderBy(desc(diamondLedger.createdAt)).limit(50),
        db.select().from(rewardRules).orderBy(rewardRules.id),
        db
          .select({
            currency: creatorEarnings.currency,
            gross: sql<number>`COALESCE(SUM(${creatorEarnings.grossAmount}), 0)::int`,
            commission: sql<number>`COALESCE(SUM(${creatorEarnings.commissionAmount}), 0)::int`,
            net: sql<number>`COALESCE(SUM(${creatorEarnings.netAmount}), 0)::int`,
          })
          .from(creatorEarnings)
          .groupBy(creatorEarnings.currency),
      ]);
      res.json({ coinLedger: coins, diamondLedger: diamonds, rewardRules: rules, earningsTotals: earningsAgg });
    } catch {
      res.status(500).json({ error: 'Failed to load economy ledger.' });
    }
  });

  app.post('/api/admin/economy/adjust', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        userId: z.number().int().positive(),
        currency: z.enum(['coins', 'diamonds']),
        amount: z.number().int().min(-100000).max(100000).refine((v) => v !== 0, 'Adjustment cannot be zero.'),
        reason: z.string().trim().min(6).max(300),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid adjustment.' });
        return;
      }

      const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, parsed.data.userId)).limit(1);
      if (!wallet) {
        res.status(404).json({ error: 'Target wallet not found.' });
        return;
      }
      const prevBal = parsed.data.currency === 'coins' ? wallet.aytCoins : wallet.diamonds;
      if (prevBal + parsed.data.amount < 0) {
        res.status(400).json({ error: 'Adjustment would result in a negative balance.' });
        return;
      }

      const newWallet = await db.transaction(async (tx) => {
        const [uw] = await tx
          .update(wallets)
          .set(
            parsed.data.currency === 'coins'
              ? { aytCoins: sql`${wallets.aytCoins} + ${parsed.data.amount}`, updatedAt: new Date() }
              : { diamonds: sql`${wallets.diamonds} + ${parsed.data.amount}`, updatedAt: new Date() },
          )
          .where(eq(wallets.id, wallet.id))
          .returning();
        const ref = `ADM-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        await tx.insert(walletTransactions).values({
          walletId: wallet.id,
          currency: parsed.data.currency,
          amount: parsed.data.amount,
          txType: 'adjustment',
          description: `Admin adjustment: ${parsed.data.reason}`,
        });
        if (parsed.data.currency === 'coins') {
          await tx.insert(coinLedger).values({
            userId: parsed.data.userId,
            txRef: ref,
            amount: parsed.data.amount,
            balanceAfter: uw.aytCoins,
            entryType: 'admin_adjustment',
            description: parsed.data.reason,
            actorId: req.dbUser!.id,
          });
        } else {
          await tx.insert(diamondLedger).values({
            userId: parsed.data.userId,
            txRef: ref,
            amount: parsed.data.amount,
            balanceAfter: uw.diamonds,
            entryType: 'admin_adjustment',
            description: parsed.data.reason,
            actorId: req.dbUser!.id,
          });
        }
        return uw;
      });

      await logAdminAudit(
        req.dbUser,
        `economy.${parsed.data.currency}_adjusted`,
        'wallet',
        String(parsed.data.userId),
        parsed.data.reason,
        { balance: prevBal },
        { balance: parsed.data.currency === 'coins' ? newWallet.aytCoins : newWallet.diamonds, delta: parsed.data.amount },
      );

      res.json({ ok: true, wallet: newWallet });
    } catch {
      res.status(500).json({ error: 'Failed to apply balance adjustment.' });
    }
  });

  // 6. Accurate Real Analytics + Date Filter + CSV Export
  app.get('/api/admin/analytics', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (req, res) => {
    try {
      const days = Math.min(Math.max(Number(req.query['days'] ?? 30), 1), 365);
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const qRes = await db.execute(sql`
        SELECT
          (SELECT count(*)::int FROM users) AS total_users,
          (SELECT count(*)::int FROM users WHERE created_at >= ${since}) AS new_users,
          (SELECT count(*)::int FROM users WHERE last_seen_at >= ${since}) AS active_users,
          (SELECT count(*)::int FROM posts) AS total_posts,
          (SELECT count(*)::int FROM posts WHERE created_at >= ${since}) AS new_posts,
          (SELECT count(*)::int FROM video_entries) AS total_videos,
          (SELECT count(*)::int FROM communities) AS total_communities,
          (SELECT count(*)::int FROM communities WHERE community_type = 'server') AS total_servers,
          (SELECT count(*)::int FROM messages) AS channel_messages,
          (SELECT count(*)::int FROM direct_messages) AS direct_messages,
          (SELECT count(*)::int FROM marketplace_products) AS marketplace_products,
          (SELECT count(*)::int FROM order_items WHERE status = 'completed') AS completed_orders,
          (SELECT count(*)::int FROM coin_ledger) AS coin_tx_count,
          (SELECT count(*)::int FROM diamond_ledger) AS diamond_tx_count,
          (SELECT count(*)::int FROM support_tickets WHERE status IN ('open', 'in_progress')) AS open_tickets
      `);
      const stats = (qRes.rows[0] ?? {}) as Record<string, number>;
      res.json({ windowDays: days, stats });
    } catch (err) {
      console.error('GET /api/admin/analytics failed:', err);
      res.status(500).json({ error: 'Failed to load analytics.' });
    }
  });

  app.get('/api/admin/analytics/export.csv', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const qRes = await db.execute(sql`
        SELECT 'total_users' AS metric, count(*)::int AS value FROM users
        UNION ALL SELECT 'total_posts', count(*)::int FROM posts
        UNION ALL SELECT 'total_videos', count(*)::int FROM video_entries
        UNION ALL SELECT 'total_communities', count(*)::int FROM communities
        UNION ALL SELECT 'total_servers', count(*)::int FROM communities WHERE community_type = 'server'
        UNION ALL SELECT 'channel_messages', count(*)::int FROM messages
        UNION ALL SELECT 'marketplace_products', count(*)::int FROM marketplace_products
        UNION ALL SELECT 'completed_orders', count(*)::int FROM order_items WHERE status = 'completed'
        UNION ALL SELECT 'coin_ledger_entries', count(*)::int FROM coin_ledger
        UNION ALL SELECT 'diamond_ledger_entries', count(*)::int FROM diamond_ledger
      `);
      const lines = ['metric,value', ...(qRes.rows as Array<{ metric: string; value: number }>).map((r) => `${escapeCsvCell(r.metric)},${escapeCsvCell(r.value)}`)];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="ayt-mnich-analytics.csv"');
      res.send(lines.join('\n'));
    } catch {
      res.status(500).json({ error: 'Failed to export CSV.' });
    }
  });

  // 7. Real Platform Health (live PostgreSQL ping, memory, uptime — never fabricated)
  app.get('/api/admin/health', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const start = Date.now();
      await db.execute(sql`SELECT 1`);
      const dbLatencyMs = Date.now() - start;
      const mem = process.memoryUsage();

      await db.insert(systemHealthChecks).values({
        serviceName: 'postgresql',
        status: dbLatencyMs < 1000 ? 'healthy' : 'degraded',
        latencyMs: dbLatencyMs,
        details: { rssMb: Math.round(mem.rss / 1024 / 1024) },
      });

      const recentChecks = await db.select().from(systemHealthChecks).orderBy(desc(systemHealthChecks.checkedAt)).limit(12);
      res.json({
        services: [
          { name: 'API Server', status: 'healthy', detail: `Uptime ${Math.round(process.uptime())}s` },
          { name: 'PostgreSQL Database', status: dbLatencyMs < 1000 ? 'healthy' : 'degraded', detail: `${dbLatencyMs} ms live ping` },
          { name: 'Node Memory', status: 'healthy', detail: `${Math.round(mem.heapUsed / 1024 / 1024)} MB / ${Math.round(mem.heapTotal / 1024 / 1024)} MB heap` },
          { name: 'Antivirus Scanner', status: 'unavailable', detail: 'External AV engine not configured' },
          { name: 'Payment Provider', status: 'unavailable', detail: 'Real-money gateway (e.g. Stripe) not configured' },
        ],
        recentChecks,
      });
    } catch {
      res.status(500).json({ error: 'Health check failed.' });
    }
  });

  // 8. Global Platform Settings & Audit Logs (immutable)
  app.get('/api/admin/settings', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      await ensurePart9Seeded();
      const rows = await db.select().from(platformSettings).orderBy(platformSettings.key);
      res.json({ settings: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load settings.' });
    }
  });

  app.put('/api/admin/settings/:key', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const key = String(req.params.key ?? '').trim();
      const parsed = z.object({ valueJson: z.record(z.string(), z.unknown()), category: z.string().max(40).optional() }).safeParse(req.body);
      if (!parsed.success || !key) return;
      const [prev] = await db.select().from(platformSettings).where(eq(platformSettings.key, key)).limit(1);
      const [updated] = await db
        .insert(platformSettings)
        .values({ key, valueJson: parsed.data.valueJson, category: parsed.data.category ?? 'general', updatedById: req.dbUser!.id })
        .onConflictDoUpdate({
          target: [platformSettings.key],
          set: { valueJson: parsed.data.valueJson, updatedById: req.dbUser!.id, updatedAt: new Date() },
        })
        .returning();
      await logAdminAudit(req.dbUser, 'settings.updated', 'platform_setting', key, 'Updated global setting', prev?.valueJson ?? {}, parsed.data.valueJson);
      res.json({ setting: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update platform setting.' });
    }
  });

  app.get('/api/admin/audit-logs', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (_req, res) => {
    try {
      const rows = await db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(120);
      res.json({ logs: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  });

  // 9. System Notifications, Labeled Ads, Translations, Automation
  app.get('/api/admin/notifications', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const rows = await db.select().from(systemNotifications).orderBy(desc(systemNotifications.createdAt)).limit(40);
      res.json({ notifications: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/admin/notifications', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(5).max(1200),
        notifType: z.enum(['platform', 'maintenance', 'community', 'marketplace', 'event', 'security']).default('platform'),
        audience: z.enum(['all', 'creators', 'admins', 'members']).default('all'),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const [created] = await db.insert(systemNotifications).values({ ...parsed.data, creatorId: req.dbUser!.id }).returning();
      await logAdminAudit(req.dbUser, 'system_notification.sent', 'system_notification', String(created.id), created.title);
      res.status(201).json({ notification: created });
    } catch {
      res.status(500).json({ error: 'Failed to send announcement.' });
    }
  });

  app.get('/api/admin/ads', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const rows = await db.select().from(advertisingCampaigns).orderBy(desc(advertisingCampaigns.createdAt));
      res.json({ campaigns: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load campaigns.' });
    }
  });

  app.post('/api/admin/ads', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        advertiserName: z.string().trim().min(2).max(80),
        title: z.string().trim().min(3).max(100),
        body: z.string().trim().min(5).max(300),
        targetUrl: z.string().trim().max(300),
        placement: z.enum(['feed_sponsored', 'explore_banner', 'market_sidebar']).default('feed_sponsored'),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const safe = safeUrl(parsed.data.targetUrl);
      if (!safe) {
        res.status(400).json({ error: 'Valid http/https destination URL required.' });
        return;
      }
      const [created] = await db.insert(advertisingCampaigns).values({ ...parsed.data, targetUrl: safe, status: 'pending', createdById: req.dbUser!.id }).returning();
      res.status(201).json({ campaign: created });
    } catch {
      res.status(500).json({ error: 'Failed to create campaign.' });
    }
  });

  app.get('/api/admin/translations', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const rows = await db.select().from(translationKeys).orderBy(translationKeys.language, translationKeys.keyPath).limit(200);
      res.json({ keys: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load translation keys.' });
    }
  });

  app.put('/api/admin/translations', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        language: z.enum(['en', 'ar', 'fr', 'es', 'de', 'pt', 'tr', 'ja', 'ko', 'zh']),
        keyPath: z.string().trim().min(2).max(80),
        valueText: z.string().trim().min(1).max(300),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const [row] = await db
        .insert(translationKeys)
        .values({ ...parsed.data, updatedById: req.dbUser!.id })
        .onConflictDoUpdate({
          target: [translationKeys.language, translationKeys.keyPath],
          set: { valueText: parsed.data.valueText, updatedById: req.dbUser!.id, updatedAt: new Date() },
        })
        .returning();
      res.json({ key: row });
    } catch {
      res.status(500).json({ error: 'Failed to save translation override.' });
    }
  });

  app.get('/api/admin/automation', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      await ensurePart9Seeded();
      const [rules, logs] = await Promise.all([
        db.select().from(automationRules).orderBy(automationRules.id),
        db.select().from(automationLogs).orderBy(desc(automationLogs.createdAt)).limit(40),
      ]);
      res.json({ rules, logs });
    } catch {
      res.status(500).json({ error: 'Failed to load automation rules.' });
    }
  });

  app.patch('/api/admin/automation/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const parsed = z.object({ isEnabled: z.boolean() }).safeParse(req.body);
      if (!parsed.success) return;
      const [updated] = await db.update(automationRules).set({ isEnabled: parsed.data.isEnabled }).where(eq(automationRules.id, id)).returning();
      if (updated) {
        await db.insert(automationLogs).values({ ruleId: id, status: 'ok', summary: `Rule ${parsed.data.isEnabled ? 'enabled' : 'disabled'} by ${req.dbUser!.username}` });
      }
      res.json({ rule: updated });
    } catch {
      res.status(500).json({ error: 'Failed to toggle automation rule.' });
    }
  });

  // 10. Support Tickets (User submit + Staff queue/reply)
  app.get('/api/support/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [me] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
      if (!me) return;
      const isStaff = ['super_admin', 'admin', 'moderator'].includes(me.role);
      const rows = await db
        .select({
          id: supportTickets.id,
          userId: supportTickets.userId,
          category: supportTickets.category,
          priority: supportTickets.priority,
          subject: supportTickets.subject,
          status: supportTickets.status,
          createdAt: supportTickets.createdAt,
          updatedAt: supportTickets.updatedAt,
          username: users.username,
        })
        .from(supportTickets)
        .innerJoin(users, eq(supportTickets.userId, users.id))
        .where(isStaff && req.query['scope'] === 'all' ? undefined : eq(supportTickets.userId, me.id))
        .orderBy(desc(supportTickets.updatedAt))
        .limit(60);
      res.json({ tickets: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load support tickets.' });
    }
  });

  app.post('/api/support/tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [me] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
      if (!me) return;
      const parsed = z.object({
        category: z.enum(['general', 'account', 'marketplace', 'security', 'bug', 'appeal']).default('general'),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
        subject: z.string().trim().min(4).max(120),
        body: z.string().trim().min(10).max(2000),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a clear subject and description.' });
        return;
      }
      const [ticket] = await db
        .insert(supportTickets)
        .values({ userId: me.id, category: parsed.data.category, priority: parsed.data.priority, subject: parsed.data.subject, status: 'open' })
        .returning();
      await db.insert(supportMessages).values({ ticketId: ticket.id, senderId: me.id, isStaff: false, body: parsed.data.body });
      res.status(201).json({ ticket });
    } catch {
      res.status(500).json({ error: 'Failed to create support ticket.' });
    }
  });

  app.get('/api/support/tickets/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const [me] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
      if (!me) return;
      const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, id)).limit(1);
      if (!ticket) {
        res.status(404).json({ error: 'Ticket not found.' });
        return;
      }
      const isStaff = ['super_admin', 'admin', 'moderator'].includes(me.role);
      if (ticket.userId !== me.id && !isStaff) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const msgs = await db
        .select({
          id: supportMessages.id,
          body: supportMessages.body,
          isStaff: supportMessages.isStaff,
          createdAt: supportMessages.createdAt,
          username: users.username,
        })
        .from(supportMessages)
        .leftJoin(users, eq(supportMessages.senderId, users.id))
        .where(eq(supportMessages.ticketId, id))
        .orderBy(supportMessages.createdAt);
      res.json({ ticket, messages: msgs });
    } catch {
      res.status(500).json({ error: 'Failed to load ticket.' });
    }
  });

  app.post('/api/support/tickets/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseId(req.params.id);
      if (!id) return;
      const [me] = await db.select().from(users).where(eq(users.uid, req.user!.uid)).limit(1);
      if (!me) return;
      const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, id)).limit(1);
      if (!ticket) return;
      const isStaff = ['super_admin', 'admin', 'moderator'].includes(me.role);
      if (ticket.userId !== me.id && !isStaff) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const parsed = z.object({ body: z.string().trim().min(2).max(2000), status: z.enum(['open', 'in_progress', 'waiting_user', 'resolved', 'closed']).optional() }).safeParse(req.body);
      if (!parsed.success) return;
      const [msg] = await db.insert(supportMessages).values({ ticketId: id, senderId: me.id, isStaff, body: parsed.data.body }).returning();
      await db.update(supportTickets).set({ status: parsed.data.status ?? (isStaff ? 'waiting_user' : 'in_progress'), updatedAt: new Date() }).where(eq(supportTickets.id, id));
      res.status(201).json({ message: msg });
    } catch {
      res.status(500).json({ error: 'Failed to post reply.' });
    }
  });

  // Public servers list for admin inspection
  app.get('/api/admin/servers', requireAuth, requireRole('super_admin', 'admin', 'moderator'), async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: communities.id,
          name: communities.name,
          slug: communities.slug,
          category: communities.category,
          communityType: communities.communityType,
          isOfficial: communities.isOfficial,
          isPublic: communities.isPublic,
          memberCount: communities.memberCount,
          createdAt: communities.createdAt,
        })
        .from(communities)
        .orderBy(desc(communities.memberCount))
        .limit(80);
      res.json({ servers: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load servers.' });
    }
  });

  // Suppress unused import warning for crypto if not directly referenced
  void crypto;
  void gte;
}
