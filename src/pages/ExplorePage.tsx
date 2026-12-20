import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Users } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { CommunityItem, MarketplaceItem, PostItem, UserProfile } from '../types.ts';
import { Avatar, EmptyState, ErrorState, LoadingState, PageHeader, VerifiedIcon, formatRelativeTime } from '../components/ui/Primitives.tsx';

interface ExplorePayload {
  posts: PostItem[];
  creators: UserProfile[];
  communities: CommunityItem[];
  gamingServers: CommunityItem[];
  designs: MarketplaceItem[];
  products: MarketplaceItem[];
  trendingHashtags: Array<{ tag: string; count: number }>;
}

export function ExplorePage() {
  const { navigate, setGlobalSearchQuery, t } = useApp();
  const [sort, setSort] = useState<'popular' | 'newest'>('popular');
  const [sectionFilter, setSectionFilter] = useState<'all' | 'posts' | 'communities' | 'servers' | 'creators' | 'designs' | 'products'>('all');
  const [data, setData] = useState<ExplorePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ExplorePayload>(`/api/explore?sort=${sort}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery feed.');
    } finally {
      setLoading(false);
    }
  }, [sort]);

  useEffect(() => {
    load();
  }, [load]);

  const show = (k: typeof sectionFilter) => sectionFilter === 'all' || sectionFilter === k;

  return (
    <div className="space-y-8">
      <PageHeader
        title={t.nav.explore}
        subtitle="Discover trending posts, creators, communities, gaming servers, digital designs, and hashtags."
        action={
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
            {(['popular', 'newest'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSort(s)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors ${
                  sort === s ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        }
      />

      {/* Section Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(['all', 'posts', 'communities', 'servers', 'creators', 'designs', 'products'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSectionFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 transition-colors ${
              sectionFilter === tab
                ? 'bg-violet-600 text-white'
                : 'ayt-surface text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={load} />}

      {!loading && !error && data && (
        <>
          {/* Trending Hashtags */}
          {data.trendingHashtags.length > 0 && sectionFilter === 'all' && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-bold">Trending Hashtags</h2>
              <div className="flex flex-wrap gap-2">
                {data.trendingHashtags.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => {
                      setGlobalSearchQuery(h.tag);
                      navigate('/search');
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium ayt-surface hover:border-violet-500/40"
                  >
                    #{h.tag} <span className="text-slate-400 font-mono-tabular ms-1">{h.count}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Gaming Servers */}
          {show('servers') && data.gamingServers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Gaming & Community Servers</h2>
                <button type="button" onClick={() => navigate('/servers')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline inline-flex items-center gap-1">
                  <span>Open Servers</span><ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.gamingServers.map((srv) => (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => navigate(`/servers/${srv.slug}`)}
                    className="rounded-xl ayt-surface p-5 text-start hover:border-violet-500/40 flex gap-4"
                  >
                    <div className="w-12 h-12 rounded-xl shrink-0 flex items-center justify-center font-display font-bold text-white" style={{ backgroundColor: srv.accentColor }}>
                      {srv.iconLabel}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-slate-500 capitalize">{srv.category} · Server</div>
                      <div className="font-display text-base font-semibold truncate">{srv.name}</div>
                      <p className="text-xs text-slate-500 line-clamp-2 mt-1">{srv.description}</p>
                      <div className="mt-2 flex items-center gap-1 text-xs font-mono-tabular text-slate-400">
                        <Users className="w-3.5 h-3.5" /><span>{srv.memberCount} members</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Communities */}
          {show('communities') && data.communities.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Featured Communities & Groups</h2>
                <button type="button" onClick={() => navigate('/communities')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline">
                  View all
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.communities.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/servers/${c.slug}`)}
                    className="rounded-xl ayt-surface p-5 text-start hover:border-violet-500/40 flex gap-4"
                  >
                    <div className="w-11 h-11 rounded-xl shrink-0 flex items-center justify-center font-display font-bold text-white text-sm" style={{ backgroundColor: c.accentColor }}>
                      {c.iconLabel}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold truncate">{c.name}</div>
                      <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{c.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Popular Creators */}
          {show('creators') && data.creators.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-bold">Members & Creators</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {data.creators.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/profile/${c.username}`)}
                    className="rounded-xl ayt-surface p-4 flex flex-col items-center text-center gap-2 hover:border-violet-500/40"
                  >
                    <Avatar src={c.avatarUrl} name={c.displayName} size="lg" frame={c.profileFrame} />
                    <div className="flex items-center gap-1 text-sm font-semibold">
                      <span className="truncate">{c.displayName}</span>
                      <VerifiedIcon show={c.isVerified} />
                    </div>
                    <div className="text-xs text-slate-500">@{c.username}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Trending Posts */}
          {show('posts') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">{sort === 'popular' ? 'Popular Posts' : 'Newest Posts'}</h2>
                <button type="button" onClick={() => navigate('/feed')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline">
                  Open Feed
                </button>
              </div>
              {data.posts.length === 0 ? (
                <EmptyState title="No posts yet" description="Publish the first post to populate the Explore feed." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.posts.slice(0, 6).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => navigate('/feed')}
                      className="rounded-xl ayt-surface p-5 text-start space-y-1.5 hover:border-violet-500/40"
                    >
                      <div className="text-xs text-slate-500">
                        {p.authorDisplayName} · {p.category} · {formatRelativeTime(p.createdAt)}
                      </div>
                      {p.title && <div className="font-display text-sm font-bold">{p.title}</div>}
                      <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-3">{p.content}</p>
                      <div className="text-xs font-mono-tabular text-slate-400 pt-1">
                        {p.likesCount} likes · {p.commentsCount} comments
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Digital Designs */}
          {show('designs') && data.designs.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Digital Designs</h2>
                <button type="button" onClick={() => navigate('/design-market')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline">
                  Open Design Market
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.designs.slice(0, 4).map((item) => (
                  <button key={item.id} type="button" onClick={() => navigate('/design-market')} className="rounded-xl ayt-surface overflow-hidden text-start hover:border-violet-500/40">
                    <div className={`h-24 bg-gradient-to-br ${item.previewGradient}`} />
                    <div className="p-3.5">
                      <div className="font-display text-sm font-semibold truncate">{item.title}</div>
                      <div className="font-mono-tabular text-xs text-violet-600 dark:text-sky-300 mt-1">
                        {item.price === 0 ? 'Free' : `${item.price} ${item.currency === 'diamonds' ? 'Diamonds' : 'Coins'}`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Marketplace Products */}
          {show('products') && data.products.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Marketplace Products</h2>
                <button type="button" onClick={() => navigate('/marketplace')} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline">
                  Open Marketplace
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {data.products.slice(0, 4).map((item) => (
                  <button key={item.id} type="button" onClick={() => navigate('/marketplace')} className="rounded-xl ayt-surface overflow-hidden text-start hover:border-violet-500/40">
                    <div className={`h-24 bg-gradient-to-br ${item.previewGradient}`} />
                    <div className="p-3.5">
                      <div className="font-display text-sm font-semibold truncate">{item.title}</div>
                      <div className="font-mono-tabular text-xs text-violet-600 dark:text-sky-300 mt-1">
                        {item.price === 0 ? 'Free' : `${item.price} ${item.currency === 'diamonds' ? 'Diamonds' : 'Coins'}`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
