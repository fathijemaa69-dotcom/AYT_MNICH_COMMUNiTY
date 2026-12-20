import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Pin, Plus, Shield, Users, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type {
  CommunityEventItem,
  CommunityItem,
  CommunityRoleItem,
} from '../types.ts';
import {
  Avatar,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  VerifiedIcon,
  formatRelativeTime,
} from '../components/ui/Primitives.tsx';

interface CommunityDetailResponse {
  community: CommunityItem;
  members: Array<{
    id: number;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    isVerified: boolean;
    role: string;
    joinedAt: string;
  }>;
  events: CommunityEventItem[];
  roles: CommunityRoleItem[];
  posts: Array<{
    id: number;
    title: string | null;
    content: string;
    createdAt: string;
    authorDisplayName: string;
    authorUsername: string;
  }>;
}

export function CommunitiesPage({ mode = 'all' }: { mode?: 'all' | 'group' }) {
  const { user, routeSearch, handleSignIn, navigate, toast, t, pinnedItems, togglePin, isAdmin } = useApp();
  const [tab, setTab] = useState<'discover' | 'mine'>('discover');
  const [items, setItems] = useState<CommunityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'general' | 'gaming' | 'creative' | 'tech' | 'culture' | 'education'>('general');
  const [communityType, setCommunityType] = useState<'community' | 'server' | 'group'>(
    mode === 'group' ? 'group' : 'community',
  );

  // Details Drawer state
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailTab, setDetailTab] = useState<'members' | 'events' | 'roles' | 'posts' | 'settings'>('members');
  const [details, setDetails] = useState<CommunityDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evLocation, setEvLocation] = useState('Online');
  const [evDesc, setEvDesc] = useState('');

  const [roleName, setRoleName] = useState('');
  const [roleColor, setRoleColor] = useState('#8b5cf6');

  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState('#7c3aed');

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    if (params.get('tab') === 'mine') setTab('mine');
    else if (params.get('tab') === 'discover') setTab('discover');
  }, [routeSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = mode === 'group' ? '?type=group' : '';
      const res = await apiFetch<{ communities: CommunityItem[] }>(`/api/communities${qs}`);
      setItems(res.communities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load communities.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    load();
  }, [load, user?.id]);

  const openDetails = async (comm: CommunityItem) => {
    setSelectedId(comm.id);
    setDetailTab('members');
    setDetailLoading(true);
    try {
      const res = await apiFetch<CommunityDetailResponse>(`/api/communities/${comm.id}/details`);
      setDetails(res);
      setEditName(res.community.name);
      setEditDesc(res.community.description ?? '');
      setEditColor(res.community.accentColor || '#7c3aed');
    } catch {
      toast('Could not load community details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      handleSignIn();
      return;
    }
    try {
      const res = await apiFetch<{ community: CommunityItem }>(
        '/api/communities',
        {
          method: 'POST',
          body: JSON.stringify({ name, description, category, communityType }),
        },
        true,
      );
      setItems((prev) => [res.community, ...prev]);
      setName('');
      setDescription('');
      setCreating(false);
      toast(`${res.community.name} created.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create.', 'error');
    }
  };

  const toggleJoin = async (comm: CommunityItem) => {
    if (!user) {
      toast('Sign in to join communities.', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ isMember: boolean; memberCount: number }>(
        `/api/communities/${comm.id}/join`,
        { method: 'POST' },
        true,
      );
      setItems((prev) =>
        prev.map((c) => (c.id === comm.id ? { ...c, isMember: res.isMember, memberCount: res.memberCount } : c)),
      );
      toast(res.isMember ? `Joined ${comm.name}.` : `Left ${comm.name}.`, 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !evTitle.trim() || !evDate) return;
    try {
      const res = await apiFetch<{ event: CommunityEventItem }>(
        `/api/communities/${selectedId}/events`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: evTitle.trim(),
            description: evDesc.trim(),
            location: evLocation.trim() || 'Online',
            startsAt: new Date(evDate).toISOString(),
          }),
        },
        true,
      );
      setDetails((prev) => (prev ? { ...prev, events: [...prev.events, res.event] } : prev));
      setEvTitle('');
      setEvDate('');
      setEvDesc('');
      toast('Event scheduled.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to schedule event.', 'error');
    }
  };

  const createRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !roleName.trim()) return;
    try {
      const res = await apiFetch<{ role: CommunityRoleItem }>(
        `/api/communities/${selectedId}/roles`,
        { method: 'POST', body: JSON.stringify({ name: roleName.trim(), color: roleColor, permissions: [] }) },
        true,
      );
      setDetails((prev) => (prev ? { ...prev, roles: [...prev.roles, res.role] } : prev));
      setRoleName('');
      toast(`Role "${res.role.name}" added.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create role.', 'error');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      const res = await apiFetch<{ community: CommunityItem }>(
        `/api/communities/${selectedId}`,
        { method: 'PATCH', body: JSON.stringify({ name: editName.trim(), description: editDesc.trim(), accentColor: editColor }) },
        true,
      );
      setItems((prev) => prev.map((c) => (c.id === selectedId ? { ...c, ...res.community } : c)));
      setDetails((prev) => (prev ? { ...prev, community: { ...prev.community, ...res.community } } : prev));
      toast('Community settings saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save settings.', 'error');
    }
  };

  const visibleItems = tab === 'mine' ? items.filter((c) => c.isMember || c.ownerId === user?.id) : items;
  const canManageSelected = Boolean(
    user && details && (details.community.ownerId === user.id || isAdmin),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'group' ? t.nav.groups : t.nav.communities}
        subtitle={
          mode === 'group'
            ? 'Interest-focused discussion groups with events, member rosters, and persistent channels.'
            : 'Public digital communities, servers, and groups with pinning, roles, events, and live channels.'
        }
        action={
          <button
            type="button"
            onClick={() => (user ? setCreating((v) => !v) : handleSignIn())}
            className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? t.common.cancel : mode === 'group' ? 'New Group' : 'New Community'}</span>
          </button>
        }
      />

      {/* Discover / My Communities tabs */}
      <div className="flex items-center gap-1.5">
        {[
          { id: 'discover', label: `Discover (${items.length})` },
          { id: 'mine', label: `My ${mode === 'group' ? 'Groups' : 'Communities'} (${items.filter((c) => c.isMember || c.ownerId === user?.id).length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as 'discover' | 'mine')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-violet-600 text-white'
                : 'ayt-surface text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {creating && (
        <form onSubmit={handleCreate} className="rounded-2xl ayt-surface p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium">
              <span>Name</span>
              <input
                type="text"
                required
                minLength={3}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Atlas Builders"
                className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              />
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Type</span>
              <select
                value={communityType}
                onChange={(e) => setCommunityType(e.target.value as 'community' | 'server' | 'group')}
                className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              >
                <option value="community">Community</option>
                <option value="server">Server</option>
                <option value="group">Group</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              >
                <option value="general">General</option>
                <option value="gaming">Gaming</option>
                <option value="creative">Creative</option>
                <option value="tech">Technology</option>
                <option value="culture">Culture</option>
                <option value="education">Education</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Description</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What brings members together here?"
                className="w-full p-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              />
            </label>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="ayt-btn-primary px-5 py-2 rounded-lg text-xs font-semibold">
              {t.common.create}
            </button>
          </div>
        </form>
      )}

      {loading && <LoadingState />}
      {error && <ErrorState message={error} onRetry={load} />}
      {!loading && !error && visibleItems.length === 0 && (
        <EmptyState
          title={tab === 'mine' ? 'You have not joined any yet' : 'No groups available yet'}
          description={tab === 'mine' ? 'Browse Discover to join communities or create a new one.' : 'Create the first community or group to bring members together.'}
        />
      )}

      {!loading && !error && visibleItems.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleItems.map((comm) => {
            const pinned = pinnedItems.some((p) => p.targetKey === comm.slug);
            return (
              <article key={comm.id} className="rounded-2xl ayt-surface p-5 flex flex-col gap-4">
                <div className="flex items-start gap-4">
                  <div
                    className="w-12 h-12 rounded-xl shrink-0 flex items-center justify-center font-display font-bold text-white"
                    style={{ backgroundColor: comm.accentColor }}
                  >
                    {comm.iconLabel}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{comm.communityType}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="capitalize">{comm.category}</span>
                      {comm.isOfficial && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="text-sky-600 dark:text-sky-400 font-medium">Official</span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                      {comm.name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {comm.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      togglePin({
                        itemType: comm.communityType === 'server' ? 'server' : 'community',
                        targetKey: comm.slug,
                        label: comm.name,
                        route: `/servers/${comm.slug}`,
                      })
                    }
                    title={pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
                    aria-label={pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
                    className={`p-2 rounded-lg shrink-0 transition-colors ${
                      pinned
                        ? 'text-violet-600 dark:text-violet-400 bg-violet-500/15'
                        : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    <Users className="w-3.5 h-3.5" />
                    <span>{comm.memberCount} members</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openDetails(comm)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/servers/${comm.slug}`)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Channels
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleJoin(comm)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        comm.isMember
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'ayt-btn-primary'
                      }`}
                    >
                      {comm.isMember ? t.common.joined : t.common.join}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Community Details Modal */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl ayt-surface p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold">{details?.community.name ?? 'Loading…'}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{details?.community.description}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setDetails(null);
                }}
                aria-label="Close details"
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
              {(['members', 'events', 'roles', 'posts', ...(canManageSelected ? ['settings'] : [])] as const).map((dt) => (
                <button
                  key={dt}
                  type="button"
                  onClick={() => setDetailTab(dt as typeof detailTab)}
                  className={`px-3 py-1.5 rounded-t-lg text-xs font-semibold capitalize whitespace-nowrap ${
                    detailTab === dt
                      ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-b-2 border-violet-500'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {dt}
                </button>
              ))}
            </div>

            {detailLoading || !details ? (
              <LoadingState />
            ) : (
              <>
                {detailTab === 'members' && (
                  <div className="space-y-2">
                    {details.members.length === 0 ? (
                      <p className="text-xs text-slate-500 py-4">No members have joined yet.</p>
                    ) : (
                      details.members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(null);
                            navigate(`/profile/${m.username}`);
                          }}
                          className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/60 text-start"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-sm font-semibold truncate">
                                <span>{m.displayName}</span>
                                <VerifiedIcon show={m.isVerified} />
                              </div>
                              <div className="text-xs text-slate-500">@{m.username}</div>
                            </div>
                          </div>
                          <span className="text-xs capitalize text-slate-500">{m.role}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'events' && (
                  <div className="space-y-4">
                    {user && (
                      <form onSubmit={createEvent} className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-4 space-y-2.5 border border-slate-200 dark:border-slate-800">
                        <div className="text-xs font-semibold flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-violet-500" />
                          <span>Schedule Community Event</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            value={evTitle}
                            onChange={(e) => setEvTitle(e.target.value)}
                            placeholder="Event title"
                            className="h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800"
                          />
                          <input
                            type="datetime-local"
                            required
                            value={evDate}
                            onChange={(e) => setEvDate(e.target.value)}
                            className="h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800"
                          />
                          <input
                            type="text"
                            value={evLocation}
                            onChange={(e) => setEvLocation(e.target.value)}
                            placeholder="Location (e.g. Voice Room #1)"
                            className="h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800"
                          />
                          <input
                            type="text"
                            value={evDesc}
                            onChange={(e) => setEvDesc(e.target.value)}
                            placeholder="Short description"
                            className="h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800"
                          />
                        </div>
                        <button type="submit" className="ayt-btn-primary h-8 px-4 rounded-lg text-xs font-semibold">
                          Create Event
                        </button>
                      </form>
                    )}
                    {details.events.length === 0 ? (
                      <p className="text-xs text-slate-500">No upcoming events scheduled.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {details.events.map((ev) => (
                          <div key={ev.id} className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-3.5 border border-slate-200 dark:border-slate-800">
                            <div className="text-sm font-semibold">{ev.title}</div>
                            <div className="text-xs text-sky-600 dark:text-sky-400 mt-0.5">
                              {new Date(ev.startsAt).toLocaleString()} · {ev.location || 'Online'}
                            </div>
                            {ev.description && <p className="text-xs text-slate-500 mt-1">{ev.description}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {detailTab === 'roles' && (
                  <div className="space-y-4">
                    {canManageSelected && (
                      <form onSubmit={createRole} className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          required
                          value={roleName}
                          onChange={(e) => setRoleName(e.target.value)}
                          placeholder="New role name (e.g. Moderator)"
                          className="flex-1 min-w-[160px] h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                        />
                        <input
                          type="color"
                          value={roleColor}
                          onChange={(e) => setRoleColor(e.target.value)}
                          aria-label="Role color"
                          className="w-9 h-9 rounded-lg cursor-pointer bg-transparent"
                        />
                        <button type="submit" className="ayt-btn-primary h-9 px-4 rounded-lg text-xs font-semibold">
                          Add Role
                        </button>
                      </form>
                    )}
                    {details.roles.length === 0 ? (
                      <p className="text-xs text-slate-500">No custom roles configured yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {details.roles.map((r) => (
                          <div key={r.id} className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                            <Shield className="w-4 h-4 shrink-0" style={{ color: r.color }} />
                            <span className="text-sm font-semibold">{r.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {detailTab === 'posts' && (
                  <div className="space-y-2.5">
                    {details.posts.length === 0 ? (
                      <p className="text-xs text-slate-500">No posts linked to this community yet.</p>
                    ) : (
                      details.posts.map((p) => (
                        <div key={p.id} className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-3.5 border border-slate-200 dark:border-slate-800">
                          <div className="text-xs text-slate-500">
                            {p.authorDisplayName} · {formatRelativeTime(p.createdAt)}
                          </div>
                          {p.title && <div className="text-sm font-semibold mt-0.5">{p.title}</div>}
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{p.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {detailTab === 'settings' && canManageSelected && (
                  <form onSubmit={saveSettings} className="space-y-3">
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Community Name</span>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Description</span>
                      <textarea
                        rows={3}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full p-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                      />
                    </label>
                    <label className="block space-y-1 text-xs font-medium">
                      <span>Accent Color</span>
                      <input
                        type="color"
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value)}
                        className="w-12 h-9 rounded-lg cursor-pointer bg-transparent"
                      />
                    </label>
                    <button type="submit" className="ayt-btn-primary px-5 py-2 rounded-lg text-xs font-semibold">
                      Save Settings
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
