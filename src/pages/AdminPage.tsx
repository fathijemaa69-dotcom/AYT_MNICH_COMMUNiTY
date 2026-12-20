import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Coins,
  Crown,
  Download,
  FileText,
  Globe,
  Headphones,
  Layers,
  Lock,
  Megaphone,
  RefreshCw,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  Store,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch, getIdToken } from '../lib/firebase.ts';
import { EmptyState, PageHeader } from '../components/ui/Primitives.tsx';
import { AdminSubscriptionsPanel } from '../components/admin/AdminSubscriptionsPanel.tsx';

type AdminTab =
  | 'overview'
  | 'users'
  | 'moderation'
  | 'servers'
  | 'marketplace'
  | 'economy'
  | 'subscriptions'
  | 'analytics'
  | 'health'
  | 'security'
  | 'audit'
  | 'notifications'
  | 'ads'
  | 'translations'
  | 'automation'
  | 'support'
  | 'roles'
  | 'settings';

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof Shield }> = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'moderation', label: 'Moderation & Appeals', icon: ShieldAlert },
  { id: 'servers', label: 'Servers', icon: Server },
  { id: 'marketplace', label: 'Marketplace Admin', icon: Store },
  { id: 'economy', label: 'Economy', icon: Coins },
  { id: 'subscriptions', label: 'Subscriptions & Billing', icon: Crown },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'health', label: 'System Health', icon: Activity },
  { id: 'security', label: 'Security & Incidents', icon: Shield },
  { id: 'audit', label: 'Audit Logs', icon: FileText },
  { id: 'notifications', label: 'System Alerts', icon: Bell },
  { id: 'ads', label: 'Ad Campaigns', icon: Megaphone },
  { id: 'translations', label: 'Translations', icon: Globe },
  { id: 'automation', label: 'Automation', icon: Bot },
  { id: 'support', label: 'Support Tickets', icon: Headphones },
  { id: 'roles', label: 'Roles & Permissions', icon: Lock },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
];

function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function AdminPage() {
  const { user, handleSignIn, toast } = useApp();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);

  // Tab data stores
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [modData, setModData] = useState<any | null>(null);
  const [serversList, setServersList] = useState<any[]>([]);
  const [marketData, setMarketData] = useState<any | null>(null);
  const [economyData, setEconomyData] = useState<any | null>(null);
  const [analyticsData, setAnalyticsData] = useState<any | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [healthData, setHealthData] = useState<any | null>(null);
  const [securityData, setSecurityData] = useState<any | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [sysNotifs, setSysNotifs] = useState<any[]>([]);
  const [adsList, setAdsList] = useState<any[]>([]);
  const [transKeys, setTransKeys] = useState<any[]>([]);
  const [autoData, setAutoData] = useState<any | null>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [activeTicket, setActiveTicket] = useState<{ ticket: any; messages: any[] } | null>(null);
  const [rolesData, setRolesData] = useState<any | null>(null);
  const [settingsList, setSettingsList] = useState<any[]>([]);

  // Form drafts
  const [announceForm, setAnnounceForm] = useState({ title: '', body: '', category: 'update', isPinned: false });
  const [econAdjust, setEconAdjust] = useState({ targetUserId: '', currency: 'coins' as 'coins' | 'diamonds', amount: 100, reason: '' });
  const [notifForm, setNotifForm] = useState({ title: '', message: '', severity: 'info', audience: 'all' });
  const [adForm, setAdForm] = useState({ title: '', sponsorName: '', placement: 'feed_card', destinationUrl: '' });
  const [transForm, setTransForm] = useState({ keyPath: '', locale: 'en', value: '' });
  const [ticketReply, setTicketReply] = useState('');
  const [newRoleForm, setNewRoleForm] = useState({ slug: '', name: '', description: '', hierarchyLevel: 40 });
  const [settingDrafts, setSettingDrafts] = useState<Record<string, string>>({});

  const isPrivileged = Boolean(user && ['super_admin', 'admin', 'moderator'].includes(user.role));

  const loadTab = useCallback(async () => {
    if (!isPrivileged || tab === 'subscriptions') return;
    setLoading(true);
    try {
      if (tab === 'overview') {
        const res = await apiFetch<any>('/api/admin/overview', {}, true);
        setOverview(res);
      } else if (tab === 'users') {
        const q = userSearch.trim() ? `?q=${encodeURIComponent(userSearch.trim())}` : '';
        const res = await apiFetch<{ users: any[] }>(`/api/admin/users${q}`, {}, true);
        setUsersList(res.users ?? []);
      } else if (tab === 'moderation') {
        const res = await apiFetch<any>('/api/admin/moderation', {}, true);
        setModData(res);
      } else if (tab === 'servers') {
        const res = await apiFetch<{ servers: any[] }>('/api/admin/servers', {}, true);
        setServersList(res.servers ?? []);
      } else if (tab === 'marketplace') {
        const res = await apiFetch<any>('/api/admin/marketplace', {}, true);
        setMarketData(res);
      } else if (tab === 'economy') {
        const res = await apiFetch<any>('/api/admin/economy', {}, true);
        setEconomyData(res);
      } else if (tab === 'analytics') {
        const res = await apiFetch<any>(`/api/admin/analytics?days=${analyticsDays}`, {}, true);
        setAnalyticsData(res);
      } else if (tab === 'health') {
        const res = await apiFetch<any>('/api/admin/health', {}, true);
        setHealthData(res);
      } else if (tab === 'security') {
        const res = await apiFetch<any>('/api/admin/security', {}, true);
        setSecurityData(res);
      } else if (tab === 'audit') {
        const res = await apiFetch<{ logs: any[] }>('/api/admin/audit-logs', {}, true);
        setAuditLogs(res.logs ?? []);
      } else if (tab === 'notifications') {
        const res = await apiFetch<{ notifications: any[] }>('/api/admin/notifications', {}, true);
        setSysNotifs(res.notifications ?? []);
      } else if (tab === 'ads') {
        const res = await apiFetch<{ campaigns: any[] }>('/api/admin/ads', {}, true);
        setAdsList(res.campaigns ?? []);
      } else if (tab === 'translations') {
        const res = await apiFetch<{ keys: any[] }>('/api/admin/translations', {}, true);
        setTransKeys(res.keys ?? []);
      } else if (tab === 'automation') {
        const res = await apiFetch<any>('/api/admin/automation', {}, true);
        setAutoData(res);
      } else if (tab === 'support') {
        const res = await apiFetch<{ tickets: any[] }>('/api/support/tickets', {}, true);
        setTickets(res.tickets ?? []);
      } else if (tab === 'roles') {
        const res = await apiFetch<any>('/api/admin/roles', {}, true);
        setRolesData(res);
      } else if (tab === 'settings') {
        const res = await apiFetch<{ settings: any[] }>('/api/admin/settings', {}, true);
        setSettingsList(res.settings ?? []);
        const drafts: Record<string, string> = {};
        for (const s of res.settings ?? []) drafts[s.key] = JSON.stringify(s.valueJson, null, 2);
        setSettingDrafts(drafts);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load admin section.', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, isPrivileged, userSearch, analyticsDays, toast]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  if (!user) {
    return (
      <EmptyState
        icon={Shield}
        title="Owner & Administration Console"
        description="Sign in with an authorized administrator account to govern users, moderation, economy, security, and platform settings."
        action={
          <button type="button" onClick={handleSignIn} className="ayt-btn-primary px-5 py-2.5 rounded-xl text-xs font-semibold">
            Sign in with Google
          </button>
        }
      />
    );
  }

  if (!isPrivileged) {
    return (
      <EmptyState
        icon={Lock}
        title="Restricted Administration Area"
        description={`Your current role (${user.role}) does not have administrative permissions. Access is enforced strictly on the server.`}
      />
    );
  }

  const downloadAnalyticsCsv = async () => {
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/analytics/export.csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('CSV export failed.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ayt-mnich-analytics.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Analytics CSV exported.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const userAction = async (userId: number, action: string, role?: string) => {
    try {
      await apiFetch(
        `/api/admin/users/${userId}/action`,
        {
          method: 'POST',
          body: JSON.stringify({ action, reason: `Admin action: ${action}`, ...(role ? { role } : {}) }),
        },
        true,
      );
      toast(`Applied "${action}" to user #${userId}.`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action denied or failed.', 'error');
    }
  };

  const publishAnnouncement = async () => {
    try {
      await apiFetch('/api/admin/announcements', { method: 'POST', body: JSON.stringify(announceForm) }, true);
      setAnnounceForm({ title: '', body: '', category: 'update', isPinned: false });
      toast('Announcement published.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to publish announcement.', 'error');
    }
  };

  const toggleModule = async (id: number, isEnabled: boolean) => {
    try {
      await apiFetch(`/api/admin/modules/${id}`, { method: 'PATCH', body: JSON.stringify({ isEnabled }) }, true);
      toast('Module status updated.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update module.', 'error');
    }
  };

  const resolveReport = async (id: number, status: 'reviewing' | 'resolved' | 'dismissed') => {
    try {
      await apiFetch(`/api/admin/moderation/reports/${id}/resolve`, { method: 'POST', body: JSON.stringify({ status, note: `Marked ${status} from admin console.` }) }, true);
      toast(`Report #${id} marked ${status}.`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update report.', 'error');
    }
  };

  const reviewAppeal = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/appeals/${id}`, { method: 'PATCH', body: JSON.stringify({ status, reviewNote: `Appeal ${status}.` }) }, true);
      toast(`Appeal #${id} ${status}.`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to review appeal.', 'error');
    }
  };

  const reviewSellerVerif = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/seller-verifications/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, true);
      toast(`Verification ${status}.`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update verification.', 'error');
    }
  };

  const submitEconomyAdjust = async () => {
    try {
      await apiFetch(
        '/api/admin/economy/adjust',
        {
          method: 'POST',
          body: JSON.stringify({
            targetUserId: Number(econAdjust.targetUserId),
            currency: econAdjust.currency,
            amount: Number(econAdjust.amount),
            reason: econAdjust.reason.trim(),
          }),
        },
        true,
      );
      setEconAdjust({ ...econAdjust, reason: '' });
      toast('Audited currency adjustment recorded.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Adjustment failed.', 'error');
    }
  };

  const updateSecurityEvent = async (id: number, status: 'investigating' | 'resolved') => {
    try {
      await apiFetch(`/api/admin/security/events/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, true);
      toast(`Security event #${id} updated.`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update event.', 'error');
    }
  };

  const sendSystemNotification = async () => {
    try {
      await apiFetch('/api/admin/notifications', { method: 'POST', body: JSON.stringify(notifForm) }, true);
      setNotifForm({ title: '', message: '', severity: 'info', audience: 'all' });
      toast('System notification broadcasted.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send notification.', 'error');
    }
  };

  const createAdCampaign = async () => {
    try {
      await apiFetch('/api/admin/ads', { method: 'POST', body: JSON.stringify(adForm) }, true);
      setAdForm({ title: '', sponsorName: '', placement: 'feed_card', destinationUrl: '' });
      toast('Sponsored campaign created (clearly labeled).', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create campaign.', 'error');
    }
  };

  const saveTranslation = async () => {
    try {
      await apiFetch('/api/admin/translations', { method: 'PUT', body: JSON.stringify(transForm) }, true);
      setTransForm({ keyPath: '', locale: 'en', value: '' });
      toast('Translation override saved.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save translation.', 'error');
    }
  };

  const toggleAutomation = async (id: number, isEnabled: boolean) => {
    try {
      await apiFetch(`/api/admin/automation/${id}`, { method: 'PATCH', body: JSON.stringify({ isEnabled }) }, true);
      toast('Automation rule updated.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to toggle rule.', 'error');
    }
  };

  const openTicket = async (id: number) => {
    try {
      const res = await apiFetch<{ ticket: any; messages: any[] }>(`/api/support/tickets/${id}`, {}, true);
      setActiveTicket(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open ticket.', 'error');
    }
  };

  const replyTicket = async () => {
    if (!activeTicket || !ticketReply.trim()) return;
    try {
      await apiFetch(`/api/support/tickets/${activeTicket.ticket.id}/messages`, { method: 'POST', body: JSON.stringify({ body: ticketReply.trim() }) }, true);
      setTicketReply('');
      await openTicket(activeTicket.ticket.id);
      toast('Support reply sent.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send reply.', 'error');
    }
  };

  const createCustomRole = async () => {
    try {
      await apiFetch('/api/admin/roles', { method: 'POST', body: JSON.stringify(newRoleForm) }, true);
      setNewRoleForm({ slug: '', name: '', description: '', hierarchyLevel: 40 });
      toast('Custom role created.', 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create role.', 'error');
    }
  };

  const savePlatformSetting = async (key: string) => {
    try {
      const parsedVal = JSON.parse(settingDrafts[key] || '{}');
      await apiFetch(`/api/admin/settings/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value: parsedVal }) }, true);
      toast(`Saved setting "${key}".`, 'success');
      await loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Invalid JSON or save failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Owner & Administration Console"
        subtitle={`Role: ${user.role.replace('_', ' ')} · Hierarchy-enforced RBAC, live PostgreSQL metrics, and immutable audit trails.`}
        action={
          <button
            type="button"
            onClick={loadTab}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3">
          <div className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0 lg:sticky lg:top-20">
            {ADMIN_TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-start transition-colors border ${
                    active
                      ? 'bg-violet-600/15 text-violet-700 dark:text-white border-violet-500/35 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9 space-y-5">
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Members', val: overview?.metrics?.members ?? 0 },
                  { label: 'Posts', val: overview?.metrics?.posts ?? 0 },
                  { label: 'Communities', val: overview?.metrics?.communities ?? 0 },
                  { label: 'Open Reports', val: overview?.metrics?.openReports ?? 0 },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-2xl ayt-surface p-4">
                    <div className="text-xs text-slate-500">{stat.label}</div>
                    <div className="text-2xl font-bold font-mono-tabular">{Number(stat.val).toLocaleString()}</div>
                  </div>
                ))}
              </div>

              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Publish Official Announcement</h2>
                <input type="text" value={announceForm.title} onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })} placeholder="Announcement title" className="w-full h-10 px-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <textarea rows={2} value={announceForm.body} onChange={(e) => setAnnounceForm({ ...announceForm, body: e.target.value })} placeholder="Message body…" className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={announceForm.isPinned} onChange={(e) => setAnnounceForm({ ...announceForm, isPinned: e.target.checked })} className="accent-violet-600" />
                    Pin to top
                  </label>
                  <button type="button" onClick={publishAnnouncement} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Publish</button>
                </div>
              </section>

              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Platform Module Registry</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(overview?.modules ?? []).map((m: any) => (
                    <div key={m.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{m.name}</div>
                        <div className="text-[11px] text-slate-500">Phase {m.phase} · {m.status}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleModule(m.id, !m.isEnabled)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ${
                          m.isEnabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'
                        }`}
                      >
                        {m.isEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === 'users' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              <div className="flex gap-2">
                <input type="text" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Filter by username or email…" className="flex-1 h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <button type="button" onClick={loadTab} className="ayt-btn-primary px-4 rounded-xl text-xs font-semibold">Search</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-start">
                      <th className="py-2 text-start">User</th>
                      <th className="py-2 text-start">Role</th>
                      <th className="py-2 text-start">Flags</th>
                      <th className="py-2 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5">
                          <div className="font-semibold">{u.displayName} <span className="text-slate-500">@{u.username}</span></div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-2.5 capitalize">{u.role}</td>
                        <td className="py-2.5">{u.isVerified ? 'Verified' : 'Standard'}{u.deletedAt ? ' · Suspended' : ''}</td>
                        <td className="py-2.5 text-end space-x-1 whitespace-nowrap">
                          <button type="button" onClick={() => userAction(u.id, u.isVerified ? 'unverify' : 'verify')} className="px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700">
                            {u.isVerified ? 'Unverify' : 'Verify'}
                          </button>
                          <button type="button" onClick={() => userAction(u.id, u.deletedAt ? 'restore' : 'suspend')} className="px-2 py-1 rounded-md border border-amber-500/40 text-amber-500">
                            {u.deletedAt ? 'Restore' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'moderation' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/5 px-4 py-2.5 text-xs text-cyan-700 dark:text-cyan-300">
                {modData?.privacyNotice || 'Private messages and private server content are never browsable unless explicitly reported.'}
              </div>
              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Moderation Reports ({(modData?.reports ?? []).length})</h2>
                {(modData?.reports ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">Queue is clear.</p>
                ) : (
                  (modData?.reports ?? []).map((r: any) => (
                    <div key={r.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-bold">{r.targetType} #{r.targetId} · {r.reason}</div>
                        <div className="text-slate-500">{r.status} · {fmtDate(r.createdAt)}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => resolveReport(r.id, 'resolved')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white">Resolve</button>
                        <button type="button" onClick={() => resolveReport(r.id, 'dismissed')} className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700">Dismiss</button>
                      </div>
                    </div>
                  ))
                )}
              </section>
              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">User Appeals ({(modData?.appeals ?? []).length})</h2>
                {(modData?.appeals ?? []).map((a: any) => (
                  <div key={a.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold">{a.subject} — @{a.username}</div>
                      <div className="text-slate-500">{a.statement} ({a.status})</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => reviewAppeal(a.id, 'approved')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white">Approve</button>
                      <button type="button" onClick={() => reviewAppeal(a.id, 'rejected')} className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500">Reject</button>
                    </div>
                  </div>
                ))}
              </section>
            </div>
          )}

          {tab === 'servers' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-3">
              <h2 className="font-display text-sm font-bold">Servers &amp; Communities ({serversList.length})</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80 text-xs">
                {serversList.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{s.name} <span className="text-slate-500">({s.communityType})</span></div>
                      <div className="text-slate-500">{s.category} · {s.memberCount} members · {s.isPublic ? 'Public' : 'Private'}</div>
                    </div>
                    <span className="font-mono-tabular text-slate-400">#{s.id}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'marketplace' && (
            <div className="space-y-4">
              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Seller Verification Requests ({(marketData?.verifications ?? []).length})</h2>
                {(marketData?.verifications ?? []).map((v: any) => (
                  <div key={v.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold">User #{v.userId} · {v.status}</div>
                      <div className="text-slate-500">{v.statement || v.portfolioUrl || 'No statement'}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => reviewSellerVerif(v.id, 'approved')} className="px-2.5 py-1 rounded-md bg-emerald-600 text-white">Approve</button>
                      <button type="button" onClick={() => reviewSellerVerif(v.id, 'rejected')} className="px-2.5 py-1 rounded-md border border-rose-500/40 text-rose-500">Reject</button>
                    </div>
                  </div>
                ))}
              </section>
              <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Marketplace Snapshot</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 font-mono-tabular">
                  <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">Products: {(marketData?.products ?? []).length}</div>
                  <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">Stores: {(marketData?.stores ?? []).length}</div>
                  <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">Categories: {(marketData?.categories ?? []).length}</div>
                  <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">Payouts: {(marketData?.payouts ?? []).length}</div>
                </div>
              </section>
            </div>
          )}

          {tab === 'economy' && (
            <div className="space-y-4">
              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-sm font-bold">Audited Manual Currency Adjustment</h2>
                <p className="text-[11px] text-slate-500">All adjustments require a written reason and write immutable entries to both the currency ledger and admin audit log.</p>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input type="number" value={econAdjust.targetUserId} onChange={(e) => setEconAdjust({ ...econAdjust, targetUserId: e.target.value })} placeholder="Target User ID" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <select value={econAdjust.currency} onChange={(e) => setEconAdjust({ ...econAdjust, currency: e.target.value as 'coins' | 'diamonds' })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                    <option value="coins">AYT Coins</option>
                    <option value="diamonds">Diamonds</option>
                  </select>
                  <input type="number" value={econAdjust.amount} onChange={(e) => setEconAdjust({ ...econAdjust, amount: Number(e.target.value) })} placeholder="Amount (+/-)" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <input type="text" value={econAdjust.reason} onChange={(e) => setEconAdjust({ ...econAdjust, reason: e.target.value })} placeholder="Audit reason" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                </div>
                <button type="button" onClick={submitEconomyAdjust} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Apply Audited Adjustment</button>
              </section>
              <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Recent Coin Ledger Entries ({(economyData?.coinLedger ?? []).length})</h2>
                {(economyData?.coinLedger ?? []).slice(0, 15).map((e: any) => (
                  <div key={e.id} className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800/60">
                    <span>User #{e.userId} · {e.description}</span>
                    <span className="font-mono-tabular font-bold">{e.amount >= 0 ? `+${e.amount}` : e.amount}</span>
                  </div>
                ))}
              </section>
            </div>
          )}

          {tab === 'subscriptions' && (
            ['super_admin', 'admin'].includes(user.role) ? (
              <AdminSubscriptionsPanel />
            ) : (
              <EmptyState
                icon={Lock}
                title="Admin Billing Access Required"
                description="Only administrators and super administrators can view or modify subscription plans, billing analytics, coupons, refunds, and webhook logs."
              />
            )
          )}

          {tab === 'analytics' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <select value={analyticsDays} onChange={(e) => setAnalyticsDays(Number(e.target.value))} className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={90}>Last 90 days</option>
                    <option value={365}>Last 365 days</option>
                  </select>
                  <span className="text-xs text-slate-500">Live PostgreSQL counts</span>
                </div>
                <button type="button" onClick={downloadAnalyticsCsv} className="px-3.5 py-2 rounded-xl text-xs font-semibold ayt-btn-primary inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {Object.entries(analyticsData?.stats ?? {}).map(([k, v]) => (
                  <div key={k} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a]">
                    <div className="text-[11px] text-slate-500 capitalize">{k.replace(/_/g, ' ')}</div>
                    <div className="text-xl font-bold font-mono-tabular">{Number(v).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'health' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-3">
              <h2 className="font-display text-sm font-bold">Live Infrastructure Health</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(healthData?.services ?? []).map((s: any) => (
                  <div key={s.name} className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold">{s.name}</div>
                      <div className="text-slate-500">{s.detail}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md font-semibold uppercase text-[10px] ${
                      s.status === 'healthy' ? 'bg-emerald-500/15 text-emerald-500' : s.status === 'unavailable' ? 'bg-slate-500/15 text-slate-400' : 'bg-amber-500/15 text-amber-500'
                    }`}>
                      {s.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'security' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Failed Logins (7d)</div>
                  <div className="text-2xl font-bold font-mono-tabular">{securityData?.failedLogins7d ?? 0}</div>
                </div>
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">2FA Enabled Accounts</div>
                  <div className="text-2xl font-bold font-mono-tabular text-emerald-500">{securityData?.twoFactorEnabledAccounts ?? 0}</div>
                </div>
                <div className="rounded-2xl ayt-surface p-4">
                  <div className="text-xs text-slate-500">Active Admin Sessions</div>
                  <div className="text-2xl font-bold font-mono-tabular">{(securityData?.activeAdminSessions ?? []).length}</div>
                </div>
              </div>
              <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Security Configuration Posture</h2>
                {Object.entries(securityData?.configurationStatus ?? {}).map(([k, v]) => (
                  <div key={k} className="flex justify-between py-1.5 border-b border-slate-200 dark:border-slate-800/60">
                    <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="font-mono-tabular text-slate-500">{String(v)}</span>
                  </div>
                ))}
              </section>
              <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Security Events &amp; Incidents ({(securityData?.events ?? []).length})</h2>
                {(securityData?.events ?? []).map((ev: any) => (
                  <div key={ev.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold">{ev.eventType} · {ev.severity}</div>
                      <div className="text-slate-500">{ev.status} · {fmtDate(ev.createdAt)}</div>
                    </div>
                    {ev.status !== 'resolved' && (
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => updateSecurityEvent(ev.id, 'investigating')} className="px-2 py-1 rounded border border-amber-500/40 text-amber-500">Investigate</button>
                        <button type="button" onClick={() => updateSecurityEvent(ev.id, 'resolved')} className="px-2 py-1 rounded bg-emerald-600 text-white">Resolve</button>
                      </div>
                    )}
                  </div>
                ))}
              </section>
            </div>
          )}

          {tab === 'audit' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
              <h2 className="font-display text-sm font-bold">Immutable Admin Audit Logs ({auditLogs.length})</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70 max-h-[520px] overflow-y-auto">
                {auditLogs.map((l) => (
                  <div key={l.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold">{l.action} · {l.targetType} #{l.targetId}</div>
                      <div className="text-slate-500">{l.actorRole} · {l.reason || '—'}</div>
                    </div>
                    <span className="font-mono-tabular text-slate-400 shrink-0">{fmtDate(l.createdAt)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'notifications' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              <div className="space-y-2">
                <input type="text" value={notifForm.title} onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })} placeholder="Notification title" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <textarea rows={2} value={notifForm.message} onChange={(e) => setNotifForm({ ...notifForm, message: e.target.value })} placeholder="Message content…" className="w-full p-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <button type="button" onClick={sendSystemNotification} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Broadcast Alert</button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
                {sysNotifs.map((n) => (
                  <div key={n.id} className="py-2">
                    <div className="font-bold">{n.title} <span className="text-slate-500">({n.severity})</span></div>
                    <div className="text-slate-500">{n.message}</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'ads' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              <p className="text-xs text-slate-500">Sponsored campaigns are always explicitly labeled. Ad clicks never generate virtual currency rewards.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input type="text" value={adForm.title} onChange={(e) => setAdForm({ ...adForm, title: e.target.value })} placeholder="Campaign title" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <input type="text" value={adForm.sponsorName} onChange={(e) => setAdForm({ ...adForm, sponsorName: e.target.value })} placeholder="Sponsor name" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <input type="url" value={adForm.destinationUrl} onChange={(e) => setAdForm({ ...adForm, destinationUrl: e.target.value })} placeholder="https:// destination" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 sm:col-span-2" />
              </div>
              <button type="button" onClick={createAdCampaign} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Create Campaign</button>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
                {adsList.map((a) => (
                  <div key={a.id} className="py-2 flex justify-between">
                    <span><strong>{a.title}</strong> · {a.sponsorName}</span>
                    <span className="text-slate-500">{a.status}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'translations' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input type="text" value={transForm.keyPath} onChange={(e) => setTransForm({ ...transForm, keyPath: e.target.value })} placeholder="key.path" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <select value={transForm.locale} onChange={(e) => setTransForm({ ...transForm, locale: e.target.value })} className="h-9 px-2 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                  {['en', 'ar', 'fr', 'es', 'de', 'pt', 'tr', 'ja', 'ko', 'zh'].map((l) => (
                    <option key={l} value={l}>{l.toUpperCase()}</option>
                  ))}
                </select>
                <input type="text" value={transForm.value} onChange={(e) => setTransForm({ ...transForm, value: e.target.value })} placeholder="Localized value" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
              </div>
              <button type="button" onClick={saveTranslation} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Save Override</button>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
                {transKeys.map((k) => (
                  <div key={k.id} className="py-2 flex justify-between gap-2">
                    <span className="font-mono-tabular">{k.keyPath} ({k.locale})</span>
                    <span className="text-slate-500 truncate">{k.value}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {tab === 'automation' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
              <h2 className="font-display text-sm font-bold">Automation Rules</h2>
              {(autoData?.rules ?? []).map((r: any) => (
                <div key={r.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{r.name}</div>
                    <div className="text-slate-500">{r.description} · trigger: {r.triggerEvent}</div>
                  </div>
                  <button type="button" onClick={() => toggleAutomation(r.id, !r.isEnabled)} className={`px-3 py-1 rounded-md font-semibold ${r.isEnabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}>
                    {r.isEnabled ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))}
            </section>
          )}

          {tab === 'support' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <section className="md:col-span-5 rounded-2xl ayt-surface p-4 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Support Tickets ({tickets.length})</h2>
                {tickets.map((t) => (
                  <button key={t.id} type="button" onClick={() => openTicket(t.id)} className="w-full text-start p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] hover:border-violet-500/40 border border-transparent">
                    <div className="font-bold truncate">{t.subject}</div>
                    <div className="text-slate-500">{t.status} · {t.priority}</div>
                  </button>
                ))}
              </section>
              <section className="md:col-span-7 rounded-2xl ayt-surface p-4 space-y-3 text-xs">
                {!activeTicket ? (
                  <p className="text-slate-500 py-8 text-center">Select a ticket to read and reply.</p>
                ) : (
                  <>
                    <div className="font-bold text-sm">{activeTicket.ticket.subject}</div>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {activeTicket.messages.map((m) => (
                        <div key={m.id} className="p-2.5 rounded-lg bg-slate-100/70 dark:bg-[#080d1a]">
                          <div className="text-[11px] font-semibold text-violet-500">{m.senderRole || 'member'} · {fmtDate(m.createdAt)}</div>
                          <p>{m.body}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input type="text" value={ticketReply} onChange={(e) => setTicketReply(e.target.value)} placeholder="Reply to ticket…" className="flex-1 h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                      <button type="button" onClick={replyTicket} className="ayt-btn-primary px-4 rounded-lg font-semibold">Send</button>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {tab === 'roles' && (
            <div className="space-y-4">
              <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                <h2 className="font-display text-sm font-bold">Role Hierarchy ({(rolesData?.roles ?? []).length})</h2>
                {(rolesData?.roles ?? []).map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between py-2 border-b border-slate-200 dark:border-slate-800/70">
                    <div>
                      <div className="font-bold">{r.name} <span className="text-slate-500 font-mono-tabular">({r.slug})</span></div>
                      <div className="text-slate-500">{r.description}</div>
                    </div>
                    <span className="font-mono-tabular font-bold text-violet-500">Lv. {r.hierarchyLevel}</span>
                  </div>
                ))}
              </section>
              {user.role === 'super_admin' && (
                <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
                  <h3 className="font-bold">Create Custom Role</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input type="text" value={newRoleForm.slug} onChange={(e) => setNewRoleForm({ ...newRoleForm, slug: e.target.value })} placeholder="slug_name" className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                    <input type="text" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} placeholder="Role Name" className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                    <input type="number" min={1} max={89} value={newRoleForm.hierarchyLevel} onChange={(e) => setNewRoleForm({ ...newRoleForm, hierarchyLevel: Number(e.target.value) })} className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  </div>
                  <button type="button" onClick={createCustomRole} className="ayt-btn-primary px-4 py-2 rounded-xl font-semibold">Add Role</button>
                </section>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <section className="rounded-2xl ayt-surface p-5 space-y-4">
              {settingsList.map((s) => (
                <div key={s.key} className="space-y-2 pb-4 border-b border-slate-200 dark:border-slate-800/70">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold font-mono-tabular">{s.key}</div>
                    <button type="button" onClick={() => savePlatformSetting(s.key)} className="ayt-btn-primary px-3 py-1 rounded-lg text-xs font-semibold">Save JSON</button>
                  </div>
                  <textarea
                    rows={4}
                    value={settingDrafts[s.key] ?? '{}'}
                    onChange={(e) => setSettingDrafts((prev) => ({ ...prev, [s.key]: e.target.value }))}
                    className="w-full p-3 rounded-xl font-mono text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                  />
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
