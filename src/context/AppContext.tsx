import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { apiFetch, auth, logOut } from '../lib/firebase.ts';
import { AuthModal } from '../components/modals/AuthModal.tsx';
import { DICTIONARY, LANGUAGE_LABELS, type Translations } from '../lib/i18n.ts';
import { matchRoute } from '../lib/navigation.ts';
import type {
  BootstrapData,
  CartItemRow,
  ColorMode,
  FontScale,
  LanguageCode,
  PinnedItem,
  RecentVisit,
  ThemePreset,
  UserProfile,
  WalletData,
  WalletTransaction,
} from '../types.ts';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface AppContextValue {
  routePath: string;
  routeSearch: string;
  routeId: string;
  routeParam?: string;
  navigate: (path: string) => void;
  firebaseUser: FirebaseUser | null;
  authLoading: boolean;
  user: UserProfile | null;
  wallet: WalletData | null;
  transactions: WalletTransaction[];
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  bootstrap: BootstrapData | null;
  bootstrapError: string | null;
  refreshBootstrap: () => Promise<void>;
  refreshMe: () => Promise<void>;
  handleSignIn: () => Promise<void>;
  openAuthModal: (mode?: 'login' | 'register' | 'reset') => void;
  handleSignOut: () => Promise<void>;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  t: Translations;
  dir: 'ltr' | 'rtl';
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => Promise<void>;
  themePreset: ThemePreset;
  setThemePreset: (preset: ThemePreset) => Promise<void>;
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => Promise<void>;
  reducedMotion: boolean;
  setReducedMotion: (val: boolean) => Promise<void>;
  savePreferences: (patch: Partial<UserProfile>) => Promise<UserProfile | null>;
  toast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  showOnboarding: boolean;
  setShowOnboarding: React.Dispatch<React.SetStateAction<boolean>>;
  wsConnected: boolean;
  subscribeWs: (handler: (msg: { type: string; payload: unknown; room?: string }) => void) => () => void;
  joinWsRoom: (room: string) => void;
  leaveWsRoom: (room: string) => void;
  globalSearchQuery: string;
  setGlobalSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  isAdmin: boolean;
  pinnedItems: PinnedItem[];
  togglePin: (item: { itemType: 'community' | 'server' | 'shortcut'; targetKey: string; label: string; route: string }) => Promise<void>;
  recentVisits: RecentVisit[];
  recordVisit: (visit: { visitType: 'page' | 'profile' | 'community' | 'server'; targetKey: string; title: string; route: string }) => void;
  cartCount: number;
  refreshCartCount: () => Promise<void>;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
}

const AppContext = createContext<AppContextValue | null>(null);

const PREF_KEY = 'ayt_mnich_ui_prefs_v1';

function readLocalPrefs(): Partial<{
  language: LanguageCode;
  colorMode: ColorMode;
  themePreset: ThemePreset;
  fontScale: FontScale;
  reducedMotion: boolean;
}> {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const localPrefs = useMemo(() => readLocalPrefs(), []);

  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname || '/');
  const [routeSearch, setRouteSearch] = useState<string>(() => window.location.search || '');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [language, setLanguageState] = useState<LanguageCode>(localPrefs.language ?? 'en');
  const [colorMode, setColorModeState] = useState<ColorMode>(localPrefs.colorMode ?? 'dark');
  const [themePreset, setThemePresetState] = useState<ThemePreset>(localPrefs.themePreset ?? 'obsidian');
  const [fontScale, setFontScaleState] = useState<FontScale>(localPrefs.fontScale ?? 'normal');
  const [reducedMotion, setReducedMotionState] = useState<boolean>(localPrefs.reducedMotion ?? false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>('');
  const [pinnedItems, setPinnedItems] = useState<PinnedItem[]>([]);
  const [recentVisits, setRecentVisits] = useState<RecentVisit[]>([]);
  const [cartCount, setCartCount] = useState<number>(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'reset'>('login');

  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const wsListenersRef = useRef<Set<(msg: { type: string; payload: unknown; room?: string }) => void>>(new Set());

  const toast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const navigate = useCallback((path: string) => {
    const raw = path.startsWith('/') ? path : `/${path}`;
    const qIdx = raw.indexOf('?');
    const pathname = qIdx >= 0 ? raw.slice(0, qIdx) || '/' : raw;
    const search = qIdx >= 0 ? raw.slice(qIdx) : '';
    const full = `${pathname}${search}`;
    if (`${window.location.pathname}${window.location.search}` !== full) {
      window.history.pushState({}, '', full);
    }
    setRoutePath(pathname);
    setRouteSearch(search);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoutePath(window.location.pathname || '/');
      setRouteSearch(window.location.search || '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Apply theme, direction, font scale, reduced motion to <html>
  const dir = LANGUAGE_LABELS[language].dir;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', colorMode === 'dark');
    root.setAttribute('data-theme', themePreset);
    root.setAttribute('data-font-scale', fontScale);
    root.setAttribute('data-reduced-motion', reducedMotion ? 'true' : 'false');
    root.setAttribute('lang', language);
    root.setAttribute('dir', dir);
    try {
      localStorage.setItem(
        PREF_KEY,
        JSON.stringify({ language, colorMode, themePreset, fontScale, reducedMotion }),
      );
    } catch {
      // Ignore storage errors
    }
  }, [language, colorMode, themePreset, fontScale, reducedMotion, dir]);

  const refreshBootstrap = useCallback(async () => {
    try {
      setBootstrapError(null);
      const data = await apiFetch<BootstrapData>('/api/bootstrap');
      setBootstrap(data);
    } catch (err) {
      setBootstrapError(err instanceof Error ? err.message : 'Unable to connect to platform server.');
    }
  }, []);

  const refreshMe = useCallback(async () => {
    if (!auth.currentUser) {
      setUser(null);
      setWallet(null);
      setTransactions([]);
      setUnreadNotifications(0);
      return;
    }
    try {
      const data = await apiFetch<{
        user: UserProfile;
        wallet: WalletData | null;
        transactions: WalletTransaction[];
        unreadNotifications: number;
      }>('/api/me', {}, true);
      setUser(data.user);
      setWallet(data.wallet);
      setTransactions(data.transactions ?? []);
      setUnreadNotifications(data.unreadNotifications ?? 0);
      if (data.user.language && data.user.language in DICTIONARY) setLanguageState(data.user.language as LanguageCode);
      if (data.user.colorMode === 'dark' || data.user.colorMode === 'light') setColorModeState(data.user.colorMode);
      if (data.user.themePreset) setThemePresetState(data.user.themePreset as ThemePreset);
      if (data.user.fontScale) setFontScaleState(data.user.fontScale as FontScale);
      if (typeof data.user.reducedMotion === 'boolean') setReducedMotionState(data.user.reducedMotion);
      // Fetch Part 02 personalization state in background
      Promise.all([
        apiFetch<{ items: PinnedItem[] }>('/api/pinned', {}, true).catch(() => ({ items: [] })),
        apiFetch<{ visits: RecentVisit[] }>('/api/visits', {}, true).catch(() => ({ visits: [] })),
        apiFetch<{ items: CartItemRow[] }>('/api/cart', {}, true).catch(() => ({ items: [] })),
      ]).then(([p, v, c]) => {
        setPinnedItems(p.items);
        setRecentVisits(v.visits);
        setCartCount(c.items.length);
      });
    } catch (err) {
      console.error('refreshMe failed:', err);
    }
  }, []);

  const refreshCartCount = useCallback(async () => {
    if (!auth.currentUser) {
      setCartCount(0);
      return;
    }
    try {
      const res = await apiFetch<{ items: CartItemRow[] }>('/api/cart', {}, true);
      setCartCount(res.items.length);
    } catch {
      // Ignore
    }
  }, []);

  const togglePin = useCallback(
    async (item: { itemType: 'community' | 'server' | 'shortcut'; targetKey: string; label: string; route: string }) => {
      if (!auth.currentUser) {
        toast('Sign in to pin favorites and shortcuts.', 'info');
        return;
      }
      try {
        const res = await apiFetch<{ pinned: boolean; item?: PinnedItem }>(
          '/api/pinned/toggle',
          { method: 'POST', body: JSON.stringify(item) },
          true,
        );
        if (res.pinned && res.item) {
          setPinnedItems((prev) => [res.item!, ...prev.filter((x) => x.targetKey !== item.targetKey)]);
          toast(`Pinned ${item.label}.`, 'success');
        } else {
          setPinnedItems((prev) => prev.filter((x) => !(x.itemType === item.itemType && x.targetKey === item.targetKey)));
          toast(`Unpinned ${item.label}.`, 'info');
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not update pin.', 'error');
      }
    },
    [toast],
  );

  const recordVisit = useCallback(
    (visit: { visitType: 'page' | 'profile' | 'community' | 'server'; targetKey: string; title: string; route: string }) => {
      if (!auth.currentUser) return;
      apiFetch<{ visit: RecentVisit }>('/api/visits', { method: 'POST', body: JSON.stringify(visit) }, true)
        .then((res) => {
          setRecentVisits((prev) => [res.visit, ...prev.filter((v) => v.targetKey !== visit.targetKey)].slice(0, 10));
        })
        .catch(() => {});
    },
    [],
  );

  useEffect(() => {
    refreshBootstrap();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await refreshMe();
      } else {
        setUser(null);
        setWallet(null);
        setTransactions([]);
        setUnreadNotifications(0);
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, [refreshBootstrap, refreshMe]);

  // Real-time WebSocket connection
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = async () => {
        setWsConnected(true);
        if (auth.currentUser) {
          try {
            const token = await auth.currentUser.getIdToken();
            socket.send(JSON.stringify({ type: 'auth', token }));
          } catch {
            // Ignore
          }
        }
      };

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as { type: string; payload: unknown; room?: string };
          if (parsed.type === 'notification:new') {
            setUnreadNotifications((n) => n + 1);
            const title = (parsed.payload as { title?: string })?.title;
            if (title) toast(title, 'info');
          }
          for (const listener of wsListenersRef.current) {
            listener(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [toast]);

  // Re-authenticate WS when user signs in
  useEffect(() => {
    if (firebaseUser && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      firebaseUser
        .getIdToken()
        .then((token) => wsRef.current?.send(JSON.stringify({ type: 'auth', token })))
        .catch(() => {});
    }
  }, [firebaseUser]);

  const subscribeWs = useCallback((handler: (msg: { type: string; payload: unknown; room?: string }) => void) => {
    wsListenersRef.current.add(handler);
    return () => {
      wsListenersRef.current.delete(handler);
    };
  }, []);

  const joinWsRoom = useCallback((room: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'join', room }));
    }
  }, []);

  const leaveWsRoom = useCallback((room: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'leave', room }));
    }
  }, []);

  const savePreferences = useCallback(
    async (patch: Partial<UserProfile>): Promise<UserProfile | null> => {
      if (!auth.currentUser) return null;
      try {
        const res = await apiFetch<{ user: UserProfile }>(
          '/api/me',
          { method: 'PATCH', body: JSON.stringify(patch) },
          true,
        );
        setUser(res.user);
        return res.user;
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
        return null;
      }
    },
    [toast],
  );

  const setLanguage = useCallback(
    async (lang: LanguageCode) => {
      setLanguageState(lang);
      if (auth.currentUser) await savePreferences({ language: lang });
    },
    [savePreferences],
  );

  const setColorMode = useCallback(
    async (mode: ColorMode) => {
      setColorModeState(mode);
      if (auth.currentUser) await savePreferences({ colorMode: mode });
    },
    [savePreferences],
  );

  const setThemePreset = useCallback(
    async (preset: ThemePreset) => {
      setThemePresetState(preset);
      if (auth.currentUser) await savePreferences({ themePreset: preset });
    },
    [savePreferences],
  );

  const setFontScale = useCallback(
    async (scale: FontScale) => {
      setFontScaleState(scale);
      if (auth.currentUser) await savePreferences({ fontScale: scale });
    },
    [savePreferences],
  );

  const setReducedMotion = useCallback(
    async (val: boolean) => {
      setReducedMotionState(val);
      if (auth.currentUser) await savePreferences({ reducedMotion: val });
    },
    [savePreferences],
  );

  const openAuthModal = useCallback((mode: 'login' | 'register' | 'reset' = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthModalMode('login');
    setAuthModalOpen(true);
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await logOut();
      setUser(null);
      setWallet(null);
      toast('Signed out cleanly.', 'info');
      navigate('/');
    } catch {
      toast('Unable to sign out right now.', 'error');
    }
  }, [navigate, toast]);

  const { routeId, param: routeParam } = useMemo(() => matchRoute(routePath), [routePath]);
  const isAdmin = Boolean(user && ['super_admin', 'admin', 'moderator'].includes(user.role));
  const t = DICTIONARY[language];

  const value: AppContextValue = {
    routePath,
    routeSearch,
    routeId,
    routeParam,
    navigate,
    firebaseUser,
    authLoading,
    user,
    wallet,
    transactions,
    unreadNotifications,
    setUnreadNotifications,
    bootstrap,
    bootstrapError,
    refreshBootstrap,
    refreshMe,
    handleSignIn,
    openAuthModal,
    handleSignOut,
    language,
    setLanguage,
    t,
    dir,
    colorMode,
    setColorMode,
    themePreset,
    setThemePreset,
    fontScale,
    setFontScale,
    reducedMotion,
    setReducedMotion,
    savePreferences,
    toast,
    showOnboarding,
    setShowOnboarding,
    wsConnected,
    subscribeWs,
    joinWsRoom,
    leaveWsRoom,
    globalSearchQuery,
    setGlobalSearchQuery,
    isAdmin,
    pinnedItems,
    togglePin,
    recentVisits,
    recordVisit,
    cartCount,
    refreshCartCount,
    sidebarCollapsed,
    setSidebarCollapsed,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <AuthModal open={authModalOpen} initialMode={authModalMode} onClose={() => setAuthModalOpen(false)} />
      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 lg:bottom-6 end-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((item) => (
            <div
              key={item.id}
              className={`pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium shadow-xl border backdrop-blur-md transition-all ${
                item.tone === 'error'
                  ? 'bg-red-950/90 border-red-500/40 text-red-100'
                  : item.tone === 'success'
                    ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
                    : 'bg-slate-900/92 border-slate-700/60 text-slate-100'
              }`}
            >
              {item.text}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider.');
  return ctx;
}
