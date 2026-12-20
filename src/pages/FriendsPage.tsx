import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, Gamepad2, MessageSquare, Search, Trash2, UserPlus, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { BlockedUserItem, FriendshipItem, UserProfile } from '../types.ts';
import {
  Avatar,
  EmptyState,
  LoadingState,
  PageHeader,
  SignInGate,
  VerifiedIcon,
  formatRelativeTime,
} from '../components/ui/Primitives.tsx';

function isRecentlyActive(iso?: string): boolean {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < 5 * 60 * 1000;
}

export function FriendsPage() {
  const { user, navigate, toast, t } = useApp();
  const [tab, setTab] = useState<'friends' | 'requests' | 'suggested' | 'blocked'>('friends');
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState<UserProfile[]>([]);
  const [friendships, setFriendships] = useState<FriendshipItem[]>([]);
  const [blocks, setBlocks] = useState<BlockedUserItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const usersRes = await apiFetch<{ users: UserProfile[] }>('/api/users');
      setDirectory(usersRes.users);
      if (user) {
        const [fRes, bRes] = await Promise.all([
          apiFetch<{ friendships: FriendshipItem[] }>('/api/friends', {}, true),
          apiFetch<{ blocks: BlockedUserItem[] }>('/api/blocks', {}, true).catch(() => ({ blocks: [] })),
        ]);
        setFriendships(fRes.friendships);
        setBlocks(bRes.blocks);
      } else {
        setFriendships([]);
        setBlocks([]);
      }
    } catch {
      toast('Failed to load member directory.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const sendRequest = async (addresseeId: number) => {
    try {
      await apiFetch('/api/friends/request', { method: 'POST', body: JSON.stringify({ addresseeId }) }, true);
      toast('Friend request sent.', 'success');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to send request.', 'error');
    }
  };

  const respond = async (id: number, status: 'accepted' | 'declined') => {
    try {
      await apiFetch(`/api/friends/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, true);
      toast(status === 'accepted' ? 'Friend request accepted.' : 'Request declined.', 'info');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const removeFriend = async (id: number, name?: string) => {
    try {
      await apiFetch(`/api/friends/${id}`, { method: 'DELETE' }, true);
      setFriendships((prev) => prev.filter((f) => f.id !== id));
      toast(name ? `Removed ${name} from friends.` : 'Friend removed.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not remove friend.', 'error');
    }
  };

  const blockUser = async (blockedId: number, name?: string) => {
    try {
      await apiFetch('/api/blocks', { method: 'POST', body: JSON.stringify({ blockedId }) }, true);
      toast(name ? `Blocked ${name}.` : 'User blocked.', 'info');
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to block user.', 'error');
    }
  };

  const unblockUser = async (blockedId: number) => {
    try {
      await apiFetch(`/api/blocks/${blockedId}`, { method: 'DELETE' }, true);
      setBlocks((prev) => prev.filter((b) => b.blockedId !== blockedId));
      toast('User unblocked.', 'success');
    } catch {
      toast('Failed to unblock user.', 'error');
    }
  };

  const startChat = async (targetUserId: number) => {
    try {
      await apiFetch('/api/dm/threads', { method: 'POST', body: JSON.stringify({ targetUserId }) }, true);
      navigate('/messages');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open chat.', 'error');
    }
  };

  const q = query.trim().toLowerCase();
  const blockedIds = useMemo(() => new Set(blocks.map((b) => b.blockedId)), [blocks]);
  const incoming = friendships.filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const outgoing = friendships.filter((f) => f.status === 'pending' && f.direction === 'outgoing');
  const accepted = friendships.filter((f) => f.status === 'accepted');
  const relatedIds = new Set(
    friendships.map((f) => (f.requesterId === user?.id ? f.addresseeId : f.requesterId)),
  );

  const filteredFriends = accepted.filter(
    (f) =>
      !q ||
      f.user?.displayName.toLowerCase().includes(q) ||
      f.user?.username.toLowerCase().includes(q) ||
      (f.user?.gamingStatus ?? '').toLowerCase().includes(q),
  );
  const onlineFriends = filteredFriends.filter((f) => isRecentlyActive(f.user?.lastSeenAt));
  const offlineFriends = filteredFriends.filter((f) => !isRecentlyActive(f.user?.lastSeenAt));

  const suggestedMembers = directory.filter(
    (m) =>
      m.id !== user?.id &&
      !relatedIds.has(m.id) &&
      !blockedIds.has(m.id) &&
      (!q || m.displayName.toLowerCase().includes(q) || m.username.toLowerCase().includes(q)),
  );

  const filteredBlocks = blocks.filter(
    (b) => !q || b.displayName.toLowerCase().includes(q) || b.username.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.friends}
        subtitle="Manage friendships, incoming and outgoing requests, blocked members, and direct chats."
      />

      {!user && <SignInGate title="Sign in to manage friends" />}

      {/* Search + Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'friends', label: `Friends (${accepted.length})` },
            { id: 'requests', label: `Requests (${incoming.length + outgoing.length})` },
            { id: 'suggested', label: `Suggested (${suggestedMembers.length})` },
            { id: 'blocked', label: `Blocked (${blocks.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id
                  ? 'bg-violet-600 text-white'
                  : 'ayt-surface text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search friends or members…"
            className="w-full h-9 ps-9 pe-3 rounded-lg text-xs ayt-surface focus:outline-none focus:border-violet-500"
          />
        </div>
      </div>

      {loading && <LoadingState />}

      {!loading && tab === 'friends' && user && (
        <div className="space-y-6">
          {filteredFriends.length === 0 ? (
            <EmptyState
              title="No matching friends yet"
              description="Open the Suggested tab to discover members across AYT MNICH COMMUNITY."
              action={
                <button
                  type="button"
                  onClick={() => setTab('suggested')}
                  className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold"
                >
                  Browse Suggested
                </button>
              }
            />
          ) : (
            <>
              {[
                { label: 'Active Recently', list: onlineFriends, dot: 'bg-emerald-500' },
                { label: 'Offline', list: offlineFriends, dot: 'bg-slate-400' },
              ].map((group) =>
                group.list.length > 0 ? (
                  <section key={group.label} className="space-y-3">
                    <h2 className="font-display text-sm font-bold text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${group.dot}`} aria-hidden="true" />
                      <span>
                        {group.label} ({group.list.length})
                      </span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {group.list.map((f) => (
                        <div key={f.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => f.user && navigate(`/profile/${f.user.username}`)}
                            className="flex items-center gap-3 min-w-0 text-start"
                          >
                            <Avatar src={f.user?.avatarUrl} name={f.user?.displayName ?? 'Member'} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-sm font-semibold truncate">
                                <span className="truncate">{f.user?.displayName}</span>
                                <VerifiedIcon show={f.user?.isVerified} />
                              </div>
                              <div className="text-xs text-slate-500 truncate flex items-center gap-1">
                                {f.user?.gamingStatus ? (
                                  <>
                                    <Gamepad2 className="w-3 h-3 text-sky-500 shrink-0" />
                                    <span className="text-sky-600 dark:text-sky-400 truncate">{f.user.gamingStatus}</span>
                                  </>
                                ) : (
                                  <span>
                                    @{f.user?.username} · Seen {formatRelativeTime(f.user?.lastSeenAt ?? f.createdAt)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                          {f.user && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startChat(f.user!.id)}
                                title="Message"
                                className="h-8 px-2.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Chat</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeFriend(f.id, f.user?.displayName)}
                                aria-label="Remove friend"
                                title="Remove friend"
                                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => blockUser(f.user!.id, f.user?.displayName)}
                                aria-label="Block user"
                                title="Block user"
                                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-500 hover:bg-amber-500/10"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null,
              )}
            </>
          )}
        </div>
      )}

      {!loading && tab === 'requests' && user && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-display text-base font-bold">Incoming Requests ({incoming.length})</h2>
            {incoming.length === 0 ? (
              <div className="rounded-xl ayt-surface p-5 text-xs text-slate-500">No pending incoming requests.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {incoming.map((req) => (
                  <div key={req.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => req.user && navigate(`/profile/${req.user.username}`)}
                      className="flex items-center gap-3 min-w-0 text-start"
                    >
                      <Avatar src={req.user?.avatarUrl} name={req.user?.displayName ?? 'Member'} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{req.user?.displayName}</div>
                        <div className="text-xs text-slate-500">@{req.user?.username}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => respond(req.id, 'accepted')}
                        className="ayt-btn-primary h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respond(req.id, 'declined')}
                        className="h-8 px-2.5 rounded-lg text-xs border border-slate-300 dark:border-slate-700"
                        aria-label="Decline"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-base font-bold">Sent Pending Requests ({outgoing.length})</h2>
            {outgoing.length === 0 ? (
              <div className="rounded-xl ayt-surface p-5 text-xs text-slate-500">No outgoing pending requests.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {outgoing.map((req) => (
                  <div key={req.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={req.user?.avatarUrl} name={req.user?.displayName ?? 'Member'} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{req.user?.displayName}</div>
                        <div className="text-xs text-slate-500">
                          @{req.user?.username} · Pending
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFriend(req.id, req.user?.displayName)}
                      className="h-8 px-3 rounded-lg text-xs border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {!loading && (tab === 'suggested' || (!user && tab === 'friends')) && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold">
            Suggested Members ({suggestedMembers.length})
          </h2>
          {suggestedMembers.length === 0 ? (
            <EmptyState
              title="No new suggestions"
              description="All matching members are already in your network or blocked list."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {suggestedMembers.map((member) => (
                <div key={member.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/profile/${member.username}`)}
                    className="flex items-center gap-3 min-w-0 text-start"
                  >
                    <Avatar src={member.avatarUrl} name={member.displayName} frame={member.profileFrame} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1 text-sm font-semibold truncate">
                        <span className="truncate">{member.displayName}</span>
                        <VerifiedIcon show={member.isVerified} />
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        @{member.username} · {member.role.replace('_', ' ')}
                      </div>
                    </div>
                  </button>
                  {user && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => sendRequest(member.id)}
                        className="h-8 px-3 rounded-lg text-xs font-semibold ayt-btn-primary inline-flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => blockUser(member.id, member.displayName)}
                        aria-label="Block user"
                        title="Block user"
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-amber-500 hover:bg-amber-500/10"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && tab === 'blocked' && user && (
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold">Blocked Users ({filteredBlocks.length})</h2>
          {filteredBlocks.length === 0 ? (
            <EmptyState title="No blocked users" description="Users you block will appear here and can be unblocked at any time." />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredBlocks.map((b) => (
                <div key={b.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={b.avatarUrl} name={b.displayName} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{b.displayName}</div>
                      <div className="text-xs text-slate-500">
                        @{b.username} · Blocked {formatRelativeTime(b.createdAt)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => unblockUser(b.blockedId)}
                    className="h-8 px-3 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
