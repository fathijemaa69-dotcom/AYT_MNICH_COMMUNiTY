import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Copy,
  Edit3,
  Hash,
  KeyRound,
  MessageSquare,
  Mic,
  MicOff,
  Pin,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { ChannelItem, ChannelMessage, CommunityItem } from '../types.ts';
import { Avatar, EmptyState, LoadingState, PageHeader, formatRelativeTime } from '../components/ui/Primitives.tsx';

interface RoleRow {
  id: number;
  name: string;
  color: string;
  permissions: string[];
  sortOrder: number;
}

interface InviteRow {
  id: number;
  code: string;
  usesCount: number;
  maxUses: number;
  singleUse: boolean;
  isRevoked: boolean;
  expiresAt: string | null;
}

interface ThreadRow {
  id: number;
  title: string;
  content: string;
  category: string;
  isPinned: boolean;
  repliesCount: number;
  createdAt: string;
  authorDisplayName: string;
  authorUsername: string;
}

interface VoiceParticipant {
  id: number;
  userId: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isMuted: boolean;
  isDeafened: boolean;
}

interface ModData {
  bans: Array<{ id: number; userId: number; username: string; displayName: string; reason: string }>;
  warnings: Array<{ id: number; userId: number; username: string; displayName: string; actionType: string; reason: string; createdAt: string }>;
  logs: Array<{ id: number; action: string; details: Record<string, unknown>; createdAt: string }>;
}

interface ExtendedServer extends CommunityItem {
  rules?: string | null;
  welcomeMessage?: string | null;
  language?: string;
  themeColor?: string;
}

interface ExtendedMsg extends ChannelMessage {
  isPinned?: boolean;
  reactionsJson?: Record<string, number[]>;
}

export function ServersPage() {
  const { user, handleSignIn, joinWsRoom, leaveWsRoom, subscribeWs, toast, t } = useApp();

  const [view, setView] = useState<'workspace' | 'discover'>('workspace');
  const [servers, setServers] = useState<ExtendedServer[]>([]);
  const [activeServerId, setActiveServerId] = useState<number | null>(null);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ExtendedMsg[]>([]);
  const [msgSearch, setMsgSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  const [editMsgText, setEditMsgText] = useState('');

  // Forums / threads
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [activeThread, setActiveThread] = useState<ThreadRow | null>(null);
  const [threadReplies, setThreadReplies] = useState<Array<{ id: number; content: string; authorDisplayName: string; createdAt: string }>>([]);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadContent, setNewThreadContent] = useState('');
  const [replyText, setReplyText] = useState('');

  // Voice presence
  const [voiceUsers, setVoiceUsers] = useState<VoiceParticipant[]>([]);
  const [inVoice, setInVoice] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceDeaf, setVoiceDeaf] = useState(false);

  // Discover filters
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverCat, setDiscoverCat] = useState('all');
  const [discoverLang, setDiscoverLang] = useState('all');
  const [inviteJoinCode, setInviteJoinCode] = useState('');

  // Right inspector / settings modal
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'overview' | 'roles' | 'invites' | 'moderation'>('overview');
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [modData, setModData] = useState<ModData | null>(null);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#8b5cf6');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'text' | 'announcement' | 'rules' | 'forum' | 'voice'>('text');
  const [showAddChannel, setShowAddChannel] = useState(false);

  // Create Server modal
  const [showCreateServer, setShowCreateServer] = useState(false);
  const [sName, setSName] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sCat, setSCat] = useState('gaming');
  const [sLang, setSLang] = useState<'en' | 'ar' | 'fr' | 'es'>('en');
  const [sRules, setSRules] = useState('');
  const [sWelcome, setSWelcome] = useState('');

  const [loading, setLoading] = useState(true);

  const loadServers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ type: 'all' });
      if (discoverCat !== 'all') qs.set('category', discoverCat);
      if (discoverLang !== 'all') qs.set('language', discoverLang);
      if (discoverQuery.trim()) qs.set('q', discoverQuery.trim());
      const res = await apiFetch<{ servers: ExtendedServer[] }>(`/api/servers/discover?${qs.toString()}`);
      setServers(res.servers ?? []);
      setActiveServerId((prev) => prev ?? res.servers?.[0]?.id ?? null);
    } catch {
      toast('Failed to load servers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [discoverCat, discoverLang, discoverQuery, toast]);

  useEffect(() => { void loadServers(); }, [loadServers]);

  const activeServer = useMemo(() => servers.find((s) => s.id === activeServerId) ?? null, [servers, activeServerId]);
  const activeChannel = useMemo(() => channels.find((c) => c.id === activeChannelId) ?? null, [channels, activeChannelId]);

  useEffect(() => {
    if (!activeServerId) return;
    let alive = true;
    (async () => {
      try {
        const [chRes, rRes] = await Promise.all([
          apiFetch<{ channels: ChannelItem[] }>(`/api/communities/${activeServerId}/channels`),
          apiFetch<{ roles: RoleRow[] }>(`/api/servers/${activeServerId}/roles`),
        ]);
        if (!alive) return;
        setChannels(chRes.channels ?? []);
        setRoles(rRes.roles ?? []);
        const firstCh = chRes.channels?.[0]?.id ?? null;
        setActiveChannelId(firstCh);
      } catch {
        if (alive) toast('Failed to load channels.', 'error');
      }
    })();
    return () => { alive = false; };
  }, [activeServerId, toast]);

  useEffect(() => {
    if (!activeChannelId || !activeChannel) return;
    const room = `channel:${activeChannelId}`;
    joinWsRoom(room);
    setInVoice(false);
    setActiveThread(null);

    if (activeChannel.channelType === 'voice') {
      apiFetch<{ participants: VoiceParticipant[] }>(`/api/channels/${activeChannelId}/voice`).then((r) => setVoiceUsers(r.participants ?? [])).catch(() => {});
    } else if (activeChannel.channelType === 'forum') {
      apiFetch<{ threads: ThreadRow[] }>(`/api/channels/${activeChannelId}/threads`).then((r) => setThreads(r.threads ?? [])).catch(() => {});
    } else {
      apiFetch<{ messages: ExtendedMsg[] }>(`/api/channels/${activeChannelId}/messages`).then((r) => setMessages(r.messages ?? [])).catch(() => {});
    }

    const unsub = subscribeWs((evt) => {
      if (evt.type === 'channel:message' && evt.room === room) {
        const msg = evt.payload as ExtendedMsg;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      } else if (evt.type === 'channel:message_deleted' && evt.room === room) {
        const { id } = evt.payload as { id: number };
        setMessages((prev) => prev.filter((m) => m.id !== id));
      } else if (evt.type === 'voice:updated' && evt.room === room) {
        apiFetch<{ participants: VoiceParticipant[] }>(`/api/channels/${activeChannelId}/voice`).then((r) => setVoiceUsers(r.participants ?? [])).catch(() => {});
      }
    });

    return () => {
      unsub();
      leaveWsRoom(room);
    };
  }, [activeChannelId, activeChannel, joinWsRoom, leaveWsRoom, subscribeWs]);

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return handleSignIn();
    try {
      const res = await apiFetch<{ server: ExtendedServer }>('/api/servers', {
        method: 'POST',
        body: JSON.stringify({
          name: sName.trim(),
          description: sDesc.trim(),
          category: sCat,
          communityType: 'server',
          language: sLang,
          rules: sRules.trim() || undefined,
          welcomeMessage: sWelcome.trim() || undefined,
        }),
      }, true);
      toast('Server created with default roles and channels.', 'success');
      setShowCreateServer(false);
      setSName(''); setSDesc(''); setSRules(''); setSWelcome('');
      setServers((prev) => [res.server, ...prev]);
      setActiveServerId(res.server.id);
      setView('workspace');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create server.', 'error');
    }
  };

  const handleJoinServer = async (id: number) => {
    if (!user) return handleSignIn();
    try {
      const res = await apiFetch<{ isMember: boolean; memberCount: number }>(`/api/communities/${id}/join`, { method: 'POST' }, true);
      setServers((prev) => prev.map((s) => (s.id === id ? { ...s, isMember: res.isMember, memberCount: res.memberCount } : s)));
      toast(res.isMember ? 'Joined server.' : 'Left server.', 'success');
    } catch {
      toast('Could not update membership.', 'error');
    }
  };

  const handleJoinByInvite = async () => {
    if (!user) return handleSignIn();
    if (!inviteJoinCode.trim()) return;
    try {
      const res = await apiFetch<{ joined: boolean; communityId: number }>(`/api/invites/${encodeURIComponent(inviteJoinCode.trim())}/join`, { method: 'POST' }, true);
      setInviteJoinCode('');
      await loadServers();
      setActiveServerId(res.communityId);
      setView('workspace');
      toast('Joined server via invitation.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Invalid invite code.', 'error');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return handleSignIn();
    if (!composer.trim() || !activeChannelId) return;
    try {
      const res = await apiFetch<{ message: ExtendedMsg }>(`/api/channels/${activeChannelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: composer.trim() }),
      }, true);
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setComposer('');
    } catch {
      toast('Failed to send message.', 'error');
    }
  };

  const handleCreateChannel = async () => {
    if (!activeServerId || !newChannelName.trim()) return;
    try {
      const res = await apiFetch<{ channel: ChannelItem }>(`/api/communities/${activeServerId}/channels`, {
        method: 'POST',
        body: JSON.stringify({ name: newChannelName.trim(), channelType: newChannelType }),
      }, true);
      setChannels((prev) => [...prev, res.channel]);
      setNewChannelName('');
      setShowAddChannel(false);
      toast('Channel created.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Only owners/admins can add channels.', 'error');
    }
  };

  const toggleVoice = async (join: boolean, nextMuted = voiceMuted, nextDeaf = voiceDeaf) => {
    if (!user) return handleSignIn();
    if (!activeChannelId) return;
    try {
      if (join) {
        await apiFetch(`/api/channels/${activeChannelId}/voice/join`, { method: 'POST', body: JSON.stringify({ isMuted: nextMuted, isDeafened: nextDeaf }) }, true);
        setInVoice(true);
      } else {
        await apiFetch(`/api/channels/${activeChannelId}/voice/leave`, { method: 'POST' }, true);
        setInVoice(false);
      }
      const r = await apiFetch<{ participants: VoiceParticipant[] }>(`/api/channels/${activeChannelId}/voice`);
      setVoiceUsers(r.participants ?? []);
    } catch {
      toast('Voice lobby update failed.', 'error');
    }
  };

  const openSettings = async () => {
    if (!activeServerId) return;
    setShowSettings(true);
    try {
      const [invRes, rRes] = await Promise.all([
        user ? apiFetch<{ invites: InviteRow[] }>(`/api/servers/${activeServerId}/invites`, {}, true) : Promise.resolve({ invites: [] }),
        apiFetch<{ roles: RoleRow[] }>(`/api/servers/${activeServerId}/roles`),
      ]);
      setInvites(invRes.invites ?? []);
      setRoles(rRes.roles ?? []);
      if (user) {
        const modRes = await apiFetch<ModData>(`/api/servers/${activeServerId}/moderation`, {}, true).catch(() => null);
        setModData(modRes);
      }
    } catch {
      // ignore
    }
  };

  const createInvite = async (singleUse: boolean) => {
    if (!activeServerId || !user) return;
    try {
      const res = await apiFetch<{ invite: InviteRow }>(`/api/servers/${activeServerId}/invites`, {
        method: 'POST',
        body: JSON.stringify({ singleUse, expireHours: 168 }),
      }, true);
      setInvites((prev) => [res.invite, ...prev]);
      toast(`Invite created: ${res.invite.code}`, 'success');
    } catch {
      toast('Could not create invite.', 'error');
    }
  };

  const filteredMessages = msgSearch.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(msgSearch.toLowerCase()))
    : messages;

  const groupedChannels = useMemo(() => {
    const groups: Record<string, ChannelItem[]> = {
      Information: [],
      'Text Channels': [],
      Forums: [],
      'Voice Channels': [],
    };
    for (const c of channels) {
      if (c.channelType === 'voice') groups['Voice Channels'].push(c);
      else if (c.channelType === 'forum') groups.Forums.push(c);
      else if (['rules', 'announcement', 'welcome', 'news', 'resources'].includes(c.channelType)) groups.Information.push(c);
      else groups['Text Channels'].push(c);
    }
    return groups;
  }, [channels]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.nav.servers}
        subtitle="Discord-style multi-channel servers, roles, forums, invitations, moderation, and voice lobby presence."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setView('workspace')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${view === 'workspace' ? 'bg-violet-600 text-white' : 'border border-slate-300 dark:border-slate-700'}`}>Workspace</button>
            <button type="button" onClick={() => setView('discover')} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${view === 'discover' ? 'bg-violet-600 text-white' : 'border border-slate-300 dark:border-slate-700'}`}>Discover</button>
            <button type="button" onClick={() => (user ? setShowCreateServer(true) : handleSignIn())} className="ayt-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Create Server
            </button>
          </div>
        }
      />

      {view === 'discover' ? (
        <div className="space-y-4">
          <div className="rounded-2xl ayt-surface p-4 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-2.5" />
              <input value={discoverQuery} onChange={(e) => setDiscoverQuery(e.target.value)} placeholder="Search servers…" className="w-full h-9 ps-9 pe-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </div>
            <select value={discoverCat} onChange={(e) => setDiscoverCat(e.target.value)} className="h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 capitalize">
              {['all', 'platform', 'gaming', 'anime', 'minecraft', 'roblox', 'tech', 'creative', 'culture', 'education'].map((c) => <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>)}
            </select>
            <select value={discoverLang} onChange={(e) => setDiscoverLang(e.target.value)} className="h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              <option value="all">All languages</option>
              <option value="en">English</option>
              <option value="ar">Arabic</option>
              <option value="fr">French</option>
              <option value="es">Spanish</option>
            </select>
            <div className="flex items-center gap-1.5">
              <input value={inviteJoinCode} onChange={(e) => setInviteJoinCode(e.target.value)} placeholder="Invite code…" className="w-28 h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 font-mono" />
              <button type="button" onClick={handleJoinByInvite} className="px-3 h-9 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300">Join Code</button>
            </div>
          </div>

          {loading ? <LoadingState /> : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {servers.map((s) => (
                <div key={s.id} className="rounded-2xl ayt-surface p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl flex items-center justify-center text-white font-bold text-sm shrink-0" style={{ backgroundColor: s.themeColor || s.accentColor || '#8b5cf6' }}>
                        {s.iconLabel}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold truncate">{s.name}</div>
                        <div className="text-[11px] text-slate-500 capitalize">{s.category} · {s.memberCount} members</div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{s.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => handleJoinServer(s.id)} className={`flex-1 py-2 rounded-lg text-xs font-semibold ${s.isMember ? 'border border-slate-300 dark:border-slate-700' : 'ayt-btn-primary'}`}>
                      {s.isMember ? 'Leave' : 'Join'}
                    </button>
                    <button type="button" onClick={() => { setActiveServerId(s.id); setView('workspace'); }} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700">Open</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Discord-Style 3-Pane Server Workspace */
        <div className="rounded-2xl ayt-surface overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
          {/* Server Rail + Channel Sidebar */}
          <div className="lg:col-span-3 flex border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-800/80">
            {/* Rail */}
            <div className="w-14 bg-slate-100/80 dark:bg-[#060a14] p-2 flex flex-col items-center gap-2 overflow-y-auto border-e border-slate-200 dark:border-slate-800/80">
              {servers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveServerId(s.id)}
                  title={s.name}
                  className={`w-10 h-10 rounded-xl text-xs font-bold text-white shrink-0 transition-transform ${activeServerId === s.id ? 'ring-2 ring-white scale-105' : 'opacity-70 hover:opacity-100'}`}
                  style={{ backgroundColor: s.themeColor || s.accentColor || '#8b5cf6' }}
                >
                  {s.iconLabel}
                </button>
              ))}
            </div>

            {/* Channel List */}
            <div className="flex-1 p-3 space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800/80">
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{activeServer?.name ?? 'Select Server'}</div>
                  <div className="text-[10px] text-slate-500">{activeServer?.memberCount ?? 0} members</div>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setShowAddChannel((v) => !v)} title="Add Channel" className="p-1 rounded text-slate-400 hover:text-violet-400"><Plus className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={openSettings} title="Server Settings" className="p-1 rounded text-slate-400 hover:text-violet-400"><Settings className="w-3.5 h-3.5" /></button>
                </div>
              </div>

              {showAddChannel && (
                <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-[#080d1a] space-y-2 border border-slate-200 dark:border-slate-800">
                  <input value={newChannelName} onChange={(e) => setNewChannelName(e.target.value)} placeholder="channel-name" className="w-full h-7 px-2 rounded text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
                  <select value={newChannelType} onChange={(e) => setNewChannelType(e.target.value as typeof newChannelType)} className="w-full h-7 px-2 rounded text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800">
                    <option value="text">Text</option>
                    <option value="announcement">Announcement</option>
                    <option value="rules">Rules</option>
                    <option value="forum">Forum</option>
                    <option value="voice">Voice Lobby</option>
                  </select>
                  <button type="button" onClick={handleCreateChannel} className="w-full py-1 rounded text-[11px] font-semibold ayt-btn-primary">Create</button>
                </div>
              )}

              {Object.entries(groupedChannels).map(([label, list]) => list.length > 0 && (
                <div key={label} className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1.5">{label}</div>
                  {list.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setActiveChannelId(ch.id)}
                      className={`w-full px-2 py-1.5 rounded-lg text-xs flex items-center gap-1.5 text-start transition-colors ${activeChannelId === ch.id ? 'bg-violet-600/20 text-violet-700 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'}`}
                    >
                      {ch.channelType === 'voice' ? <Volume2 className="w-3.5 h-3.5 shrink-0" /> : ch.channelType === 'announcement' ? <Bell className="w-3.5 h-3.5 shrink-0" /> : ch.channelType === 'forum' ? <MessageSquare className="w-3.5 h-3.5 shrink-0" /> : <Hash className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">{ch.name}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Main Workspace Area */}
          <div className="lg:col-span-6 flex flex-col min-h-[420px]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  {activeChannel?.channelType === 'voice' ? <Volume2 className="w-4 h-4 text-emerald-500" /> : <Hash className="w-4 h-4 text-violet-500" />}
                  <span className="truncate">{activeChannel?.name ?? 'Channel'}</span>
                </div>
                {activeChannel?.topic && <div className="text-[11px] text-slate-500 truncate">{activeChannel.topic}</div>}
              </div>
              {activeChannel && activeChannel.channelType !== 'voice' && activeChannel.channelType !== 'forum' && (
                <input value={msgSearch} onChange={(e) => setMsgSearch(e.target.value)} placeholder="Search chat…" className="w-36 h-8 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
              )}
            </div>

            {activeChannel?.channelType === 'voice' ? (
              /* Honest Voice Channel Presence Lobby */
              <div className="flex-1 p-6 flex flex-col items-center justify-center gap-4 text-center">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-500">
                  <Volume2 className="w-8 h-8" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold">{activeChannel.name}</h3>
                  <p className="text-xs text-slate-500 max-w-md mt-1">
                    Room presence is synchronized live via PostgreSQL and WebSocket. Live peer-to-peer WebRTC audio requires configured TURN/media server credentials — no fake audio stream is simulated.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {voiceUsers.map((v) => (
                    <div key={v.id} className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#080d1a] flex items-center gap-2 text-xs font-semibold">
                      <Avatar name={v.displayName} src={v.avatarUrl} size="sm" />
                      <span>{v.displayName}</span>
                      {v.isMuted && <MicOff className="w-3.5 h-3.5 text-amber-500" />}
                      {v.isDeafened && <VolumeX className="w-3.5 h-3.5 text-red-500" />}
                    </div>
                  ))}
                  {voiceUsers.length === 0 && <span className="text-xs text-slate-500">No one in this voice lobby yet.</span>}
                </div>
                <div className="flex items-center gap-2 pt-2">
                  {!inVoice ? (
                    <button type="button" onClick={() => toggleVoice(true)} className="ayt-btn-primary px-5 py-2 rounded-xl text-xs font-semibold">Join Lobby Presence</button>
                  ) : (
                    <>
                      <button type="button" onClick={() => { const m = !voiceMuted; setVoiceMuted(m); void toggleVoice(true, m, voiceDeaf); }} className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                        {voiceMuted ? <MicOff className="w-3.5 h-3.5 text-amber-500" /> : <Mic className="w-3.5 h-3.5" />} {voiceMuted ? 'Muted' : 'Mic On'}
                      </button>
                      <button type="button" onClick={() => { const d = !voiceDeaf; setVoiceDeaf(d); void toggleVoice(true, voiceMuted, d); }} className="px-3 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1">
                        {voiceDeaf ? <VolumeX className="w-3.5 h-3.5 text-red-500" /> : <Volume2 className="w-3.5 h-3.5" />} {voiceDeaf ? 'Deafened' : 'Audio On'}
                      </button>
                      <button type="button" onClick={() => toggleVoice(false)} className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white">Leave</button>
                    </>
                  )}
                </div>
              </div>
            ) : activeChannel?.channelType === 'forum' ? (
              /* Forum / Threads View */
              <div className="flex-1 p-4 space-y-4 overflow-y-auto">
                {!activeThread ? (
                  <>
                    <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-2 border border-slate-200 dark:border-slate-800">
                      <input value={newThreadTitle} onChange={(e) => setNewThreadTitle(e.target.value)} placeholder="New forum discussion title…" className="w-full h-8 px-2.5 rounded-lg text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
                      <textarea rows={2} value={newThreadContent} onChange={(e) => setNewThreadContent(e.target.value)} placeholder="Describe the topic…" className="w-full p-2.5 rounded-lg text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return handleSignIn();
                          if (!newThreadTitle.trim() || !newThreadContent.trim()) return;
                          const r = await apiFetch<{ thread: ThreadRow }>(`/api/channels/${activeChannel.id}/threads`, { method: 'POST', body: JSON.stringify({ title: newThreadTitle.trim(), content: newThreadContent.trim() }) }, true);
                          setThreads((prev) => [r.thread, ...prev]);
                          setNewThreadTitle(''); setNewThreadContent('');
                          toast('Discussion started.', 'success');
                        }}
                        className="ayt-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold"
                      >
                        Start Thread
                      </button>
                    </div>
                    <div className="space-y-2">
                      {threads.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          onClick={async () => {
                            setActiveThread(th);
                            const r = await apiFetch<{ replies: Array<{ id: number; content: string; authorDisplayName: string; createdAt: string }> }>(`/api/threads/${th.id}/replies`);
                            setThreadReplies(r.replies ?? []);
                          }}
                          className="w-full p-3.5 rounded-xl bg-slate-100/60 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 text-start hover:border-violet-500/40"
                        >
                          <div className="text-sm font-bold">{th.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">{th.content}</div>
                          <div className="text-[11px] text-slate-500 mt-1">{th.authorDisplayName} · {th.repliesCount} replies · {formatRelativeTime(th.createdAt)}</div>
                        </button>
                      ))}
                      {threads.length === 0 && <EmptyState title="No forum threads yet" description="Start the first structured discussion in this channel." />}
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <button type="button" onClick={() => setActiveThread(null)} className="text-xs text-violet-500 hover:underline">← Back to Forum</button>
                    <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-1">
                      <h3 className="font-display text-sm font-bold">{activeThread.title}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{activeThread.content}</p>
                    </div>
                    <div className="space-y-2">
                      {threadReplies.map((r) => (
                        <div key={r.id} className="p-3 rounded-lg bg-slate-100/50 dark:bg-[#0b1224] text-xs">
                          <div className="font-semibold">{r.authorDisplayName} <span className="font-normal text-slate-500">· {formatRelativeTime(r.createdAt)}</span></div>
                          <p className="mt-0.5">{r.content}</p>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Reply to thread…" className="flex-1 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return handleSignIn();
                          if (!replyText.trim()) return;
                          const r = await apiFetch<{ reply: { id: number; content: string; authorDisplayName: string; createdAt: string } }>(`/api/threads/${activeThread.id}/replies`, { method: 'POST', body: JSON.stringify({ content: replyText.trim() }) }, true);
                          setThreadReplies((prev) => [...prev, r.reply]);
                          setReplyText('');
                        }}
                        className="ayt-btn-primary px-3 rounded-lg text-xs font-semibold"
                      >
                        Reply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Real-Time Text Chat Workspace */
              <>
                <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[460px]">
                  {filteredMessages.map((m) => (
                    <div key={m.id} className="group flex items-start gap-2.5">
                      <Avatar name={m.senderDisplayName} src={m.senderAvatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold">{m.senderDisplayName}</span>
                          <span className="text-[11px] text-slate-500">{formatRelativeTime(m.createdAt)}</span>
                          {m.isPinned && <Pin className="w-3 h-3 text-violet-500" />}
                          {m.isEdited && <span className="text-[10px] text-slate-500">(edited)</span>}
                          <div className="ms-auto hidden group-hover:flex items-center gap-1">
                            {['👍', '🔥', '❤️'].map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={async () => {
                                  if (!user) return handleSignIn();
                                  const r = await apiFetch<{ reactionsJson: Record<string, number[]> }>(`/api/messages/${m.id}/react`, { method: 'POST', body: JSON.stringify({ emoji: em }) }, true);
                                  setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reactionsJson: r.reactionsJson } : x)));
                                }}
                                className="px-1 text-xs hover:scale-110"
                              >
                                {em}
                              </button>
                            ))}
                            {user?.id === m.senderId && (
                              <>
                                <button type="button" onClick={() => { setEditingMsgId(m.id); setEditMsgText(m.content); }} className="p-0.5 text-slate-400 hover:text-violet-400"><Edit3 className="w-3 h-3" /></button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch(`/api/messages/${m.id}`, { method: 'DELETE' }, true);
                                    setMessages((prev) => prev.filter((x) => x.id !== m.id));
                                  }}
                                  className="p-0.5 text-slate-400 hover:text-red-500"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        {editingMsgId === m.id ? (
                          <div className="flex gap-1.5 mt-1">
                            <input value={editMsgText} onChange={(e) => setEditMsgText(e.target.value)} className="flex-1 h-7 px-2 rounded text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                            <button
                              type="button"
                              onClick={async () => {
                                const r = await apiFetch<{ message: ExtendedMsg }>(`/api/messages/${m.id}`, { method: 'PATCH', body: JSON.stringify({ content: editMsgText.trim() }) }, true);
                                setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...r.message } : x)));
                                setEditingMsgId(null);
                              }}
                              className="px-2 rounded text-[11px] font-semibold ayt-btn-primary"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 whitespace-pre-wrap">{m.content}</p>
                        )}
                        {m.reactionsJson && Object.keys(m.reactionsJson).length > 0 && (
                          <div className="flex gap-1 mt-1">
                            {Object.entries(m.reactionsJson).map(([em, ids]) => (
                              <span key={em} className="px-1.5 py-0.5 rounded bg-violet-500/15 text-[11px] font-mono-tabular">{em} {ids.length}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {filteredMessages.length === 0 && <div className="py-12 text-center text-xs text-slate-500">No messages in #{activeChannel?.name}. Say hello!</div>}
                </div>
                <form onSubmit={sendMessage} className="p-3 border-t border-slate-200 dark:border-slate-800/80 flex gap-2">
                  <input value={composer} onChange={(e) => setComposer(e.target.value)} placeholder={`Message #${activeChannel?.name ?? 'channel'}…`} className="flex-1 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <button type="submit" className="ayt-btn-primary px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><Send className="w-3.5 h-3.5" /></button>
                </form>
              </>
            )}
          </div>

          {/* Right Panel: Roles & Info */}
          <div className="lg:col-span-3 p-4 border-t lg:border-t-0 lg:border-s border-slate-200 dark:border-slate-800/80 space-y-4 overflow-y-auto">
            <div className="space-y-1">
              <div className="text-xs font-bold flex items-center gap-1.5"><Shield className="w-3.5 h-3.5 text-violet-500" /> Server Roles</div>
              <div className="space-y-1 pt-1">
                {roles.map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-xs py-1">
                    <span className="flex items-center gap-2 font-medium"><span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />{r.name}</span>
                    <span className="text-[10px] text-slate-500">{r.permissions?.length ?? 0} perms</span>
                  </div>
                ))}
              </div>
            </div>
            {activeServer?.rules && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-1">
                <div className="text-xs font-bold">Server Rules</div>
                <p className="text-[11px] text-slate-500 whitespace-pre-wrap">{activeServer.rules}</p>
              </div>
            )}
            <button type="button" onClick={openSettings} className="w-full py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 inline-flex items-center justify-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Manage Roles & Invites
            </button>
          </div>
        </div>
      )}

      {/* Create Server Modal */}
      {showCreateServer && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form onSubmit={handleCreateServer} className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3 border border-violet-500/30">
            <div className="flex items-center justify-between"><h3 className="font-display text-base font-bold">Create Server</h3><button type="button" onClick={() => setShowCreateServer(false)}><X className="w-4 h-4" /></button></div>
            <input required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Server name" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <textarea rows={2} value={sDesc} onChange={(e) => setSDesc(e.target.value)} placeholder="Server description" className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <select value={sCat} onChange={(e) => setSCat(e.target.value)} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {['gaming', 'minecraft', 'roblox', 'anime', 'tech', 'creative', 'music', 'education', 'culture'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={sLang} onChange={(e) => setSLang(e.target.value as typeof sLang)} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="en">English</option><option value="ar">Arabic</option><option value="fr">French</option><option value="es">Spanish</option>
              </select>
            </div>
            <input value={sWelcome} onChange={(e) => setSWelcome(e.target.value)} placeholder="Welcome message (optional)" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <textarea rows={2} value={sRules} onChange={(e) => setSRules(e.target.value)} placeholder="Server rules (optional)" className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <button type="submit" className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold">Create Server</button>
          </form>
        </div>
      )}

      {/* Server Settings Modal */}
      {showSettings && activeServer && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setShowSettings(false)}>
          <div className="w-full max-w-2xl rounded-2xl ayt-surface p-6 space-y-4 max-h-[85vh] overflow-y-auto border border-violet-500/30" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">{activeServer.name} — Server Management</h3>
              <button type="button" onClick={() => setShowSettings(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="flex gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
              {(['overview', 'roles', 'invites', 'moderation'] as const).map((tb) => (
                <button key={tb} type="button" onClick={() => setSettingsTab(tb)} className={`px-3 py-1.5 rounded-lg font-semibold capitalize ${settingsTab === tb ? 'bg-violet-600 text-white' : 'text-slate-500'}`}>{tb}</button>
              ))}
            </div>
            {settingsTab === 'overview' && (
              <div className="space-y-2 text-xs">
                <p><strong>Description:</strong> {activeServer.description}</p>
                <p><strong>Category:</strong> <span className="capitalize">{activeServer.category}</span> · <strong>Language:</strong> {activeServer.language || 'en'}</p>
                <p><strong>Welcome:</strong> {activeServer.welcomeMessage || 'Default welcome message'}</p>
                <p><strong>Rules:</strong> {activeServer.rules || 'Follow community standards'}</p>
              </div>
            )}
            {settingsTab === 'roles' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="New role name…" className="flex-1 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <input type="color" value={newRoleColor} onChange={(e) => setNewRoleColor(e.target.value)} className="w-10 h-9 rounded-lg border border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newRoleName.trim()) return;
                      try {
                        const r = await apiFetch<{ role: RoleRow }>(`/api/servers/${activeServer.id}/roles`, { method: 'POST', body: JSON.stringify({ name: newRoleName.trim(), color: newRoleColor }) }, true);
                        setRoles((prev) => [...prev, r.role]);
                        setNewRoleName('');
                        toast('Role added.', 'success');
                      } catch (err) { toast(err instanceof Error ? err.message : 'Manager role required.', 'error'); }
                    }}
                    className="ayt-btn-primary px-3 rounded-lg text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {roles.map((r) => (
                    <div key={r.id} className="py-2 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-semibold"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: r.color }} />{r.name}</span>
                      <span className="text-slate-500">{(r.permissions ?? []).join(', ') || 'No permissions'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {settingsTab === 'invites' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <button type="button" onClick={() => createInvite(false)} className="ayt-btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><KeyRound className="w-3.5 h-3.5" /> Create 7-Day Invite</button>
                  <button type="button" onClick={() => createInvite(true)} className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700">Create Single-Use</button>
                </div>
                <div className="space-y-2">
                  {invites.map((inv) => (
                    <div key={inv.id} className="p-3 rounded-xl bg-slate-100 dark:bg-[#080d1a] flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-bold">{inv.code}</span>
                        <span className="text-slate-500 ms-2">{inv.usesCount}{inv.maxUses > 0 ? `/${inv.maxUses}` : ''} uses · {inv.isRevoked ? 'Revoked' : 'Active'}</span>
                      </div>
                      <button type="button" onClick={() => { navigator.clipboard?.writeText(inv.code).catch(() => {}); toast('Invite code copied.', 'success'); }} className="p-1.5 text-slate-400 hover:text-violet-400"><Copy className="w-3.5 h-3.5" /></button>
                    </div>
                  ))}
                  {invites.length === 0 && <p className="text-xs text-slate-500">No invitations generated yet.</p>}
                </div>
              </div>
            )}
            {settingsTab === 'moderation' && (
              <div className="space-y-3 text-xs">
                {!modData ? (
                  <p className="text-slate-500">Server Owner, Admin, or Moderator permissions are required to view bans, warnings, and audit logs.</p>
                ) : (
                  <>
                    <div><div className="font-bold mb-1">Bans ({modData.bans.length})</div>{modData.bans.map((b) => <div key={b.id} className="py-1 text-slate-500">@{b.username} — {b.reason}</div>)}</div>
                    <div><div className="font-bold mb-1">Warnings & Timeouts ({modData.warnings.length})</div>{modData.warnings.map((w) => <div key={w.id} className="py-1 text-slate-500">{w.actionType}: @{w.username} — {w.reason}</div>)}</div>
                    <div><div className="font-bold mb-1">Audit Log ({modData.logs.length})</div>{modData.logs.slice(0, 10).map((l) => <div key={l.id} className="py-1 text-slate-500">{l.action} · {formatRelativeTime(l.createdAt)}</div>)}</div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
