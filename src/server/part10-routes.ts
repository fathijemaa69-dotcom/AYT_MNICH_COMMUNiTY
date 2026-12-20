import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  abuseReports,
  accountRecoveryRequests,
  adminAuditLogs,
  bookmarks,
  coinLedger,
  diamondLedger,
  loginAttempts,
  loginHistory,
  notifications,
  orderItems,
  posts,
  recoveryCodes,
  securityEvents,
  securityNotifications,
  trustedDevices,
  twoFactorSettings,
  userSessions,
  users,
  wallets,
} from '../db/queries.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';

// Encryption key for TOTP secrets at rest (env var with ephemeral CSPRNG fallback; never hardcoded)
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);
function getTotpKey(): Buffer {
  const raw = process.env['TOTP_ENCRYPTION_KEY'];
  if (raw && raw.length >= 16) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getTotpKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new Error('Malformed encrypted secret');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getTotpKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
}

// RFC 4648 Base32 encode/decode for RFC 6238 TOTP
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(str: string): Buffer {
  const cleaned = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i += 1) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(cleaned[i]);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function computeTotp(secretBase32: string, stepOffset = 0): string {
  const counter = Math.floor(Date.now() / 30000) + stepOffset;
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', base32Decode(secretBase32)).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

function verifyTotp(secretBase32: string, code: string): boolean {
  const normalized = code.trim();
  if (!/^\d{6}$/.test(normalized)) return false;
  for (const offset of [-1, 0, 1]) {
    const candidate = computeTotp(secretBase32, offset);
    if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(normalized))) return true;
  }
  return false;
}

function hashRecoveryCode(code: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(code.toUpperCase().replace(/[^A-Z0-9]/g, ''), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyRecoveryCodeHash(code: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(code.toUpperCase().replace(/[^A-Z0-9]/g, ''), salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

// Lightweight in-memory rate limiter for sensitive security & auth endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimitMiddleware(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'anon'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait briefly before retrying.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

function getIpHint(req: Request): string {
  const raw = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  if (!raw) return 'unknown';
  const parts = raw.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.x.x` : raw.slice(0, 12);
}

async function getDbUser(req: AuthRequest) {
  if (!req.user) return null;
  const [found] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return found ?? null;
}

export function registerPart10Routes(app: Express): void {
  const totpLimiter = rateLimitMiddleware(15, 60_000);
  const reportLimiter = rateLimitMiddleware(10, 60_000);

  // 1. User Security Overview (2FA state, recovery count, trusted devices, alerts)
  app.get('/api/security/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const [twoFa, remainingCodes, devices, alerts] = await Promise.all([
        db.select({ isEnabled: twoFactorSettings.isEnabled, method: twoFactorSettings.method, enabledAt: twoFactorSettings.enabledAt }).from(twoFactorSettings).where(eq(twoFactorSettings.userId, me.id)).limit(1),
        db.select({ c: sql<number>`count(*)::int` }).from(recoveryCodes).where(and(eq(recoveryCodes.userId, me.id), isNull(recoveryCodes.usedAt))),
        db.select().from(trustedDevices).where(eq(trustedDevices.userId, me.id)).orderBy(desc(trustedDevices.lastUsedAt)),
        db.select().from(securityNotifications).where(eq(securityNotifications.userId, me.id)).orderBy(desc(securityNotifications.createdAt)).limit(30),
      ]);
      res.json({
        twoFactor: twoFa[0] ?? { isEnabled: false, method: 'totp', enabledAt: null },
        remainingRecoveryCodes: Number(remainingCodes[0]?.c ?? 0),
        trustedDevices: devices,
        securityNotifications: alerts,
        encryptionConfigured: Boolean(process.env['TOTP_ENCRYPTION_KEY']),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load security settings.' });
    }
  });

  // 2. Real RFC 6238 TOTP 2FA Setup
  app.post('/api/security/2fa/setup', requireAuth, totpLimiter, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const secretBase32 = base32Encode(crypto.randomBytes(20));
      const enc = encryptSecret(secretBase32);

      await db
        .insert(twoFactorSettings)
        .values({ userId: me.id, isEnabled: false, method: 'totp', pendingSecretEnc: enc })
        .onConflictDoUpdate({
          target: [twoFactorSettings.userId],
          set: { pendingSecretEnc: enc, updatedAt: new Date() },
        });

      const issuer = 'AYT MNICH COMMUNITY';
      const otpauthUri = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(me.email || me.username)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;

      res.json({
        secret: secretBase32,
        otpauthUri,
        notice: 'Scan this URI or enter the secret in your authenticator app (Google Authenticator, Authy, 1Password), then confirm with a 6-digit code.',
      });
    } catch (err) {
      console.error('2FA setup failed:', err);
      res.status(500).json({ error: 'Failed to initialize 2FA setup.' });
    }
  });

  app.post('/api/security/2fa/verify', requireAuth, totpLimiter, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({ code: z.string().trim().regex(/^\d{6}$/) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });
        return;
      }

      const [setting] = await db.select().from(twoFactorSettings).where(eq(twoFactorSettings.userId, me.id)).limit(1);
      if (!setting?.pendingSecretEnc) {
        res.status(400).json({ error: 'Start 2FA setup first.' });
        return;
      }

      let secret: string;
      try {
        secret = decryptSecret(setting.pendingSecretEnc);
      } catch {
        res.status(400).json({ error: 'Pending 2FA session expired. Please restart setup.' });
        return;
      }

      if (!verifyTotp(secret, parsed.data.code)) {
        await db.insert(securityEvents).values({
          userId: me.id,
          eventType: '2fa_verify_failed',
          severity: 'low',
          summary: 'Invalid TOTP verification code during setup.',
          ipHint: getIpHint(req),
        });
        res.status(400).json({ error: 'Incorrect 6-digit code. Check your device clock and try again.' });
        return;
      }

      // Generate 8 single-use recovery codes (store scrypt hashes only)
      const plainCodes: string[] = [];
      await db.transaction(async (tx) => {
        await tx
          .update(twoFactorSettings)
          .set({ isEnabled: true, secretEnc: setting.pendingSecretEnc, pendingSecretEnc: null, enabledAt: new Date(), updatedAt: new Date() })
          .where(eq(twoFactorSettings.userId, me.id));

        await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, me.id));
        for (let i = 0; i < 8; i += 1) {
          const code = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
          plainCodes.push(code);
          await tx.insert(recoveryCodes).values({ userId: me.id, codeHash: hashRecoveryCode(code) });
        }

        await tx.insert(securityNotifications).values({
          userId: me.id,
          category: '2fa',
          title: 'Two-factor authentication enabled',
          body: 'TOTP authenticator app protection is now active on your account.',
        });
        await tx.insert(securityEvents).values({
          userId: me.id,
          eventType: '2fa_enabled',
          severity: 'info',
          summary: 'User enabled TOTP two-factor authentication.',
          ipHint: getIpHint(req),
        });
      });

      res.json({ ok: true, enabled: true, recoveryCodes: plainCodes });
    } catch (err) {
      console.error('2FA verify failed:', err);
      res.status(500).json({ error: 'Failed to enable 2FA.' });
    }
  });

  app.post('/api/security/2fa/disable', requireAuth, totpLimiter, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({ code: z.string().trim().min(6).max(20) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a current TOTP code or unused recovery code.' });
        return;
      }

      const [setting] = await db.select().from(twoFactorSettings).where(eq(twoFactorSettings.userId, me.id)).limit(1);
      if (!setting?.isEnabled || !setting.secretEnc) {
        res.status(400).json({ error: '2FA is not currently enabled.' });
        return;
      }

      let valid = false;
      try {
        const secret = decryptSecret(setting.secretEnc);
        if (verifyTotp(secret, parsed.data.code)) valid = true;
      } catch {
        // Fallback to recovery code check
      }

      if (!valid) {
        const unused = await db.select().from(recoveryCodes).where(and(eq(recoveryCodes.userId, me.id), isNull(recoveryCodes.usedAt)));
        const match = unused.find((rc) => verifyRecoveryCodeHash(parsed.data.code, rc.codeHash));
        if (match) {
          valid = true;
          await db.update(recoveryCodes).set({ usedAt: new Date() }).where(eq(recoveryCodes.id, match.id));
        }
      }

      if (!valid) {
        res.status(400).json({ error: 'Invalid authenticator or recovery code.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx
          .update(twoFactorSettings)
          .set({ isEnabled: false, secretEnc: null, pendingSecretEnc: null, updatedAt: new Date() })
          .where(eq(twoFactorSettings.userId, me.id));
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, me.id));
        await tx.insert(securityNotifications).values({
          userId: me.id,
          category: '2fa',
          title: 'Two-factor authentication disabled',
          body: 'TOTP protection was turned off. Re-enable it anytime in Security Settings.',
        });
        await tx.insert(securityEvents).values({
          userId: me.id,
          eventType: '2fa_disabled',
          severity: 'medium',
          summary: 'User disabled TOTP two-factor authentication.',
          ipHint: getIpHint(req),
        });
      });

      res.json({ ok: true, enabled: false });
    } catch {
      res.status(500).json({ error: 'Failed to disable 2FA.' });
    }
  });

  // 3. Trusted Devices
  app.post('/api/security/trusted-devices', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const ua = String(req.headers['user-agent'] ?? 'Web Browser').slice(0, 120);
      const parsed = z.object({ deviceLabel: z.string().trim().min(2).max(60).optional() }).safeParse(req.body);
      const label = parsed.success && parsed.data.deviceLabel ? parsed.data.deviceLabel : ua.slice(0, 48);
      const fingerprintHash = crypto.createHash('sha256').update(`${me.id}:${ua}:${getIpHint(req)}`).digest('hex');
      const [created] = await db.insert(trustedDevices).values({ userId: me.id, deviceLabel: label, fingerprintHash, ipHint: getIpHint(req) }).returning();
      res.status(201).json({ device: created });
    } catch {
      res.status(500).json({ error: 'Failed to add trusted device.' });
    }
  });

  app.delete('/api/security/trusted-devices/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const me = await getDbUser(req);
      if (!me || !Number.isInteger(id)) return;
      await db.delete(trustedDevices).where(and(eq(trustedDevices.id, id), eq(trustedDevices.userId, me.id)));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to remove trusted device.' });
    }
  });

  // 4. Mark security alerts read
  app.post('/api/security/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      await db.update(securityNotifications).set({ isRead: true }).where(eq(securityNotifications.userId, me.id));
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to update security alerts.' });
    }
  });

  // 5. Compromised Account & Abuse Reporting + Account Recovery Request
  app.post('/api/security/report-abuse', requireAuth, reportLimiter, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        reportType: z.enum(['compromised_account', 'spam', 'impersonation', 'malicious_link', 'fraud']).default('compromised_account'),
        targetInfo: z.string().trim().min(2).max(160),
        description: z.string().trim().min(10).max(1200),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please describe the security concern in detail.' });
        return;
      }
      const severity = parsed.data.reportType === 'compromised_account' ? 'high' : 'medium';
      const [created] = await db.insert(abuseReports).values({ reporterId: me.id, ...parsed.data, severity }).returning();
      await db.insert(securityEvents).values({
        userId: me.id,
        eventType: parsed.data.reportType === 'compromised_account' ? 'compromised_report' : 'abuse_report',
        severity,
        summary: `Security report submitted: ${parsed.data.reportType} (${parsed.data.targetInfo.slice(0, 40)})`,
        ipHint: getIpHint(req),
      });
      res.status(201).json({ report: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit security report.' });
    }
  });

  app.post('/api/security/recovery-request', reportLimiter, async (req, res) => {
    try {
      const parsed = z.object({
        contactEmail: z.string().trim().email(),
        reason: z.string().trim().min(10).max(1000),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a valid contact email and recovery explanation.' });
        return;
      }
      const [created] = await db.insert(accountRecoveryRequests).values(parsed.data).returning();
      res.status(201).json({ requestId: created.id, status: created.status });
    } catch {
      res.status(500).json({ error: 'Failed to submit recovery request.' });
    }
  });

  // 6. GDPR-style Personal Data Export (safe — excludes tokens & secret hashes)
  app.get('/api/security/export-data', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const [wallet, coins, diamonds, myPosts, myOrders, myBookmarks, myNotifs, mySessions] = await Promise.all([
        db.select({ aytCoins: wallets.aytCoins, diamonds: wallets.diamonds }).from(wallets).where(eq(wallets.userId, me.id)).limit(1),
        db.select({ txRef: coinLedger.txRef, amount: coinLedger.amount, entryType: coinLedger.entryType, description: coinLedger.description, createdAt: coinLedger.createdAt }).from(coinLedger).where(eq(coinLedger.userId, me.id)),
        db.select({ txRef: diamondLedger.txRef, amount: diamondLedger.amount, entryType: diamondLedger.entryType, description: diamondLedger.description, createdAt: diamondLedger.createdAt }).from(diamondLedger).where(eq(diamondLedger.userId, me.id)),
        db.select({ id: posts.id, title: posts.title, content: posts.content, visibility: posts.visibility, createdAt: posts.createdAt }).from(posts).where(eq(posts.authorId, me.id)),
        db.select({ receiptCode: orderItems.receiptCode, currency: orderItems.currency, finalAmount: orderItems.finalAmount, status: orderItems.status, createdAt: orderItems.createdAt }).from(orderItems).where(eq(orderItems.buyerId, me.id)),
        db.select({ itemType: bookmarks.itemType, title: bookmarks.title, createdAt: bookmarks.createdAt }).from(bookmarks).where(eq(bookmarks.userId, me.id)),
        db.select({ type: notifications.type, title: notifications.title, createdAt: notifications.createdAt }).from(notifications).where(eq(notifications.userId, me.id)).limit(100),
        db.select({ deviceLabel: userSessions.deviceLabel, ipHint: userSessions.ipHint, isActive: userSessions.isActive, lastActiveAt: userSessions.lastActiveAt }).from(userSessions).where(eq(userSessions.userId, me.id)),
      ]);

      const exportPayload = {
        exportedAt: new Date().toISOString(),
        profile: {
          username: me.username,
          displayName: me.displayName,
          email: me.email,
          bio: me.bio,
          country: me.country,
          language: me.language,
          isPrivate: me.isPrivate,
          createdAt: me.createdAt,
        },
        wallet: wallet[0] ?? { aytCoins: 0, diamonds: 0 },
        coinLedger: coins,
        diamondLedger: diamonds,
        posts: myPosts,
        purchases: myOrders,
        bookmarks: myBookmarks,
        notifications: myNotifs,
        sessions: mySessions,
      };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="ayt-mnich-data-${me.username}.json"`);
      res.send(JSON.stringify(exportPayload, null, 2));
    } catch {
      res.status(500).json({ error: 'Failed to export personal data.' });
    }
  });

  // 7. Admin Security Monitoring & Incident Response Dashboard
  app.get('/api/admin/security', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const [events, failedLogins, abuse, recoveryReqs, activeAdminSessions, twoFaEnabledCount] = await Promise.all([
        db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(60),
        db.select({ c: sql<number>`count(*)::int` }).from(loginAttempts).where(and(eq(loginAttempts.succeeded, false), gte(loginAttempts.createdAt, weekAgo))),
        db.select().from(abuseReports).orderBy(desc(abuseReports.createdAt)).limit(40),
        db.select().from(accountRecoveryRequests).orderBy(desc(accountRecoveryRequests.createdAt)).limit(30),
        db
          .select({
            id: userSessions.id,
            deviceLabel: userSessions.deviceLabel,
            ipHint: userSessions.ipHint,
            lastActiveAt: userSessions.lastActiveAt,
            username: users.username,
            role: users.role,
          })
          .from(userSessions)
          .innerJoin(users, eq(userSessions.userId, users.id))
          .where(and(eq(userSessions.isActive, true), sql`${users.role} IN ('super_admin', 'admin', 'moderator')`))
          .orderBy(desc(userSessions.lastActiveAt))
          .limit(20),
        db.select({ c: sql<number>`count(*)::int` }).from(twoFactorSettings).where(eq(twoFactorSettings.isEnabled, true)),
      ]);

      res.json({
        events,
        failedLogins7d: Number(failedLogins[0]?.c ?? 0),
        abuseReports: abuse,
        recoveryRequests: recoveryReqs,
        activeAdminSessions,
        twoFactorEnabledAccounts: Number(twoFaEnabledCount[0]?.c ?? 0),
        configurationStatus: {
          totpEncryptionKeySet: Boolean(process.env['TOTP_ENCRYPTION_KEY']),
          databaseDriver: 'PostgreSQL (parameterized Drizzle ORM)',
          passwordStorage: 'Managed by Firebase Auth (zero plaintext passwords)',
          avScannerConfigured: false,
          paymentWebhookConfigured: false,
        },
      });
    } catch (err) {
      console.error('GET /api/admin/security failed:', err);
      res.status(500).json({ error: 'Failed to load security dashboard.' });
    }
  });

  app.patch('/api/admin/security/events/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return;
      const parsed = z.object({
        status: z.enum(['open', 'investigating', 'resolved']),
        resolutionNote: z.string().trim().min(2).max(500),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const [updated] = await db
        .update(securityEvents)
        .set({ status: parsed.data.status, resolutionNote: parsed.data.resolutionNote, resolvedById: req.dbUser!.id })
        .where(eq(securityEvents.id, id))
        .returning();
      await db.insert(adminAuditLogs).values({
        actorId: req.dbUser!.id,
        actorEmail: req.dbUser!.email,
        actorRole: req.dbUser!.role,
        action: `security_incident.${parsed.data.status}`,
        targetType: 'security_event',
        targetId: String(id),
        reason: parsed.data.resolutionNote,
      });
      res.json({ event: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update security incident.' });
    }
  });

  void loginHistory;
}
