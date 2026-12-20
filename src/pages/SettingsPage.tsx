import { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Gamepad2,
  Globe,
  Hash,
  KeyRound,
  Laptop,
  Link2,
  Lock,
  LogOut,
  MailCheck,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Store,
  Sun,
  Trash2,
  Type,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import {
  apiFetch,
  getIdToken,
  requestPasswordReset,
  resendVerificationEmail,
} from '../lib/firebase.ts';
import { LANGUAGE_LABELS } from '../lib/i18n.ts';
import type {
  FollowRequestItem,
  FontScale,
  LanguageCode,
  LoginHistoryItem,
  SessionItem,
  ThemePreset,
} from '../types.ts';
import { Avatar, PageHeader } from '../components/ui/Primitives.tsx';

const THEME_PRESETS: Array<{ id: ThemePreset; name: string; description: string; swatch: string; group?: 'core' | 'regional' }> = [
  { id: 'obsidian', name: 'Obsidian Violet', description: 'Deep navy default with violet-blue accents', swatch: 'from-violet-600 to-blue-600', group: 'core' },
  { id: 'midnight', name: 'Midnight Blue', description: 'Pure indigo slate with electric blue highlights', swatch: 'from-blue-600 to-indigo-600', group: 'core' },
  { id: 'aurora', name: 'Aurora Cyan', description: 'Cool teal-navy atmosphere with cyan gradients', swatch: 'from-cyan-500 to-violet-600', group: 'core' },
  { id: 'crimson', name: 'Crimson Pulse', description: 'Warm dusk dark canvas with rose-violet accents', swatch: 'from-pink-600 to-violet-600', group: 'core' },
  { id: 'emerald', name: 'Emerald Horizon', description: 'Balanced dark teal canvas with emerald highlights', swatch: 'from-emerald-500 to-blue-600', group: 'core' },
  { id: 'morocco', name: 'Morocco', description: 'Imperial crimson & Atlas emerald palette', swatch: 'from-red-600 to-green-600', group: 'regional' },
  { id: 'palestine', name: 'Palestine', description: 'Olive green, obsidian & crimson accents', swatch: 'from-green-600 via-slate-900 to-red-600', group: 'regional' },
  { id: 'japan', name: 'Japan', description: 'Sakura blossom rose & midnight ink', swatch: 'from-rose-500 to-pink-300', group: 'regional' },
  { id: 'france', name: 'France', description: 'Royal bleu, slate & tricolor crimson', swatch: 'from-blue-600 via-slate-200 to-red-500', group: 'regional' },
  { id: 'germany', name: 'Germany', description: 'Amber gold, charcoal & crimson dusk', swatch: 'from-slate-900 via-red-600 to-amber-400', group: 'regional' },
  { id: 'spain', name: 'Spain', description: 'Warm terracotta orange & sunlit gold', swatch: 'from-orange-600 to-yellow-400', group: 'regional' },
  { id: 'turkey', name: 'Turkey', description: 'Crescent rose-crimson & warm slate', swatch: 'from-rose-600 to-red-400', group: 'regional' },
  { id: 'usa', name: 'United States', description: 'Liberty electric blue & crimson highlights', swatch: 'from-blue-600 via-slate-200 to-red-600', group: 'regional' },
  { id: 'uk', name: 'United Kingdom', description: 'Royal indigo blue & heritage rose', swatch: 'from-blue-700 via-slate-200 to-rose-600', group: 'regional' },
  { id: 'brazil', name: 'Brazil', description: 'Tropical emerald green & solar yellow', swatch: 'from-green-500 to-yellow-400', group: 'regional' },
  { id: 'china', name: 'China', description: 'Imperial vermilion red & lantern gold', swatch: 'from-red-600 to-amber-500', group: 'regional' },
  { id: 'korea', name: 'Korea', description: 'Taeguk crimson, cobalt blue & midnight', swatch: 'from-red-500 to-blue-500', group: 'regional' },
];

const CATEGORIES = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'profile', label: 'Profile', icon: Palette },
  { id: 'security', label: 'Security', icon: Shield },
  { id: 'privacy', label: 'Privacy', icon: Lock },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'appearance', label: 'Appearance', icon: Monitor },
  { id: 'language', label: 'Language', icon: Globe },
  { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { id: 'messaging', label: 'Messaging', icon: MessageSquare },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'communities', label: 'Communities', icon: Hash },
  { id: 'gaming', label: 'Gaming', icon: Gamepad2 },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'connected', label: 'Connected Apps', icon: Link2 },
  { id: 'data', label: 'Data & Storage', icon: Database },
] as const;

type CategoryId = (typeof CATEGORIES)[number]['id'];

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function SettingsPage() {
  const {
    user,
    firebaseUser,
    wallet,
    routeSearch,
    navigate,
    language,
    setLanguage,
    colorMode,
    setColorMode,
    themePreset,
    setThemePreset,
    fontScale,
    setFontScale,
    reducedMotion,
    setReducedMotion,
    savePreferences,
    refreshMe,
    handleSignIn,
    handleSignOut,
    toast,
    t,
  } = useApp();

  const [section, setSection] = useState<CategoryId>('appearance');
  const [privacyPrefs, setPrivacyPrefs] = useState<Record<string, string | boolean>>({});
  const [isPrivate, setIsPrivate] = useState(false);

  // Security & session state
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [history, setHistory] = useState<LoginHistoryItem[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionBusyId, setSessionBusyId] = useState<number | 'others' | null>(null);
  const [authActionBusy, setAuthActionBusy] = useState<'verify' | 'reset' | null>(null);

  // Follow requests state
  const [followRequests, setFollowRequests] = useState<FollowRequestItem[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [requestBusyId, setRequestBusyId] = useState<number | null>(null);

  // Account soft-delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [accountBusy, setAccountBusy] = useState<'delete' | 'recover' | null>(null);

  // Part 10 Advanced Security state (Real TOTP 2FA, recovery codes, trusted devices, alerts, abuse report)
  const [secOverview, setSecOverview] = useState<{
    twoFactor: { isEnabled: boolean; method: string; enabledAt: string | null };
    remainingRecoveryCodes: number;
    trustedDevices: Array<{ id: number; deviceLabel: string; ipHint: string | null; lastUsedAt: string }>;
    securityNotifications: Array<{ id: number; eventType: string; message: string; isRead: boolean; createdAt: string }>;
    encryptionConfigured: boolean;
  } | null>(null);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUri: string; notice: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState<string[] | null>(null);
  const [abuseForm, setAbuseForm] = useState({ category: 'compromised_account', description: '' });
  const [exportingData, setExportingData] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const sParam = params.get('section');
    if (sParam && CATEGORIES.some((c) => c.id === sParam)) {
      setSection(sParam as CategoryId);
    }
  }, [routeSearch]);

  useEffect(() => {
    if (user?.privacyPrefs) setPrivacyPrefs(user.privacyPrefs);
    setIsPrivate(Boolean(user?.isPrivate));
  }, [user]);

  const loadSessions = useCallback(async () => {
    if (!user) {
      setSessions([]);
      setHistory([]);
      return;
    }
    setLoadingSessions(true);
    try {
      const res = await apiFetch<{ sessions: SessionItem[]; history: LoginHistoryItem[] }>(
        '/api/auth/sessions',
        {},
        true,
      );
      setSessions(res.sessions ?? []);
      setHistory(res.history ?? []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load active sessions.', 'error');
    } finally {
      setLoadingSessions(false);
    }
  }, [user, toast]);

  const loadFollowRequests = useCallback(async () => {
    if (!user) {
      setFollowRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const res = await apiFetch<{ requests: FollowRequestItem[] }>('/api/follow-requests', {}, true);
      setFollowRequests(res.requests ?? []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load follow requests.', 'error');
    } finally {
      setLoadingRequests(false);
    }
  }, [user, toast]);

  const loadSecurityOverview = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<NonNullable<typeof secOverview>>('/api/security/overview', {}, true);
      setSecOverview(res);
    } catch {
      // non-fatal
    }
  }, [user]);

  useEffect(() => {
    if (section === 'security' && user) {
      void loadSessions();
      void loadSecurityOverview();
    } else if (section === 'privacy' && user) {
      void loadFollowRequests();
    }
  }, [section, user, loadSessions, loadSecurityOverview, loadFollowRequests]);

  const updatePrivacy = async (key: string, value: string | boolean) => {
    const next = { ...privacyPrefs, [key]: value };
    setPrivacyPrefs(next);
    if (!user) {
      toast('Sign in to persist privacy settings.', 'info');
      return;
    }
    try {
      await apiFetch('/api/profile/me', {
        method: 'PATCH',
        body: JSON.stringify({ privacyPrefs: { [key]: value } }),
      }, true);
      await savePreferences({ privacyPrefs: next });
      toast('Privacy setting updated.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update privacy setting.', 'error');
    }
  };

  const togglePrivateAccount = async (checked: boolean) => {
    setIsPrivate(checked);
    if (!user) {
      toast('Sign in to change account privacy.', 'info');
      return;
    }
    try {
      await apiFetch('/api/profile/me', {
        method: 'PATCH',
        body: JSON.stringify({ isPrivate: checked }),
      }, true);
      await refreshMe();
      toast(
        checked
          ? 'Your account is now private. New followers must request access.'
          : 'Your account is now public.',
        'success',
      );
    } catch (err) {
      setIsPrivate(!checked);
      toast(err instanceof Error ? err.message : 'Failed to update account privacy.', 'error');
    }
  };

  const handleFollowRequestAction = async (id: number, action: 'accept' | 'reject') => {
    setRequestBusyId(id);
    try {
      await apiFetch(`/api/follow-requests/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }, true);
      setFollowRequests((prev) => prev.filter((r) => r.id !== id));
      toast(action === 'accept' ? 'Follow request accepted.' : 'Follow request declined.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not respond to request.', 'error');
    } finally {
      setRequestBusyId(null);
    }
  };

  const handleRevokeSession = async (id: number) => {
    setSessionBusyId(id);
    try {
      await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' }, true);
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, isActive: false } : s)));
      toast('Session revoked.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to revoke session.', 'error');
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleRevokeOthers = async () => {
    setSessionBusyId('others');
    try {
      await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST' }, true);
      setSessions((prev) => prev.map((s) => (s.isCurrent ? s : { ...s, isActive: false })));
      toast('All other active devices have been signed out.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to revoke other sessions.', 'error');
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleResendVerification = async () => {
    setAuthActionBusy('verify');
    try {
      await resendVerificationEmail();
      toast('Verification email sent. Check your inbox and spam folder.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send verification email.', 'error');
    } finally {
      setAuthActionBusy(null);
    }
  };

  const handleSendPasswordReset = async () => {
    const email = firebaseUser?.email || user?.email;
    if (!email) {
      toast('No email address found for this account.', 'error');
      return;
    }
    setAuthActionBusy('reset');
    try {
      await requestPasswordReset(email);
      toast(`Password reset link sent to ${email}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send password reset email.', 'error');
    } finally {
      setAuthActionBusy(null);
    }
  };

  const handleSoftDeleteAccount = async () => {
    setAccountBusy('delete');
    try {
      await apiFetch('/api/account/delete', { method: 'POST' }, true);
      setConfirmDelete(false);
      toast('Your account has been deactivated and all sessions revoked.', 'info');
      await handleSignOut();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not deactivate account.', 'error');
    } finally {
      setAccountBusy(null);
    }
  };

  const handleRecoverAccount = async () => {
    setAccountBusy('recover');
    try {
      await apiFetch('/api/account/recover', { method: 'POST' }, true);
      await refreshMe();
      toast('Your account has been recovered and restored.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not recover account.', 'error');
    } finally {
      setAccountBusy(null);
    }
  };

  const applyTheme = async (id: ThemePreset) => {
    await setThemePreset(id);
    toast('Theme preset applied.', 'success');
  };

  const handleStartTotpSetup = async () => {
    try {
      const res = await apiFetch<{ secret: string; otpauthUri: string; notice: string }>('/api/security/2fa/setup', { method: 'POST' }, true);
      setTotpSetup(res);
      setGeneratedCodes(null);
      toast('Scan or enter the TOTP secret in your authenticator app.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start 2FA setup.', 'error');
    }
  };

  const handleVerifyTotp = async () => {
    try {
      const res = await apiFetch<{ enabled: boolean; recoveryCodes: string[] }>(
        '/api/security/2fa/verify',
        { method: 'POST', body: JSON.stringify({ code: totpCode.trim() }) },
        true,
      );
      setTotpSetup(null);
      setTotpCode('');
      setGeneratedCodes(res.recoveryCodes ?? []);
      toast('Two-factor authentication enabled! Save your recovery codes.', 'success');
      await loadSecurityOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Invalid 6-digit code.', 'error');
    }
  };

  const handleDisableTotp = async () => {
    try {
      await apiFetch(
        '/api/security/2fa/disable',
        { method: 'POST', body: JSON.stringify({ code: disableCode.trim() }) },
        true,
      );
      setDisableCode('');
      setGeneratedCodes(null);
      toast('Two-factor authentication disabled.', 'info');
      await loadSecurityOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not disable 2FA. Check your code.', 'error');
    }
  };

  const handleTrustCurrentDevice = async () => {
    try {
      await apiFetch(
        '/api/security/trusted-devices',
        { method: 'POST', body: JSON.stringify({ deviceLabel: navigator.userAgent.slice(0, 64) || 'Browser Device' }) },
        true,
      );
      toast('Current device added to trusted devices.', 'success');
      await loadSecurityOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not trust device.', 'error');
    }
  };

  const handleRemoveTrustedDevice = async (id: number) => {
    try {
      await apiFetch(`/api/security/trusted-devices/${id}`, { method: 'DELETE' }, true);
      toast('Trusted device removed.', 'info');
      await loadSecurityOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove device.', 'error');
    }
  };

  const handleMarkSecNotifsRead = async () => {
    try {
      await apiFetch('/api/security/notifications/read-all', { method: 'POST' }, true);
      await loadSecurityOverview();
      toast('All security alerts marked read.', 'success');
    } catch {
      // ignore
    }
  };

  const handleSubmitAbuseReport = async () => {
    try {
      await apiFetch(
        '/api/security/report-abuse',
        { method: 'POST', body: JSON.stringify({ category: abuseForm.category, description: abuseForm.description.trim() }) },
        true,
      );
      setAbuseForm({ ...abuseForm, description: '' });
      toast('Security report filed with the incident team.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Please describe the security concern.', 'error');
    }
  };

  const handleExportMyData = async () => {
    setExportingData(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/security/export-data', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Export request failed.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ayt-mnich-data-export-${user?.username || 'account'}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Personal data export downloaded.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not export data.', 'error');
    } finally {
      setExportingData(false);
    }
  };

  const activeSessionsCount = sessions.filter((s) => s.isActive).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.settings}
        subtitle="Organized across 16 configuration categories. Changes sync to PostgreSQL when signed in."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Sidebar */}
        <aside className="lg:col-span-3">
          <div className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0 lg:sticky lg:top-20">
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = section === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSection(cat.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-start transition-colors ${
                    active
                      ? 'bg-violet-600/15 text-violet-700 dark:text-white border border-violet-500/30 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Settings Panel */}
        <div className="lg:col-span-9 space-y-6">
          {section === 'appearance' && (
            <section className="rounded-2xl ayt-surface p-6 space-y-5">
              <h2 className="font-display text-base font-bold">Color Mode & Theme Preset</h2>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setColorMode('dark')}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border ${
                    colorMode === 'dark' ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Moon className="w-4 h-4" /> Dark Mode
                </button>
                <button
                  type="button"
                  onClick={() => setColorMode('light')}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2 border ${
                    colorMode === 'light' ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Sun className="w-4 h-4" /> Light Mode
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyTheme(preset.id)}
                    className={`p-4 rounded-xl border text-start transition-colors ${
                      themePreset === preset.id ? 'border-violet-500 bg-violet-500/10' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className={`h-6 w-full rounded-lg bg-gradient-to-r ${preset.swatch} mb-3`} />
                    <div className="text-sm font-semibold">{preset.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{preset.description}</div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {section === 'language' && (
            <section className="rounded-2xl ayt-surface p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Language & Layout Direction</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => {
                  const info = LANGUAGE_LABELS[code];
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`p-4 rounded-xl border text-start transition-colors ${
                        language === code ? 'border-violet-500 bg-violet-500/15' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="text-sm font-semibold">{info.native}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {info.label} · {info.dir.toUpperCase()}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {section === 'accessibility' && (
            <section className="rounded-2xl ayt-surface p-6 space-y-5">
              <div className="flex items-center gap-2">
                <Type className="w-4 h-4 text-violet-500" />
                <h2 className="font-display text-base font-bold">Typography & Accessibility</h2>
              </div>
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500">Interface Font Scale</div>
                <div className="flex flex-wrap gap-2">
                  {(['compact', 'normal', 'large'] as FontScale[]).map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => setFontScale(scale)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold capitalize border ${
                        fontScale === scale ? 'border-violet-500 bg-violet-500/15' : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {scale}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
                <div>
                  <div className="text-sm font-semibold">Reduced Motion</div>
                  <div className="text-xs text-slate-500">Minimize transitions and animated visual effects across the app.</div>
                </div>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                  className="w-5 h-5 accent-violet-600 rounded"
                />
              </label>
            </section>
          )}

          {section === 'security' && (
            <div className="space-y-5">
              {!user ? (
                <section className="rounded-2xl ayt-surface p-6 space-y-3">
                  <h2 className="font-display text-base font-bold">Security & Sessions</h2>
                  <p className="text-xs text-slate-500">Sign in to verify your email, send password resets, review login history, and manage active devices.</p>
                  <button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                    {t.signIn}
                  </button>
                </section>
              ) : (
                <>
                  {/* Email verification & password reset */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-5">
                    <div className="flex items-center gap-2">
                      <MailCheck className="w-4 h-4 text-violet-500" />
                      <h2 className="font-display text-base font-bold">Verification & Password Recovery</h2>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <span>Email Verification</span>
                          <span className="text-xs font-medium text-slate-500">·</span>
                          {firebaseUser?.emailVerified ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5" /> Unverified
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">{firebaseUser?.email || user.email}</p>
                      </div>
                      {!firebaseUser?.emailVerified && (
                        <button
                          type="button"
                          disabled={authActionBusy !== null}
                          onClick={handleResendVerification}
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-700 dark:text-violet-300 hover:bg-violet-500/10 whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {authActionBusy === 'verify' ? 'Sending...' : 'Resend Verification'}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <KeyRound className="w-4 h-4 text-slate-400" />
                          <span>Password Reset</span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Send a secure password reset email managed by Firebase Auth. Passwords are never stored in PostgreSQL.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={authActionBusy !== null}
                        onClick={handleSendPasswordReset}
                        className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800/70 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        {authActionBusy === 'reset' ? 'Sending...' : 'Send Reset Link'}
                      </button>
                    </div>
                  </section>

                  {/* Active Sessions */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-base font-bold flex items-center gap-2">
                          <Laptop className="w-4 h-4 text-violet-500" />
                          Active Sessions & Devices
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono-tabular">{activeSessionsCount}</span> active session{activeSessionsCount === 1 ? '' : 's'} tracked for your account.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={loadSessions}
                          disabled={loadingSessions}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          title="Refresh sessions"
                        >
                          <RefreshCw className={`w-4 h-4 ${loadingSessions ? 'animate-spin' : ''}`} />
                        </button>
                        {sessions.some((s) => s.isActive && !s.isCurrent) && (
                          <button
                            type="button"
                            disabled={sessionBusyId === 'others'}
                            onClick={handleRevokeOthers}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30 hover:bg-red-500/10 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            {sessionBusyId === 'others' ? 'Revoking...' : 'Revoke All Other Devices'}
                          </button>
                        )}
                      </div>
                    </div>

                    {loadingSessions && sessions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">Loading active sessions...</div>
                    ) : sessions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">No recorded sessions yet.</div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                        {sessions.map((s) => (
                          <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold flex flex-wrap items-center gap-1.5">
                                <span>{s.deviceLabel}</span>
                                {s.isCurrent && (
                                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">· This device</span>
                                )}
                                {!s.isActive && (
                                  <span className="text-xs font-medium text-slate-500">· Revoked</span>
                                )}
                                {s.isSuspicious && (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                                    · <ShieldAlert className="w-3.5 h-3.5" /> New device alert
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                                {s.ipHint || 'Unknown IP'} · Active {formatShortTime(s.lastActiveAt)}
                              </div>
                            </div>
                            {s.isActive && !s.isCurrent && (
                              <button
                                type="button"
                                disabled={sessionBusyId === s.id}
                                onClick={() => handleRevokeSession(s.id)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30 hover:bg-red-500/10 whitespace-nowrap shrink-0 self-start sm:self-center disabled:opacity-50"
                              >
                                {sessionBusyId === s.id ? 'Revoking...' : 'Revoke'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Login History */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-4">
                    <h2 className="font-display text-base font-bold">Recent Login History</h2>
                    {history.length === 0 ? (
                      <p className="text-xs text-slate-500">No sign-in events recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-72 overflow-y-auto pe-1">
                        {history.map((h) => (
                          <div key={h.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                <span className="truncate">{h.deviceLabel}</span>
                                {h.isSuspicious && (
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold whitespace-nowrap">· Suspicious</span>
                                )}
                              </div>
                              <div className="text-slate-500 mt-0.5 capitalize">
                                {h.method} · {h.ipHint || 'Unknown IP'}
                              </div>
                            </div>
                            <span className="text-slate-500 font-mono-tabular whitespace-nowrap shrink-0">
                              {formatShortTime(h.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Real RFC 6238 TOTP Two-Factor Authentication & Recovery Codes */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-bold">Two-Factor Authentication (TOTP)</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Real RFC 6238 authenticator app 2FA encrypted at rest (AES-256-GCM) with scrypt-hashed single-use recovery codes.
                        </p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-md text-xs font-semibold ${secOverview?.twoFactor.isEnabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}>
                        {secOverview?.twoFactor.isEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>

                    {secOverview && !secOverview.encryptionConfigured && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
                        Note: <code>TOTP_ENCRYPTION_KEY</code> is not set in server env; an ephemeral key is active for this session. Configure a persistent key in production.
                      </div>
                    )}

                    {!secOverview?.twoFactor.isEnabled ? (
                      !totpSetup ? (
                        <button type="button" onClick={handleStartTotpSetup} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                          Set Up Authenticator App (2FA)
                        </button>
                      ) : (
                        <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                          <p className="text-slate-600 dark:text-slate-300">{totpSetup.notice}</p>
                          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono break-all">
                            <span className="flex-1">{totpSetup.secret}</span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(totpSetup.secret);
                                toast('Secret copied.', 'success');
                              }}
                              className="p-1.5 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
                              title="Copy secret"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={totpCode}
                              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                              placeholder="Enter 6-digit code"
                              className="h-9 px-3 rounded-lg bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono"
                            />
                            <button type="button" onClick={handleVerifyTotp} className="ayt-btn-primary px-4 h-9 rounded-lg font-semibold">
                              Verify &amp; Enable
                            </button>
                            <button type="button" onClick={() => setTotpSetup(null)} className="px-3 h-9 rounded-lg border border-slate-300 dark:border-slate-700">
                              Cancel
                            </button>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/25 space-y-3 text-xs">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Remaining recovery codes: <span className="font-mono-tabular">{secOverview.remainingRecoveryCodes}</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={disableCode}
                            onChange={(e) => setDisableCode(e.target.value)}
                            placeholder="6-digit code or recovery code"
                            className="h-9 px-3 rounded-lg bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono"
                          />
                          <button type="button" onClick={handleDisableTotp} className="px-3.5 h-9 rounded-lg text-red-600 dark:text-red-400 border border-red-400/40 font-semibold hover:bg-red-500/10">
                            Disable 2FA
                          </button>
                        </div>
                      </div>
                    )}

                    {generatedCodes && generatedCodes.length > 0 && (
                      <div className="p-4 rounded-xl bg-violet-500/10 border border-violet-500/35 space-y-2 text-xs">
                        <div className="font-bold">Save These Single-Use Recovery Codes Now</div>
                        <p className="text-slate-500">They are stored only as scrypt hashes and will not be shown again.</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono font-semibold pt-1">
                          {generatedCodes.map((c) => (
                            <div key={c} className="px-2.5 py-1.5 rounded bg-white dark:bg-[#0c1222] text-center border border-slate-200 dark:border-slate-800">{c}</div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(generatedCodes.join('\n'));
                            toast('Recovery codes copied.', 'success');
                          }}
                          className="mt-2 px-3 py-1.5 rounded-lg ayt-btn-primary font-semibold inline-flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" /> Copy All Codes
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
                        <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Active Sign-In Methods</div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">Email &amp; Password · Google Sign-In · TOTP 2FA</p>
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-[#080d1a]">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">Pending External OAuth Keys</div>
                        <p className="text-xs text-slate-500 mt-1">Discord · GitHub · Apple (configure keys in Firebase Console)</p>
                      </div>
                    </div>
                  </section>

                  {/* Trusted Devices & Security Alerts */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold">Trusted Devices</h2>
                      <button type="button" onClick={handleTrustCurrentDevice} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300">
                        Trust This Device
                      </button>
                    </div>
                    {(secOverview?.trustedDevices ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">No trusted devices registered yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800/80 text-xs">
                        {(secOverview?.trustedDevices ?? []).map((d) => (
                          <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{d.deviceLabel}</div>
                              <div className="text-slate-500 font-mono-tabular">{d.ipHint || 'Unknown IP'} · {formatShortTime(d.lastUsedAt)}</div>
                            </div>
                            <button type="button" onClick={() => handleRemoveTrustedDevice(d.id)} className="text-red-500 hover:underline shrink-0">Remove</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl ayt-surface p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold">Security Alerts</h2>
                      <button type="button" onClick={handleMarkSecNotifsRead} className="text-xs text-violet-500 hover:underline">Mark all read</button>
                    </div>
                    {(secOverview?.securityNotifications ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">No security alerts on your account.</p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800/80 text-xs max-h-56 overflow-y-auto">
                        {(secOverview?.securityNotifications ?? []).map((n) => (
                          <div key={n.id} className="py-2">
                            <div className="font-semibold">{n.eventType} {!n.isRead && <span className="text-violet-500">· New</span>}</div>
                            <div className="text-slate-500">{n.message} · {formatShortTime(n.createdAt)}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Compromised Account / Security Abuse Report */}
                  <section className="rounded-2xl ayt-surface p-6 space-y-3">
                    <h2 className="font-display text-base font-bold">Report Compromised Account or Abuse</h2>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={abuseForm.category}
                        onChange={(e) => setAbuseForm({ ...abuseForm, category: e.target.value })}
                        className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                      >
                        <option value="compromised_account">Compromised Account</option>
                        <option value="phishing">Phishing / Scam</option>
                        <option value="harassment">Harassment / Threats</option>
                        <option value="vulnerability">Security Vulnerability</option>
                      </select>
                      <input
                        type="text"
                        value={abuseForm.description}
                        onChange={(e) => setAbuseForm({ ...abuseForm, description: e.target.value })}
                        placeholder="Describe what happened for incident responders…"
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                      />
                      <button type="button" onClick={handleSubmitAbuseReport} className="px-4 h-9 rounded-lg bg-amber-600 text-white text-xs font-semibold">
                        Submit Report
                      </button>
                    </div>
                  </section>
                </>
              )}
            </div>
          )}

          {section === 'privacy' && (
            <div className="space-y-5">
              <section className="rounded-2xl ayt-surface p-6 space-y-5">
                <h2 className="font-display text-base font-bold">Privacy Controls</h2>
                <div className="space-y-4">
                  <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold flex items-center gap-2">
                        <Lock className="w-4 h-4 text-violet-500" />
                        Private Account
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        When enabled, new followers must send a request before seeing your private tabs, posts, or activity.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => togglePrivateAccount(e.target.checked)}
                      className="w-5 h-5 accent-violet-600 rounded shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold">Profile Visibility</div>
                      <div className="text-xs text-slate-500">Choose who can view your profile details and posts.</div>
                    </div>
                    <select
                      value={String(privacyPrefs.profileVisibility ?? 'public')}
                      onChange={(e) => updatePrivacy('profileVisibility', e.target.value)}
                      className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      <option value="public">Public</option>
                      <option value="friends">Friends Only</option>
                      <option value="private">Private</option>
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-sm font-semibold">Followers List Visibility</div>
                      <div className="text-xs text-slate-500">Control who can browse your followers and following counts.</div>
                    </div>
                    <select
                      value={String(privacyPrefs.followersVisibility ?? 'public')}
                      onChange={(e) => updatePrivacy('followersVisibility', e.target.value)}
                      className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      <option value="public">Public</option>
                      <option value="friends">Friends Only</option>
                      <option value="private">Only Me</option>
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-sm font-semibold">Friends List Visibility</div>
                      <div className="text-xs text-slate-500">Choose who can see your connected friends.</div>
                    </div>
                    <select
                      value={String(privacyPrefs.friendsVisibility ?? 'public')}
                      onChange={(e) => updatePrivacy('friendsVisibility', e.target.value)}
                      className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                    >
                      <option value="public">Public</option>
                      <option value="friends">Friends Only</option>
                      <option value="private">Only Me</option>
                    </select>
                  </label>

                  {[
                    { key: 'showOnlineStatus', label: 'Show Online Status', desc: 'Let other members see your online/idle/busy presence badge.' },
                    { key: 'showGamingActivity', label: 'Show Self-Declared Gaming Activity', desc: 'Display your current playing status on Gaming and Home Dashboard.' },
                    { key: 'allowDirectMessages', label: 'Allow Direct Messages', desc: 'Let members start new real-time chat threads with you.' },
                    { key: 'allowFriendRequests', label: 'Allow Friend Requests', desc: 'Accept incoming friend invitations from other members.' },
                  ].map((opt) => (
                    <label key={opt.key} className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
                      <div>
                        <div className="text-sm font-semibold">{opt.label}</div>
                        <div className="text-xs text-slate-500">{opt.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={privacyPrefs[opt.key] !== false}
                        onChange={(e) => updatePrivacy(opt.key, e.target.checked)}
                        className="w-5 h-5 accent-violet-600 rounded shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </section>

              {/* Pending Follow Requests */}
              {user && (
                <section className="rounded-2xl ayt-surface p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold">Pending Follow Requests</h2>
                      <p className="text-xs text-slate-500">Approve or decline members requesting to follow your private profile.</p>
                    </div>
                    <button
                      type="button"
                      onClick={loadFollowRequests}
                      disabled={loadingRequests}
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      title="Refresh requests"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingRequests ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  {loadingRequests && followRequests.length === 0 ? (
                    <div className="py-4 text-xs text-slate-500">Checking requests...</div>
                  ) : followRequests.length === 0 ? (
                    <div className="py-4 text-xs text-slate-500">No pending follow requests.</div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                      {followRequests.map((req) => (
                        <div key={req.id} className="py-3 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/profile/${req.username}`)}
                            className="flex items-center gap-3 min-w-0 text-start"
                          >
                            <Avatar name={req.displayName} src={req.avatarUrl} size="sm" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">{req.displayName}</div>
                              <div className="text-xs text-slate-500 truncate">@{req.username}</div>
                            </div>
                          </button>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={requestBusyId === req.id}
                              onClick={() => handleFollowRequestAction(req.id, 'accept')}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold ayt-btn-primary inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" /> Accept
                            </button>
                            <button
                              type="button"
                              disabled={requestBusyId === req.id}
                              onClick={() => handleFollowRequestAction(req.id, 'reject')}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" /> Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {section === 'account' && (
            <div className="space-y-5">
              <section className="rounded-2xl ayt-surface p-6 space-y-4">
                <h2 className="font-display text-base font-bold">Account Session</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {user ? `Signed in as ${user.displayName} (${user.email}) · @${user.username} · Role: ${user.role.replace('_', ' ')}` : 'Browsing as guest.'}
                </p>
                {user ? (
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => navigate('/profile')}
                      className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
                    >
                      View My Profile
                    </button>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="px-4 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30 hover:bg-red-500/10 whitespace-nowrap"
                    >
                      {t.signOut}
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                    {t.signIn}
                  </button>
                )}
              </section>

              {user && (
                <section className="rounded-2xl ayt-surface p-6 space-y-4 border border-red-500/20">
                  {user.deletedAt ? (
                    <>
                      <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                        <RotateCcw className="w-4 h-4" />
                        <h2 className="font-display text-base font-bold">Recover Deactivated Account</h2>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Your account is currently deactivated since {formatShortTime(user.deletedAt)}. Restore it to make your profile visible again and return online.
                      </p>
                      <button
                        type="button"
                        disabled={accountBusy === 'recover'}
                        onClick={handleRecoverAccount}
                        className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {accountBusy === 'recover' ? 'Recovering...' : 'Recover Account'}
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                        <Trash2 className="w-4 h-4" />
                        <h2 className="font-display text-base font-bold">Deactivate Account (Soft Delete)</h2>
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Hides your profile from other members, sets your status offline, and revokes all active device sessions. Your records remain safely retained so you can recover the account later.
                      </p>
                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="px-4 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30 hover:bg-red-500/10 whitespace-nowrap"
                        >
                          Deactivate My Account
                        </button>
                      ) : (
                        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 space-y-3">
                          <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                            Are you sure? You will be signed out across all devices immediately.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={accountBusy === 'delete'}
                              onClick={handleSoftDeleteAccount}
                              className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {accountBusy === 'delete' ? 'Deactivating...' : 'Confirm Deactivation'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(false)}
                              className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </div>
          )}

          {section === 'profile' && (
            <section className="rounded-2xl ayt-surface p-6 space-y-3">
              <h2 className="font-display text-base font-bold">Profile Customization</h2>
              <p className="text-xs text-slate-500">Edit your display name, bio, avatar, banner, composable design theme, social links, and favorite games with live preview.</p>
              <button type="button" onClick={() => navigate('/profile?tab=edit')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                Open Profile Editor
              </button>
            </section>
          )}

          {section === 'wallet' && (
            <section className="rounded-2xl ayt-surface p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Wallet & Ledger</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">
                  <div className="text-xs text-slate-500">AYT Coins</div>
                  <div className="font-mono-tabular text-2xl font-bold">{(wallet?.aytCoins ?? 0).toLocaleString()}</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">
                  <div className="text-xs text-slate-500">Diamonds</div>
                  <div className="font-mono-tabular text-2xl font-bold">{(wallet?.diamonds ?? 0).toLocaleString()}</div>
                </div>
              </div>
              <button type="button" onClick={() => navigate('/library?tab=wallet')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                View Transaction History
              </button>
            </section>
          )}

          {['notifications', 'messaging', 'friends', 'communities', 'gaming', 'marketplace', 'connected', 'data'].includes(section) && (
            <section className="rounded-2xl ayt-surface p-6 space-y-3">
              <h2 className="font-display text-base font-bold capitalize">{section.replace('_', ' ')} Preferences</h2>
              {section === 'notifications' && (
                <label className="flex items-center justify-between gap-4 pt-2 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold">In-App Live Alerts</div>
                    <div className="text-xs text-slate-500">Receive real-time WebSocket toast notifications for messages, follow requests, and security alerts.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={privacyPrefs.liveAlerts !== false}
                    onChange={(e) => updatePrivacy('liveAlerts', e.target.checked)}
                    className="w-5 h-5 accent-violet-600 rounded"
                  />
                </label>
              )}
              {section === 'messaging' && (
                <button type="button" onClick={() => navigate('/messages')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                  Open Direct Messages
                </button>
              )}
              {section === 'friends' && (
                <button type="button" onClick={() => navigate('/friends')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                  Manage Friends & Blocked Users
                </button>
              )}
              {section === 'communities' && (
                <button type="button" onClick={() => navigate('/communities?tab=mine')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                  Manage My Communities
                </button>
              )}
              {section === 'gaming' && (
                <button type="button" onClick={() => navigate('/gaming')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                  Open Gaming Hub
                </button>
              )}
              {section === 'marketplace' && (
                <button type="button" onClick={() => navigate('/marketplace?tab=orders')} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">
                  View Orders & Seller Dashboard
                </button>
              )}
              {(section === 'connected' || section === 'data') && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {section === 'connected' &&
                      'Google Sign-In is active. External gaming and social OAuth connections (Discord, GitHub, Apple, Steam, Riot, Epic) require provider credentials in the Firebase Console and are not faked.'}
                    {section === 'data' &&
                      'All platform data is stored in Cloud SQL PostgreSQL. You can download a GDPR-style JSON export of your account data (excluding secrets and tokens) or deactivate your account from the Account tab.'}
                  </p>
                  {section === 'data' && user && (
                    <button
                      type="button"
                      disabled={exportingData}
                      onClick={handleExportMyData}
                      className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportingData ? 'Preparing Export…' : 'Download My Data (JSON)'}
                    </button>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
