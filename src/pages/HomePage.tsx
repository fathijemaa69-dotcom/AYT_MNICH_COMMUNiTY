import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Clock,
  Gamepad2,
  Hash,
  Megaphone,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import { NAV_ITEMS, OFFICIAL_LOGO_URL } from '../lib/navigation.ts';
import type {
  BookmarkItem,
  CommunityItem,
  MarketplaceItem,
  NotificationItem,
  PinnedItem,
  PostItem,
  RecentVisit,
  UserProfile,
} from '../types.ts';
import {
  Avatar,
  ErrorState,
  LoadingState,
  ModuleStatusLabel,
  VerifiedIcon,
  formatRelativeTime,
} from '../components/ui/Primitives.tsx';

interface DashboardData {
  recentPosts: PostItem[];
  recommendedCommunities: CommunityItem[];
  recentMembers: UserProfile[];
  gamingMembers: UserProfile[];
  catalogRecs: MarketplaceItem[];
  trendingTags: Array<{ tag: string; count: number }>;
  pinned: PinnedItem[];
  visits: RecentVisit[];
  recentNotifications: NotificationItem[];
  savedShortcuts: BookmarkItem[];
  friendsCount: number;
}

const DEFAULT_SECTIONS: Record<string, { label: string; enabled: boolean }> = {
  recentPosts: { label: 'Recent Posts', enabled: true },
  communities: { label: 'Recommended Communities', enabled: true },
  trending: { label: 'Trending Topics', enabled: true },
  gaming: { label: 'Gaming Activity', enabled: true },
  marketplace: { label: 'Marketplace Picks', enabled: true },
  notifications: { label: 'Recent Notifications', enabled: true },
  pinnedAndVisits: { label: 'Pinned & Recently Visited', enabled: true },
  saved: { label: 'Saved Shortcuts', enabled: true },
  announcements: { label: 'Platform Announcements', enabled: true },
  modules: { label: '20-Section Directory', enabled: true },
};

export function HomePage() {
  const {
    bootstrap,
    bootstrapError,
    refreshBootstrap,
    navigate,
    t,
    user,
    wallet,
    handleSignIn,
    savePreferences,
    setShowOnboarding,
    setGlobalSearchQuery,
  } = useApp();

  const [dash, setDash] = useState<DashboardData | null>(null);
  const [customizing, setCustomizing] = useState(false);

  const prefs = user?.dashboardPrefs ?? {};
  const isVisible = (key: string) => (prefs[key] !== undefined ? Boolean(prefs[key]) : DEFAULT_SECTIONS[key]?.enabled ?? true);

  useEffect(() => {
    apiFetch<DashboardData>('/api/dashboard')
      .then(setDash)
      .catch(() => {});
  }, [user?.id]);

  const toggleSection = async (key: string) => {
    const next = { ...prefs, [key]: !isVisible(key) };
    await savePreferences({ dashboardPrefs: next });
  };

  if (bootstrapError) {
    return <ErrorState message={bootstrapError} onRetry={refreshBootstrap} />;
  }

  return (
    <div className="space-y-8">
      {/* Personalized Welcome Banner */}
      <section className="rounded-2xl ayt-surface overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-center gap-4">
            {user ? (
              <div className="flex items-center gap-3">
                <Avatar src={user.avatarUrl} name={user.displayName} size="md" frame={user.profileFrame} />
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                    <span>Welcome back, {user.displayName}</span>
                    <VerifiedIcon show={user.isVerified} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    @{user.username}
                    {wallet && (
                      <>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{wallet.aytCoins.toLocaleString()} Coins</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{wallet.diamonds.toLocaleString()} Diamonds</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs font-semibold tracking-wider text-violet-600 dark:text-violet-400">
                {t.tagline}
              </div>
            )}

            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
              {t.home.heroTitle}
            </h1>
            <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {t.home.heroSubtitle}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigate('/feed?compose=1')}
                className="ayt-btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap ayt-focus"
              >
                <Plus className="w-4 h-4" />
                <span>Create Post</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/explore')}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70 inline-flex items-center gap-2 whitespace-nowrap"
              >
                <span>{t.nav.explore}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => setCustomizing((v) => !v)}
                  className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{customizing ? 'Done' : 'Customize Dashboard'}</span>
                </button>
              )}
              {!user && (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-3 py-2 text-sm font-medium text-violet-700 dark:text-sky-300 hover:underline whitespace-nowrap"
                >
                  {t.signIn}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowOnboarding(true)}
                className="px-2.5 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
              >
                Quick guide
              </button>
            </div>
          </div>
          <div className="md:col-span-4 bg-black flex items-center justify-center p-6 border-t md:border-t-0 md:border-s border-slate-200 dark:border-slate-800/80">
            <img
              src={OFFICIAL_LOGO_URL}
              alt="AYT MNICH COMMUNITY Official Emblem"
              className="w-full max-w-[230px] h-auto object-contain rounded-xl"
            />
          </div>
        </div>
      </section>

      {/* Dashboard Section Customizer */}
      {customizing && user && (
        <section className="rounded-2xl ayt-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Customize Home Dashboard Sections</h2>
            <span className="text-xs text-slate-500">Saved automatically to your account</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Object.entries(DEFAULT_SECTIONS).map(([key, meta]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 cursor-pointer text-xs font-medium"
              >
                <span>{meta.label}</span>
                <input
                  type="checkbox"
                  checked={isVisible(key)}
                  onChange={() => toggleSection(key)}
                  className="accent-violet-600 w-4 h-4"
                />
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Live Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: t.home.membersCount, value: bootstrap?.counts.members ?? 0, path: '/friends' },
          { label: t.home.postsCount, value: bootstrap?.counts.posts ?? 0, path: '/feed' },
          { label: t.home.communitiesCount, value: bootstrap?.counts.communities ?? 0, path: '/communities' },
          { label: t.home.catalogCount, value: bootstrap?.counts.catalogItems ?? 0, path: '/marketplace' },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={() => navigate(stat.path)}
            className="rounded-xl ayt-surface p-4 text-start hover:border-violet-500/40 transition-colors ayt-focus"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</div>
            <div className="mt-1.5 font-display font-mono-tabular text-2xl font-bold text-slate-900 dark:text-white">
              {bootstrap ? stat.value.toLocaleString() : '—'}
            </div>
          </button>
        ))}
      </section>

      {/* Pinned Servers & Recently Visited */}
      {isVisible('pinnedAndVisits') && user && dash && (dash.pinned.length > 0 || dash.visits.length > 0) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl ayt-surface p-5 space-y-3">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Hash className="w-4 h-4 text-violet-500" />
              <span>Favorite Servers & Pins</span>
            </h2>
            {dash.pinned.length === 0 ? (
              <p className="text-xs text-slate-500">Pin communities or servers from their cards for quick access.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {dash.pinned.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => navigate(p.route)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 hover:border-violet-500/50"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="rounded-xl ayt-surface p-5 space-y-3">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500" />
              <span>Recently Visited</span>
            </h2>
            {dash.visits.length === 0 ? (
              <p className="text-xs text-slate-500">Profiles and servers you open will show up here.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {dash.visits.slice(0, 6).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => navigate(v.route)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 hover:border-sky-500/50"
                  >
                    {v.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Recent Posts + Trending Topics */}
      {(isVisible('recentPosts') || isVisible('trending')) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {isVisible('recentPosts') && (
            <div className="lg:col-span-8 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">Recent Posts</h2>
                <button
                  type="button"
                  onClick={() => navigate('/feed')}
                  className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Open Feed
                </button>
              </div>
              {!dash ? (
                <LoadingState />
              ) : dash.recentPosts.length === 0 ? (
                <div className="rounded-xl ayt-surface p-6 text-sm text-slate-500">
                  No posts published yet. Start the conversation from the Social Feed.
                </div>
              ) : (
                <div className="space-y-3">
                  {dash.recentPosts.slice(0, 4).map((post) => (
                    <article key={post.id} className="rounded-xl ayt-surface p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{post.authorDisplayName}</span>
                        <VerifiedIcon show={post.authorIsVerified} />
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{post.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(post.createdAt)}</span>
                      </div>
                      {post.title && <h3 className="font-display text-sm font-bold">{post.title}</h3>}
                      <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">{post.content}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {isVisible('trending') && (
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Trending Topics</h2>
                {!dash || dash.trendingTags.length === 0 ? (
                  <p className="text-xs text-slate-500">Add hashtags to posts in the Feed to populate trending topics.</p>
                ) : (
                  <div className="space-y-2">
                    {dash.trendingTags.slice(0, 6).map((item) => (
                      <button
                        key={item.tag}
                        type="button"
                        onClick={() => {
                          setGlobalSearchQuery(item.tag);
                          navigate('/search');
                        }}
                        className="w-full flex items-center justify-between text-xs hover:text-violet-500 transition-colors"
                      >
                        <span className="font-semibold">#{item.tag}</span>
                        <span className="font-mono-tabular text-slate-400">{item.count} posts</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {isVisible('gaming') && (
                <div className="rounded-xl ayt-surface p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                      <Gamepad2 className="w-4 h-4 text-sky-500" />
                      <span>Gaming Activity</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('/gaming')}
                      className="text-xs text-violet-600 dark:text-violet-400 hover:underline"
                    >
                      Hub
                    </button>
                  </div>
                  {!dash || dash.gamingMembers.length === 0 ? (
                    <p className="text-xs text-slate-500">No members sharing a game status yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {dash.gamingMembers.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => navigate(`/profile/${m.username}`)}
                          className="w-full flex items-center gap-2.5 text-start"
                        >
                          <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{m.displayName}</div>
                            <div className="text-[11px] text-sky-600 dark:text-sky-400 truncate">{m.gamingStatus}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Recommended Communities & Marketplace Picks */}
      {(isVisible('communities') || isVisible('marketplace')) && dash && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {isVisible('communities') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Recommended Communities</h2>
                <button
                  type="button"
                  onClick={() => navigate('/communities')}
                  className="text-xs text-violet-600 dark:text-violet-400 hover:underline"
                >
                  {t.common.viewAll}
                </button>
              </div>
              <div className="space-y-2.5">
                {dash.recommendedCommunities.slice(0, 4).map((comm) => (
                  <button
                    key={comm.id}
                    type="button"
                    onClick={() => navigate(`/servers/${comm.slug}`)}
                    className="w-full rounded-xl ayt-surface p-3.5 flex items-center gap-3 text-start hover:border-violet-500/40 transition-colors"
                  >
                    <div
                      className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center font-display font-bold text-white text-xs"
                      style={{ backgroundColor: comm.accentColor }}
                    >
                      {comm.iconLabel}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{comm.name}</div>
                      <div className="text-xs text-slate-500 truncate capitalize">
                        {comm.communityType} · {comm.memberCount} members
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isVisible('marketplace') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold">Marketplace Recommendations</h2>
                <button
                  type="button"
                  onClick={() => navigate('/marketplace')}
                  className="text-xs text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Browse
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {dash.catalogRecs.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.section === 'design_market' ? '/design-market' : '/marketplace')}
                    className="rounded-xl ayt-surface overflow-hidden text-start hover:border-violet-500/40 transition-colors"
                  >
                    <div className={`h-16 bg-gradient-to-br ${item.previewGradient}`} />
                    <div className="p-3">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] font-mono-tabular text-violet-600 dark:text-sky-300 mt-0.5">
                        {item.price === 0 ? 'Free' : `${item.price} ${item.currency === 'diamonds' ? 'Diamonds' : 'Coins'}`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Signed-in Recent Notifications & Saved Content */}
      {user && dash && (isVisible('notifications') || isVisible('saved')) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isVisible('notifications') && (
            <div className="rounded-xl ayt-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold">Recent Notifications</h2>
                <button
                  type="button"
                  onClick={() => navigate('/notifications')}
                  className="text-xs text-violet-600 dark:text-violet-400 hover:underline"
                >
                  View all
                </button>
              </div>
              {dash.recentNotifications.length === 0 ? (
                <p className="text-xs text-slate-500">No notifications yet.</p>
              ) : (
                dash.recentNotifications.map((n) => (
                  <div key={n.id} className="text-xs flex items-center justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-0">
                    <span className="truncate font-medium">{n.title}</span>
                    <span className="text-slate-400 shrink-0">{formatRelativeTime(n.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          )}
          {isVisible('saved') && (
            <div className="rounded-xl ayt-surface p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold flex items-center gap-1.5">
                  <Bookmark className="w-4 h-4 text-violet-500" />
                  <span>Saved Content Shortcuts</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/library')}
                  className="text-xs text-violet-600 dark:text-violet-400 hover:underline"
                >
                  Open Library
                </button>
              </div>
              {dash.savedShortcuts.length === 0 ? (
                <p className="text-xs text-slate-500">Bookmark posts or marketplace items to access them here.</p>
              ) : (
                dash.savedShortcuts.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => navigate(s.itemType === 'post' ? '/feed' : '/marketplace')}
                    className="w-full text-start text-xs py-1 truncate hover:text-violet-500 border-b border-slate-200/60 dark:border-slate-800/60 last:border-0"
                  >
                    {s.title}
                  </button>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {/* Official Announcements */}
      {isVisible('announcements') && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-violet-500" />
            <span>{t.home.announcementsTitle}</span>
          </h2>
          {!bootstrap ? (
            <LoadingState />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bootstrap.announcements.map((ann) => (
                <article key={ann.id} className="rounded-xl ayt-surface p-5 flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize font-medium text-violet-600 dark:text-violet-400">{ann.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(ann.createdAt)}</span>
                    {ann.isPinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700 dark:text-slate-200 font-medium">Pinned</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-base font-semibold">{ann.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{ann.body}</p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 20-Section Directory */}
      {isVisible('modules') && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold">{t.home.architectureTitle}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Every route in the AYT MNICH COMMUNITY ecosystem.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/help')}
              className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline self-start"
            >
              Read architecture overview
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {bootstrap?.modules.map((mod) => {
              const navMatch = NAV_ITEMS.find((n) => n.id === mod.code);
              const Icon = navMatch?.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => navigate(mod.route)}
                  className="rounded-xl ayt-surface p-4 text-start hover:border-violet-500/40 transition-colors flex flex-col gap-2 ayt-focus"
                >
                  <div className="flex items-center justify-between gap-2">
                    {Icon && <Icon className="w-4 h-4 text-violet-500 dark:text-violet-400 shrink-0" />}
                    <ModuleStatusLabel status={mod.status} phase={mod.phase} />
                  </div>
                  <div className="font-display text-sm font-semibold">{t.nav[mod.code] ?? mod.name}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {mod.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
