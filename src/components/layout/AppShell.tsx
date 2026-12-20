import React, { useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Clock,
  Gamepad2,
  Globe,
  Hash,
  HelpCircle,
  Home,
  Image as ImageIcon,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Newspaper,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pin,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  Store,
  Sun,
  User,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/firebase.ts';
import { LANGUAGE_LABELS } from '../../lib/i18n.ts';
import { NAV_ITEMS, OFFICIAL_LOGO_URL } from '../../lib/navigation.ts';
import type { LanguageCode, UserProfile } from '../../types.ts';
import { Avatar, VerifiedIcon } from '../ui/Primitives.tsx';

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    routeId,
    navigate,
    user,
    wallet,
    authLoading,
    unreadNotifications,
    handleSignIn,
    handleSignOut,
    language,
    setLanguage,
    t,
    colorMode,
    setColorMode,
    globalSearchQuery,
    setGlobalSearchQuery,
    isAdmin,
    bootstrap,
    pinnedItems,
    recentVisits,
    cartCount,
    sidebarCollapsed,
    setSidebarCollapsed,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<{
    users: Array<{ username: string; displayName: string }>;
    communities: Array<{ slug: string; name: string }>;
  } | null>(null);
  const [recentMembers, setRecentMembers] = useState<UserProfile[]>([]);

  useEffect(() => {
    apiFetch<{ users: UserProfile[] }>('/api/users')
      .then((res) => setRecentMembers(res.users.slice(0, 6)))
      .catch(() => {});
  }, [user?.id]);

  // Live lightweight search suggestions
  useEffect(() => {
    if (!searchFocused || globalSearchQuery.trim().length < 2) {
      setSuggestions(null);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<{
        users: Array<{ username: string; displayName: string }>;
        communities: Array<{ slug: string; name: string }>;
      }>(`/api/search?q=${encodeURIComponent(globalSearchQuery.trim())}&type=all`)
        .then((res) =>
          setSuggestions({
            users: res.users.slice(0, 3),
            communities: res.communities.slice(0, 3),
          }),
        )
        .catch(() => {});
    }, 200);
    return () => window.clearTimeout(timer);
  }, [globalSearchQuery, searchFocused]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    if (user && globalSearchQuery.trim().length >= 2) {
      apiFetch('/api/search/recent', { method: 'POST', body: JSON.stringify({ query: globalSearchQuery.trim() }) }, true).catch(() => {});
    }
    navigate('/search');
  };

  const groups: Array<'main' | 'social' | 'discover' | 'workspace'> = [
    'main',
    'social',
    'discover',
    'workspace',
  ];

  const renderNavList = (collapsed: boolean, onNavigate?: () => void) => (
    <nav aria-label="Primary navigation" className="flex flex-col gap-4 py-3 px-2 overflow-y-auto flex-1">
      {groups.map((groupKey) => {
        const items = NAV_ITEMS.filter(
          (item) => item.group === groupKey && (!item.adminOnly || isAdmin),
        );
        if (items.length === 0) return null;
        return (
          <div key={groupKey}>
            {!collapsed && (
              <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
                {t.navGroups[groupKey]}
              </div>
            )}
            <div className="flex flex-col gap-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = routeId === item.id;
                const label = t.nav[item.id] ?? item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? label : undefined}
                    onClick={() => {
                      navigate(item.path);
                      onNavigate?.();
                    }}
                    className={`w-full flex items-center ${collapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ayt-focus ${
                      active
                        ? 'bg-violet-600/12 dark:bg-violet-500/18 text-violet-700 dark:text-white border border-violet-500/25'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="truncate flex-1 text-start">{label}</span>
                        {item.id === 'notifications' && unreadNotifications > 0 && (
                          <span className="font-mono-tabular text-[11px] font-semibold text-violet-600 dark:text-sky-300">
                            {unreadNotifications > 99 ? '99+' : unreadNotifications}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Pinned Communities, Servers & Custom Shortcuts */}
      {!collapsed && pinnedItems.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80">
          <div className="px-3 mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Pin className="w-3 h-3" />
            <span>Pinned</span>
          </div>
          <div className="flex flex-col gap-0.5">
            {pinnedItems.slice(0, 6).map((pin) => (
              <button
                key={pin.id}
                type="button"
                onClick={() => {
                  navigate(pin.route);
                  onNavigate?.();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-start truncate"
              >
                <Hash className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                <span className="truncate">{pin.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recently Visited */}
      {!collapsed && recentVisits.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80">
          <div className="px-3 mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Clock className="w-3 h-3" />
            <span>Recent</span>
          </div>
          <div className="flex flex-col gap-0.5">
            {recentVisits.slice(0, 4).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => {
                  navigate(v.route);
                  onNavigate?.();
                }}
                className="w-full px-3 py-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-start truncate"
              >
                {v.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </nav>
  );

  const profileMenuItems: Array<{ label: string; icon: React.ComponentType<{ className?: string }>; path: string }> = [
    { label: 'View Profile', icon: User, path: '/profile' },
    { label: 'Edit Profile', icon: Settings, path: '/profile?tab=edit' },
    { label: 'Change Avatar', icon: ImageIcon, path: '/profile?tab=edit' },
    { label: 'Change Banner', icon: ImageIcon, path: '/profile?tab=edit' },
    { label: 'Customize Appearance', icon: Palette, path: '/settings?section=appearance' },
    { label: 'My Posts', icon: Newspaper, path: '/feed?tab=mine' },
    { label: 'My Videos', icon: Video, path: '/videos' },
    { label: 'My Communities', icon: Globe, path: '/communities?tab=mine' },
    { label: 'My Servers', icon: Hash, path: '/servers' },
    { label: 'My Marketplace', icon: Store, path: '/marketplace?tab=listings' },
    { label: 'Saved Content', icon: Bookmark, path: '/library?tab=bookmarks' },
    { label: 'Gaming Activity', icon: Gamepad2, path: '/gaming' },
    { label: 'Wallet', icon: Wallet, path: '/library?tab=wallet' },
    { label: 'Account Settings', icon: Settings, path: '/settings?section=account' },
    { label: 'Privacy Settings', icon: Lock, path: '/settings?section=privacy' },
    { label: 'Help', icon: HelpCircle, path: '/help' },
  ];

  return (
    <div className="min-h-screen flex flex-col ayt-ambient-bg text-slate-900 dark:text-slate-100 overflow-x-clip">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-14 ayt-glass border-x-0 border-t-0 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5">
        {/* Brand & Collapse Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 ayt-focus"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 ayt-focus"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 ayt-focus rounded-lg"
          >
            <img
              src={OFFICIAL_LOGO_URL}
              alt="AYT MNICH COMMUNITY"
              className="w-8 h-8 rounded-lg object-cover border border-violet-500/30 bg-black"
            />
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white hidden sm:inline">
              {t.appName}
            </span>
          </button>
        </div>

        {/* Global Search with Suggestions Dropdown */}
        <div className="hidden md:block flex-1 max-w-md relative">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={globalSearchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label="Global search"
              className="w-full h-9 ps-9 pe-3 rounded-lg text-sm bg-slate-100/90 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </form>
          {searchFocused && (globalSearchQuery.trim().length < 2 || suggestions) && (
            <div className="absolute inset-x-0 mt-1.5 z-50 rounded-xl ayt-surface shadow-2xl p-2 text-xs space-y-1">
              {globalSearchQuery.trim().length < 2 ? (
                <>
                  <div className="px-2.5 py-1 font-semibold text-slate-400">Quick shortcuts</div>
                  {[
                    { label: 'Gaming Servers', route: '/servers/gaming-arena' },
                    { label: 'AYT Design Market', route: '/design-market' },
                    { label: 'Social Feed', route: '/feed' },
                    { label: 'Explore Communities', route: '/explore' },
                  ].map((s) => (
                    <button
                      key={s.route}
                      type="button"
                      onMouseDown={() => navigate(s.route)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-start hover:bg-slate-100 dark:hover:bg-slate-800/70"
                    >
                      {s.label}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {suggestions?.communities.map((c) => (
                    <button
                      key={c.slug}
                      type="button"
                      onMouseDown={() => navigate(`/servers/${c.slug}`)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-start hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-between"
                    >
                      <span>{c.name}</span>
                      <span className="text-slate-400">Community</span>
                    </button>
                  ))}
                  {suggestions?.users.map((u) => (
                    <button
                      key={u.username}
                      type="button"
                      onMouseDown={() => navigate(`/profile/${u.username}`)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-start hover:bg-slate-100 dark:hover:bg-slate-800/70 flex items-center justify-between"
                    >
                      <span>{u.displayName}</span>
                      <span className="text-slate-400">@{u.username}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onMouseDown={() => navigate('/search')}
                    className="w-full px-2.5 py-1.5 rounded-lg text-start font-semibold text-violet-600 dark:text-violet-400 hover:bg-violet-500/10"
                  >
                    See all results for “{globalSearchQuery}”
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Shortcut Icons & Profile */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/feed?compose=1')}
            aria-label="Create content"
            title="Create Post"
            className="hidden sm:flex h-9 w-9 rounded-lg items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/friends')}
            aria-label="Friends"
            title="Friends"
            className="hidden sm:flex h-9 w-9 rounded-lg items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/messages')}
            aria-label="Messages"
            title="Messages"
            className="hidden sm:flex h-9 w-9 rounded-lg items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/marketplace?tab=cart')}
            aria-label="Shopping cart"
            title="Shopping Cart"
            className="relative h-9 w-9 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            <ShoppingCart className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="absolute top-1 end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center font-mono-tabular">
                {cartCount}
              </span>
            )}
          </button>

          {/* Language Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setLangMenuOpen((v) => !v);
                setProfileMenuOpen(false);
              }}
              aria-label="Select language"
              className="h-9 px-2 rounded-lg flex items-center gap-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap ayt-focus"
            >
              <Globe className="w-4 h-4" />
              <span className="hidden md:inline">{language.toUpperCase()}</span>
            </button>
            {langMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} />
                <div className="absolute end-0 mt-1.5 w-40 z-50 rounded-xl ayt-surface shadow-2xl py-1.5">
                  {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLanguage(code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-start text-sm flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800/70 ${
                        language === code ? 'text-violet-600 dark:text-violet-400 font-semibold' : ''
                      }`}
                    >
                      <span>{LANGUAGE_LABELS[code].native}</span>
                      <span className="text-[11px] font-mono-tabular text-slate-400">{code.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={() => setColorMode(colorMode === 'dark' ? 'light' : 'dark')}
            aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            {colorMode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Notifications */}
          <button
            type="button"
            onClick={() => navigate('/notifications')}
            aria-label="Notifications"
            className="relative h-9 w-9 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifications > 0 && (
              <span className="absolute top-1 end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-violet-600 text-white text-[10px] font-semibold flex items-center justify-center font-mono-tabular">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          {/* Right Sidebar Toggle */}
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            aria-label="Toggle right sidebar"
            className="hidden xl:flex h-9 w-9 rounded-lg items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
          >
            {rightOpen ? <PanelRightClose className="w-4 h-4" /> : <PanelRightOpen className="w-4 h-4" />}
          </button>

          {/* Full Profile Menu */}
          {!authLoading && user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setLangMenuOpen(false);
                }}
                aria-label="Open profile menu"
                className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors ayt-focus"
              >
                <Avatar src={user.avatarUrl} name={user.displayName} size="sm" frame={user.profileFrame} />
              </button>
              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)} />
                  <div className="absolute end-0 mt-1.5 w-64 max-h-[82vh] overflow-y-auto z-50 rounded-xl ayt-surface shadow-2xl p-2">
                    <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800/80 mb-1">
                      <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-white truncate">
                        <span className="truncate">{user.displayName}</span>
                        <VerifiedIcon show={user.isVerified} />
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">@{user.username}</div>
                      {wallet && (
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300">
                          <span>{wallet.aytCoins.toLocaleString()} Coins</span>
                          <span aria-hidden="true">·</span>
                          <span>{wallet.diamonds.toLocaleString()} Diamonds</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col">
                      {profileMenuItems.map((entry) => {
                        const Icon = entry.icon;
                        return (
                          <button
                            key={entry.label}
                            type="button"
                            onClick={() => {
                              navigate(entry.path);
                              setProfileMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] hover:bg-slate-100 dark:hover:bg-slate-800/70 text-start"
                          >
                            <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{entry.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="pt-1 mt-1 border-t border-slate-200 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          handleSignOut();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-red-600 dark:text-red-400 hover:bg-red-500/10"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t.signOut}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={authLoading}
              className="ayt-btn-primary h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ayt-focus"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.signIn}</span>
              <span className="sm:hidden">Sign in</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`hidden lg:flex flex-col shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] border-e border-slate-200 dark:border-slate-800/80 bg-white/60 dark:bg-[#090e1c]/80 backdrop-blur-md transition-all duration-200 ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          {renderNavList(sidebarCollapsed)}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
              <span>{t.tagline}</span>
              <span className="font-mono-tabular">Part 02</span>
            </div>
          )}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
            <aside className="relative z-10 w-72 max-w-[84vw] h-full ayt-surface flex flex-col shadow-2xl">
              <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <img src={OFFICIAL_LOGO_URL} alt="AYT MNICH" className="w-7 h-7 rounded-lg object-cover bg-black" />
                  <span className="font-display font-bold text-sm">{t.appName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {renderNavList(false, () => setMobileMenuOpen(false))}
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          <div className="max-w-5xl mx-auto">{children}</div>
        </main>

        {/* Right Pulse Sidebar */}
        {rightOpen && (
          <aside className="hidden xl:flex flex-col gap-6 w-72 shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto border-s border-slate-200 dark:border-slate-800/80 bg-white/40 dark:bg-[#090e1c]/60 p-4">
            {user && wallet && (
              <section className="rounded-xl ayt-surface p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Wallet Overview</h2>
                  <button
                    type="button"
                    onClick={() => navigate('/library?tab=wallet')}
                    className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    Ledger
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">AYT Coins</div>
                    <div className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                      {wallet.aytCoins.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Diamonds</div>
                    <div className="font-mono-tabular text-lg font-bold text-slate-900 dark:text-white">
                      {wallet.diamonds.toLocaleString()}
                    </div>
                  </div>
                </div>
              </section>
            )}

            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t.onlineMembers}</h2>
                <button
                  type="button"
                  onClick={() => navigate('/friends')}
                  className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline"
                >
                  {t.common.viewAll}
                </button>
              </div>
              {recentMembers.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">Members appear here as they sign in.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {recentMembers.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => navigate(`/profile/${member.username}`)}
                      className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors text-start ayt-focus"
                    >
                      <Avatar src={member.avatarUrl} name={member.displayName} size="sm" frame={member.profileFrame} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-xs font-semibold truncate">
                          <span className="truncate">{member.displayName}</span>
                          <VerifiedIcon show={member.isVerified} />
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {member.gamingStatus ? member.gamingStatus : `@${member.username}`}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="pt-4 border-t border-slate-200 dark:border-slate-800/80">
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">{t.platformHighlights}</h2>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Live sections</span>
                  <span className="font-mono-tabular font-semibold">
                    {bootstrap ? bootstrap.modules.filter((m) => m.status === 'active').length : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Foundation modules</span>
                  <span className="font-mono-tabular font-semibold">
                    {bootstrap ? bootstrap.modules.filter((m) => m.status === 'foundation').length : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Planned phases</span>
                  <span className="font-mono-tabular font-semibold">
                    {bootstrap ? bootstrap.modules.filter((m) => m.status === 'planned').length : '—'}
                  </span>
                </div>
              </div>
            </section>
          </aside>
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-14 ayt-glass border-x-0 border-b-0 flex items-center justify-around px-1"
      >
        {[
          { id: 'home', path: '/', icon: Home, label: 'Home' },
          { id: 'explore', path: '/explore', icon: Search, label: 'Explore' },
          { id: 'feed', path: '/feed', icon: Newspaper, label: 'Feed' },
          { id: 'messages', path: '/messages', icon: MessageSquare, label: 'Chat' },
          { id: 'profile', path: '/profile', icon: User, label: 'Profile' },
        ].map((item) => {
          const Icon = item.icon;
          const active = routeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full text-[11px] font-medium transition-colors ayt-focus ${
                active ? 'text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
