import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { CommunityItem, MarketplaceItem, PostItem, UserProfile } from '../types.ts';
import { Avatar, EmptyState, LoadingState, PageHeader, VerifiedIcon } from '../components/ui/Primitives.tsx';

interface SearchResults {
  users: UserProfile[];
  posts: Array<Pick<PostItem, 'id' | 'title' | 'content' | 'category' | 'createdAt' | 'authorDisplayName' | 'authorUsername'>>;
  communities: CommunityItem[];
  catalog: MarketplaceItem[];
}

export function SearchPage() {
  const { user, globalSearchQuery, setGlobalSearchQuery, navigate, t } = useApp();
  const [filter, setFilter] = useState<'all' | 'users' | 'posts' | 'communities' | 'servers' | 'marketplace'>('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'newest'>('relevance');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<Array<{ id: number; query: string }>>([]);

  useEffect(() => {
    if (!user) {
      setRecentSearches([]);
      return;
    }
    apiFetch<{ searches: Array<{ id: number; query: string }> }>('/api/search/recent', {}, true)
      .then((res) => setRecentSearches(res.searches))
      .catch(() => {});
  }, [user]);

  const runSearch = useCallback(async (q: string, type: string) => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    setLoading(true);
    try {
      const apiType = type === 'servers' ? 'communities' : type;
      const qs = new URLSearchParams({ q: q.trim(), type: apiType });
      const res = await apiFetch<SearchResults>(`/api/search?${qs.toString()}`);
      setResults({
        ...res,
        communities:
          type === 'servers' ? res.communities.filter((c) => c.communityType === 'server') : res.communities,
      });
    } catch {
      setResults({ users: [], posts: [], communities: [], catalog: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (globalSearchQuery.trim()) {
      const timer = window.setTimeout(() => runSearch(globalSearchQuery, filter), 220);
      return () => window.clearTimeout(timer);
    }
    setResults(null);
    return undefined;
  }, [globalSearchQuery, filter, runSearch]);

  const saveRecent = async (q: string) => {
    const clean = q.trim();
    if (!user || clean.length < 2) return;
    try {
      const res = await apiFetch<{ search: { id: number; query: string } }>(
        '/api/search/recent',
        { method: 'POST', body: JSON.stringify({ query: clean }) },
        true,
      );
      setRecentSearches((prev) => [res.search, ...prev.filter((s) => s.query !== clean)].slice(0, 8));
    } catch {
      // Ignore
    }
  };

  const clearRecent = async () => {
    if (!user) return;
    try {
      await apiFetch('/api/search/recent', { method: 'DELETE' }, true);
      setRecentSearches([]);
    } catch {
      // Ignore
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveRecent(globalSearchQuery);
    runSearch(globalSearchQuery, filter);
  };

  const sortedPosts = results
    ? [...results.posts].sort((a, b) =>
        sortBy === 'newest' ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() : 0,
      )
    : [];

  const totalCount = results
    ? results.users.length + sortedPosts.length + results.communities.length + results.catalog.length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.search}
        subtitle="Parameterized cross-entity search with recent history, category filters, and sorting."
      />

      <form onSubmit={handleSubmit} className="relative">
        <Search className="w-5 h-5 text-slate-400 absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={globalSearchQuery}
          onChange={(e) => setGlobalSearchQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
          className="w-full h-12 ps-12 pe-4 rounded-xl text-sm ayt-surface focus:outline-none focus:border-violet-500"
        />
      </form>

      {/* Recent Searches */}
      {user && recentSearches.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
            <Clock className="w-3.5 h-3.5" />
            <span>Recent:</span>
          </span>
          {recentSearches.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setGlobalSearchQuery(s.query)}
              className="px-2.5 py-1 rounded-lg ayt-surface hover:border-violet-500/40 text-slate-700 dark:text-slate-300"
            >
              {s.query}
            </button>
          ))}
          <button
            type="button"
            onClick={clearRecent}
            className="ms-auto inline-flex items-center gap-1 text-slate-400 hover:text-red-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['all', 'users', 'posts', 'communities', 'servers', 'marketplace'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 ${
                filter === tab
                  ? 'bg-violet-600 text-white'
                  : 'ayt-surface text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-slate-500">Sort:</span>
          {(['relevance', 'newest'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSortBy(s)}
              className={`px-2.5 py-1 rounded-lg font-medium capitalize ${
                sortBy === s
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading && <LoadingState />}

      {!loading && !globalSearchQuery.trim() && (
        <EmptyState
          title="Type to search AYT MNICH COMMUNITY"
          description="Try searching for 'AYT', 'Gaming', 'Morocco', or a member username."
        />
      )}

      {!loading && results && totalCount === 0 && (
        <EmptyState
          title="No matches found"
          description={`No records matched "${globalSearchQuery}". Try another keyword or switch category filters.`}
        />
      )}

      {!loading && results && totalCount > 0 && (
        <div className="space-y-6">
          {results.communities.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-500 dark:text-slate-400">
                Communities & Servers ({results.communities.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.communities.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => navigate(`/servers/${c.slug}`)}
                    className="rounded-xl ayt-surface p-4 text-start hover:border-violet-500/40"
                  >
                    <div className="font-display text-sm font-semibold">{c.name}</div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{c.description}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.users.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-500 dark:text-slate-400">
                Members ({results.users.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.users.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => navigate(`/profile/${u.username}`)}
                    className="rounded-xl ayt-surface p-3.5 flex items-center gap-3 text-start hover:border-violet-500/40"
                  >
                    <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm font-semibold truncate">
                        <span>{u.displayName}</span>
                        <VerifiedIcon show={u.isVerified} />
                      </div>
                      <div className="text-xs text-slate-500">@{u.username}</div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {sortedPosts.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-500 dark:text-slate-400">
                Posts ({sortedPosts.length})
              </h2>
              <div className="space-y-2.5">
                {sortedPosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate('/feed')}
                    className="w-full rounded-xl ayt-surface p-4 text-start hover:border-violet-500/40"
                  >
                    <div className="text-xs text-slate-500">
                      {p.authorDisplayName} · {p.category}
                    </div>
                    {p.title && <div className="font-display text-sm font-semibold mt-1">{p.title}</div>}
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{p.content}</p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.catalog.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-sm font-bold text-slate-500 dark:text-slate-400">
                Catalog & Design Market ({results.catalog.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {results.catalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.section === 'design_market' ? '/design-market' : '/marketplace')}
                    className="rounded-xl ayt-surface p-4 text-start hover:border-violet-500/40"
                  >
                    <div className="font-display text-sm font-semibold">{item.title}</div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{item.description}</p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
