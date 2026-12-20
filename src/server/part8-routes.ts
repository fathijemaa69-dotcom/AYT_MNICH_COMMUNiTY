import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express } from 'express';
import { z } from 'zod';
import { and, desc, eq, gte, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminAuditLogs,
  cartItems,
  coinLedger,
  communities,
  creatorEarnings,
  creatorStores,
  diamondLedger,
  discountCodes,
  marketplaceCategories,
  marketplaceItems,
  marketplaceOrders,
  marketplaceProducts,
  marketplaceReports,
  notifications,
  orderItems,
  payoutRequests,
  platformSettings,
  posts,
  productFavorites,
  productFiles,
  productMedia,
  productReviews,
  productVersions,
  rewardClaims,
  rewardRules,
  securityNotifications,
  sellerVerifications,
  shoppingCarts,
  storeFollowers,
  users,
  walletTransactions,
  wallets,
} from '../db/queries.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';

const UPLOAD_BASE_DIR = path.resolve(process.cwd(), 'uploads', 'market');
const CHUNK_BASE_DIR = path.resolve(process.cwd(), 'uploads', 'chunks');

const ALLOWED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'pdf', 'zip', 'svg', 'psd',
]);

const DEFAULT_CATEGORIES: Array<{ slug: string; name: string; description: string }> = [
  { slug: 'profile-avatars', name: 'Profile Avatars', description: 'Custom static avatars for member profiles.' },
  { slug: 'animated-avatars', name: 'Animated Avatars', description: 'Looping GIF and motion avatars.' },
  { slug: 'profile-banners', name: 'Profile Banners', description: 'Wide hero headers for profiles and pages.' },
  { slug: 'wallpapers', name: 'Wallpapers', description: 'Desktop and mobile high-resolution wallpapers.' },
  { slug: 'backgrounds', name: 'Backgrounds', description: 'Card and atmospheric page backgrounds.' },
  { slug: 'profile-themes', name: 'Profile Themes', description: 'Coordinated color palettes and layout presets.' },
  { slug: 'profile-decorations', name: 'Profile Decorations', description: 'Visual embellishments and accents.' },
  { slug: 'avatar-frames', name: 'Avatar Frames', description: 'Borders and rings tailored around avatars.' },
  { slug: 'animated-frames', name: 'Animated Frames', description: 'Glowing animated avatar frames.' },
  { slug: 'badges', name: 'Badges', description: 'Community, creator, and event display badges.' },
  { slug: 'stickers', name: 'Stickers', description: 'Expressive sticker packs for posts and chat.' },
  { slug: 'emoji-packs', name: 'Emoji Packs', description: 'Custom emoji sets for servers and channels.' },
  { slug: 'server-icons', name: 'Discord-Style Server Icons', description: 'Clean emblem icons for servers.' },
  { slug: 'minecraft-skins', name: 'Minecraft Skins', description: 'Custom Java and Bedrock character skins.' },
  { slug: 'minecraft-texture-packs', name: 'Minecraft Texture Packs', description: 'Resource packs and visual tweaks.' },
  { slug: 'minecraft-maps', name: 'Minecraft Maps', description: 'Survival, parkour, and adventure worlds.' },
  { slug: 'roblox-assets', name: 'Roblox Assets', description: 'UI packs, decals, and studio accessories.' },
  { slug: 'gaming-graphics', name: 'Gaming Graphics', description: 'Esports banners, cards, and squad logos.' },
  { slug: 'youtube-thumbnails', name: 'YouTube Thumbnails', description: 'Layered thumbnail templates.' },
  { slug: 'youtube-overlays', name: 'YouTube Overlays', description: 'End-cards, lower-thirds, and channel art.' },
  { slug: 'stream-graphics', name: 'Stream Graphics', description: 'Alerts, panels, and scene overlays.' },
  { slug: 'logo-designs', name: 'Logo Designs', description: 'Vector emblems and brand marks.' },
  { slug: 'social-media-templates', name: 'Social Media Templates', description: 'Post, story, and reel layout kits.' },
  { slug: 'ui-kits', name: 'UI Kits', description: 'Reusable interface components and wireframes.' },
  { slug: 'website-templates', name: 'Website Templates', description: 'Responsive landing and portfolio templates.' },
  { slug: 'fonts', name: 'Fonts', description: 'Licensed display and body typefaces.' },
  { slug: 'digital-art', name: 'Digital Art', description: 'Original illustrations and concept pieces.' },
  { slug: 'sound-effects', name: 'Sound Effects', description: 'Short audio cues and transitions.' },
  { slug: 'video-templates', name: 'Video Templates', description: 'Intro, outro, and editing project packs.' },
  { slug: 'other-digital-products', name: 'Other Digital Products', description: 'Guides, presets, and creative tools.' },
];

const DEFAULT_REWARD_RULES = [
  {
    code: 'onboarding_complete',
    title: 'Complete Platform Onboarding',
    description: 'One-time welcome reward for completing your profile setup.',
    currency: 'coins',
    amount: 150,
    dailyLimit: 1,
    weeklyLimit: 1,
    cooldownMinutes: 525600,
    eligibilityType: 'onboarding',
  },
  {
    code: 'first_community_post',
    title: 'Active Community Contributor',
    description: 'Earn coins for publishing genuine posts in the Social Feed.',
    currency: 'coins',
    amount: 40,
    dailyLimit: 1,
    weeklyLimit: 3,
    cooldownMinutes: 1440,
    eligibilityType: 'first_post',
  },
  {
    code: 'join_community_hub',
    title: 'Community Explorer',
    description: 'Reward for joining and participating in a public community or server.',
    currency: 'coins',
    amount: 30,
    dailyLimit: 1,
    weeklyLimit: 2,
    cooldownMinutes: 1440,
    eligibilityType: 'community_join',
  },
  {
    code: 'profile_customization',
    title: 'Identity Builder',
    description: 'One-time reward for personalizing your bio and profile settings.',
    currency: 'coins',
    amount: 60,
    dailyLimit: 1,
    weeklyLimit: 1,
    cooldownMinutes: 525600,
    eligibilityType: 'profile_complete',
  },
];

let part8Seeded = false;
async function ensurePart8Seeded() {
  if (part8Seeded) return;
  try {
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i += 1) {
      const c = DEFAULT_CATEGORIES[i];
      await db
        .insert(marketplaceCategories)
        .values({ slug: c.slug, name: c.name, description: c.description, sortOrder: i + 1 })
        .onConflictDoNothing();
    }

    for (const r of DEFAULT_REWARD_RULES) {
      await db.insert(rewardRules).values(r).onConflictDoNothing();
    }

    // Seed welcome promo code
    await db
      .insert(discountCodes)
      .values({
        code: 'WELCOME10',
        description: '10% off eligible virtual currency items for new members.',
        discountType: 'percent',
        discountValue: 10,
        currencyScope: 'all',
        minSubtotal: 50,
        maxUses: 10000,
        isActive: true,
      })
      .onConflictDoNothing();

    // Sync any legacy marketplace_items into marketplace_products once
    const existingProds = await db.select({ id: marketplaceProducts.id }).from(marketplaceProducts).limit(1);
    if (existingProds.length === 0) {
      const legacyRows = await db.select().from(marketplaceItems).limit(50);
      const cats = await db.select().from(marketplaceCategories);
      const catBySlug = new Map(cats.map((c) => [c.slug, c]));

      for (const item of legacyRows) {
        const mappedSlug =
          item.category === 'frame'
            ? 'avatar-frames'
            : item.category === 'banner'
              ? 'profile-banners'
              : item.category === 'theme'
                ? 'profile-themes'
                : item.category === 'overlay'
                  ? 'stream-graphics'
                  : item.category === 'template'
                    ? 'social-media-templates'
                    : 'backgrounds';
        const cat = catBySlug.get(mappedSlug) ?? cats[0];
        await db
          .insert(marketplaceProducts)
          .values({
            legacyItemId: item.id,
            sellerId: item.sellerId,
            categoryId: cat?.id ?? null,
            categorySlug: cat?.slug ?? 'other-digital-products',
            section: item.section,
            slug: item.slug,
            name: item.title,
            description: item.description ?? '',
            currency: item.currency,
            price: item.price,
            license: item.license,
            previewGradient: item.previewGradient,
            fileFormat: 'PNG / ZIP',
            features: ['Instant digital access in My Purchases', 'Server-verified license record', 'Compatible with AYT MNICH profile & workspaces'],
            isFeatured: true,
            isTrending: true,
            salesCount: item.downloadsCount,
            status: 'published',
          })
          .onConflictDoNothing();
      }
    }
    part8Seeded = true;
  } catch (err) {
    console.error('Part 8 seed warning:', err);
  }
}

function parseIntId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function safeUrl(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

async function getDbUser(req: AuthRequest) {
  if (!req.user) return null;
  const [found] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
  return found ?? null;
}

async function getCommissionRatePct(): Promise<number> {
  try {
    const [row] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'marketplace_config'))
      .limit(1);
    const val = Number(row?.valueJson?.['commissionRatePct'] ?? 10);
    return Number.isFinite(val) && val >= 0 && val <= 50 ? Math.round(val) : 10;
  } catch {
    return 10;
  }
}

function ensureSafeDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

function makeTxRef(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function registerPart8Routes(app: Express): void {
  ensurePart8Seeded().catch(() => {});

  // 1. Categories (30+ seeded, admin can add)
  app.get('/api/market/categories', async (_req, res) => {
    try {
      await ensurePart8Seeded();
      const rows = await db
        .select()
        .from(marketplaceCategories)
        .where(eq(marketplaceCategories.isActive, true))
        .orderBy(marketplaceCategories.sortOrder, marketplaceCategories.name);
      res.json({ categories: rows });
    } catch (err) {
      console.error('GET /api/market/categories failed:', err);
      res.status(500).json({ error: 'Failed to load marketplace categories.' });
    }
  });

  app.post('/api/market/categories', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const parsed = z
        .object({
          name: z.string().trim().min(2).max(60),
          description: z.string().trim().max(240).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid category name.' });
        return;
      }
      const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
      const [created] = await db
        .insert(marketplaceCategories)
        .values({ slug: slug || `cat-${Date.now()}`, name: parsed.data.name, description: parsed.data.description ?? '' })
        .returning();
      await db.insert(adminAuditLogs).values({
        actorId: req.dbUser?.id ?? null,
        actorEmail: req.dbUser?.email ?? '',
        actorRole: req.dbUser?.role ?? '',
        action: 'marketplace.category_created',
        targetType: 'marketplace_category',
        targetId: String(created.id),
        newState: { name: created.name, slug: created.slug },
      });
      res.status(201).json({ category: created });
    } catch {
      res.status(409).json({ error: 'Category already exists.' });
    }
  });

  // 2. Product Catalog Discovery, Search, Filter, Sort
  app.get('/api/market/products', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await ensurePart8Seeded();
      const me = await getDbUser(req);
      const tab = typeof req.query['tab'] === 'string' ? req.query['tab'] : 'discover';
      const section = typeof req.query['section'] === 'string' ? req.query['section'] : 'all';
      const category = typeof req.query['category'] === 'string' ? req.query['category'] : 'all';
      const currency = typeof req.query['currency'] === 'string' ? req.query['currency'] : 'all';
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const sort = typeof req.query['sort'] === 'string' ? req.query['sort'] : 'newest';
      const storeIdParam = req.query['storeId'] ? parseIntId(String(req.query['storeId'])) : null;

      const filters = [eq(marketplaceProducts.status, 'published')];
      if (section === 'design_market' || section === 'marketplace') {
        filters.push(eq(marketplaceProducts.section, section));
      }
      if (category !== 'all') filters.push(eq(marketplaceProducts.categorySlug, category));
      if (currency === 'coins' || currency === 'diamonds') filters.push(eq(marketplaceProducts.currency, currency));
      if (tab === 'featured') filters.push(eq(marketplaceProducts.isFeatured, true));
      if (storeIdParam) filters.push(eq(marketplaceProducts.storeId, storeIdParam));
      if (q) {
        filters.push(
          or(
            ilike(marketplaceProducts.name, `%${q}%`),
            ilike(marketplaceProducts.description, `%${q}%`),
            ilike(marketplaceProducts.categorySlug, `%${q}%`),
          )!,
        );
      }

      const orderExpr =
        sort === 'price_asc'
          ? marketplaceProducts.price
          : sort === 'price_desc'
            ? desc(marketplaceProducts.price)
            : sort === 'popular' || tab === 'trending'
              ? desc(marketplaceProducts.salesCount)
              : sort === 'rating'
                ? desc(marketplaceProducts.ratingAvg)
                : desc(marketplaceProducts.publishedAt);

      const rows = await db
        .select({
          id: marketplaceProducts.id,
          legacyItemId: marketplaceProducts.legacyItemId,
          slug: marketplaceProducts.slug,
          name: marketplaceProducts.name,
          description: marketplaceProducts.description,
          categorySlug: marketplaceProducts.categorySlug,
          section: marketplaceProducts.section,
          currency: marketplaceProducts.currency,
          price: marketplaceProducts.price,
          discountPrice: marketplaceProducts.discountPrice,
          fileFormat: marketplaceProducts.fileFormat,
          license: marketplaceProducts.license,
          previewGradient: marketplaceProducts.previewGradient,
          previewImageUrl: marketplaceProducts.previewImageUrl,
          previewVideoUrl: marketplaceProducts.previewVideoUrl,
          isFeatured: marketplaceProducts.isFeatured,
          isTrending: marketplaceProducts.isTrending,
          ratingAvg: marketplaceProducts.ratingAvg,
          reviewsCount: marketplaceProducts.reviewsCount,
          salesCount: marketplaceProducts.salesCount,
          favoritesCount: marketplaceProducts.favoritesCount,
          currentVersion: marketplaceProducts.currentVersion,
          publishedAt: marketplaceProducts.publishedAt,
          sellerId: marketplaceProducts.sellerId,
          sellerDisplayName: users.displayName,
          sellerUsername: users.username,
          sellerIsVerified: users.isVerified,
          storeId: creatorStores.id,
          storeName: creatorStores.name,
          storeSlug: creatorStores.slug,
        })
        .from(marketplaceProducts)
        .leftJoin(users, eq(marketplaceProducts.sellerId, users.id))
        .leftJoin(creatorStores, eq(marketplaceProducts.storeId, creatorStores.id))
        .where(and(...filters))
        .orderBy(orderExpr)
        .limit(80);

      let favSet = new Set<number>();
      let ownedSet = new Set<number>();
      if (me) {
        const [favs, owned] = await Promise.all([
          db.select({ productId: productFavorites.productId }).from(productFavorites).where(eq(productFavorites.userId, me.id)),
          db.select({ productId: orderItems.productId }).from(orderItems).where(and(eq(orderItems.buyerId, me.id), eq(orderItems.status, 'completed'))),
        ]);
        favSet = new Set(favs.map((f) => f.productId));
        ownedSet = new Set(owned.map((o) => o.productId));
      }

      res.json({
        products: rows.map((r) => ({
          ...r,
          favoritedByMe: favSet.has(r.id),
          ownedByMe: ownedSet.has(r.id),
        })),
        commissionRatePct: await getCommissionRatePct(),
      });
    } catch (err) {
      console.error('GET /api/market/products failed:', err);
      res.status(500).json({ error: 'Failed to load marketplace products.' });
    }
  });

  // 3. Product Details (gallery, files, versions, reviews, related, ownership)
  app.get('/api/market/products/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid product ID.' });
        return;
      }
      const me = await getDbUser(req);
      const [prod] = await db
        .select({
          id: marketplaceProducts.id,
          legacyItemId: marketplaceProducts.legacyItemId,
          slug: marketplaceProducts.slug,
          name: marketplaceProducts.name,
          description: marketplaceProducts.description,
          features: marketplaceProducts.features,
          compatibility: marketplaceProducts.compatibility,
          categorySlug: marketplaceProducts.categorySlug,
          section: marketplaceProducts.section,
          currency: marketplaceProducts.currency,
          price: marketplaceProducts.price,
          discountPrice: marketplaceProducts.discountPrice,
          fileFormat: marketplaceProducts.fileFormat,
          license: marketplaceProducts.license,
          previewGradient: marketplaceProducts.previewGradient,
          previewImageUrl: marketplaceProducts.previewImageUrl,
          previewVideoUrl: marketplaceProducts.previewVideoUrl,
          isFeatured: marketplaceProducts.isFeatured,
          isTrending: marketplaceProducts.isTrending,
          status: marketplaceProducts.status,
          ratingAvg: marketplaceProducts.ratingAvg,
          reviewsCount: marketplaceProducts.reviewsCount,
          salesCount: marketplaceProducts.salesCount,
          favoritesCount: marketplaceProducts.favoritesCount,
          viewsCount: marketplaceProducts.viewsCount,
          currentVersion: marketplaceProducts.currentVersion,
          publishedAt: marketplaceProducts.publishedAt,
          updatedAt: marketplaceProducts.updatedAt,
          sellerId: marketplaceProducts.sellerId,
          sellerDisplayName: users.displayName,
          sellerUsername: users.username,
          sellerAvatarUrl: users.avatarUrl,
          sellerIsVerified: users.isVerified,
          storeId: creatorStores.id,
          storeName: creatorStores.name,
          storeSlug: creatorStores.slug,
        })
        .from(marketplaceProducts)
        .leftJoin(users, eq(marketplaceProducts.sellerId, users.id))
        .leftJoin(creatorStores, eq(marketplaceProducts.storeId, creatorStores.id))
        .where(eq(marketplaceProducts.id, id))
        .limit(1);

      if (!prod) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      await db.update(marketplaceProducts).set({ viewsCount: sql`${marketplaceProducts.viewsCount} + 1` }).where(eq(marketplaceProducts.id, id));

      const [media, files, versions, reviews, related] = await Promise.all([
        db.select().from(productMedia).where(eq(productMedia.productId, id)).orderBy(productMedia.sortOrder),
        db
          .select({
            id: productFiles.id,
            originalName: productFiles.originalName,
            mimeType: productFiles.mimeType,
            extension: productFiles.extension,
            sizeBytes: productFiles.sizeBytes,
            version: productFiles.version,
            scanStatus: productFiles.scanStatus,
            downloadCount: productFiles.downloadCount,
            createdAt: productFiles.createdAt,
          })
          .from(productFiles)
          .where(eq(productFiles.productId, id))
          .orderBy(desc(productFiles.createdAt)),
        db.select().from(productVersions).where(eq(productVersions.productId, id)).orderBy(desc(productVersions.createdAt)),
        db
          .select({
            id: productReviews.id,
            rating: productReviews.rating,
            title: productReviews.title,
            body: productReviews.body,
            isVerifiedPurchase: productReviews.isVerifiedPurchase,
            creatorResponse: productReviews.creatorResponse,
            creatorRespondedAt: productReviews.creatorRespondedAt,
            createdAt: productReviews.createdAt,
            authorId: users.id,
            authorUsername: users.username,
            authorDisplayName: users.displayName,
            authorAvatarUrl: users.avatarUrl,
          })
          .from(productReviews)
          .innerJoin(users, eq(productReviews.authorId, users.id))
          .where(eq(productReviews.productId, id))
          .orderBy(desc(productReviews.createdAt)),
        db
          .select({
            id: marketplaceProducts.id,
            name: marketplaceProducts.name,
            price: marketplaceProducts.price,
            currency: marketplaceProducts.currency,
            previewGradient: marketplaceProducts.previewGradient,
            categorySlug: marketplaceProducts.categorySlug,
          })
          .from(marketplaceProducts)
          .where(and(eq(marketplaceProducts.status, 'published'), eq(marketplaceProducts.categorySlug, prod.categorySlug)))
          .limit(5),
      ]);

      let ownedByMe = false;
      let favoritedByMe = false;
      if (me) {
        const [ownRow, favRow] = await Promise.all([
          db.select({ id: orderItems.id }).from(orderItems).where(and(eq(orderItems.buyerId, me.id), eq(orderItems.productId, id), eq(orderItems.status, 'completed'))).limit(1),
          db.select({ id: productFavorites.id }).from(productFavorites).where(and(eq(productFavorites.userId, me.id), eq(productFavorites.productId, id))).limit(1),
        ]);
        ownedByMe = ownRow.length > 0;
        favoritedByMe = favRow.length > 0;
      }

      res.json({
        product: { ...prod, ownedByMe, favoritedByMe },
        media,
        files,
        versions,
        reviews,
        related: related.filter((r) => r.id !== prod.id).slice(0, 4),
      });
    } catch (err) {
      console.error('GET /api/market/products/:id failed:', err);
      res.status(500).json({ error: 'Failed to load product details.' });
    }
  });

  // 4. Create / Update / Delete Product
  const productBodySchema = z.object({
    name: z.string().trim().min(3).max(100),
    description: z.string().trim().min(10).max(2000),
    categorySlug: z.string().trim().min(2).max(60),
    section: z.enum(['design_market', 'marketplace']).default('design_market'),
    currency: z.enum(['coins', 'diamonds']).default('coins'),
    price: z.number().int().min(0).max(1000000),
    discountPrice: z.number().int().min(0).max(1000000).nullable().optional(),
    fileFormat: z.string().trim().max(80).default('PNG / ZIP'),
    license: z.enum(['personal', 'commercial', 'extended']).default('personal'),
    compatibility: z.string().trim().max(200).default('AYT MNICH Web & Standard Formats'),
    features: z.array(z.string().trim().max(120)).max(10).optional(),
    previewGradient: z.string().trim().max(120).optional(),
    previewImageUrl: z.string().trim().max(500).nullable().optional(),
    previewVideoUrl: z.string().trim().max(500).nullable().optional(),
    version: z.string().trim().max(24).optional(),
    changelog: z.string().trim().max(400).optional(),
  });

  app.post('/api/market/products', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = productBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid product details.' });
        return;
      }
      const data = parsed.data;
      const [cat] = await db.select().from(marketplaceCategories).where(eq(marketplaceCategories.slug, data.categorySlug)).limit(1);
      const [store] = await db.select().from(creatorStores).where(eq(creatorStores.ownerId, me.id)).limit(1);
      const slug = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)}-${Date.now() % 1000000}`;

      const [legacyItem] = await db
        .insert(marketplaceItems)
        .values({
          sellerId: me.id,
          slug,
          title: data.name,
          description: data.description,
          category: data.categorySlug,
          section: data.section,
          currency: data.currency,
          price: data.price,
          previewGradient: data.previewGradient || 'from-violet-600 via-indigo-600 to-blue-500',
          license: data.license,
          status: 'published',
        })
        .returning();

      const [created] = await db
        .insert(marketplaceProducts)
        .values({
          legacyItemId: legacyItem.id,
          sellerId: me.id,
          storeId: store?.id ?? null,
          categoryId: cat?.id ?? null,
          categorySlug: data.categorySlug,
          section: data.section,
          slug,
          name: data.name,
          description: data.description,
          features: data.features ?? [],
          compatibility: data.compatibility,
          currency: data.currency,
          price: data.price,
          discountPrice: data.discountPrice ?? null,
          fileFormat: data.fileFormat,
          license: data.license,
          previewGradient: data.previewGradient || 'from-violet-600 via-indigo-600 to-blue-500',
          previewImageUrl: safeUrl(data.previewImageUrl),
          previewVideoUrl: safeUrl(data.previewVideoUrl),
          currentVersion: data.version || '1.0.0',
          status: 'published',
        })
        .returning();

      await db.insert(productVersions).values({
        productId: created.id,
        version: created.currentVersion,
        changelog: data.changelog || 'Initial release.',
      });

      res.status(201).json({ product: created });
    } catch (err) {
      console.error('POST /api/market/products failed:', err);
      res.status(500).json({ error: 'Failed to publish product.' });
    }
  });

  app.patch('/api/market/products/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = parseIntId(req.params.id);
      if (!id) {
        res.status(400).json({ error: 'Invalid product ID.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      const [existing] = await db.select().from(marketplaceProducts).where(eq(marketplaceProducts.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      const isAdmin = ['super_admin', 'admin', 'moderator'].includes(me.role);
      if (existing.sellerId !== me.id && !isAdmin) {
        res.status(403).json({ error: 'Only the product creator or an administrator can edit this listing.' });
        return;
      }
      const parsed = productBodySchema.partial().extend({
        status: z.enum(['draft', 'published', 'removed']).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
        return;
      }
      const d = parsed.data;
      const [updated] = await db
        .update(marketplaceProducts)
        .set({
          ...(d.name !== undefined ? { name: d.name } : {}),
          ...(d.description !== undefined ? { description: d.description } : {}),
          ...(d.categorySlug !== undefined ? { categorySlug: d.categorySlug } : {}),
          ...(d.currency !== undefined ? { currency: d.currency } : {}),
          ...(d.price !== undefined ? { price: d.price } : {}),
          ...(d.discountPrice !== undefined ? { discountPrice: d.discountPrice } : {}),
          ...(d.fileFormat !== undefined ? { fileFormat: d.fileFormat } : {}),
          ...(d.license !== undefined ? { license: d.license } : {}),
          ...(d.compatibility !== undefined ? { compatibility: d.compatibility } : {}),
          ...(d.features !== undefined ? { features: d.features } : {}),
          ...(d.previewGradient !== undefined ? { previewGradient: d.previewGradient } : {}),
          ...(d.previewImageUrl !== undefined ? { previewImageUrl: safeUrl(d.previewImageUrl) } : {}),
          ...(d.previewVideoUrl !== undefined ? { previewVideoUrl: safeUrl(d.previewVideoUrl) } : {}),
          ...(d.version !== undefined ? { currentVersion: d.version } : {}),
          ...(d.status !== undefined ? { status: d.status } : {}),
          updatedAt: new Date(),
        })
        .where(eq(marketplaceProducts.id, id))
        .returning();

      if (d.version && d.version !== existing.currentVersion) {
        await db.insert(productVersions).values({
          productId: id,
          version: d.version,
          changelog: d.changelog || 'Updated release files and metadata.',
        });
      }
      res.json({ product: updated });
    } catch (err) {
      console.error('PATCH /api/market/products/:id failed:', err);
      res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  // 5. Chunked / Direct Digital Product File Upload (safe extension + path confinement + SHA-256)
  app.post('/api/market/products/:id/upload-chunk', requireAuth, async (req: AuthRequest, res) => {
    try {
      const productId = parseIntId(req.params.id);
      if (!productId) {
        res.status(400).json({ error: 'Invalid product ID.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      const [prod] = await db.select().from(marketplaceProducts).where(eq(marketplaceProducts.id, productId)).limit(1);
      if (!prod || prod.sellerId !== me.id) {
        res.status(403).json({ error: 'You can only upload files to your own products.' });
        return;
      }

      const parsed = z.object({
        uploadId: z.string().regex(/^[a-zA-Z0-9_-]{8,64}$/),
        fileName: z.string().trim().min(1).max(160),
        chunkIndex: z.number().int().min(0).max(200),
        totalChunks: z.number().int().min(1).max(200),
        chunkBase64: z.string().min(1).max(3_200_000),
        mimeType: z.string().trim().max(120).optional(),
        version: z.string().trim().max(24).optional(),
      }).safeParse(req.body);

      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chunk upload payload.' });
        return;
      }

      const safeFileName = path.basename(parsed.data.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const ext = path.extname(safeFileName).replace('.', '').toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) {
        res.status(400).json({ error: `File format ".${ext || 'unknown'}" is not allowed.` });
        return;
      }

      ensureSafeDir(CHUNK_BASE_DIR);
      ensureSafeDir(UPLOAD_BASE_DIR);

      const chunkBuf = Buffer.from(parsed.data.chunkBase64, 'base64');
      const uploadDir = path.resolve(CHUNK_BASE_DIR, parsed.data.uploadId);
      if (!uploadDir.startsWith(CHUNK_BASE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload directory.' });
        return;
      }
      ensureSafeDir(uploadDir);
      const chunkPath = path.resolve(uploadDir, `part_${parsed.data.chunkIndex}`);
      fs.writeFileSync(chunkPath, chunkBuf);

      const isFinal = parsed.data.chunkIndex + 1 === parsed.data.totalChunks;
      if (!isFinal) {
        res.json({ ok: true, complete: false, chunkIndex: parsed.data.chunkIndex });
        return;
      }

      const storageKey = `${productId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      const finalPath = path.resolve(UPLOAD_BASE_DIR, storageKey);
      if (!finalPath.startsWith(UPLOAD_BASE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid storage destination.' });
        return;
      }

      const parts: Buffer[] = [];
      let totalSize = 0;
      const MAX_BYTES = 50 * 1024 * 1024; // 50 MB configurable ceiling
      for (let i = 0; i < parsed.data.totalChunks; i += 1) {
        const p = path.resolve(uploadDir, `part_${i}`);
        if (!fs.existsSync(p)) {
          res.status(400).json({ error: `Missing chunk ${i + 1}. Please retry upload.` });
          return;
        }
        const b = fs.readFileSync(p);
        totalSize += b.length;
        if (totalSize > MAX_BYTES) {
          fs.rmSync(uploadDir, { recursive: true, force: true });
          res.status(413).json({ error: 'File exceeds the 50 MB upload limit.' });
          return;
        }
        parts.push(b);
      }

      const combined = Buffer.concat(parts);
      const sha256 = crypto.createHash('sha256').update(combined).digest('hex');
      fs.writeFileSync(finalPath, combined);
      fs.rmSync(uploadDir, { recursive: true, force: true });

      const [fileRecord] = await db
        .insert(productFiles)
        .values({
          productId,
          originalName: safeFileName,
          storageKey,
          mimeType: parsed.data.mimeType || 'application/octet-stream',
          extension: ext,
          sizeBytes: totalSize,
          sha256Hash: sha256,
          version: parsed.data.version || prod.currentVersion,
          scanStatus: 'av_not_configured',
        })
        .returning();

      res.status(201).json({
        ok: true,
        complete: true,
        file: {
          id: fileRecord.id,
          originalName: fileRecord.originalName,
          extension: fileRecord.extension,
          sizeBytes: fileRecord.sizeBytes,
          sha256Hash: fileRecord.sha256Hash,
          scanStatus: fileRecord.scanStatus,
          notice: 'File type and size verified. Automated antivirus scanning requires an external scanner integration.',
        },
      });
    } catch (err) {
      console.error('Upload chunk failed:', err);
      res.status(500).json({ error: 'Upload failed. Please retry.' });
    }
  });

  // Protected download (only buyer or seller/admin)
  app.get('/api/market/files/:fileId/download', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fileId = parseIntId(req.params.fileId);
      if (!fileId) {
        res.status(400).json({ error: 'Invalid file ID.' });
        return;
      }
      const me = await getDbUser(req);
      if (!me) return;
      const [file] = await db.select().from(productFiles).where(eq(productFiles.id, fileId)).limit(1);
      if (!file) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }
      const [prod] = await db.select().from(marketplaceProducts).where(eq(marketplaceProducts.id, file.productId)).limit(1);
      const isSeller = prod?.sellerId === me.id;
      const isAdmin = ['super_admin', 'admin'].includes(me.role);
      const [purchased] = await db
        .select({ id: orderItems.id })
        .from(orderItems)
        .where(and(eq(orderItems.buyerId, me.id), eq(orderItems.productId, file.productId), eq(orderItems.status, 'completed')))
        .limit(1);

      if (!isSeller && !isAdmin && !purchased && (prod?.price ?? 0) > 0) {
        res.status(403).json({ error: 'Purchase this product to download its files.' });
        return;
      }

      const filePath = path.resolve(UPLOAD_BASE_DIR, path.basename(file.storageKey));
      if (!filePath.startsWith(UPLOAD_BASE_DIR + path.sep) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Stored file is unavailable on this node.' });
        return;
      }
      await db.update(productFiles).set({ downloadCount: sql`${productFiles.downloadCount} + 1` }).where(eq(productFiles.id, fileId));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${file.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
      res.sendFile(filePath);
    } catch {
      res.status(500).json({ error: 'Failed to download file.' });
    }
  });

  // 6. Product Favorites
  app.post('/api/market/products/:id/favorite', requireAuth, async (req: AuthRequest, res) => {
    try {
      const productId = parseIntId(req.params.id);
      if (!productId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const existing = await db
        .select()
        .from(productFavorites)
        .where(and(eq(productFavorites.productId, productId), eq(productFavorites.userId, me.id)))
        .limit(1);

      let favorited = false;
      if (existing.length > 0) {
        await db.delete(productFavorites).where(eq(productFavorites.id, existing[0].id));
        await db.update(marketplaceProducts).set({ favoritesCount: sql`GREATEST(0, ${marketplaceProducts.favoritesCount} - 1)` }).where(eq(marketplaceProducts.id, productId));
      } else {
        await db.insert(productFavorites).values({ productId, userId: me.id }).onConflictDoNothing();
        await db.update(marketplaceProducts).set({ favoritesCount: sql`${marketplaceProducts.favoritesCount} + 1` }).where(eq(marketplaceProducts.id, productId));
        favorited = true;
      }
      res.json({ favorited });
    } catch {
      res.status(500).json({ error: 'Failed to update favorite.' });
    }
  });

  app.get('/api/market/favorites', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select({
          id: marketplaceProducts.id,
          name: marketplaceProducts.name,
          categorySlug: marketplaceProducts.categorySlug,
          currency: marketplaceProducts.currency,
          price: marketplaceProducts.price,
          previewGradient: marketplaceProducts.previewGradient,
          favoritesCount: marketplaceProducts.favoritesCount,
          salesCount: marketplaceProducts.salesCount,
        })
        .from(productFavorites)
        .innerJoin(marketplaceProducts, eq(productFavorites.productId, marketplaceProducts.id))
        .where(eq(productFavorites.userId, me.id))
        .orderBy(desc(productFavorites.createdAt));
      res.json({ favorites: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load favorites.' });
    }
  });

  // 7. Creator Stores & Storefront Follow
  app.get('/api/market/stores', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      const rows = await db
        .select({
          id: creatorStores.id,
          ownerId: creatorStores.ownerId,
          slug: creatorStores.slug,
          name: creatorStores.name,
          description: creatorStores.description,
          logoUrl: creatorStores.logoUrl,
          bannerUrl: creatorStores.bannerUrl,
          bannerGradient: creatorStores.bannerGradient,
          categories: creatorStores.categories,
          announcement: creatorStores.announcement,
          isVerified: creatorStores.isVerified,
          status: creatorStores.status,
          followersCount: creatorStores.followersCount,
          ownerUsername: users.username,
          ownerDisplayName: users.displayName,
          productCount: sql<number>`(SELECT count(*)::int FROM marketplace_products p WHERE p.store_id = ${creatorStores.id} AND p.status = 'published')`,
        })
        .from(creatorStores)
        .innerJoin(users, eq(creatorStores.ownerId, users.id))
        .where(eq(creatorStores.status, 'active'))
        .orderBy(desc(creatorStores.followersCount), desc(creatorStores.createdAt))
        .limit(50);

      let followingSet = new Set<number>();
      if (me) {
        const f = await db.select({ storeId: storeFollowers.storeId }).from(storeFollowers).where(eq(storeFollowers.userId, me.id));
        followingSet = new Set(f.map((x) => x.storeId));
      }

      res.json({ stores: rows.map((r) => ({ ...r, isFollowing: followingSet.has(r.id) })) });
    } catch (err) {
      console.error('GET /api/market/stores failed:', err);
      res.status(500).json({ error: 'Failed to load creator stores.' });
    }
  });

  app.post('/api/market/stores/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        name: z.string().trim().min(3).max(60),
        description: z.string().trim().max(500).optional(),
        bannerGradient: z.string().trim().max(120).optional(),
        logoUrl: z.string().trim().max(500).nullable().optional(),
        bannerUrl: z.string().trim().max(500).nullable().optional(),
        announcement: z.string().trim().max(240).optional(),
        categories: z.array(z.string().trim().max(40)).max(6).optional(),
        payoutMethod: z.string().trim().max(60).optional(),
        payoutNote: z.string().trim().max(200).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid store details.' });
        return;
      }

      const [existing] = await db.select().from(creatorStores).where(eq(creatorStores.ownerId, me.id)).limit(1);
      if (existing) {
        const [updated] = await db
          .update(creatorStores)
          .set({
            name: parsed.data.name,
            description: parsed.data.description ?? existing.description,
            bannerGradient: parsed.data.bannerGradient ?? existing.bannerGradient,
            logoUrl: parsed.data.logoUrl !== undefined ? safeUrl(parsed.data.logoUrl) : existing.logoUrl,
            bannerUrl: parsed.data.bannerUrl !== undefined ? safeUrl(parsed.data.bannerUrl) : existing.bannerUrl,
            announcement: parsed.data.announcement ?? existing.announcement,
            categories: parsed.data.categories ?? existing.categories,
            payoutMethod: parsed.data.payoutMethod ?? existing.payoutMethod,
            payoutNote: parsed.data.payoutNote ?? existing.payoutNote,
            updatedAt: new Date(),
          })
          .where(eq(creatorStores.id, existing.id))
          .returning();
        res.json({ store: updated });
        return;
      }

      const slug = `${parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${me.id}`;
      const [created] = await db
        .insert(creatorStores)
        .values({
          ownerId: me.id,
          slug,
          name: parsed.data.name,
          description: parsed.data.description ?? '',
          bannerGradient: parsed.data.bannerGradient || 'from-violet-700 via-indigo-700 to-blue-700',
          logoUrl: safeUrl(parsed.data.logoUrl),
          bannerUrl: safeUrl(parsed.data.bannerUrl),
          announcement: parsed.data.announcement ?? '',
          categories: parsed.data.categories ?? [],
          payoutMethod: parsed.data.payoutMethod ?? 'not_configured',
          payoutNote: parsed.data.payoutNote ?? '',
        })
        .returning();

      // Attach existing seller listings to their new storefront
      await db.update(marketplaceProducts).set({ storeId: created.id }).where(eq(marketplaceProducts.sellerId, me.id));
      res.status(201).json({ store: created });
    } catch (err) {
      console.error('POST /api/market/stores/me failed:', err);
      res.status(500).json({ error: 'Failed to save creator store.' });
    }
  });

  app.post('/api/market/stores/:id/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const storeId = parseIntId(req.params.id);
      if (!storeId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const existing = await db
        .select()
        .from(storeFollowers)
        .where(and(eq(storeFollowers.storeId, storeId), eq(storeFollowers.userId, me.id)))
        .limit(1);
      let isFollowing = false;
      if (existing.length > 0) {
        await db.delete(storeFollowers).where(eq(storeFollowers.id, existing[0].id));
        await db.update(creatorStores).set({ followersCount: sql`GREATEST(0, ${creatorStores.followersCount} - 1)` }).where(eq(creatorStores.id, storeId));
      } else {
        await db.insert(storeFollowers).values({ storeId, userId: me.id }).onConflictDoNothing();
        await db.update(creatorStores).set({ followersCount: sql`${creatorStores.followersCount} + 1` }).where(eq(creatorStores.id, storeId));
        isFollowing = true;
      }
      res.json({ isFollowing });
    } catch {
      res.status(500).json({ error: 'Failed to update store follow.' });
    }
  });

  // 8. Validate Discount Code on Server
  app.post('/api/market/discounts/validate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = z.object({
        code: z.string().trim().min(2).max(40),
        currency: z.enum(['coins', 'diamonds']),
        subtotal: z.number().int().min(0),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter a valid promo code.' });
        return;
      }
      const codeUpper = parsed.data.code.toUpperCase();
      const [dc] = await db.select().from(discountCodes).where(eq(discountCodes.code, codeUpper)).limit(1);
      if (!dc || !dc.isActive) {
        res.status(404).json({ error: 'Promo code not found or inactive.' });
        return;
      }
      if (dc.expiresAt && new Date(dc.expiresAt) < new Date()) {
        res.status(400).json({ error: 'This promo code has expired.' });
        return;
      }
      if (dc.usesCount >= dc.maxUses) {
        res.status(400).json({ error: 'This promo code has reached its redemption limit.' });
        return;
      }
      if (dc.currencyScope !== 'all' && dc.currencyScope !== parsed.data.currency) {
        res.status(400).json({ error: `Code applies only to ${dc.currencyScope} purchases.` });
        return;
      }
      if (parsed.data.subtotal < dc.minSubtotal) {
        res.status(400).json({ error: `Minimum subtotal of ${dc.minSubtotal} required.` });
        return;
      }
      const discountAmount =
        dc.discountType === 'percent'
          ? Math.floor((parsed.data.subtotal * Math.min(dc.discountValue, 90)) / 100)
          : Math.min(dc.discountValue, parsed.data.subtotal);
      res.json({
        valid: true,
        code: dc.code,
        description: dc.description,
        discountType: dc.discountType,
        discountValue: dc.discountValue,
        discountAmount,
      });
    } catch {
      res.status(500).json({ error: 'Failed to validate discount code.' });
    }
  });

  // 9. Atomic Product Purchase (single or array, server-validated balance, separate ledgers, commission split)
  app.post('/api/market/checkout', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        productIds: z.array(z.number().int().positive()).min(1).max(20),
        discountCode: z.string().trim().max(40).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Select at least one valid product to purchase.' });
        return;
      }

      const uniqueIds = Array.from(new Set(parsed.data.productIds));
      const prodRows = [];
      for (const pid of uniqueIds) {
        const [p] = await db
          .select()
          .from(marketplaceProducts)
          .where(and(eq(marketplaceProducts.id, pid), eq(marketplaceProducts.status, 'published')))
          .limit(1);
        if (!p) {
          res.status(404).json({ error: `Product #${pid} is unavailable.` });
          return;
        }
        const [alreadyOwned] = await db
          .select({ id: orderItems.id })
          .from(orderItems)
          .where(and(eq(orderItems.buyerId, me.id), eq(orderItems.productId, pid), eq(orderItems.status, 'completed')))
          .limit(1);
        if (alreadyOwned) {
          res.status(409).json({ error: `You already own "${p.name}".` });
          return;
        }
        prodRows.push(p);
      }

      const commissionPct = await getCommissionRatePct();

      // Validate optional discount code server-side
      let appliedCode: typeof discountCodes.$inferSelect | null = null;
      if (parsed.data.discountCode) {
        const codeUpper = parsed.data.discountCode.toUpperCase();
        const [dc] = await db.select().from(discountCodes).where(eq(discountCodes.code, codeUpper)).limit(1);
        if (dc && dc.isActive && (!dc.expiresAt || new Date(dc.expiresAt) >= new Date()) && dc.usesCount < dc.maxUses) {
          appliedCode = dc;
        } else {
          res.status(400).json({ error: 'Invalid or expired discount code.' });
          return;
        }
      }

      const lineCalculations = prodRows.map((p) => {
        const unit = p.discountPrice !== null && p.discountPrice < p.price ? p.discountPrice : p.price;
        let disc = 0;
        if (appliedCode && (appliedCode.currencyScope === 'all' || appliedCode.currencyScope === p.currency)) {
          disc =
            appliedCode.discountType === 'percent'
              ? Math.floor((unit * Math.min(appliedCode.discountValue, 90)) / 100)
              : Math.min(appliedCode.discountValue, unit);
        }
        const finalAmount = Math.max(0, unit - disc);
        const commissionAmount = p.sellerId && p.sellerId !== me.id ? Math.floor((finalAmount * commissionPct) / 100) : 0;
        const sellerNetAmount = p.sellerId && p.sellerId !== me.id ? finalAmount - commissionAmount : 0;
        return { product: p, unitPrice: unit, discountAmount: disc, finalAmount, commissionAmount, sellerNetAmount };
      });

      const totalCoins = lineCalculations.filter((l) => l.product.currency === 'coins').reduce((s, l) => s + l.finalAmount, 0);
      const totalDiamonds = lineCalculations.filter((l) => l.product.currency === 'diamonds').reduce((s, l) => s + l.finalAmount, 0);

      const receipts: string[] = [];

      await db.transaction(async (tx) => {
        // Atomic guarded debit on wallets
        const [walletRow] = await tx.select().from(wallets).where(eq(wallets.userId, me.id)).limit(1);
        if (!walletRow) throw new Error('WALLET_MISSING');

        const [debited] = await tx
          .update(wallets)
          .set({
            aytCoins: sql`${wallets.aytCoins} - ${totalCoins}`,
            diamonds: sql`${wallets.diamonds} - ${totalDiamonds}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(wallets.id, walletRow.id),
              gte(wallets.aytCoins, totalCoins),
              gte(wallets.diamonds, totalDiamonds),
            ),
          )
          .returning();

        if (!debited) throw new Error('INSUFFICIENT_FUNDS');

        let runningCoins = walletRow.aytCoins;
        let runningDiamonds = walletRow.diamonds;

        for (const line of lineCalculations) {
          const receipt = `AYT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          receipts.push(receipt);

          let legacyOrderId: number | null = null;
          if (line.product.legacyItemId) {
            const [ord] = await tx
              .insert(marketplaceOrders)
              .values({
                buyerId: me.id,
                itemId: line.product.legacyItemId,
                currency: line.product.currency,
                amount: line.finalAmount,
                status: 'completed',
              })
              .returning();
            legacyOrderId = ord.id;
          }

          const [oi] = await tx
            .insert(orderItems)
            .values({
              orderId: legacyOrderId,
              buyerId: me.id,
              productId: line.product.id,
              sellerId: line.product.sellerId,
              currency: line.product.currency,
              unitPrice: line.unitPrice,
              discountAmount: line.discountAmount,
              finalAmount: line.finalAmount,
              commissionAmount: line.commissionAmount,
              sellerNetAmount: line.sellerNetAmount,
              discountCode: appliedCode?.code ?? null,
              status: 'completed',
              receiptCode: receipt,
            })
            .returning();

          await tx
            .update(marketplaceProducts)
            .set({ salesCount: sql`${marketplaceProducts.salesCount} + 1` })
            .where(eq(marketplaceProducts.id, line.product.id));

          if (line.finalAmount > 0) {
            await tx.insert(walletTransactions).values({
              walletId: walletRow.id,
              currency: line.product.currency,
              amount: -line.finalAmount,
              txType: 'purchase',
              description: `Purchased "${line.product.name}" (${receipt})`,
            });
            if (line.product.currency === 'coins') {
              runningCoins -= line.finalAmount;
              await tx.insert(coinLedger).values({
                userId: me.id,
                txRef: makeTxRef('COIN-PUR'),
                amount: -line.finalAmount,
                balanceAfter: runningCoins,
                entryType: 'purchase',
                description: `Purchased "${line.product.name}" (${receipt})`,
                metadata: { productId: line.product.id, receipt },
              });
            } else {
              runningDiamonds -= line.finalAmount;
              await tx.insert(diamondLedger).values({
                userId: me.id,
                txRef: makeTxRef('DIA-PUR'),
                amount: -line.finalAmount,
                balanceAfter: runningDiamonds,
                entryType: 'purchase',
                description: `Purchased "${line.product.name}" (${receipt})`,
                metadata: { productId: line.product.id, receipt },
              });
            }
          }

          // Credit seller earnings & wallet atomically (minus commission)
          if (line.product.sellerId && line.product.sellerId !== me.id && line.finalAmount > 0) {
            await tx.insert(creatorEarnings).values({
              sellerId: line.product.sellerId,
              orderItemId: oi.id,
              productId: line.product.id,
              currency: line.product.currency,
              grossAmount: line.finalAmount,
              commissionRatePct: commissionPct,
              commissionAmount: line.commissionAmount,
              netAmount: line.sellerNetAmount,
              status: 'approved',
            });

            if (line.sellerNetAmount > 0) {
              const [sellerWallet] = await tx
                .update(wallets)
                .set(
                  line.product.currency === 'coins'
                    ? { aytCoins: sql`${wallets.aytCoins} + ${line.sellerNetAmount}`, updatedAt: new Date() }
                    : { diamonds: sql`${wallets.diamonds} + ${line.sellerNetAmount}`, updatedAt: new Date() },
                )
                .where(eq(wallets.userId, line.product.sellerId))
                .returning();

              if (sellerWallet) {
                await tx.insert(walletTransactions).values({
                  walletId: sellerWallet.id,
                  currency: line.product.currency,
                  amount: line.sellerNetAmount,
                  txType: 'reward',
                  description: `Sale of "${line.product.name}" (net after ${commissionPct}% fee)`,
                });
                if (line.product.currency === 'coins') {
                  await tx.insert(coinLedger).values({
                    userId: line.product.sellerId,
                    txRef: makeTxRef('COIN-SALE'),
                    amount: line.sellerNetAmount,
                    balanceAfter: sellerWallet.aytCoins,
                    entryType: 'sale',
                    description: `Sale of "${line.product.name}" (${receipt})`,
                    metadata: { gross: line.finalAmount, commission: line.commissionAmount },
                  });
                } else {
                  await tx.insert(diamondLedger).values({
                    userId: line.product.sellerId,
                    txRef: makeTxRef('DIA-SALE'),
                    amount: line.sellerNetAmount,
                    balanceAfter: sellerWallet.diamonds,
                    entryType: 'sale',
                    description: `Sale of "${line.product.name}" (${receipt})`,
                    metadata: { gross: line.finalAmount, commission: line.commissionAmount },
                  });
                }
              }

              await tx.insert(notifications).values({
                userId: line.product.sellerId,
                actorId: me.id,
                type: 'sale',
                title: `New sale: ${line.product.name}`,
                body: `Earned ${line.sellerNetAmount} ${line.product.currency} (after ${commissionPct}% fee).`,
                linkPath: '/design-market?tab=seller',
              });
            }
          }

          if (line.product.legacyItemId) {
            await tx.delete(cartItems).where(and(eq(cartItems.userId, me.id), eq(cartItems.itemId, line.product.legacyItemId)));
          }
        }

        if (appliedCode) {
          await tx
            .update(discountCodes)
            .set({ usesCount: sql`${discountCodes.usesCount} + 1` })
            .where(eq(discountCodes.id, appliedCode.id));
        }

        if (totalCoins > 0 || totalDiamonds > 0) {
          await tx.insert(securityNotifications).values({
            userId: me.id,
            category: 'wallet',
            title: 'Marketplace purchase completed',
            body: `Spent ${totalCoins} AYT Coins and ${totalDiamonds} Diamonds. Receipts: ${receipts.join(', ')}.`,
          });
        }
      });

      const [updatedWallet] = await db.select().from(wallets).where(eq(wallets.userId, me.id)).limit(1);
      res.json({ ok: true, receipts, wallet: updatedWallet, ordersCreated: lineCalculations.length });
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_FUNDS') {
        res.status(400).json({ error: 'Insufficient wallet balance. No funds were deducted.' });
        return;
      }
      console.error('POST /api/market/checkout failed:', err);
      res.status(500).json({ error: 'Checkout failed. No funds were deducted.' });
    }
  });

  // 10. Buyer Purchases & Receipts
  app.get('/api/market/purchases', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const rows = await db
        .select({
          id: orderItems.id,
          productId: orderItems.productId,
          currency: orderItems.currency,
          unitPrice: orderItems.unitPrice,
          discountAmount: orderItems.discountAmount,
          finalAmount: orderItems.finalAmount,
          discountCode: orderItems.discountCode,
          status: orderItems.status,
          receiptCode: orderItems.receiptCode,
          createdAt: orderItems.createdAt,
          productName: marketplaceProducts.name,
          categorySlug: marketplaceProducts.categorySlug,
          previewGradient: marketplaceProducts.previewGradient,
          fileFormat: marketplaceProducts.fileFormat,
          license: marketplaceProducts.license,
          currentVersion: marketplaceProducts.currentVersion,
        })
        .from(orderItems)
        .innerJoin(marketplaceProducts, eq(orderItems.productId, marketplaceProducts.id))
        .where(eq(orderItems.buyerId, me.id))
        .orderBy(desc(orderItems.createdAt));
      res.json({ purchases: rows });
    } catch {
      res.status(500).json({ error: 'Failed to load purchases.' });
    }
  });

  // 11. Verified Reviews & Creator Responses
  app.post('/api/market/products/:id/reviews', requireAuth, async (req: AuthRequest, res) => {
    try {
      const productId = parseIntId(req.params.id);
      if (!productId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        rating: z.number().int().min(1).max(5),
        title: z.string().trim().max(80).optional(),
        body: z.string().trim().min(5).max(1000),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please include a 1–5 star rating and brief review.' });
        return;
      }

      const [purchase] = await db
        .select({ id: orderItems.id })
        .from(orderItems)
        .where(and(eq(orderItems.buyerId, me.id), eq(orderItems.productId, productId), eq(orderItems.status, 'completed')))
        .limit(1);

      if (!purchase) {
        res.status(403).json({ error: 'Only verified buyers can review this product.' });
        return;
      }

      await db
        .insert(productReviews)
        .values({
          productId,
          authorId: me.id,
          rating: parsed.data.rating,
          title: parsed.data.title ?? '',
          body: parsed.data.body,
          isVerifiedPurchase: true,
        })
        .onConflictDoUpdate({
          target: [productReviews.productId, productReviews.authorId],
          set: { rating: parsed.data.rating, title: parsed.data.title ?? '', body: parsed.data.body, updatedAt: new Date() },
        });

      const agg = await db
        .select({
          avg: sql<number>`ROUND(AVG(${productReviews.rating}) * 100)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(productReviews)
        .where(eq(productReviews.productId, productId));
      await db
        .update(marketplaceProducts)
        .set({ ratingAvg: Number(agg[0]?.avg ?? 0), reviewsCount: Number(agg[0]?.count ?? 0) })
        .where(eq(marketplaceProducts.id, productId));

      res.status(201).json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to submit review.' });
    }
  });

  app.post('/api/market/reviews/:id/respond', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reviewId = parseIntId(req.params.id);
      if (!reviewId) return;
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({ response: z.string().trim().min(2).max(600) }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a response.' });
        return;
      }
      const [rev] = await db.select().from(productReviews).where(eq(productReviews.id, reviewId)).limit(1);
      if (!rev) return;
      const [prod] = await db.select().from(marketplaceProducts).where(eq(marketplaceProducts.id, rev.productId)).limit(1);
      if (!prod || prod.sellerId !== me.id) {
        res.status(403).json({ error: 'Only the product creator can respond.' });
        return;
      }
      const [updated] = await db
        .update(productReviews)
        .set({ creatorResponse: parsed.data.response, creatorRespondedAt: new Date() })
        .where(eq(productReviews.id, reviewId))
        .returning();
      res.json({ review: updated });
    } catch {
      res.status(500).json({ error: 'Failed to post reply.' });
    }
  });

  // 12. Unified Wallet & Separate AYT COINS / DIAMOND Ledgers + Legitimate Rewards
  app.get('/api/wallet/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensurePart8Seeded();
      const me = await getDbUser(req);
      if (!me) return;
      const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, me.id)).limit(1);
      const [coins, diamonds, rules, claims, earnings] = await Promise.all([
        db.select().from(coinLedger).where(eq(coinLedger.userId, me.id)).orderBy(desc(coinLedger.createdAt)).limit(50),
        db.select().from(diamondLedger).where(eq(diamondLedger.userId, me.id)).orderBy(desc(diamondLedger.createdAt)).limit(50),
        db.select().from(rewardRules).where(eq(rewardRules.isActive, true)).orderBy(rewardRules.id),
        db.select().from(rewardClaims).where(eq(rewardClaims.userId, me.id)).orderBy(desc(rewardClaims.createdAt)).limit(30),
        db.select().from(creatorEarnings).where(eq(creatorEarnings.sellerId, me.id)).orderBy(desc(creatorEarnings.createdAt)).limit(30),
      ]);
      res.json({
        wallet,
        coinLedger: coins,
        diamondLedger: diamonds,
        rewardRules: rules,
        rewardClaims: claims,
        creatorEarnings: earnings,
        notice: 'AYT COINS and DIAMOND are virtual platform currencies and have no cash redemption guarantee. Real-money payment gateways are not configured in this environment.',
      });
    } catch (err) {
      console.error('GET /api/wallet/overview failed:', err);
      res.status(500).json({ error: 'Failed to load wallet.' });
    }
  });

  app.post('/api/wallet/rewards/:code/claim', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensurePart8Seeded();
      const code = String(req.params.code ?? '').trim();
      const me = await getDbUser(req);
      if (!me) return;

      const [rule] = await db
        .select()
        .from(rewardRules)
        .where(and(eq(rewardRules.code, code), eq(rewardRules.isActive, true)))
        .limit(1);
      if (!rule) {
        res.status(404).json({ error: 'Reward rule not found or inactive.' });
        return;
      }

      // Check real eligibility signals
      if (rule.eligibilityType === 'onboarding' && !me.onboardingCompleted) {
        res.status(400).json({ error: 'Complete onboarding first to claim this reward.' });
        return;
      }
      if (rule.eligibilityType === 'profile_complete' && (!me.bio || me.bio.trim().length < 8)) {
        res.status(400).json({ error: 'Add a short profile bio first to claim this reward.' });
        return;
      }
      if (rule.eligibilityType === 'first_post') {
        const [p] = await db.select({ id: posts.id }).from(posts).where(eq(posts.authorId, me.id)).limit(1);
        if (!p) {
          res.status(400).json({ error: 'Publish at least one post in Social Feed first.' });
          return;
        }
      }
      if (rule.eligibilityType === 'community_join') {
        const [c] = await db.select({ id: communities.id }).from(communities).limit(1);
        if (!c) {
          res.status(400).json({ error: 'Join a community to become eligible.' });
          return;
        }
      }

      // Daily & weekly anti-abuse limits
      const now = new Date();
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const [dailyCountRow, weeklyCountRow] = await Promise.all([
        db.select({ c: sql<number>`count(*)::int` }).from(rewardClaims).where(and(eq(rewardClaims.ruleId, rule.id), eq(rewardClaims.userId, me.id), gte(rewardClaims.createdAt, dayAgo))),
        db.select({ c: sql<number>`count(*)::int` }).from(rewardClaims).where(and(eq(rewardClaims.ruleId, rule.id), eq(rewardClaims.userId, me.id), gte(rewardClaims.createdAt, weekAgo))),
      ]);
      if (Number(dailyCountRow[0]?.c ?? 0) >= rule.dailyLimit) {
        res.status(429).json({ error: 'Daily limit reached for this reward.' });
        return;
      }
      if (Number(weeklyCountRow[0]?.c ?? 0) >= rule.weeklyLimit) {
        res.status(429).json({ error: 'Weekly limit reached for this reward.' });
        return;
      }

      const updated = await db.transaction(async (tx) => {
        const [w] = await tx
          .update(wallets)
          .set(
            rule.currency === 'diamonds'
              ? { diamonds: sql`${wallets.diamonds} + ${rule.amount}`, updatedAt: new Date() }
              : { aytCoins: sql`${wallets.aytCoins} + ${rule.amount}`, updatedAt: new Date() },
          )
          .where(eq(wallets.userId, me.id))
          .returning();

        await tx.insert(rewardClaims).values({ ruleId: rule.id, userId: me.id, currency: rule.currency, amount: rule.amount });
        await tx.insert(walletTransactions).values({
          walletId: w.id,
          currency: rule.currency,
          amount: rule.amount,
          txType: 'reward',
          description: `Reward: ${rule.title}`,
        });
        if (rule.currency === 'diamonds') {
          await tx.insert(diamondLedger).values({
            userId: me.id,
            txRef: makeTxRef('DIA-REW'),
            amount: rule.amount,
            balanceAfter: w.diamonds,
            entryType: 'reward',
            description: `Reward: ${rule.title}`,
          });
        } else {
          await tx.insert(coinLedger).values({
            userId: me.id,
            txRef: makeTxRef('COIN-REW'),
            amount: rule.amount,
            balanceAfter: w.aytCoins,
            entryType: 'reward',
            description: `Reward: ${rule.title}`,
          });
        }
        return w;
      });

      res.json({ ok: true, amount: rule.amount, currency: rule.currency, wallet: updated });
    } catch (err) {
      console.error('Claim reward failed:', err);
      res.status(500).json({ error: 'Failed to claim reward.' });
    }
  });

  // 13. Seller Dashboard (100% real data)
  app.get('/api/market/seller/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const [store, myProducts, salesRows, earningsRows, payouts, verification] = await Promise.all([
        db.select().from(creatorStores).where(eq(creatorStores.ownerId, me.id)).limit(1),
        db.select().from(marketplaceProducts).where(eq(marketplaceProducts.sellerId, me.id)).orderBy(desc(marketplaceProducts.publishedAt)),
        db
          .select({
            id: orderItems.id,
            currency: orderItems.currency,
            unitPrice: orderItems.unitPrice,
            finalAmount: orderItems.finalAmount,
            commissionAmount: orderItems.commissionAmount,
            sellerNetAmount: orderItems.sellerNetAmount,
            status: orderItems.status,
            receiptCode: orderItems.receiptCode,
            createdAt: orderItems.createdAt,
            productName: marketplaceProducts.name,
            buyerUsername: users.username,
          })
          .from(orderItems)
          .innerJoin(marketplaceProducts, eq(orderItems.productId, marketplaceProducts.id))
          .innerJoin(users, eq(orderItems.buyerId, users.id))
          .where(eq(orderItems.sellerId, me.id))
          .orderBy(desc(orderItems.createdAt))
          .limit(50),
        db.select().from(creatorEarnings).where(eq(creatorEarnings.sellerId, me.id)).orderBy(desc(creatorEarnings.createdAt)),
        db.select().from(payoutRequests).where(eq(payoutRequests.sellerId, me.id)).orderBy(desc(payoutRequests.createdAt)),
        db.select().from(sellerVerifications).where(eq(sellerVerifications.userId, me.id)).limit(1),
      ]);

      const coinRevenue = earningsRows.filter((e) => e.currency === 'coins' && e.status !== 'refunded').reduce((s, e) => s + e.netAmount, 0);
      const diamondRevenue = earningsRows.filter((e) => e.currency === 'diamonds' && e.status !== 'refunded').reduce((s, e) => s + e.netAmount, 0);
      const commissionPct = await getCommissionRatePct();

      res.json({
        store: store[0] ?? null,
        products: myProducts,
        sales: salesRows,
        payouts,
        verification: verification[0] ?? null,
        summary: {
          productCount: myProducts.length,
          totalSales: salesRows.length,
          totalViews: myProducts.reduce((s, p) => s + p.viewsCount, 0),
          coinNetRevenue: coinRevenue,
          diamondNetRevenue: diamondRevenue,
          commissionRatePct: commissionPct,
        },
      });
    } catch (err) {
      console.error('GET /api/market/seller/dashboard failed:', err);
      res.status(500).json({ error: 'Failed to load seller dashboard.' });
    }
  });

  app.post('/api/market/seller/payouts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        currency: z.enum(['coins', 'diamonds']),
        amount: z.number().int().min(100).max(1000000),
        destinationLabel: z.string().trim().min(4).max(120),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a valid payout amount (min 100) and destination label.' });
        return;
      }
      const [created] = await db
        .insert(payoutRequests)
        .values({
          sellerId: me.id,
          currency: parsed.data.currency,
          amount: parsed.data.amount,
          destinationLabel: parsed.data.destinationLabel,
          status: 'provider_required',
          reviewNote: 'Recorded for admin review. External real-money payout execution requires a verified payment provider integration.',
        })
        .returning();
      res.status(201).json({ payout: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit payout request.' });
    }
  });

  app.post('/api/market/seller/verify-request', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        portfolioUrl: z.string().trim().max(300).optional(),
        statement: z.string().trim().min(10).max(800),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide a brief statement about your work.' });
        return;
      }
      const [created] = await db
        .insert(sellerVerifications)
        .values({
          userId: me.id,
          portfolioUrl: safeUrl(parsed.data.portfolioUrl) ?? '',
          statement: parsed.data.statement,
          status: 'pending',
        })
        .onConflictDoUpdate({
          target: [sellerVerifications.userId],
          set: { portfolioUrl: safeUrl(parsed.data.portfolioUrl) ?? '', statement: parsed.data.statement, status: 'pending', updatedAt: new Date() },
        })
        .returning();
      res.status(201).json({ verification: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit verification application.' });
    }
  });

  // 14. Marketplace Report / Copyright Claim
  app.post('/api/market/reports', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        productId: z.number().int().positive().optional(),
        reviewId: z.number().int().positive().optional(),
        reportType: z.enum(['inappropriate', 'copyright', 'fraud', 'appeal', 'review_abuse']).default('inappropriate'),
        reason: z.string().trim().min(5).max(800),
        evidenceUrl: z.string().trim().max(300).optional(),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please explain the issue clearly.' });
        return;
      }
      const [created] = await db
        .insert(marketplaceReports)
        .values({
          reporterId: me.id,
          productId: parsed.data.productId ?? null,
          reviewId: parsed.data.reviewId ?? null,
          reportType: parsed.data.reportType,
          reason: parsed.data.reason,
          evidenceUrl: safeUrl(parsed.data.evidenceUrl),
        })
        .returning();
      res.status(201).json({ report: created });
    } catch {
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  // Creator Discount Code Management
  app.post('/api/market/discounts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getDbUser(req);
      if (!me) return;
      const parsed = z.object({
        code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/),
        description: z.string().trim().max(200).optional(),
        discountType: z.enum(['percent', 'fixed']).default('percent'),
        discountValue: z.number().int().min(1).max(90),
        currencyScope: z.enum(['all', 'coins', 'diamonds']).default('all'),
        minSubtotal: z.number().int().min(0).default(0),
        maxUses: z.number().int().min(1).max(100000).default(100),
      }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid discount code configuration.' });
        return;
      }
      const [created] = await db
        .insert(discountCodes)
        .values({ ...parsed.data, creatorId: me.id, isActive: true })
        .returning();
      res.status(201).json({ discount: created });
    } catch {
      res.status(409).json({ error: 'That promo code already exists.' });
    }
  });
}
