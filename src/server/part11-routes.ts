import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminAuditLogs,
  billingCustomers,
  billingSupportTickets,
  billingWebhookEvents,
  couponRedemptions,
  discountCoupons,
  invoices,
  notifications,
  paymentMethodsReferences,
  paymentTransactions,
  refunds,
  subscriptionBenefits,
  subscriptionEvents,
  subscriptionPlans,
  subscriptionUsage,
  users,
  userSubscriptions,
} from '../db/queries.ts';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';

// ==================================================
// SUBSCRIPTION STATE MACHINE
// ==================================================

export type SubscriptionStatus =
  | 'FREE'
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'PAYMENT_FAILED';

export const VALID_TRANSITIONS: Record<SubscriptionStatus, SubscriptionStatus[]> = {
  FREE: ['TRIALING', 'ACTIVE', 'PAYMENT_FAILED', 'SUSPENDED'],
  TRIALING: ['ACTIVE', 'CANCELLED', 'EXPIRED', 'PAYMENT_FAILED', 'PAST_DUE', 'SUSPENDED'],
  ACTIVE: ['ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'SUSPENDED', 'PAYMENT_FAILED'],
  PAST_DUE: ['ACTIVE', 'CANCELLED', 'EXPIRED', 'SUSPENDED', 'PAYMENT_FAILED'],
  CANCELLED: ['ACTIVE', 'TRIALING', 'EXPIRED', 'FREE', 'SUSPENDED'],
  EXPIRED: ['FREE', 'TRIALING', 'ACTIVE', 'SUSPENDED'],
  SUSPENDED: ['ACTIVE', 'FREE', 'EXPIRED', 'CANCELLED'],
  PAYMENT_FAILED: ['ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED', 'FREE', 'SUSPENDED'],
};

export function canTransitionStatus(from: string, to: string): boolean {
  const allowed = VALID_TRANSITIONS[from as SubscriptionStatus];
  if (!allowed) return false;
  return allowed.includes(to as SubscriptionStatus);
}

// ==================================================
// STRIPE CONFIGURATION & HMAC-SHA256 WEBHOOK VERIFIER
// ==================================================

export function isStripeConfigured(): boolean {
  const key = process.env['STRIPE_SECRET_KEY']?.trim() ?? '';
  return key.startsWith('sk_test_') || key.startsWith('sk_live_');
}

export function getStripeMode(): 'test' | 'live' | 'unconfigured' {
  const key = process.env['STRIPE_SECRET_KEY']?.trim() ?? '';
  if (key.startsWith('sk_live_')) return 'live';
  if (key.startsWith('sk_test_')) return 'test';
  return 'unconfigured';
}

export function verifyStripeSignature(
  rawBody: Buffer | string,
  sigHeader: string | undefined,
  webhookSecret: string,
  toleranceSeconds = 300,
): { ok: boolean; reason?: string } {
  if (!sigHeader || !webhookSecret) {
    return { ok: false, reason: 'Missing Stripe-Signature header or webhook secret.' };
  }
  const parts = sigHeader.split(',').map((s) => s.trim());
  const timestampPart = parts.find((p) => p.startsWith('t='));
  const v1Parts = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!timestampPart || v1Parts.length === 0) {
    return { ok: false, reason: 'Malformed Stripe-Signature header.' };
  }
  const timestamp = Number(timestampPart.slice(2));
  if (!Number.isFinite(timestamp)) {
    return { ok: false, reason: 'Invalid signature timestamp.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > toleranceSeconds) {
    return { ok: false, reason: 'Webhook timestamp outside tolerance window.' };
  }
  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const signedPayload = `${timestamp}.${payload}`;
  const expected = crypto.createHmac('sha256', webhookSecret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  for (const sig of v1Parts) {
    if (!/^[0-9a-fA-F]+$/.test(sig) || sig.length !== expected.length) continue;
    const candidateBuf = Buffer.from(sig, 'hex');
    if (crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: 'Signature mismatch.' };
}

async function stripeRequest<T = Record<string, unknown>>(
  endpoint: string,
  params: Record<string, string | number | boolean | undefined>,
  idempotencyKey?: string,
): Promise<T> {
  const key = process.env['STRIPE_SECRET_KEY']?.trim();
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured.');
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) body.append(k, String(v));
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const resp = await fetch(`https://api.stripe.com/v1${endpoint}`, {
    method: 'POST',
    headers,
    body: body.toString(),
  });
  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const errObj = json['error'] as { message?: string } | undefined;
    throw new Error(errObj?.message || `Stripe API error (${resp.status}).`);
  }
  return json as T;
}

// ==================================================
// DEFAULT SEEDED PLANS & BENEFITS (CONFIGURABLE BY ADMIN)
// ==================================================

const DEFAULT_PLANS = [
  {
    code: 'FREE',
    name: 'Free Membership',
    tagline: 'Everything needed to connect, stay safe, and participate.',
    description: 'Permanent free tier with full account safety, privacy, recovery, reporting, and public community access.',
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    currency: 'USD',
    regionalPricesJson: {
      USD: { monthlyCents: 0, annualCents: 0, currency: 'USD' },
      EUR: { monthlyCents: 0, annualCents: 0, currency: 'EUR' },
      MAD: { monthlyCents: 0, annualCents: 0, currency: 'MAD' },
      GBP: { monthlyCents: 0, annualCents: 0, currency: 'GBP' },
    },
    trialEnabled: false,
    trialDays: 0,
    badgeLabel: null,
    accentGradient: 'from-slate-600 to-slate-800',
    isPublic: true,
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'AYT_PLUS',
    name: 'AYT Plus',
    tagline: 'Personalize your identity and expand everyday creative limits.',
    description: 'Enhanced customization, extra profile themes, custom badges, larger uploads, and more saved collections.',
    monthlyPriceCents: 499,
    annualPriceCents: 4990,
    currency: 'USD',
    regionalPricesJson: {
      USD: { monthlyCents: 499, annualCents: 4990, currency: 'USD' },
      EUR: { monthlyCents: 449, annualCents: 4490, currency: 'EUR' },
      MAD: { monthlyCents: 4900, annualCents: 49000, currency: 'MAD' },
      GBP: { monthlyCents: 399, annualCents: 3990, currency: 'GBP' },
    },
    trialEnabled: true,
    trialDays: 7,
    badgeLabel: 'Popular',
    accentGradient: 'from-blue-600 to-cyan-500',
    isPublic: true,
    isActive: true,
    sortOrder: 2,
  },
  {
    code: 'AYT_PRO',
    name: 'AYT Pro',
    tagline: 'Advanced creator studio, analytics, scheduling, and seller tools.',
    description: 'Built for community leaders and active creators who publish regularly and grow digital storefronts.',
    monthlyPriceCents: 999,
    annualPriceCents: 9990,
    currency: 'USD',
    regionalPricesJson: {
      USD: { monthlyCents: 999, annualCents: 9990, currency: 'USD' },
      EUR: { monthlyCents: 899, annualCents: 8990, currency: 'EUR' },
      MAD: { monthlyCents: 9900, annualCents: 99000, currency: 'MAD' },
      GBP: { monthlyCents: 799, annualCents: 7990, currency: 'GBP' },
    },
    trialEnabled: true,
    trialDays: 7,
    badgeLabel: 'Best for Creators',
    accentGradient: 'from-violet-600 to-blue-600',
    isPublic: true,
    isActive: true,
    sortOrder: 3,
  },
  {
    code: 'AYT_ELITE',
    name: 'AYT Elite',
    tagline: 'Exclusive visual craftsmanship, priority support, and maximum quotas.',
    description: 'Full creative freedom with exclusive cosmetic decorations, advanced analytics, and priority support routing.',
    monthlyPriceCents: 1999,
    annualPriceCents: 19990,
    currency: 'USD',
    regionalPricesJson: {
      USD: { monthlyCents: 1999, annualCents: 19990, currency: 'USD' },
      EUR: { monthlyCents: 1799, annualCents: 17990, currency: 'EUR' },
      MAD: { monthlyCents: 19900, annualCents: 199000, currency: 'MAD' },
      GBP: { monthlyCents: 1599, annualCents: 15990, currency: 'GBP' },
    },
    trialEnabled: false,
    trialDays: 0,
    badgeLabel: 'Elite Tier',
    accentGradient: 'from-fuchsia-600 via-violet-600 to-amber-500',
    isPublic: true,
    isActive: true,
    sortOrder: 4,
  },
];

const DEFAULT_BENEFITS: Array<{
  benefitKey: string;
  name: string;
  description: string;
  category: string;
  valueType: 'boolean' | 'limit' | 'tier';
  applicablePlans: Record<string, boolean | number | string>;
  sortOrder: number;
}> = [
  // Core Safety & Privacy (ALWAYS free for every member)
  {
    benefitKey: 'core_safety_privacy',
    name: 'Account Safety, 2FA, Privacy & Recovery',
    description: 'Two-factor authentication, abuse reporting, data export, and account recovery remain free for everyone.',
    category: 'Safety & Privacy',
    valueType: 'boolean',
    applicablePlans: { FREE: true, AYT_PLUS: true, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 1,
  },
  {
    benefitKey: 'public_community_access',
    name: 'Posts, Comments, Messaging & Communities',
    description: 'Core social feed, messaging, public communities, and basic gaming profile.',
    category: 'Core Social',
    valueType: 'boolean',
    applicablePlans: { FREE: true, AYT_PLUS: true, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 2,
  },
  {
    benefitKey: 'profile_customization_slots',
    name: 'Saved Profile Design Slots',
    description: 'Maximum number of saved custom profile design presets.',
    category: 'Customization',
    valueType: 'limit',
    applicablePlans: { FREE: 2, AYT_PLUS: 10, AYT_PRO: 25, AYT_ELITE: 100 },
    sortOrder: 3,
  },
  {
    benefitKey: 'extra_profile_themes',
    name: 'Additional Profile Themes',
    description: 'Unlock extended theme customization palettes and card styles.',
    category: 'Customization',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: true, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 4,
  },
  {
    benefitKey: 'exclusive_visual_themes',
    name: 'Exclusive Elite Visual Themes & Decorations',
    description: 'Exclusive cosmetic profile decorations and elite theme collections.',
    category: 'Customization',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: false, AYT_PRO: false, AYT_ELITE: true },
    sortOrder: 5,
  },
  {
    benefitKey: 'custom_profile_badges',
    name: 'Custom Membership Profile Badges',
    description: 'Display customizable membership badges on your profile and posts.',
    category: 'Customization',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: true, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 6,
  },
  {
    benefitKey: 'media_upload_limit_mb',
    name: 'Media Upload Size Limit (MB)',
    description: 'Maximum single file size allowance for digital assets and media.',
    category: 'Storage & Media',
    valueType: 'limit',
    applicablePlans: { FREE: 10, AYT_PLUS: 25, AYT_PRO: 50, AYT_ELITE: 100 },
    sortOrder: 7,
  },
  {
    benefitKey: 'media_storage_quota_gb',
    name: 'Creator Storage Allowance (GB)',
    description: 'Total storage quota allocated to creator media and digital files.',
    category: 'Storage & Media',
    valueType: 'limit',
    applicablePlans: { FREE: 1, AYT_PLUS: 5, AYT_PRO: 25, AYT_ELITE: 100 },
    sortOrder: 8,
  },
  {
    benefitKey: 'saved_collections_limit',
    name: 'Saved Collections Limit',
    description: 'Number of bookmark collections in your personal library.',
    category: 'Productivity',
    valueType: 'limit',
    applicablePlans: { FREE: 3, AYT_PLUS: 15, AYT_PRO: 50, AYT_ELITE: 200 },
    sortOrder: 9,
  },
  {
    benefitKey: 'advanced_notifications',
    name: 'Advanced Notification Controls',
    description: 'Granular filtering and priority routing for community alerts.',
    category: 'Productivity',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: true, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 10,
  },
  {
    benefitKey: 'creator_analytics_access',
    name: 'Creator Analytics Dashboard',
    description: 'Track post engagement, storefront conversions, and audience trends.',
    category: 'Creator Tools',
    valueType: 'tier',
    applicablePlans: { FREE: 'none', AYT_PLUS: 'basic', AYT_PRO: 'enhanced', AYT_ELITE: 'advanced' },
    sortOrder: 11,
  },
  {
    benefitKey: 'post_scheduling',
    name: 'Advanced Post Scheduling',
    description: 'Schedule drafts and community announcements in advance.',
    category: 'Creator Tools',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: false, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 12,
  },
  {
    benefitKey: 'marketplace_seller_tools',
    name: 'Marketplace Seller Tools',
    description: 'Enhanced storefront branding, promo code limits, and asset analytics.',
    category: 'Marketplace',
    valueType: 'tier',
    applicablePlans: { FREE: 'limited', AYT_PLUS: 'standard', AYT_PRO: 'advanced', AYT_ELITE: 'elite' },
    sortOrder: 13,
  },
  {
    benefitKey: 'community_management_tools',
    name: 'Expanded Community Management Tools',
    description: 'Extra roles, automation presets, and community customization options.',
    category: 'Communities',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: false, AYT_PRO: true, AYT_ELITE: true },
    sortOrder: 14,
  },
  {
    benefitKey: 'priority_support',
    name: 'Priority Support Eligibility',
    description: 'Expedited review queue for billing and creator support inquiries.',
    category: 'Support',
    valueType: 'boolean',
    applicablePlans: { FREE: false, AYT_PLUS: false, AYT_PRO: false, AYT_ELITE: true },
    sortOrder: 15,
  },
];

let part11SeedPromise: Promise<void> | null = null;

export async function ensurePart11Seeded(): Promise<void> {
  if (!part11SeedPromise) {
    part11SeedPromise = (async () => {
      for (const plan of DEFAULT_PLANS) {
        await db.insert(subscriptionPlans).values(plan).onConflictDoNothing({ target: subscriptionPlans.code });
      }
      for (const b of DEFAULT_BENEFITS) {
        await db
          .insert(subscriptionBenefits)
          .values({
            ...b,
            expirationRule: 'end_of_period',
            isEnabled: true,
          })
          .onConflictDoNothing({ target: subscriptionBenefits.benefitKey });
      }
      await db
        .insert(discountCoupons)
        .values({
          code: 'LAUNCH20',
          description: '20% off your first billing cycle on Plus, Pro, or Elite.',
          discountType: 'percent',
          discountValue: 20,
          currency: 'USD',
          eligiblePlans: ['AYT_PLUS', 'AYT_PRO', 'AYT_ELITE'],
          maxRedemptions: 500,
          perUserLimit: 1,
          campaignTag: 'launch_2026',
          isActive: true,
        })
        .onConflictDoNothing({ target: discountCoupons.code });
    })().catch((err) => {
      console.error('Part 11 seed failed:', err);
      part11SeedPromise = null;
    });
  }
  await part11SeedPromise;
}

// ==================================================
// CENTRAL MEMBERSHIP BENEFITS ENGINE
// ==================================================

export function getEffectivePlanCode(sub: {
  planCode: string;
  status: string;
  currentPeriodEnd?: Date | string | null;
  trialEnd?: Date | string | null;
} | null | undefined): string {
  if (!sub) return 'FREE';
  const now = Date.now();
  if (sub.status === 'ACTIVE') {
    if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() < now - 24 * 60 * 60 * 1000) {
      return 'FREE';
    }
    return sub.planCode || 'FREE';
  }
  if (sub.status === 'TRIALING') {
    if (sub.trialEnd && new Date(sub.trialEnd).getTime() < now) {
      return 'FREE';
    }
    return sub.planCode || 'FREE';
  }
  if (sub.status === 'CANCELLED' && sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() > now) {
    // Still within paid period until period end
    return sub.planCode || 'FREE';
  }
  return 'FREE';
}

export async function getOrCreateUserSubscription(userId: number) {
  await ensurePart11Seeded();
  const [existing] = await db
    .select()
    .from(userSubscriptions)
    .where(eq(userSubscriptions.userId, userId))
    .limit(1);
  if (existing) return existing;

  const [freePlan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.code, 'FREE'))
    .limit(1);
  if (!freePlan) throw new Error('FREE plan missing.');

  const [created] = await db
    .insert(userSubscriptions)
    .values({
      userId,
      planId: freePlan.id,
      planCode: 'FREE',
      status: 'FREE',
      billingCycle: 'none',
      currency: freePlan.currency,
      unitAmountCents: 0,
      provider: 'none',
    })
    .onConflictDoNothing({ target: userSubscriptions.userId })
    .returning();

  if (created) return created;
  const [reloaded] = await db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)).limit(1);
  return reloaded!;
}

export async function checkUserBenefit(userId: number, benefitKey: string) {
  await ensurePart11Seeded();
  const [sub, [benefit]] = await Promise.all([
    getOrCreateUserSubscription(userId),
    db.select().from(subscriptionBenefits).where(eq(subscriptionBenefits.benefitKey, benefitKey)).limit(1),
  ]);
  if (!benefit || !benefit.isEnabled) {
    return { allowed: false, effectivePlan: 'FREE', value: false, usedCount: 0, limit: null, reason: 'Benefit disabled or unavailable.' };
  }
  const effectivePlan = getEffectivePlanCode(sub);
  const rawVal = benefit.applicablePlans?.[effectivePlan] ?? benefit.applicablePlans?.['FREE'];
  const periodKey = new Date().toISOString().slice(0, 7);

  if (benefit.valueType === 'limit') {
    const limit = typeof rawVal === 'number' ? rawVal : 0;
    const [usage] = await db
      .select()
      .from(subscriptionUsage)
      .where(and(eq(subscriptionUsage.userId, userId), eq(subscriptionUsage.benefitKey, benefitKey), eq(subscriptionUsage.periodKey, periodKey)))
      .limit(1);
    const usedCount = usage?.usedCount ?? 0;
    return {
      allowed: usedCount < limit,
      effectivePlan,
      value: limit,
      usedCount,
      limit,
      reason: usedCount < limit ? 'Within quota.' : `Monthly limit (${limit}) reached for ${effectivePlan}.`,
    };
  }
  if (benefit.valueType === 'tier') {
    const tier = String(rawVal ?? 'none');
    return {
      allowed: tier !== 'none' && tier !== 'false' && tier !== '',
      effectivePlan,
      value: tier,
      usedCount: 0,
      limit: null,
      reason: tier !== 'none' ? `Tier "${tier}" active.` : 'Upgrade required for this benefit.',
    };
  }
  const allowed = Boolean(rawVal);
  return {
    allowed,
    effectivePlan,
    value: allowed,
    usedCount: 0,
    limit: null,
    reason: allowed ? 'Included in your plan.' : 'Upgrade your membership to unlock this benefit.',
  };
}

export async function recordSubscriptionEvent(params: {
  subscriptionId: number;
  userId: number;
  eventType: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  fromPlanCode?: string | null;
  toPlanCode?: string | null;
  actorType: 'user' | 'admin' | 'webhook' | 'system';
  actorUserId?: number | null;
  note?: string;
  metadata?: Record<string, unknown>;
}) {
  await db.insert(subscriptionEvents).values({
    subscriptionId: params.subscriptionId,
    userId: params.userId,
    eventType: params.eventType,
    fromStatus: params.fromStatus ?? null,
    toStatus: params.toStatus ?? null,
    fromPlanCode: params.fromPlanCode ?? null,
    toPlanCode: params.toPlanCode ?? null,
    actorType: params.actorType,
    actorUserId: params.actorUserId ?? null,
    note: params.note ?? '',
    metadata: params.metadata ?? {},
  });
}

async function notifyUser(userId: number, title: string, body: string, type = 'subscription') {
  try {
    await db.insert(notifications).values({
      userId,
      type,
      title,
      body,
      linkPath: '/subscriptions?tab=manage',
      isRead: false,
    });
  } catch {
    // non-fatal
  }
}

export async function validateCouponForUser(params: {
  code: string;
  userId: number;
  planCode: string;
  subtotalCents: number;
}) {
  const codeUpper = params.code.trim().toUpperCase();
  const [coupon] = await db.select().from(discountCoupons).where(eq(discountCoupons.code, codeUpper)).limit(1);
  if (!coupon || !coupon.isActive) {
    return { valid: false as const, error: 'Coupon code not found or inactive.' };
  }
  const now = new Date();
  if (coupon.startsAt && new Date(coupon.startsAt) > now) {
    return { valid: false as const, error: 'This promotion has not started yet.' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt) < now) {
    return { valid: false as const, error: 'This coupon has expired.' };
  }
  if (coupon.redemptionsCount >= coupon.maxRedemptions) {
    return { valid: false as const, error: 'This coupon has reached its maximum redemptions.' };
  }
  if (Array.isArray(coupon.eligiblePlans) && coupon.eligiblePlans.length > 0 && !coupon.eligiblePlans.includes(params.planCode)) {
    return { valid: false as const, error: `Coupon applies only to: ${coupon.eligiblePlans.join(', ')}.` };
  }
  const [usedByUser] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(couponRedemptions)
    .where(and(eq(couponRedemptions.couponId, coupon.id), eq(couponRedemptions.userId, params.userId)));
  if (Number(usedByUser?.c ?? 0) >= coupon.perUserLimit) {
    return { valid: false as const, error: 'You have already reached the redemption limit for this coupon.' };
  }
  const discountCents =
    coupon.discountType === 'percent'
      ? Math.floor((params.subtotalCents * Math.min(coupon.discountValue, 90)) / 100)
      : Math.min(coupon.discountValue, params.subtotalCents);

  return {
    valid: true as const,
    coupon,
    discountCents,
    finalCents: Math.max(0, params.subtotalCents - discountCents),
  };
}

function getPlanPriceForCurrency(
  plan: typeof subscriptionPlans.$inferSelect,
  billingCycle: 'monthly' | 'annual',
  requestedCurrency?: string,
) {
  const cur = (requestedCurrency || plan.currency || 'USD').toUpperCase();
  const regional = plan.regionalPricesJson?.[cur];
  if (regional) {
    return {
      currency: regional.currency || cur,
      amountCents: billingCycle === 'annual' ? regional.annualCents : regional.monthlyCents,
    };
  }
  return {
    currency: plan.currency || 'USD',
    amountCents: billingCycle === 'annual' ? plan.annualPriceCents : plan.monthlyPriceCents,
  };
}

// ==================================================
// ROUTE REGISTRATION
// ==================================================

export function registerPart11Routes(app: Express): void {
  // Helper: fetch DB user row for authenticated request
  async function getDbUser(req: AuthRequest) {
    if (!req.user?.uid) return null;
    const [u] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
    return u ?? null;
  }

  // 1. Public Plans & Comparison Matrix (NO hardcoded frontend prices)
  app.get('/api/subscriptions/plans', async (req, res) => {
    try {
      await ensurePart11Seeded();
      const currency = typeof req.query['currency'] === 'string' ? req.query['currency'].toUpperCase() : 'USD';
      const [plans, benefits] = await Promise.all([
        db
          .select()
          .from(subscriptionPlans)
          .where(and(eq(subscriptionPlans.isActive, true), eq(subscriptionPlans.isPublic, true)))
          .orderBy(subscriptionPlans.sortOrder),
        db
          .select()
          .from(subscriptionBenefits)
          .where(eq(subscriptionBenefits.isEnabled, true))
          .orderBy(subscriptionBenefits.sortOrder),
      ]);

      const formattedPlans = plans.map((p) => {
        const monthly = getPlanPriceForCurrency(p, 'monthly', currency);
        const annual = getPlanPriceForCurrency(p, 'annual', currency);
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          tagline: p.tagline,
          description: p.description,
          currency: monthly.currency,
          monthlyPriceCents: monthly.amountCents,
          annualPriceCents: annual.amountCents,
          introPriceCents: p.introPriceCents,
          introDurationDays: p.introDurationDays,
          trialEnabled: p.trialEnabled,
          trialDays: p.trialDays,
          badgeLabel: p.badgeLabel,
          accentGradient: p.accentGradient,
          availableCurrencies: Object.keys(p.regionalPricesJson ?? { USD: true }),
        };
      });

      res.json({
        plans: formattedPlans,
        benefits,
        selectedCurrency: formattedPlans[0]?.currency ?? 'USD',
        provider: {
          name: 'stripe',
          configured: isStripeConfigured(),
          mode: getStripeMode(),
          webhookConfigured: Boolean(process.env['STRIPE_WEBHOOK_SECRET']?.trim()),
        },
        policies: {
          cancellation: 'Cancel anytime. Paid plans remain active until the end of your current billing period unless you request immediate termination via support.',
          trialDisclosure: 'Eligible free trials convert to paid subscriptions only after explicit checkout authorization. Cancel before the trial ends to avoid charges.',
          safetyGuarantee: 'Account security, 2FA, privacy settings, abuse reporting, data export, and account recovery are always free.',
        },
        faq: [
          {
            q: 'Do I need a paid plan for privacy, 2FA, or account recovery?',
            a: 'Never. Core safety, privacy, reporting, two-factor authentication, and account recovery remain completely free on every membership.',
          },
          {
            q: 'How does cancellation work?',
            a: 'Cancellation stops future automatic renewals immediately, and you retain full paid benefits until the end of your current billing period.',
          },
          {
            q: 'Are card numbers stored on AYT MNICH servers?',
            a: 'No. Payments and card updates are handled strictly via provider-hosted checkout and billing portals. We store only non-sensitive references such as brand and last 4 digits.',
          },
          {
            q: 'Can I switch between monthly and annual plans?',
            a: 'Yes. Plan upgrades and downgrades are managed directly from your subscription dashboard with verified billing provider events.',
          },
        ],
      });
    } catch (err) {
      console.error('GET /api/subscriptions/plans failed:', err);
      res.status(500).json({ error: 'Failed to load membership plans.' });
    }
  });

  // 2. Authenticated User Subscription, Benefits & Usage
  app.get('/api/subscriptions/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const sub = await getOrCreateUserSubscription(me.id);
      const effectivePlanCode = getEffectivePlanCode(sub);
      const [planRows, benefits, usageRows, methods, events] = await Promise.all([
        db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, effectivePlanCode)).limit(1),
        db.select().from(subscriptionBenefits).where(eq(subscriptionBenefits.isEnabled, true)).orderBy(subscriptionBenefits.sortOrder),
        db.select().from(subscriptionUsage).where(eq(subscriptionUsage.userId, me.id)),
        db.select().from(paymentMethodsReferences).where(eq(paymentMethodsReferences.userId, me.id)),
        db
          .select()
          .from(subscriptionEvents)
          .where(eq(subscriptionEvents.userId, me.id))
          .orderBy(desc(subscriptionEvents.createdAt))
          .limit(20),
      ]);

      const resolvedBenefits = benefits.map((b) => ({
        benefitKey: b.benefitKey,
        name: b.name,
        category: b.category,
        valueType: b.valueType,
        value: b.applicablePlans?.[effectivePlanCode] ?? b.applicablePlans?.['FREE'] ?? false,
      }));

      res.json({
        subscription: sub,
        effectivePlanCode,
        plan: planRows[0] ?? null,
        benefits: resolvedBenefits,
        usage: usageRows,
        paymentMethods: methods,
        events,
        providerConfigured: isStripeConfigured(),
      });
    } catch (err) {
      console.error('GET /api/subscriptions/me failed:', err);
      res.status(500).json({ error: 'Failed to load your subscription.' });
    }
  });

  // 3. Backend Benefits Check Endpoint
  app.get('/api/subscriptions/benefits/check/:benefitKey', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const result = await checkUserBenefit(me.id, req.params.benefitKey);
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Failed to verify benefit permission.' });
    }
  });

  // 4. Coupon Validation Endpoint
  app.post('/api/subscriptions/coupons/validate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        code: z.string().trim().min(2).max(40),
        planCode: z.enum(['AYT_PLUS', 'AYT_PRO', 'AYT_ELITE']),
        billingCycle: z.enum(['monthly', 'annual']),
        currency: z.string().trim().length(3).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a valid coupon code, plan, and billing cycle.' });
        return;
      }
      await ensurePart11Seeded();
      const [plan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, parsed.data.planCode)).limit(1);
      if (!plan || !plan.isActive) {
        res.status(404).json({ error: 'Selected plan is unavailable.' });
        return;
      }
      const price = getPlanPriceForCurrency(plan, parsed.data.billingCycle, parsed.data.currency);
      const check = await validateCouponForUser({
        code: parsed.data.code,
        userId: me.id,
        planCode: parsed.data.planCode,
        subtotalCents: price.amountCents,
      });
      if (!check.valid) {
        res.status(400).json({ valid: false, error: check.error });
        return;
      }
      res.json({
        valid: true,
        code: check.coupon.code,
        description: check.coupon.description,
        discountType: check.coupon.discountType,
        discountValue: check.coupon.discountValue,
        subtotalCents: price.amountCents,
        discountCents: check.discountCents,
        finalCents: check.finalCents,
        currency: price.currency,
      });
    } catch {
      res.status(500).json({ error: 'Failed to validate coupon.' });
    }
  });

  // 5. Real Provider Checkout Session (NEVER fakes payment confirmation!)
  app.post('/api/subscriptions/checkout', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        planCode: z.enum(['FREE', 'AYT_PLUS', 'AYT_PRO', 'AYT_ELITE']),
        billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
        currency: z.string().trim().length(3).optional(),
        couponCode: z.string().trim().max(40).optional(),
        requestTrial: z.boolean().optional(),
        consentRenewals: z.boolean().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subscription checkout request.' });
        return;
      }
      await ensurePart11Seeded();
      const sub = await getOrCreateUserSubscription(me.id);

      if (parsed.data.planCode === 'FREE') {
        const prevStatus = sub.status;
        const prevPlan = sub.planCode;
        const [freePlan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, 'FREE')).limit(1);
        const [updated] = await db
          .update(userSubscriptions)
          .set({
            planId: freePlan!.id,
            planCode: 'FREE',
            status: 'FREE',
            billingCycle: 'none',
            unitAmountCents: 0,
            cancelAtPeriodEnd: false,
            updatedAt: new Date(),
          })
          .where(eq(userSubscriptions.id, sub.id))
          .returning();
        await recordSubscriptionEvent({
          subscriptionId: sub.id,
          userId: me.id,
          eventType: 'downgraded_to_free',
          fromStatus: prevStatus,
          toStatus: 'FREE',
          fromPlanCode: prevPlan,
          toPlanCode: 'FREE',
          actorType: 'user',
          actorUserId: me.id,
        });
        res.json({ ok: true, subscription: updated, mode: 'free' });
        return;
      }

      if (!parsed.data.consentRenewals) {
        res.status(400).json({ error: 'Please confirm you understand recurring billing and cancellation terms.' });
        return;
      }

      const [plan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, parsed.data.planCode)).limit(1);
      if (!plan || !plan.isActive) {
        res.status(404).json({ error: 'Selected plan is unavailable.' });
        return;
      }

      if (parsed.data.requestTrial && (!plan.trialEnabled || plan.trialDays <= 0)) {
        res.status(400).json({ error: 'Free trial is not enabled for this plan.' });
        return;
      }
      if (parsed.data.requestTrial && sub.hadTrial) {
        res.status(409).json({ error: 'You have already used a free trial on this account.' });
        return;
      }

      // Honest check: if payment provider secret key is not configured, refuse cleanly (HTTP 503)
      if (!isStripeConfigured()) {
        res.status(503).json({
          code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
          configured: false,
          error:
            'Real payment checkout is not active yet because STRIPE_SECRET_KEY is not configured on the server. No charge was made and no subscription was activated.',
        });
        return;
      }

      // Validate optional coupon server-side
      const price = getPlanPriceForCurrency(plan, parsed.data.billingCycle, parsed.data.currency);
      let validatedCouponId: number | null = null;
      let discountCents = 0;
      if (parsed.data.couponCode) {
        const couponCheck = await validateCouponForUser({
          code: parsed.data.couponCode,
          userId: me.id,
          planCode: plan.code,
          subtotalCents: price.amountCents,
        });
        if (!couponCheck.valid) {
          res.status(400).json({ error: couponCheck.error });
          return;
        }
        validatedCouponId = couponCheck.coupon.id;
        discountCents = couponCheck.discountCents;
      }

      // Ensure Stripe customer exists
      let [bc] = await db.select().from(billingCustomers).where(eq(billingCustomers.userId, me.id)).limit(1);
      if (!bc) {
        const customer = await stripeRequest<{ id: string }>(
          '/customers',
          {
            email: me.email,
            name: me.displayName,
            'metadata[ayt_user_id]': me.id,
          },
          `cust_ayt_${me.id}`,
        );
        const [created] = await db
          .insert(billingCustomers)
          .values({
            userId: me.id,
            provider: 'stripe',
            providerCustomerId: customer.id,
            email: me.email,
            preferredCurrency: price.currency,
          })
          .returning();
        bc = created;
      }

      const appOrigin = (process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      const idempotencyKey = `chk_${me.id}_${plan.code}_${parsed.data.billingCycle}_${Math.floor(Date.now() / 60000)}`;
      const configuredPriceId =
        parsed.data.billingCycle === 'annual' ? plan.providerAnnualPriceId : plan.providerMonthlyPriceId;

      const sessionParams: Record<string, string | number | boolean | undefined> = {
        mode: 'subscription',
        customer: bc.providerCustomerId,
        success_url: `${appOrigin}/subscriptions?view=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${appOrigin}/subscriptions?view=failed`,
        'automatic_tax[enabled]': false,
        'client_reference_id': String(me.id),
        'metadata[user_id]': me.id,
        'metadata[plan_code]': plan.code,
        'metadata[billing_cycle]': parsed.data.billingCycle,
        'metadata[coupon_id]': validatedCouponId ?? '',
        'subscription_data[metadata][user_id]': me.id,
        'subscription_data[metadata][plan_code]': plan.code,
        'subscription_data[trial_period_days]': parsed.data.requestTrial ? plan.trialDays : undefined,
      };

      if (configuredPriceId) {
        sessionParams['line_items[0][price]'] = configuredPriceId;
        sessionParams['line_items[0][quantity]'] = 1;
      } else {
        sessionParams['line_items[0][price_data][currency]'] = price.currency.toLowerCase();
        sessionParams['line_items[0][price_data][unit_amount]'] = Math.max(50, price.amountCents - discountCents);
        sessionParams['line_items[0][price_data][recurring][interval]'] = parsed.data.billingCycle === 'annual' ? 'year' : 'month';
        sessionParams['line_items[0][price_data][product_data][name]'] = `${plan.name} (${parsed.data.billingCycle})`;
        sessionParams['line_items[0][quantity]'] = 1;
      }

      const session = await stripeRequest<{ id: string; url: string }>('/checkout/sessions', sessionParams, idempotencyKey);

      await db
        .insert(paymentTransactions)
        .values({
          idempotencyKey,
          provider: 'stripe',
          providerTransactionId: session.id,
          subscriptionId: sub.id,
          userId: me.id,
          planId: plan.id,
          couponId: validatedCouponId,
          paymentType: 'subscription',
          amountCents: price.amountCents,
          discountCents,
          taxCents: 0,
          totalCents: Math.max(0, price.amountCents - discountCents),
          currency: price.currency,
          status: 'pending',
          metadata: { checkoutSessionId: session.id, billingCycle: parsed.data.billingCycle },
        })
        .onConflictDoNothing({ target: paymentTransactions.idempotencyKey });

      res.json({
        checkoutUrl: session.url,
        sessionId: session.id,
        mode: getStripeMode(),
      });
    } catch (err) {
      console.error('POST /api/subscriptions/checkout failed:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to start checkout.' });
    }
  });

  // 6. Cancel Subscription (end-of-period by default, always transparent)
  app.post('/api/subscriptions/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const sub = await getOrCreateUserSubscription(me.id);
      if (sub.planCode === 'FREE' || sub.status === 'FREE') {
        res.status(400).json({ error: 'You are already on the Free membership.' });
        return;
      }
      if (isStripeConfigured() && sub.providerSubscriptionId) {
        await stripeRequest(`/subscriptions/${encodeURIComponent(sub.providerSubscriptionId)}`, {
          cancel_at_period_end: true,
        });
      }
      const nextStatus = sub.status === 'ACTIVE' || sub.status === 'TRIALING' ? sub.status : 'CANCELLED';
      const [updated] = await db
        .update(userSubscriptions)
        .set({
          cancelAtPeriodEnd: true,
          cancelledAt: new Date(),
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.id, sub.id))
        .returning();
      await recordSubscriptionEvent({
        subscriptionId: sub.id,
        userId: me.id,
        eventType: 'cancellation_scheduled',
        fromStatus: sub.status,
        toStatus: nextStatus,
        fromPlanCode: sub.planCode,
        toPlanCode: sub.planCode,
        actorType: 'user',
        actorUserId: me.id,
        note: 'Future renewals disabled; access remains active until end of period.',
      });
      await notifyUser(
        me.id,
        'Subscription cancellation scheduled',
        `Your ${sub.planCode} plan will not auto-renew. Benefits remain available until the end of your current billing period.`,
      );
      res.json({
        subscription: updated,
        effect: 'end_of_period',
        message: 'Future renewals stopped. Your membership stays active until the end of the current billing period.',
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to cancel subscription.' });
    }
  });

  // 7. Resume Eligible Cancelled Subscription
  app.post('/api/subscriptions/resume', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const sub = await getOrCreateUserSubscription(me.id);
      if (!sub.cancelAtPeriodEnd) {
        res.status(400).json({ error: 'This subscription is not scheduled for cancellation.' });
        return;
      }
      if (sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() < Date.now()) {
        res.status(400).json({ error: 'This billing period has already expired. Please start a new subscription.' });
        return;
      }
      if (isStripeConfigured() && sub.providerSubscriptionId) {
        await stripeRequest(`/subscriptions/${encodeURIComponent(sub.providerSubscriptionId)}`, {
          cancel_at_period_end: false,
        });
      }
      const [updated] = await db
        .update(userSubscriptions)
        .set({
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.id, sub.id))
        .returning();
      await recordSubscriptionEvent({
        subscriptionId: sub.id,
        userId: me.id,
        eventType: 'subscription_resumed',
        fromStatus: sub.status,
        toStatus: sub.status,
        fromPlanCode: sub.planCode,
        toPlanCode: sub.planCode,
        actorType: 'user',
        actorUserId: me.id,
      });
      await notifyUser(me.id, 'Subscription resumed', `Automatic renewal has been re-enabled for your ${sub.planCode} plan.`);
      res.json({ subscription: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to resume subscription.' });
    }
  });

  // 8. Provider-Hosted Billing Portal (for updating payment methods safely)
  app.post('/api/subscriptions/billing-portal', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      if (!isStripeConfigured()) {
        res.status(503).json({
          code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
          error: 'Hosted payment portal requires STRIPE_SECRET_KEY to be configured on the server.',
        });
        return;
      }
      const [bc] = await db.select().from(billingCustomers).where(eq(billingCustomers.userId, me.id)).limit(1);
      if (!bc) {
        res.status(404).json({ error: 'No active billing customer record found yet.' });
        return;
      }
      const appOrigin = (process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
      const portal = await stripeRequest<{ url: string }>('/billing_portal/sessions', {
        customer: bc.providerCustomerId,
        return_url: `${appOrigin}/subscriptions?tab=manage`,
      });
      res.json({ url: portal.url });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to open billing portal.' });
    }
  });

  // 9. Notification Preferences for Subscriptions
  app.patch('/api/subscriptions/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        notifyRenewals: z.boolean().optional(),
        notifyPromos: z.boolean().optional(),
      }).safeParse(req.body);
      if (!parsed.success) return;
      const sub = await getOrCreateUserSubscription(me.id);
      const [updated] = await db
        .update(userSubscriptions)
        .set({
          ...(parsed.data.notifyRenewals !== undefined ? { notifyRenewals: parsed.data.notifyRenewals } : {}),
          ...(parsed.data.notifyPromos !== undefined ? { notifyPromos: parsed.data.notifyPromos } : {}),
          updatedAt: new Date(),
        })
        .where(eq(userSubscriptions.id, sub.id))
        .returning();
      res.json({ subscription: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update notification preferences.' });
    }
  });

  // 10. Billing History & Invoices (Strictly scoped to current user)
  app.get('/api/subscriptions/billing-history', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const [txRows, invoiceRows, refundRows, methods] = await Promise.all([
        db.select().from(paymentTransactions).where(eq(paymentTransactions.userId, me.id)).orderBy(desc(paymentTransactions.createdAt)).limit(50),
        db.select().from(invoices).where(eq(invoices.userId, me.id)).orderBy(desc(invoices.issuedAt)).limit(50),
        db.select().from(refunds).where(eq(refunds.userId, me.id)).orderBy(desc(refunds.createdAt)).limit(30),
        db.select().from(paymentMethodsReferences).where(eq(paymentMethodsReferences.userId, me.id)),
      ]);
      res.json({ transactions: txRows, invoices: invoiceRows, refunds: refundRows, paymentMethods: methods });
    } catch {
      res.status(500).json({ error: 'Failed to load billing history.' });
    }
  });

  app.get('/api/subscriptions/invoices/:id/download', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid invoice ID.' });
        return;
      }
      const [inv] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (!inv) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }
      const isAdmin = ['super_admin', 'admin'].includes(me.role);
      if (inv.userId !== me.id && !isAdmin) {
        res.status(403).json({ error: 'You do not have permission to download this invoice.' });
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="invoice-${inv.invoiceNumber}.json"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(JSON.stringify(inv, null, 2));
    } catch {
      res.status(500).json({ error: 'Failed to download invoice.' });
    }
  });

  // 11. Subscription Customer Support Tickets
  app.get('/api/subscriptions/support-tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select()
        .from(billingSupportTickets)
        .where(eq(billingSupportTickets.userId, me.id))
        .orderBy(desc(billingSupportTickets.createdAt));
      res.json({ tickets: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load billing support tickets.' });
    }
  });

  app.post('/api/subscriptions/support-tickets', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        category: z.enum(['billing_problem', 'benefits_question', 'cancellation_help', 'payment_status', 'refund_request']),
        subject: z.string().trim().min(4).max(120),
        description: z.string().trim().min(10).max(2000),
        transactionId: z.number().int().positive().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid ticket details.' });
        return;
      }
      const sub = await getOrCreateUserSubscription(me.id);
      const priority = sub.planCode === 'AYT_ELITE' ? 'high' : 'normal';
      const [created] = await db
        .insert(billingSupportTickets)
        .values({
          userId: me.id,
          subscriptionId: sub.id,
          transactionId: parsed.data.transactionId ?? null,
          category: parsed.data.category,
          subject: parsed.data.subject,
          description: parsed.data.description,
          priority,
          status: 'open',
        })
        .returning();
      res.status(201).json({ ticket: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit billing support ticket.' });
    }
  });

  // 12. Real Stripe Webhook Handler (Raw Body + HMAC-SHA256 + Deduplication!)
  app.post('/api/billing/webhook/stripe', async (req: Request, res: Response) => {
    const webhookSecret = process.env['STRIPE_WEBHOOK_SECRET']?.trim() ?? '';
    const sigHeader = req.headers['stripe-signature'] as string | undefined;
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

    if (!webhookSecret) {
      res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET is not configured.' });
      return;
    }
    if (!rawBody) {
      res.status(400).json({ error: 'Raw body required for signature verification.' });
      return;
    }
    const sigResult = verifyStripeSignature(rawBody, sigHeader, webhookSecret);
    if (!sigResult.ok) {
      res.status(400).json({ error: sigResult.reason ?? 'Invalid webhook signature.' });
      return;
    }

    let event: { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    if (!event.id || !event.type) {
      res.status(400).json({ error: 'Missing event id or type.' });
      return;
    }

    // Deduplicate webhook events by unique event_id
    const insertedEvent = await db
      .insert(billingWebhookEvents)
      .values({
        provider: 'stripe',
        eventId: event.id,
        eventType: event.type,
        signatureVerified: true,
        payloadJson: { id: event.id, type: event.type },
        processingStatus: 'processing',
      })
      .onConflictDoNothing({ target: billingWebhookEvents.eventId })
      .returning();

    if (insertedEvent.length === 0) {
      res.json({ received: true, duplicate: true });
      return;
    }

    try {
      const obj = (event.data?.object ?? {}) as Record<string, any>;
      if (event.type === 'checkout.session.completed') {
        const userId = Number(obj['metadata']?.['user_id'] || obj['client_reference_id']);
        const planCode = String(obj['metadata']?.['plan_code'] || '');
        const billingCycle = obj['metadata']?.['billing_cycle'] === 'annual' ? 'annual' : 'monthly';
        const couponIdRaw = Number(obj['metadata']?.['coupon_id'] || 0);
        if (Number.isInteger(userId) && userId > 0 && planCode) {
          const [plan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, planCode)).limit(1);
          if (plan) {
            const sub = await getOrCreateUserSubscription(userId);
            const isUpgrade = sub.planCode !== plan.code && sub.planCode !== 'FREE';
            const nextStatus: SubscriptionStatus = obj['payment_status'] === 'paid' ? 'ACTIVE' : 'TRIALING';
            const periodEnd = new Date(Date.now() + (billingCycle === 'annual' ? 365 : 30) * 86400 * 1000);
            await db
              .update(userSubscriptions)
              .set({
                planId: plan.id,
                planCode: plan.code,
                status: nextStatus,
                billingCycle,
                currency: String(obj['currency'] || plan.currency).toUpperCase(),
                unitAmountCents: Number(obj['amount_total'] || 0),
                provider: 'stripe',
                providerSubscriptionId: typeof obj['subscription'] === 'string' ? obj['subscription'] : sub.providerSubscriptionId,
                providerCustomerId: typeof obj['customer'] === 'string' ? obj['customer'] : sub.providerCustomerId,
                currentPeriodStart: new Date(),
                currentPeriodEnd: periodEnd,
                cancelAtPeriodEnd: false,
                hadTrial: sub.hadTrial || nextStatus === 'TRIALING',
                updatedAt: new Date(),
              })
              .where(eq(userSubscriptions.id, sub.id));

            if (couponIdRaw > 0) {
              await db.insert(couponRedemptions).values({
                couponId: couponIdRaw,
                userId,
                subscriptionId: sub.id,
                discountAppliedCents: Number(obj['total_details']?.['amount_discount'] || 0),
              });
              await db
                .update(discountCoupons)
                .set({ redemptionsCount: sql`${discountCoupons.redemptionsCount} + 1` })
                .where(eq(discountCoupons.id, couponIdRaw));
            }

            await recordSubscriptionEvent({
              subscriptionId: sub.id,
              userId,
              eventType: isUpgrade ? 'plan_changed' : 'subscription_activated',
              fromStatus: sub.status,
              toStatus: nextStatus,
              fromPlanCode: sub.planCode,
              toPlanCode: plan.code,
              actorType: 'webhook',
            });
            await notifyUser(userId, `${plan.name} activated`, `Your ${plan.name} (${billingCycle}) subscription is now ${nextStatus}.`);
          }
        }
      } else if (event.type === 'invoice.paid') {
        const providerSubId = typeof obj['subscription'] === 'string' ? obj['subscription'] : '';
        if (providerSubId) {
          const [sub] = await db.select().from(userSubscriptions).where(eq(userSubscriptions.providerSubscriptionId, providerSubId)).limit(1);
          if (sub) {
            const amountPaid = Number(obj['amount_paid'] || 0);
            const cur = String(obj['currency'] || 'USD').toUpperCase();
            await db
              .update(userSubscriptions)
              .set({ status: 'ACTIVE', updatedAt: new Date() })
              .where(eq(userSubscriptions.id, sub.id));
            const invNumber = `INV-${Date.now()}-${sub.userId}`;
            await db
              .insert(invoices)
              .values({
                invoiceNumber: invNumber,
                providerInvoiceId: typeof obj['id'] === 'string' ? obj['id'] : null,
                subscriptionId: sub.id,
                userId: sub.userId,
                currency: cur,
                subtotalCents: Number(obj['subtotal'] || amountPaid),
                discountCents: Number(obj['total_discount_amounts']?.[0]?.['amount'] || 0),
                taxCents: Number(obj['tax'] || 0),
                totalCents: amountPaid,
                status: 'paid',
                hostedInvoiceUrl: typeof obj['hosted_invoice_url'] === 'string' ? obj['hosted_invoice_url'] : null,
                paidAt: new Date(),
              })
              .onConflictDoNothing({ target: invoices.providerInvoiceId });
            await notifyUser(sub.userId, 'Payment successful', `Invoice ${invNumber} paid successfully.`);
          }
        }
      } else if (event.type === 'invoice.payment_failed') {
        const providerSubId = typeof obj['subscription'] === 'string' ? obj['subscription'] : '';
        if (providerSubId) {
          const [sub] = await db.select().from(userSubscriptions).where(eq(userSubscriptions.providerSubscriptionId, providerSubId)).limit(1);
          if (sub) {
            await db
              .update(userSubscriptions)
              .set({ status: 'PAYMENT_FAILED', lastPaymentFailedAt: new Date(), updatedAt: new Date() })
              .where(eq(userSubscriptions.id, sub.id));
            await recordSubscriptionEvent({
              subscriptionId: sub.id,
              userId: sub.userId,
              eventType: 'payment_failed',
              fromStatus: sub.status,
              toStatus: 'PAYMENT_FAILED',
              actorType: 'webhook',
            });
            await notifyUser(sub.userId, 'Payment failed', 'We could not process your renewal payment. Please update your payment method.');
          }
        }
      } else if (event.type === 'customer.subscription.deleted') {
        const providerSubId = typeof obj['id'] === 'string' ? obj['id'] : '';
        if (providerSubId) {
          const [sub] = await db.select().from(userSubscriptions).where(eq(userSubscriptions.providerSubscriptionId, providerSubId)).limit(1);
          const [freePlan] = await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, 'FREE')).limit(1);
          if (sub && freePlan) {
            await db
              .update(userSubscriptions)
              .set({ status: 'EXPIRED', planCode: 'FREE', planId: freePlan.id, updatedAt: new Date() })
              .where(eq(userSubscriptions.id, sub.id));
            await recordSubscriptionEvent({
              subscriptionId: sub.id,
              userId: sub.userId,
              eventType: 'subscription_expired',
              fromStatus: sub.status,
              toStatus: 'EXPIRED',
              fromPlanCode: sub.planCode,
              toPlanCode: 'FREE',
              actorType: 'webhook',
            });
          }
        }
      }

      await db
        .update(billingWebhookEvents)
        .set({ processingStatus: 'processed', processedAt: new Date() })
        .where(eq(billingWebhookEvents.eventId, event.id));
      res.json({ received: true });
    } catch (err) {
      await db
        .update(billingWebhookEvents)
        .set({ processingStatus: 'failed', errorMessage: err instanceof Error ? err.message : 'Processing failed', processedAt: new Date() })
        .where(eq(billingWebhookEvents.eventId, event.id));
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  // ==================================================
  // ADMIN SUBSCRIPTIONS & BILLING DASHBOARD (RESTRICTED)
  // ==================================================

  app.get('/api/admin/subscriptions/overview', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      await ensurePart11Seeded();
      const weekAgo = new Date(Date.now() - 7 * 86400 * 1000);
      const [plans, benefits, subs, coupons, txRows, refundRows, webhookRows, tickets, recentGrowth] = await Promise.all([
        db.select().from(subscriptionPlans).orderBy(subscriptionPlans.sortOrder),
        db.select().from(subscriptionBenefits).orderBy(subscriptionBenefits.sortOrder),
        db.select().from(userSubscriptions),
        db.select().from(discountCoupons).orderBy(desc(discountCoupons.createdAt)),
        db.select().from(paymentTransactions).orderBy(desc(paymentTransactions.createdAt)).limit(40),
        db.select().from(refunds).orderBy(desc(refunds.createdAt)).limit(30),
        db.select().from(billingWebhookEvents).orderBy(desc(billingWebhookEvents.receivedAt)).limit(25),
        db.select().from(billingSupportTickets).orderBy(desc(billingSupportTickets.createdAt)).limit(30),
        db.select({ c: sql<number>`count(*)::int` }).from(userSubscriptions).where(gte(userSubscriptions.createdAt, weekAgo)),
      ]);

      const planDistribution: Record<string, number> = { FREE: 0, AYT_PLUS: 0, AYT_PRO: 0, AYT_ELITE: 0 };
      let activePaid = 0;
      let freeCount = 0;
      let mrrCents = 0;
      let cancelledCount = 0;
      let failedCount = 0;

      for (const s of subs) {
        const eff = getEffectivePlanCode(s);
        planDistribution[eff] = (planDistribution[eff] ?? 0) + 1;
        if (s.status === 'ACTIVE' && s.planCode !== 'FREE') {
          activePaid += 1;
          mrrCents += s.billingCycle === 'annual' ? Math.round(s.unitAmountCents / 12) : s.unitAmountCents;
        } else if (eff === 'FREE') {
          freeCount += 1;
        }
        if (s.cancelAtPeriodEnd || s.status === 'CANCELLED') cancelledCount += 1;
        if (s.status === 'PAYMENT_FAILED' || s.status === 'PAST_DUE') failedCount += 1;
      }

      const totalRefundedCents = refundRows
        .filter((r) => r.status === 'succeeded')
        .reduce((acc, r) => acc + r.amountCents, 0);

      res.json({
        kpis: {
          totalSubscribers: subs.length,
          activePaid,
          freeMemberships: freeCount,
          mrrCents,
          arrCents: mrrCents * 12,
          failedPayments: failedCount,
          cancelledCount,
          totalRefundedCents,
          refundCount: refundRows.length,
          couponRedemptionsTotal: coupons.reduce((a, c) => a + c.redemptionsCount, 0),
          newSubscriptions7d: Number(recentGrowth[0]?.c ?? 0),
        },
        planDistribution,
        plans,
        benefits,
        coupons,
        transactions: txRows,
        refunds: refundRows,
        webhooks: webhookRows,
        tickets,
        provider: {
          configured: isStripeConfigured(),
          mode: getStripeMode(),
          webhookSecretSet: Boolean(process.env['STRIPE_WEBHOOK_SECRET']?.trim()),
        },
      });
    } catch (err) {
      console.error('GET /api/admin/subscriptions/overview failed:', err);
      res.status(500).json({ error: 'Failed to load billing overview.' });
    }
  });

  app.put('/api/admin/subscriptions/plans/:code', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const code = req.params.code.toUpperCase();
      const parsed = z.object({
        name: z.string().trim().min(2).max(60).optional(),
        tagline: z.string().trim().max(160).optional(),
        monthlyPriceCents: z.number().int().min(0).optional(),
        annualPriceCents: z.number().int().min(0).optional(),
        currency: z.string().trim().length(3).optional(),
        trialEnabled: z.boolean().optional(),
        trialDays: z.number().int().min(0).max(90).optional(),
        badgeLabel: z.string().trim().max(40).nullable().optional(),
        isActive: z.boolean().optional(),
        isPublic: z.boolean().optional(),
        providerMonthlyPriceId: z.string().trim().max(120).nullable().optional(),
        providerAnnualPriceId: z.string().trim().max(120).nullable().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid plan update payload.' });
        return;
      }
      const [updated] = await db
        .update(subscriptionPlans)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(subscriptionPlans.code, code))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Plan not found.' });
        return;
      }
      await db.insert(adminAuditLogs).values({
        actorId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? '',
        actorRole: req.dbUser?.role ?? 'admin',
        action: 'subscription_plan.updated',
        targetType: 'subscription_plan',
        targetId: code,
        reason: 'Updated plan pricing or configuration',
        newState: parsed.data,
      });
      res.json({ plan: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update plan.' });
    }
  });

  app.put('/api/admin/subscriptions/benefits/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid benefit ID.' });
        return;
      }
      const parsed = z.object({
        isEnabled: z.boolean().optional(),
        applicablePlans: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid benefit update payload.' });
        return;
      }
      const [updated] = await db
        .update(subscriptionBenefits)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(subscriptionBenefits.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Benefit not found.' });
        return;
      }
      await db.insert(adminAuditLogs).values({
        actorId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? '',
        actorRole: req.dbUser?.role ?? 'admin',
        action: 'subscription_benefit.updated',
        targetType: 'subscription_benefit',
        targetId: String(id),
        reason: 'Updated benefit access or limits',
        newState: parsed.data,
      });
      res.json({ benefit: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update benefit.' });
    }
  });

  app.post('/api/admin/subscriptions/coupons', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        code: z.string().trim().min(3).max(32).regex(/^[A-Za-z0-9_-]+$/),
        description: z.string().trim().max(200).optional(),
        discountType: z.enum(['percent', 'fixed']),
        discountValue: z.number().int().min(1),
        currency: z.string().trim().length(3).default('USD'),
        eligiblePlans: z.array(z.string()).default(['AYT_PLUS', 'AYT_PRO', 'AYT_ELITE']),
        maxRedemptions: z.number().int().min(1).default(100),
        perUserLimit: z.number().int().min(1).default(1),
        campaignTag: z.string().trim().max(60).optional(),
        expiresAt: z.string().optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid coupon details.' });
        return;
      }
      const [created] = await db
        .insert(discountCoupons)
        .values({
          code: parsed.data.code.toUpperCase(),
          description: parsed.data.description ?? '',
          discountType: parsed.data.discountType,
          discountValue: parsed.data.discountType === 'percent' ? Math.min(parsed.data.discountValue, 90) : parsed.data.discountValue,
          currency: parsed.data.currency.toUpperCase(),
          eligiblePlans: parsed.data.eligiblePlans,
          maxRedemptions: parsed.data.maxRedemptions,
          perUserLimit: parsed.data.perUserLimit,
          campaignTag: parsed.data.campaignTag ?? '',
          expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
          isActive: true,
          createdById: req.dbUser?.id ?? null,
        })
        .returning();
      res.status(201).json({ coupon: created });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Coupon code may already exist.' });
    }
  });

  app.patch('/api/admin/subscriptions/coupons/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return;
      const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
      if (!parsed.success) return;
      const [updated] = await db
        .update(discountCoupons)
        .set({ isActive: parsed.data.isActive })
        .where(eq(discountCoupons.id, id))
        .returning();
      res.json({ coupon: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update coupon.' });
    }
  });

  app.patch('/api/admin/subscriptions/support-tickets/:id', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return;
      const parsed = z.object({
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
        adminResponse: z.string().trim().min(2).max(2000),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a status and admin response.' });
        return;
      }
      const [updated] = await db
        .update(billingSupportTickets)
        .set({
          status: parsed.data.status,
          adminResponse: parsed.data.adminResponse,
          respondedById: req.dbUser?.id ?? null,
          respondedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(billingSupportTickets.id, id))
        .returning();
      if (updated) {
        await notifyUser(updated.userId, `Billing ticket #${id} updated`, `Status: ${updated.status} — ${parsed.data.adminResponse.slice(0, 120)}`);
      }
      res.json({ ticket: updated });
    } catch {
      res.status(500).json({ error: 'Failed to update billing ticket.' });
    }
  });

  app.post('/api/admin/subscriptions/refunds', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        transactionId: z.number().int().positive(),
        amountCents: z.number().int().positive(),
        reason: z.string().trim().min(4).max(300),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid refund details.' });
        return;
      }
      const [tx] = await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, parsed.data.transactionId)).limit(1);
      if (!tx) {
        res.status(404).json({ error: 'Transaction not found.' });
        return;
      }
      if (parsed.data.amountCents > tx.totalCents) {
        res.status(400).json({ error: 'Refund exceeds original transaction total.' });
        return;
      }
      if (!isStripeConfigured()) {
        res.status(503).json({
          code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
          error: 'Stripe refunds require STRIPE_SECRET_KEY to be configured on the server. No fake refund was issued.',
        });
        return;
      }
      const idempotencyKey = `ref_${tx.id}_${Date.now()}`;
      const stripeRefund = await stripeRequest<{ id: string; status: string }>(
        '/refunds',
        { payment_intent: tx.providerTransactionId ?? '', amount: parsed.data.amountCents },
        idempotencyKey,
      );
      const [created] = await db
        .insert(refunds)
        .values({
          idempotencyKey,
          transactionId: tx.id,
          userId: tx.userId,
          amountCents: parsed.data.amountCents,
          currency: tx.currency,
          reason: parsed.data.reason,
          status: stripeRefund.status === 'succeeded' ? 'succeeded' : 'pending',
          providerRefundId: stripeRefund.id,
          processedById: req.dbUser?.id ?? null,
        })
        .returning();
      await notifyUser(tx.userId, 'Refund initiated', `A refund of ${(parsed.data.amountCents / 100).toFixed(2)} ${tx.currency} has been submitted.`);
      res.status(201).json({ refund: created });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Refund failed.' });
    }
  });
}
