import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  Flag,
  Gem,
  Heart,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Tag,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch, getIdToken } from '../lib/firebase.ts';
import { EmptyState, PageHeader } from '../components/ui/Primitives.tsx';

type MarketTab =
  | 'discover'
  | 'stores'
  | 'cart'
  | 'purchases'
  | 'favorites'
  | 'wallet'
  | 'seller';

interface MarketCategory {
  id: number;
  slug: string;
  name: string;
  description: string | null;
}

interface MarketProduct {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  features: string[] | null;
  compatibility: string | null;
  categorySlug: string;
  section: string;
  currency: 'coins' | 'diamonds' | string;
  price: number;
  discountPrice: number | null;
  fileFormat: string | null;
  license: string;
  previewGradient: string;
  previewImageUrl: string | null;
  previewVideoUrl: string | null;
  currentVersion: string;
  downloadsCount: number;
  salesCount: number;
  viewsCount: number;
  ratingAvg: number; // x100
  ratingCount: number;
  isFeatured: boolean;
  status: string;
  sellerId: number;
  storeId: number | null;
  sellerUsername?: string | null;
  sellerDisplayName?: string | null;
  sellerIsVerified?: boolean;
  storeName?: string | null;
  storeSlug?: string | null;
  storeIsVerified?: boolean;
  isFavorited?: boolean;
  createdAt: string;
}

interface ProductFileRow {
  id: number;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string | null;
  version: string;
  sha256: string | null;
  scanStatus: string;
  createdAt: string;
}

interface ProductVersionRow {
  id: number;
  version: string;
  changelog: string | null;
  createdAt: string;
}

interface ProductReviewRow {
  id: number;
  rating: number;
  title: string | null;
  body: string;
  creatorResponse: string | null;
  creatorRespondedAt: string | null;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  isVerifiedBuyer?: boolean;
}

interface ProductDetailPayload {
  product: MarketProduct;
  media: Array<{ id: number; mediaType: string; url: string; caption: string | null }>;
  files: ProductFileRow[];
  versions: ProductVersionRow[];
  reviews: ProductReviewRow[];
  related: MarketProduct[];
  ownedByMe: boolean;
  favoritedByMe: boolean;
}

interface CreatorStoreRow {
  id: number;
  ownerId: number;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  bannerGradient: string;
  accentColor: string;
  isVerified: boolean;
  followersCount: number;
  salesCount: number;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string | null;
  isFollowing?: boolean;
}

interface PurchaseRow {
  id: number;
  receiptCode: string;
  currency: string;
  unitPrice: number;
  discountAmount: number;
  totalPaid: number;
  licenseType: string;
  status: string;
  createdAt: string;
  productId: number;
  productName: string;
  productCategory: string;
  previewGradient: string;
  currentVersion: string;
  files: Array<{ id: number; fileName: string; version: string; fileSizeBytes: number }>;
}

interface WalletOverviewPayload {
  wallet: { id: number; aytCoins: number; diamonds: number } | null;
  coinLedger: Array<{ id: number; amount: number; balanceAfter: number; txType: string; description: string; createdAt: string }>;
  diamondLedger: Array<{ id: number; amount: number; balanceAfter: number; txType: string; description: string; createdAt: string }>;
  rewardRules: Array<{
    id: number;
    code: string;
    title: string;
    description: string;
    currency: string;
    amount: number;
    dailyLimit: number;
    weeklyLimit: number;
    eligibilityType: string;
    claimedToday?: number;
    claimedWeek?: number;
  }>;
  earningsTotals: { coins: number; diamonds: number };
}

interface SellerDashboardPayload {
  store: CreatorStoreRow | null;
  products: MarketProduct[];
  earnings: Array<{
    id: number;
    productId: number;
    currency: string;
    grossAmount: number;
    commissionAmount: number;
    netAmount: number;
    createdAt: string;
  }>;
  payouts: Array<{
    id: number;
    currency: string;
    amount: number;
    payoutMethod: string;
    status: string;
    note: string | null;
    createdAt: string;
  }>;
  verifications: Array<{
    id: number;
    portfolioUrl: string | null;
    statement: string | null;
    status: string;
    createdAt: string;
  }>;
  summary: {
    totalProducts: number;
    totalSales: number;
    netCoins: number;
    netDiamonds: number;
    commissionPct: number;
  };
}

const GRADIENT_OPTIONS = [
  'from-violet-600 via-indigo-600 to-blue-500',
  'from-cyan-500 via-blue-600 to-indigo-600',
  'from-fuchsia-600 via-pink-600 to-rose-500',
  'from-emerald-500 via-teal-600 to-cyan-600',
  'from-amber-500 via-orange-600 to-rose-600',
  'from-slate-700 via-indigo-700 to-violet-700',
];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function MarketplacePage({ section }: { section: 'marketplace' | 'design_market' }) {
  const { user, wallet, routeSearch, refreshMe, handleSignIn, toast } = useApp();
  const isDesignMarket = section === 'design_market';

  const [tab, setTab] = useState<MarketTab>('discover');
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [products, setProducts] = useState<MarketProduct[]>([]);
  const [stores, setStores] = useState<CreatorStoreRow[]>([]);
  const [favorites, setFavorites] = useState<MarketProduct[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [walletData, setWalletData] = useState<WalletOverviewPayload | null>(null);
  const [sellerData, setSellerData] = useState<SellerDashboardPayload | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState<'all' | 'coins' | 'diamonds'>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'newest' | 'popular' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [loading, setLoading] = useState(true);

  // Cart (persisted locally for convenience, validated server-side on checkout)
  const [cartIds, setCartIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('ayt_market_cart');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [promoCode, setPromoCode] = useState('');
  const [promoPreview, setPromoPreview] = useState<{ code: string; discountAmount: number; currency: string; description: string | null } | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);

  // Product detail modal
  const [detail, setDetail] = useState<ProductDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('copyright');
  const [reportDetails, setReportDetails] = useState('');

  // Seller dashboard forms
  const [storeForm, setStoreForm] = useState({ name: '', tagline: '', description: '', bannerGradient: GRADIENT_OPTIONS[0], accentColor: '#8b5cf6' });
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    categorySlug: 'profile-avatars',
    currency: 'coins' as 'coins' | 'diamonds',
    price: 250,
    discountPrice: '',
    fileFormat: 'PNG / ZIP',
    license: 'Personal',
    compatibility: 'AYT Profile / Discord / Web',
    features: '',
    previewGradient: GRADIENT_OPTIONS[0],
    previewImageUrl: '',
    version: '1.0.0',
    changelog: 'Initial release.',
  });
  const [uploadTargetId, setUploadTargetId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [payoutForm, setPayoutForm] = useState({ currency: 'coins' as 'coins' | 'diamonds', amount: 100, payoutMethod: 'in_platform_credit', note: '' });
  const [verifyForm, setVerifyForm] = useState({ portfolioUrl: '', statement: '' });
  const [discountForm, setDiscountForm] = useState({ code: '', discountType: 'percent' as 'percent' | 'fixed', discountValue: 15, minSubtotal: 100, maxUses: 50 });

  useEffect(() => {
    try {
      localStorage.setItem('ayt_market_cart', JSON.stringify(cartIds));
    } catch {
      // ignore storage errors
    }
  }, [cartIds]);

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const tParam = params.get('tab') as MarketTab | null;
    if (tParam === 'orders' as unknown as MarketTab) {
      setTab('purchases');
    } else if (tParam && ['discover', 'stores', 'cart', 'purchases', 'favorites', 'wallet', 'seller'].includes(tParam)) {
      setTab(tParam);
    }
  }, [routeSearch]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await apiFetch<{ categories: MarketCategory[] }>('/api/market/categories');
      setCategories(res.categories ?? []);
    } catch {
      // non-fatal
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (categoryFilter !== 'all') q.set('category', categoryFilter);
      if (currencyFilter !== 'all') q.set('currency', currencyFilter);
      if (search.trim()) q.set('q', search.trim());
      if (sortBy) q.set('sort', sortBy);
      const res = await apiFetch<{ products: MarketProduct[] }>(`/api/market/products?${q.toString()}`, {}, Boolean(user));
      setProducts(res.products ?? []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load marketplace products.', 'error');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, currencyFilter, search, sortBy, user, toast]);

  const loadStores = useCallback(async () => {
    try {
      const res = await apiFetch<{ stores: CreatorStoreRow[] }>('/api/market/stores', {}, Boolean(user));
      setStores(res.stores ?? []);
    } catch {
      // non-fatal
    }
  }, [user]);

  const loadUserTabs = useCallback(async () => {
    if (!user) return;
    if (tab === 'favorites') {
      const res = await apiFetch<{ favorites: MarketProduct[] }>('/api/market/favorites', {}, true);
      setFavorites(res.favorites ?? []);
    } else if (tab === 'purchases') {
      const res = await apiFetch<{ purchases: PurchaseRow[] }>('/api/market/purchases', {}, true);
      setPurchases(res.purchases ?? []);
    } else if (tab === 'wallet') {
      const res = await apiFetch<WalletOverviewPayload>('/api/wallet/overview', {}, true);
      setWalletData(res);
    } else if (tab === 'seller') {
      const res = await apiFetch<SellerDashboardPayload>('/api/market/seller/dashboard', {}, true);
      setSellerData(res);
      if (res.store) {
        setStoreForm({
          name: res.store.name,
          tagline: res.store.tagline || '',
          description: res.store.description || '',
          bannerGradient: res.store.bannerGradient || GRADIENT_OPTIONS[0],
          accentColor: res.store.accentColor || '#8b5cf6',
        });
      }
      if (!uploadTargetId && res.products.length > 0) {
        setUploadTargetId(res.products[0].id);
      }
    }
  }, [user, tab, uploadTargetId]);

  useEffect(() => {
    void loadCategories();
    void loadStores();
  }, [loadCategories, loadStores]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadUserTabs().catch((err) => {
      toast(err instanceof Error ? err.message : 'Could not refresh marketplace tab.', 'error');
    });
  }, [loadUserTabs, toast]);

  const openProductDetail = async (productId: number) => {
    setDetailLoading(true);
    setReportOpen(false);
    try {
      const res = await apiFetch<ProductDetailPayload>(`/api/market/products/${productId}`, {}, Boolean(user));
      setDetail(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load product details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleCart = (id: number) => {
    setCartIds((prev) => {
      if (prev.includes(id)) {
        toast('Removed from cart.', 'info');
        return prev.filter((x) => x !== id);
      }
      toast('Added to cart.', 'success');
      return [...prev, id];
    });
  };

  const toggleFavorite = async (id: number) => {
    if (!user) {
      toast('Sign in to save favorites.', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ favorited: boolean }>(`/api/market/products/${id}/favorite`, { method: 'POST' }, true);
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, isFavorited: res.favorited } : p)));
      if (detail?.product.id === id) {
        setDetail({ ...detail, favoritedByMe: res.favorited });
      }
      if (!res.favorited) {
        setFavorites((prev) => prev.filter((f) => f.id !== id));
      }
      toast(res.favorited ? 'Added to favorites.' : 'Removed from favorites.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update favorite.', 'error');
    }
  };

  const cartProducts = useMemo(
    () => products.filter((p) => cartIds.includes(p.id)),
    [products, cartIds],
  );

  const cartTotals = useMemo(() => {
    let coins = 0;
    let diamonds = 0;
    for (const p of cartProducts) {
      const unit = p.discountPrice !== null && p.discountPrice < p.price ? p.discountPrice : p.price;
      if (p.currency === 'diamonds') diamonds += unit;
      else coins += unit;
    }
    return { coins, diamonds };
  }, [cartProducts]);

  const validatePromo = async () => {
    if (!user) return handleSignIn();
    if (!promoCode.trim()) return;
    const primaryCurrency = cartTotals.diamonds > 0 && cartTotals.coins === 0 ? 'diamonds' : 'coins';
    const subtotal = primaryCurrency === 'diamonds' ? cartTotals.diamonds : cartTotals.coins;
    try {
      const res = await apiFetch<{ valid: boolean; code: string; discountAmount: number; description: string | null }>(
        '/api/market/discounts/validate',
        {
          method: 'POST',
          body: JSON.stringify({ code: promoCode.trim(), currency: primaryCurrency, subtotal }),
        },
        true,
      );
      setPromoPreview({ code: res.code, discountAmount: res.discountAmount, currency: primaryCurrency, description: res.description });
      toast(`Promo ${res.code} applied (-${res.discountAmount} ${primaryCurrency}).`, 'success');
    } catch (err) {
      setPromoPreview(null);
      toast(err instanceof Error ? err.message : 'Invalid promo code.', 'error');
    }
  };

  const handleCheckout = async (singleIds?: number[]) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const targetIds = singleIds ?? cartIds;
    if (targetIds.length === 0) return;
    setCheckingOut(true);
    try {
      await apiFetch(
        '/api/market/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            productIds: targetIds,
            discountCode: !singleIds && promoPreview ? promoPreview.code : undefined,
          }),
        },
        true,
      );
      toast('Purchase completed! Your receipt and files are in My Purchases.', 'success');
      if (!singleIds) {
        setCartIds([]);
        setPromoCode('');
        setPromoPreview(null);
      }
      await refreshMe();
      await loadProducts();
      if (detail) await openProductDetail(detail.product.id);
      setTab('purchases');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setCheckingOut(false);
    }
  };

  const handleProtectedDownload = async (fileId: number, fileName: string) => {
    try {
      const token = await getIdToken();
      const resp = await fetch(`/api/market/files/${fileId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: 'Download denied.' }));
        throw new Error(err.error || 'Download failed.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`Downloading ${fileName}`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const submitReview = async () => {
    if (!detail || !user) return;
    try {
      await apiFetch(
        `/api/market/products/${detail.product.id}/reviews`,
        {
          method: 'POST',
          body: JSON.stringify({ rating: reviewRating, title: reviewTitle.trim() || undefined, body: reviewBody.trim() }),
        },
        true,
      );
      setReviewTitle('');
      setReviewBody('');
      toast('Verified buyer review posted.', 'success');
      await openProductDetail(detail.product.id);
      await loadProducts();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not post review.', 'error');
    }
  };

  const submitReviewReply = async (reviewId: number) => {
    const response = (replyDrafts[reviewId] || '').trim();
    if (!response || !detail) return;
    try {
      await apiFetch(`/api/market/reviews/${reviewId}/respond`, { method: 'POST', body: JSON.stringify({ response }) }, true);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      toast('Creator reply posted.', 'success');
      await openProductDetail(detail.product.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to post reply.', 'error');
    }
  };

  const submitReport = async () => {
    if (!detail || !user) return;
    try {
      await apiFetch(
        '/api/market/reports',
        {
          method: 'POST',
          body: JSON.stringify({
            targetType: 'product',
            targetId: detail.product.id,
            reason: reportReason,
            details: reportDetails.trim() || undefined,
          }),
        },
        true,
      );
      setReportOpen(false);
      setReportDetails('');
      toast('Report submitted to Marketplace Moderation.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    }
  };

  const claimReward = async (code: string) => {
    try {
      const res = await apiFetch<{ rewardAmount: number; currency: string }>(`/api/wallet/rewards/${code}/claim`, { method: 'POST' }, true);
      toast(`Claimed +${res.rewardAmount} ${res.currency}!`, 'success');
      await refreshMe();
      const updated = await apiFetch<WalletOverviewPayload>('/api/wallet/overview', {}, true);
      setWalletData(updated);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Not eligible for this reward right now.', 'error');
    }
  };

  const followStore = async (storeId: number) => {
    if (!user) return handleSignIn();
    try {
      const res = await apiFetch<{ following: boolean }>(`/api/market/stores/${storeId}/follow`, { method: 'POST' }, true);
      setStores((prev) =>
        prev.map((s) =>
          s.id === storeId
            ? { ...s, isFollowing: res.following, followersCount: Math.max(0, s.followersCount + (res.following ? 1 : -1)) }
            : s,
        ),
      );
      toast(res.following ? 'Following creator store.' : 'Unfollowed store.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update store follow.', 'error');
    }
  };

  const saveStoreProfile = async () => {
    try {
      await apiFetch('/api/market/stores/me', { method: 'POST', body: JSON.stringify(storeForm) }, true);
      toast('Creator storefront saved.', 'success');
      await loadStores();
      await loadUserTabs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save storefront.', 'error');
    }
  };

  const createProduct = async () => {
    try {
      const featuresArr = productForm.features
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<{ product: MarketProduct }>(
        '/api/market/products',
        {
          method: 'POST',
          body: JSON.stringify({
            name: productForm.name.trim(),
            description: productForm.description.trim(),
            categorySlug: productForm.categorySlug,
            section: isDesignMarket ? 'design_market' : 'marketplace',
            currency: productForm.currency,
            price: Number(productForm.price),
            discountPrice: productForm.discountPrice ? Number(productForm.discountPrice) : null,
            fileFormat: productForm.fileFormat.trim(),
            license: productForm.license,
            compatibility: productForm.compatibility.trim(),
            features: featuresArr,
            previewGradient: productForm.previewGradient,
            previewImageUrl: productForm.previewImageUrl.trim() || undefined,
            version: productForm.version.trim() || '1.0.0',
            changelog: productForm.changelog.trim() || 'Initial release.',
          }),
        },
        true,
      );
      toast(`Published "${res.product.name}"!`, 'success');
      setUploadTargetId(res.product.id);
      setProductForm({
        ...productForm,
        name: '',
        description: '',
        features: '',
        discountPrice: '',
        previewImageUrl: '',
      });
      await loadProducts();
      await loadUserTabs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to publish product.', 'error');
    }
  };

  const handleChunkedUpload = async (file: File | null) => {
    if (!file || !uploadTargetId) return;
    const CHUNK_SIZE = 1.5 * 1024 * 1024;
    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
    const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    setUploadProgress(0);
    setUploadStatusText(`Uploading ${file.name} (${totalChunks} chunk${totalChunks > 1 ? 's' : ''})…`);

    const arrayBufToBase64 = (buf: ArrayBuffer) => {
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    };

    try {
      for (let i = 0; i < totalChunks; i += 1) {
        const slice = file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const buf = await slice.arrayBuffer();
        const chunkBase64 = arrayBufToBase64(buf);
        const res = await apiFetch<{ complete: boolean }>(
          `/api/market/products/${uploadTargetId}/upload-chunk`,
          {
            method: 'POST',
            body: JSON.stringify({
              uploadId,
              fileName: file.name,
              chunkIndex: i,
              totalChunks,
              chunkBase64,
              mimeType: file.type || undefined,
            }),
          },
          true,
        );
        const pct = Math.round(((i + 1) / totalChunks) * 100);
        setUploadProgress(pct);
        if (res.complete) {
          setUploadStatusText('Upload verified (SHA-256 recorded · antivirus scanner not configured).');
          toast(`Uploaded ${file.name} successfully.`, 'success');
        }
      }
    } catch (err) {
      setUploadStatusText(err instanceof Error ? err.message : 'Upload failed.');
      toast(err instanceof Error ? err.message : 'File upload failed.', 'error');
    }
  };

  const requestPayout = async () => {
    try {
      await apiFetch('/api/market/seller/payouts', { method: 'POST', body: JSON.stringify(payoutForm) }, true);
      toast('Payout request submitted for admin review.', 'success');
      await loadUserTabs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to request payout.', 'error');
    }
  };

  const submitSellerVerification = async () => {
    try {
      await apiFetch('/api/market/seller/verify-request', { method: 'POST', body: JSON.stringify(verifyForm) }, true);
      toast('Verification request submitted.', 'success');
      setVerifyForm({ portfolioUrl: '', statement: '' });
      await loadUserTabs();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit verification request.', 'error');
    }
  };

  const createPromoCode = async () => {
    try {
      await apiFetch(
        '/api/market/discounts',
        {
          method: 'POST',
          body: JSON.stringify({
            code: discountForm.code.trim().toUpperCase(),
            discountType: discountForm.discountType,
            discountValue: Number(discountForm.discountValue),
            minSubtotal: Number(discountForm.minSubtotal),
            maxUses: Number(discountForm.maxUses),
          }),
        },
        true,
      );
      toast(`Promo code ${discountForm.code.toUpperCase()} created.`, 'success');
      setDiscountForm({ ...discountForm, code: '' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create promo code.', 'error');
    }
  };

  const featuredProducts = useMemo(() => products.filter((p) => p.isFeatured).slice(0, 4), [products]);

  const TABS: Array<{ id: MarketTab; label: string; icon: typeof ShoppingBag; badge?: number }> = [
    { id: 'discover', label: 'Discover', icon: Sparkles },
    { id: 'stores', label: 'Creator Stores', icon: Store },
    { id: 'cart', label: 'Cart', icon: ShoppingCart, badge: cartIds.length || undefined },
    { id: 'purchases', label: 'My Purchases', icon: Package },
    { id: 'favorites', label: 'Favorites', icon: Heart },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
    { id: 'seller', label: 'Seller Dashboard', icon: Upload },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isDesignMarket ? 'AYT DESIGN MARKET' : 'AYT Marketplace'}
        subtitle="30 digital asset categories, verified creator storefronts, atomic dual-currency checkout, and protected file delivery."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-3 px-3.5 py-2 rounded-xl ayt-surface text-xs font-semibold">
              <span className="inline-flex items-center gap-1 text-amber-500 font-mono-tabular">
                <Coins className="w-3.5 h-3.5" />
                {(wallet?.aytCoins ?? 0).toLocaleString()}
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span className="inline-flex items-center gap-1 text-cyan-500 font-mono-tabular">
                <Gem className="w-3.5 h-3.5" />
                {(wallet?.diamonds ?? 0).toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTab('seller')}
              className="ayt-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Sell Asset
            </button>
          </div>
        }
      />

      {/* Primary Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors border ${
                active
                  ? 'bg-violet-600/15 border-violet-500/40 text-violet-700 dark:text-white'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="ms-1 px-1.5 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-mono-tabular">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Honest Payment Notice Banner */}
      <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>
          Virtual currencies (<strong>AYT COINS</strong> &amp; <strong>DIAMOND</strong>) use atomic PostgreSQL ledgers. External real-money card/Stripe/PayPal checkout is not configured yet—no card numbers are ever collected or faked.
        </span>
      </div>

      {/* DISCOVER TAB */}
      {tab === 'discover' && (
        <div className="space-y-6">
          {/* Search + Filters */}
          <div className="rounded-2xl ayt-surface p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search avatars, frames, Minecraft packs, UI kits, logos…"
                className="w-full h-10 ps-9 pe-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-violet-500"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            >
              <option value="all">All 30 Categories</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as 'all' | 'coins' | 'diamonds')}
              className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            >
              <option value="all">All Currencies</option>
              <option value="coins">AYT Coins</option>
              <option value="diamonds">Diamonds</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            >
              <option value="featured">Featured</option>
              <option value="newest">New Arrivals</option>
              <option value="popular">Trending / Popular</option>
              <option value="rating">Top Rated</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>

          {/* Featured Spotlight */}
          {featuredProducts.length > 0 && categoryFilter === 'all' && !search && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-violet-500" /> Featured &amp; Trending Drops
                </h2>
                <span className="text-xs text-slate-500 font-mono-tabular">{categories.length} categories</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {featuredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => openProductDetail(p.id)}
                    className="group rounded-2xl ayt-surface overflow-hidden text-start hover:border-violet-500/40 transition-colors"
                  >
                    <div className={`h-28 bg-gradient-to-br ${p.previewGradient} relative p-3 flex items-end`}>
                      {p.previewImageUrl && (
                        <img src={p.previewImageUrl} alt={p.name} className="absolute inset-0 w-full h-full object-cover" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                      <span className="relative z-10 text-[10px] font-semibold uppercase tracking-wide text-white/95 bg-black/45 px-2 py-0.5 rounded-md">
                        {p.fileFormat || 'Digital Asset'}
                      </span>
                    </div>
                    <div className="p-3.5 space-y-1">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="truncate">{p.storeName || p.sellerDisplayName || 'AYT Creator'}</span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-amber-500 shrink-0">
                          {p.currency === 'diamonds' ? <Gem className="w-3 h-3 text-cyan-500" /> : <Coins className="w-3 h-3" />}
                          {p.discountPrice ?? p.price}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Category Quick Strip */}
          {categories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border ${
                  categoryFilter === 'all'
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                }`}
              >
                All ({products.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setCategoryFilter(cat.slug)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border ${
                    categoryFilter === cat.slug
                      ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {/* Product Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-64 rounded-2xl ayt-surface animate-pulse" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="No matching digital assets"
              description="Try another category filter or publish the first item in this category from Seller Dashboard."
              action={
                <button type="button" onClick={() => setCategoryFilter('all')} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                  Reset Filters
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {products.map((p) => {
                const inCart = cartIds.includes(p.id);
                const finalPrice = p.discountPrice !== null && p.discountPrice < p.price ? p.discountPrice : p.price;
                return (
                  <article key={p.id} className="rounded-2xl ayt-surface overflow-hidden flex flex-col hover:border-violet-500/40 transition-colors">
                    <button
                      type="button"
                      onClick={() => openProductDetail(p.id)}
                      className={`h-36 w-full bg-gradient-to-br ${p.previewGradient} relative p-3 flex items-start justify-between text-start`}
                    >
                      {p.previewImageUrl && (
                        <img src={p.previewImageUrl} alt={p.name} className="absolute inset-0 w-full h-full object-cover" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />
                      <span className="relative z-10 text-[10px] font-semibold bg-black/50 text-white px-2 py-0.5 rounded-md">
                        {p.license}
                      </span>
                      {p.discountPrice !== null && p.discountPrice < p.price && (
                        <span className="relative z-10 text-[10px] font-bold bg-rose-600 text-white px-2 py-0.5 rounded-md">
                          SALE
                        </span>
                      )}
                    </button>

                    <div className="p-4 flex-1 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => openProductDetail(p.id)} className="text-start min-w-0">
                          <h3 className="text-sm font-bold truncate hover:text-violet-500 transition-colors">{p.name}</h3>
                          <p className="text-[11px] text-slate-500 truncate">
                            {p.storeName || p.sellerDisplayName || 'Creator'}
                            {p.storeIsVerified && <ShieldCheck className="w-3 h-3 inline ms-1 text-emerald-500" />}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(p.id)}
                          aria-label="Favorite product"
                          className={`p-1.5 rounded-lg border shrink-0 ${
                            p.isFavorited
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                              : 'border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${p.isFavorited ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono-tabular">
                        <span className="inline-flex items-center gap-1">
                          <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          {(p.ratingAvg / 100).toFixed(1)} ({p.ratingCount})
                        </span>
                        <span>{p.salesCount} sales</span>
                        <span>v{p.currentVersion}</span>
                      </div>

                      <div className="mt-auto pt-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 font-mono-tabular">
                          <span className={`inline-flex items-center gap-1 text-sm font-bold ${p.currency === 'diamonds' ? 'text-cyan-500' : 'text-amber-500'}`}>
                            {p.currency === 'diamonds' ? <Gem className="w-3.5 h-3.5" /> : <Coins className="w-3.5 h-3.5" />}
                            {finalPrice.toLocaleString()}
                          </span>
                          {p.discountPrice !== null && p.discountPrice < p.price && (
                            <span className="text-[11px] text-slate-400 line-through">{p.price}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleCart(p.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                            inCart
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : 'ayt-btn-primary'
                          }`}
                        >
                          {inCart ? 'In Cart' : 'Add'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATOR STORES TAB */}
      {tab === 'stores' && (
        <div className="space-y-4">
          {stores.length === 0 ? (
            <EmptyState
              icon={Store}
              title="No creator storefronts yet"
              description="Open your own customizable creator store from the Seller Dashboard tab."
              action={
                <button type="button" onClick={() => setTab('seller')} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                  Launch My Store
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {stores.map((s) => (
                <div key={s.id} className="rounded-2xl ayt-surface overflow-hidden flex flex-col">
                  <div className={`h-24 bg-gradient-to-r ${s.bannerGradient} p-4 flex items-end justify-between`}>
                    <span className="text-xs font-bold text-white bg-black/40 px-2.5 py-1 rounded-lg">@{s.ownerUsername}</span>
                    {s.isVerified && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-600 text-white px-2 py-0.5 rounded-md">
                        <ShieldCheck className="w-3 h-3" /> Verified
                      </span>
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <h3 className="text-base font-bold">{s.name}</h3>
                    {s.tagline && <p className="text-xs text-violet-500 font-medium">{s.tagline}</p>}
                    <p className="text-xs text-slate-500 line-clamp-2">{s.description || 'Digital creator storefront on AYT Design Market.'}</p>
                    <div className="mt-auto pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-mono-tabular">
                        {s.followersCount} followers · {s.salesCount} sales
                      </span>
                      <button
                        type="button"
                        onClick={() => followStore(s.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap ${
                          s.isFollowing ? 'border border-slate-300 dark:border-slate-700' : 'ayt-btn-primary'
                        }`}
                      >
                        {s.isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CART TAB */}
      {tab === 'cart' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-3">
            {cartProducts.length === 0 ? (
              <EmptyState
                icon={ShoppingCart}
                title="Your cart is empty"
                description="Add digital assets from AYT Design Market to checkout atomically with your AYT Coins or Diamonds."
                action={
                  <button type="button" onClick={() => setTab('discover')} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                    Browse Catalog
                  </button>
                }
              />
            ) : (
              cartProducts.map((p) => {
                const price = p.discountPrice !== null && p.discountPrice < p.price ? p.discountPrice : p.price;
                return (
                  <div key={p.id} className="rounded-2xl ayt-surface p-4 flex items-center gap-4">
                    <div className={`w-16 h-16 rounded-xl bg-gradient-to-br ${p.previewGradient} shrink-0`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.license} License · v{p.currentVersion}</div>
                    </div>
                    <div className="font-mono-tabular font-bold text-sm flex items-center gap-1 shrink-0">
                      {p.currency === 'diamonds' ? <Gem className="w-3.5 h-3.5 text-cyan-500" /> : <Coins className="w-3.5 h-3.5 text-amber-500" />}
                      {price.toLocaleString()}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCart(p.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                      aria-label="Remove from cart"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <aside className="lg:col-span-4 rounded-2xl ayt-surface p-5 space-y-4 h-fit">
            <h2 className="font-display text-base font-bold">Order Summary</h2>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">AYT Coins Subtotal</span>
                <span className="font-mono-tabular font-bold text-amber-500">{cartTotals.coins.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Diamonds Subtotal</span>
                <span className="font-mono-tabular font-bold text-cyan-500">{cartTotals.diamonds.toLocaleString()}</span>
              </div>
              {promoPreview && (
                <div className="flex justify-between text-emerald-500">
                  <span>Promo ({promoPreview.code})</span>
                  <span className="font-mono-tabular">-{promoPreview.discountAmount} {promoPreview.currency}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <input
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                placeholder="Promo code (e.g. WELCOME10)"
                className="flex-1 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 uppercase"
              />
              <button
                type="button"
                onClick={validatePromo}
                className="px-3 h-9 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 whitespace-nowrap"
              >
                Apply
              </button>
            </div>

            <button
              type="button"
              disabled={checkingOut || cartProducts.length === 0}
              onClick={() => handleCheckout()}
              className="w-full h-11 rounded-xl ayt-btn-primary text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {checkingOut ? 'Processing atomic purchase…' : 'Complete Purchase'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Server validates live balance, prevents duplicate ownership, splits creator commission, and writes permanent ledger receipts inside one database transaction.
            </p>
          </aside>
        </div>
      )}

      {/* MY PURCHASES TAB */}
      {tab === 'purchases' && (
        <div className="space-y-4">
          {!user ? (
            <EmptyState
              icon={Package}
              title="Sign in to view purchases"
              description="Access your permanent receipts, license types, and authenticated file downloads."
              action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>}
            />
          ) : purchases.length === 0 ? (
            <EmptyState icon={Package} title="No purchases yet" description="Items you acquire in AYT Design Market appear here with receipt codes and downloads." />
          ) : (
            <div className="space-y-3">
              {purchases.map((ord) => (
                <div key={ord.id} className="rounded-2xl ayt-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${ord.previewGradient} shrink-0`} />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{ord.productName}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          Receipt {ord.receiptCode} · {formatDate(ord.createdAt)} · {ord.licenseType}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-bold font-mono-tabular">
                      {ord.totalPaid.toLocaleString()} {ord.currency}
                    </div>
                  </div>
                  {ord.files.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                      {ord.files.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleProtectedDownload(f.id, f.fileName)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 inline-flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {f.fileName} ({formatBytes(f.fileSizeBytes)})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FAVORITES TAB */}
      {tab === 'favorites' && (
        <div>
          {!user ? (
            <EmptyState icon={Heart} title="Sign in for favorites" description="Bookmark design assets to return to them later." action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>} />
          ) : favorites.length === 0 ? (
            <EmptyState icon={Heart} title="No saved favorites yet" description="Tap the heart icon on any marketplace listing to save it here." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {favorites.map((p) => (
                <div key={p.id} className="rounded-2xl ayt-surface overflow-hidden">
                  <div className={`h-28 bg-gradient-to-br ${p.previewGradient}`} />
                  <div className="p-4 flex items-center justify-between gap-2">
                    <button type="button" onClick={() => openProductDetail(p.id)} className="text-start min-w-0">
                      <div className="text-sm font-bold truncate">{p.name}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">{p.price} {p.currency}</div>
                    </button>
                    <button type="button" onClick={() => toggleFavorite(p.id)} className="p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* WALLET TAB */}
      {tab === 'wallet' && (
        <div className="space-y-6">
          {!user ? (
            <EmptyState icon={Wallet} title="Sign in to view your wallet" description="Track separate AYT Coins & Diamond ledgers and claim legitimate activity rewards." action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>} />
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-2xl ayt-surface p-5 space-y-1">
                  <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-amber-500" /> AYT COINS (Community Currency)
                  </div>
                  <div className="text-3xl font-bold font-mono-tabular text-amber-500">
                    {(walletData?.wallet?.aytCoins ?? wallet?.aytCoins ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl ayt-surface p-5 space-y-1">
                  <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                    <Gem className="w-4 h-4 text-cyan-500" /> DIAMOND (Premium Currency)
                  </div>
                  <div className="text-3xl font-bold font-mono-tabular text-cyan-500">
                    {(walletData?.wallet?.diamonds ?? wallet?.diamonds ?? 0).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-2xl ayt-surface p-5 space-y-1">
                  <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-emerald-500" /> Creator Net Earnings
                  </div>
                  <div className="text-sm font-bold font-mono-tabular pt-1">
                    {(walletData?.earningsTotals.coins ?? 0).toLocaleString()} coins · {(walletData?.earningsTotals.diamonds ?? 0).toLocaleString()} diamonds
                  </div>
                </div>
              </div>

              {/* Legitimate Activity Rewards */}
              <section className="rounded-2xl ayt-surface p-5 space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold">Legitimate Activity Rewards</h2>
                  <p className="text-xs text-slate-500">Earn coins through real platform participation. Server enforces eligibility and daily/weekly caps—no ad-click rewards.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(walletData?.rewardRules ?? []).map((r) => (
                    <div key={r.code} className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold">{r.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{r.description}</div>
                        <div className="text-[11px] text-amber-500 font-mono-tabular mt-1">
                          +{r.amount} {r.currency} · Limit {r.dailyLimit}/day, {r.weeklyLimit}/week
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => claimReward(r.code)}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold ayt-btn-primary whitespace-nowrap shrink-0"
                      >
                        Claim
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Separate Ledgers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="text-sm font-bold text-amber-500">AYT Coins Ledger</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-80 overflow-y-auto">
                    {(walletData?.coinLedger ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">No coin ledger entries yet.</p>
                    ) : (
                      (walletData?.coinLedger ?? []).map((tx) => (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{tx.description}</div>
                            <div className="text-[11px] text-slate-500">{tx.txType} · {formatDate(tx.createdAt)}</div>
                          </div>
                          <div className={`font-mono-tabular font-bold shrink-0 ${tx.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="text-sm font-bold text-cyan-500">Diamond Ledger</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-80 overflow-y-auto">
                    {(walletData?.diamondLedger ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">No diamond ledger entries yet.</p>
                    ) : (
                      (walletData?.diamondLedger ?? []).map((tx) => (
                        <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{tx.description}</div>
                            <div className="text-[11px] text-slate-500">{tx.txType} · {formatDate(tx.createdAt)}</div>
                          </div>
                          <div className={`font-mono-tabular font-bold shrink-0 ${tx.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                            {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* SELLER DASHBOARD TAB */}
      {tab === 'seller' && (
        <div className="space-y-6">
          {!user ? (
            <EmptyState icon={Store} title="Sign in to open Seller Dashboard" description="Create your storefront, publish digital assets, upload files safely, and track commissions." action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>} />
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Listings</div>
                  <div className="text-2xl font-bold font-mono-tabular">{sellerData?.summary.totalProducts ?? 0}</div>
                </div>
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Total Sales</div>
                  <div className="text-2xl font-bold font-mono-tabular">{sellerData?.summary.totalSales ?? 0}</div>
                </div>
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Net Coins</div>
                  <div className="text-2xl font-bold font-mono-tabular text-amber-500">{(sellerData?.summary.netCoins ?? 0).toLocaleString()}</div>
                </div>
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Platform Fee</div>
                  <div className="text-2xl font-bold font-mono-tabular">{sellerData?.summary.commissionPct ?? 10}%</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Create New Product */}
                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h2 className="font-display text-base font-bold">Publish New Digital Product</h2>
                  <input
                    type="text"
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    placeholder="Product title (e.g. Neon Prism Avatar Frame)"
                    className="w-full h-10 px-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                  />
                  <textarea
                    rows={3}
                    value={productForm.description}
                    onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                    placeholder="Describe features, licensing, and usage…"
                    className="w-full p-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={productForm.categorySlug}
                      onChange={(e) => setProductForm({ ...productForm, categorySlug: e.target.value })}
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>{c.name}</option>
                      ))}
                    </select>
                    <select
                      value={productForm.currency}
                      onChange={(e) => setProductForm({ ...productForm, currency: e.target.value as 'coins' | 'diamonds' })}
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      <option value="coins">AYT Coins</option>
                      <option value="diamonds">Diamonds</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={productForm.price}
                      onChange={(e) => setProductForm({ ...productForm, price: Number(e.target.value) })}
                      placeholder="Price"
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                    <input
                      type="number"
                      min={0}
                      value={productForm.discountPrice}
                      onChange={(e) => setProductForm({ ...productForm, discountPrice: e.target.value })}
                      placeholder="Optional sale price"
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={productForm.fileFormat}
                      onChange={(e) => setProductForm({ ...productForm, fileFormat: e.target.value })}
                      placeholder="Format (PNG, ZIP, PSD)"
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                    <input
                      type="text"
                      value={productForm.version}
                      onChange={(e) => setProductForm({ ...productForm, version: e.target.value })}
                      placeholder="Version (1.0.0)"
                      className="h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                  <input
                    type="url"
                    value={productForm.previewImageUrl}
                    onChange={(e) => setProductForm({ ...productForm, previewImageUrl: e.target.value })}
                    placeholder="Optional https:// preview image URL"
                    className="w-full h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                  />
                  <div className="flex flex-wrap gap-2">
                    {GRADIENT_OPTIONS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setProductForm({ ...productForm, previewGradient: g })}
                        className={`w-8 h-8 rounded-lg bg-gradient-to-br ${g} border-2 ${
                          productForm.previewGradient === g ? 'border-white ring-2 ring-violet-500' : 'border-transparent'
                        }`}
                        aria-label="Choose card gradient"
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!productForm.name.trim()}
                    onClick={createProduct}
                    className="w-full h-10 rounded-xl ayt-btn-primary text-xs font-semibold disabled:opacity-50"
                  >
                    Publish Product
                  </button>
                </section>

                {/* Storefront Setup & Chunked File Upload */}
                <div className="space-y-6">
                  <section className="rounded-2xl ayt-surface p-5 space-y-3">
                    <h2 className="font-display text-base font-bold">Creator Storefront</h2>
                    <input
                      type="text"
                      value={storeForm.name}
                      onChange={(e) => setStoreForm({ ...storeForm, name: e.target.value })}
                      placeholder="Store name"
                      className="w-full h-10 px-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                    <input
                      type="text"
                      value={storeForm.tagline}
                      onChange={(e) => setStoreForm({ ...storeForm, tagline: e.target.value })}
                      placeholder="Short tagline"
                      className="w-full h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                    <textarea
                      rows={2}
                      value={storeForm.description}
                      onChange={(e) => setStoreForm({ ...storeForm, description: e.target.value })}
                      placeholder="About your studio and design style…"
                      className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    />
                    <button type="button" onClick={saveStoreProfile} className="px-4 py-2 rounded-xl ayt-btn-primary text-xs font-semibold">
                      Save Storefront
                    </button>
                  </section>

                  <section className="rounded-2xl ayt-surface p-5 space-y-3">
                    <h2 className="font-display text-base font-bold flex items-center gap-2">
                      <Upload className="w-4 h-4 text-violet-500" /> Chunked Digital File Upload
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Allowed: PNG, JPG, WEBP, GIF, MP4, PDF, ZIP, SVG, PSD (max 50 MB). Uploaded files store SHA-256 checksums. Antivirus scanning is honestly marked as unconfigured.
                    </p>
                    <select
                      value={uploadTargetId ?? ''}
                      onChange={(e) => setUploadTargetId(Number(e.target.value) || null)}
                      className="w-full h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      <option value="">Select one of your products…</option>
                      {(sellerData?.products ?? []).map((p) => (
                        <option key={p.id} value={p.id}>{p.name} (v{p.currentVersion})</option>
                      ))}
                    </select>
                    <input
                      type="file"
                      disabled={!uploadTargetId}
                      onChange={(e) => void handleChunkedUpload(e.target.files?.[0] ?? null)}
                      className="block w-full text-xs text-slate-500 file:me-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-violet-600/15 file:text-violet-600 dark:file:text-violet-300 file:font-semibold"
                    />
                    {uploadProgress !== null && (
                      <div className="space-y-1">
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full bg-violet-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-500">{uploadStatusText}</p>
                      </div>
                    )}
                  </section>
                </div>
              </div>

              {/* Promo Codes, Payouts & Seller Verification */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Tag className="w-4 h-4 text-violet-500" /> Create Promo Code</h3>
                  <input type="text" value={discountForm.code} onChange={(e) => setDiscountForm({ ...discountForm, code: e.target.value.toUpperCase() })} placeholder="CODE (e.g. SPRING20)" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 uppercase" />
                  <div className="grid grid-cols-2 gap-2">
                    <select value={discountForm.discountType} onChange={(e) => setDiscountForm({ ...discountForm, discountType: e.target.value as 'percent' | 'fixed' })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                      <option value="percent">% Percent</option>
                      <option value="fixed">Fixed</option>
                    </select>
                    <input type="number" min={1} value={discountForm.discountValue} onChange={(e) => setDiscountForm({ ...discountForm, discountValue: Number(e.target.value) })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  </div>
                  <button type="button" onClick={createPromoCode} className="w-full h-9 rounded-lg ayt-btn-primary text-xs font-semibold">Create Discount</button>
                </section>

                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><Wallet className="w-4 h-4 text-emerald-500" /> Request Payout</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={payoutForm.currency} onChange={(e) => setPayoutForm({ ...payoutForm, currency: e.target.value as 'coins' | 'diamonds' })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                      <option value="coins">Coins</option>
                      <option value="diamonds">Diamonds</option>
                    </select>
                    <input type="number" min={10} value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: Number(e.target.value) })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  </div>
                  <input type="text" value={payoutForm.note} onChange={(e) => setPayoutForm({ ...payoutForm, note: e.target.value })} placeholder="Optional payout note" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <button type="button" onClick={requestPayout} className="w-full h-9 rounded-lg border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-500/10">Submit Payout Request</button>
                </section>

                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="text-sm font-bold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-cyan-500" /> Seller Verification</h3>
                  <input type="url" value={verifyForm.portfolioUrl} onChange={(e) => setVerifyForm({ ...verifyForm, portfolioUrl: e.target.value })} placeholder="https:// portfolio URL" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <input type="text" value={verifyForm.statement} onChange={(e) => setVerifyForm({ ...verifyForm, statement: e.target.value })} placeholder="Brief creator statement" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <button type="button" onClick={submitSellerVerification} className="w-full h-9 rounded-lg border border-cyan-500/40 text-cyan-600 dark:text-cyan-400 text-xs font-semibold hover:bg-cyan-500/10">Request Verified Badge</button>
                </section>
              </div>
            </>
          )}
        </div>
      )}

      {/* PRODUCT DETAIL MODAL */}
      {(detail || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl ayt-surface p-6 space-y-6 relative">
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="absolute top-4 end-4 p-2 rounded-lg text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
              aria-label="Close product details"
            >
              <X className="w-5 h-5" />
            </button>

            {detailLoading || !detail ? (
              <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-500">
                <RefreshCw className="w-4 h-4 animate-spin" /> Loading product…
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                  <div className={`md:col-span-5 h-56 rounded-2xl bg-gradient-to-br ${detail.product.previewGradient} relative overflow-hidden`}>
                    {detail.product.previewImageUrl && (
                      <img src={detail.product.previewImageUrl} alt={detail.product.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="md:col-span-7 space-y-3 pe-6">
                    <div className="text-xs font-semibold uppercase text-violet-500">{detail.product.categorySlug.replace(/-/g, ' ')}</div>
                    <h2 className="font-display text-2xl font-bold">{detail.product.name}</h2>
                    <p className="text-xs text-slate-500">
                      by <span className="font-semibold text-slate-700 dark:text-slate-200">{detail.product.storeName || detail.product.sellerDisplayName}</span>
                      {' · '}v{detail.product.currentVersion} · {detail.product.license} License
                    </p>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{detail.product.description}</p>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <span className={`inline-flex items-center gap-1.5 text-xl font-bold font-mono-tabular ${detail.product.currency === 'diamonds' ? 'text-cyan-500' : 'text-amber-500'}`}>
                        {detail.product.currency === 'diamonds' ? <Gem className="w-5 h-5" /> : <Coins className="w-5 h-5" />}
                        {(detail.product.discountPrice ?? detail.product.price).toLocaleString()}
                      </span>
                      {detail.ownedByMe ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                          <CheckCircle2 className="w-4 h-4" /> Owned
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={checkingOut}
                            onClick={() => handleCheckout([detail.product.id])}
                            className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold"
                          >
                            Buy Now
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleCart(detail.product.id)}
                            className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700"
                          >
                            {cartIds.includes(detail.product.id) ? 'In Cart' : 'Add to Cart'}
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setReportOpen(!reportOpen)}
                        className="ms-auto p-2 rounded-lg text-slate-400 hover:text-amber-500"
                        title="Report listing"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {reportOpen && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                    <div className="text-xs font-bold">Report this listing</div>
                    <div className="flex flex-wrap gap-2">
                      <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#080d1a] border border-slate-300 dark:border-slate-700">
                        <option value="copyright">Copyright / Stolen Work</option>
                        <option value="fraud">Scam / Misleading</option>
                        <option value="malware">Suspicious File</option>
                        <option value="inappropriate">Inappropriate Content</option>
                      </select>
                      <input type="text" value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="Details for moderators…" className="flex-1 min-w-[180px] h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#080d1a] border border-slate-300 dark:border-slate-700" />
                      <button type="button" onClick={submitReport} className="px-3.5 h-9 rounded-lg bg-amber-600 text-white text-xs font-semibold">Submit Report</button>
                    </div>
                  </div>
                )}

                {/* Files & Versions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Downloadable Files</h3>
                    {detail.files.length === 0 ? (
                      <p className="text-xs text-slate-500">No files attached yet.</p>
                    ) : (
                      detail.files.map((f) => (
                        <div key={f.id} className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{f.fileName}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatBytes(f.fileSizeBytes)} · v{f.version} · {f.scanStatus}
                            </div>
                          </div>
                          {detail.ownedByMe || detail.product.sellerId === user?.id ? (
                            <button type="button" onClick={() => handleProtectedDownload(f.id, f.fileName)} className="text-violet-500 hover:underline inline-flex items-center gap-1 shrink-0">
                              <Download className="w-3.5 h-3.5" /> Get
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Purchase required</span>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-4 space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Version History</h3>
                    {detail.versions.length === 0 ? (
                      <p className="text-xs text-slate-500">v{detail.product.currentVersion} · Initial release.</p>
                    ) : (
                      detail.versions.map((v) => (
                        <div key={v.id} className="text-xs">
                          <span className="font-mono-tabular font-bold">v{v.version}</span>
                          <span className="text-slate-500"> · {v.changelog || 'Release update.'}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Verified Buyer Reviews */}
                <section className="space-y-3">
                  <h3 className="font-display text-sm font-bold">Verified Buyer Reviews ({detail.reviews.length})</h3>
                  {detail.ownedByMe && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">Your Rating:</span>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" onClick={() => setReviewRating(n)}>
                            <Star className={`w-4 h-4 ${n <= reviewRating ? 'text-amber-400 fill-amber-400' : 'text-slate-400'}`} />
                          </button>
                        ))}
                      </div>
                      <input type="text" value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} placeholder="Review title (optional)" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                      <textarea rows={2} value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} placeholder="Share honest feedback about this digital product…" className="w-full p-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                      <button type="button" onClick={submitReview} className="px-4 py-1.5 rounded-lg ayt-btn-primary text-xs font-semibold">Post Review</button>
                    </div>
                  )}
                  <div className="space-y-2">
                    {detail.reviews.map((rev) => (
                      <div key={rev.id} className="rounded-xl bg-slate-100/60 dark:bg-[#080d1a] p-4 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span>{rev.authorDisplayName}</span>
                            {rev.isVerifiedBuyer && <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-500"><Check className="w-3 h-3" /> Verified Buyer</span>}
                          </div>
                          <span className="text-amber-400 font-mono-tabular">{'★'.repeat(rev.rating)}</span>
                        </div>
                        {rev.title && <div className="text-xs font-bold">{rev.title}</div>}
                        <p className="text-xs text-slate-600 dark:text-slate-300">{rev.body}</p>
                        {rev.creatorResponse && (
                          <div className="ms-4 ps-3 border-s-2 border-violet-500 text-xs text-slate-500">
                            <strong className="text-violet-500">Creator reply:</strong> {rev.creatorResponse}
                          </div>
                        )}
                        {!rev.creatorResponse && detail.product.sellerId === user?.id && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[rev.id] ?? ''}
                              onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                              placeholder="Write creator reply…"
                              className="flex-1 h-8 px-2.5 rounded-lg text-xs bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800"
                            />
                            <button type="button" onClick={() => submitReviewReply(rev.id)} className="px-3 h-8 rounded-lg ayt-btn-primary text-xs font-semibold">Reply</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>

                {/* Related Products */}
                {detail.related.length > 0 && (
                  <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Related Assets</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {detail.related.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => openProductDetail(r.id)}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 text-start hover:border-violet-500/40"
                        >
                          <div className={`h-14 rounded-lg bg-gradient-to-br ${r.previewGradient} mb-1.5`} />
                          <div className="text-xs font-semibold truncate">{r.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular inline-flex items-center gap-1">
                            {r.price} {r.currency} <ExternalLink className="w-2.5 h-2.5" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
