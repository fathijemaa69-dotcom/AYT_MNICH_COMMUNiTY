import React, { useCallback, useEffect, useState } from 'react';
import { Hash, MessageSquarePlus, Search, Send, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { DmMessage, DmThread, UserProfile } from '../types.ts';
import {
  Avatar,
  EmptyState,
  LoadingState,
  PageHeader,
  SignInGate,
  VerifiedIcon,
  formatRelativeTime,
} from '../components/ui/Primitives.tsx';

export function MessagesPage() {
  const { user, toast, joinWsRoom, leaveWsRoom, subscribeWs, t, navigate } = useApp();
  const [threads, setThreads] = useState<DmThread[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeThreadId, setActiveThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [memberQuery, setMemberQuery] = useState('');

  const loadThreads = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ threads: DmThread[] }>('/api/dm/threads', {}, true);
      setThreads(res.threads);
      if (res.threads.length > 0 && !activeThreadId) {
        setActiveThreadId(res.threads[0].id);
      }
    } catch {
      toast('Could not load conversations.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, activeThreadId, toast]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (!activeThreadId || !user) return;
    const room = `dm:${activeThreadId}`;
    joinWsRoom(room);
    apiFetch<{ messages: DmMessage[] }>(`/api/dm/threads/${activeThreadId}/messages`, {}, true)
      .then((res) => setMessages(res.messages))
      .catch(() => toast('Unable to load thread messages.', 'error'));

    const unsub = subscribeWs((msg) => {
      if (msg.type === 'dm:message') {
        const incoming = msg.payload as DmMessage;
        setThreads((prev) =>
          prev.map((th) =>
            th.id === incoming.threadId
              ? { ...th, lastMessage: { threadId: incoming.threadId, content: incoming.content, createdAt: incoming.createdAt } }
              : th,
          ),
        );
        if (incoming.threadId === activeThreadId) {
          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
        }
      }
    });

    return () => {
      leaveWsRoom(room);
      unsub();
    };
  }, [activeThreadId, user, joinWsRoom, leaveWsRoom, subscribeWs, toast]);

  const openNewMessagePicker = async () => {
    setPickerOpen(true);
    setMemberQuery('');
    try {
      const res = await apiFetch<{ users: UserProfile[] }>('/api/users');
      setMembers(res.users.filter((u) => u.id !== user?.id));
    } catch {
      toast('Could not load member list.', 'error');
    }
  };

  const startThread = async (targetUserId: number) => {
    try {
      const res = await apiFetch<{ thread: { id: number } }>(
        '/api/dm/threads',
        { method: 'POST', body: JSON.stringify({ targetUserId }) },
        true,
      );
      setPickerOpen(false);
      await loadThreads();
      setActiveThreadId(res.thread.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to start conversation.', 'error');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThreadId || !draft.trim()) return;
    try {
      const res = await apiFetch<{ message: DmMessage }>(
        `/api/dm/threads/${activeThreadId}/messages`,
        { method: 'POST', body: JSON.stringify({ content: draft.trim() }) },
        true,
      );
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setThreads((prev) =>
        prev.map((th) =>
          th.id === activeThreadId
            ? { ...th, lastMessage: { threadId: activeThreadId, content: res.message.content, createdAt: res.message.createdAt } }
            : th,
        ),
      );
      setDraft('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send message.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.nav.messages} subtitle="Real-time direct conversations backed by PostgreSQL and WebSockets." />
        <SignInGate title="Sign in to access your messages" />
      </div>
    );
  }

  const sq = searchQuery.trim().toLowerCase();
  const filteredThreads = threads.filter((thread) => {
    if (!sq) return true;
    const other = thread.members.find((m) => m.id !== user.id) ?? thread.members[0];
    const label = `${thread.title || ''} ${other?.displayName || ''} ${other?.username || ''} ${thread.lastMessage?.content || ''}`.toLowerCase();
    return label.includes(sq);
  });

  const activeThread = threads.find((th) => th.id === activeThreadId);
  const activeOther = activeThread?.members.find((m) => m.id !== user.id) ?? activeThread?.members[0];
  const filteredMembers = members.filter(
    (m) =>
      !memberQuery.trim() ||
      m.displayName.toLowerCase().includes(memberQuery.trim().toLowerCase()) ||
      m.username.toLowerCase().includes(memberQuery.trim().toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.messages}
        subtitle="Real-time direct messaging backed by PostgreSQL and WebSockets. End-to-end encryption is planned for a future audited release."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/servers')}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Hash className="w-3.5 h-3.5" />
              <span>Group Servers</span>
            </button>
            <button
              type="button"
              onClick={openNewMessagePicker}
              className="ayt-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>New Message</span>
            </button>
          </div>
        }
      />

      {loading ? (
        <LoadingState />
      ) : threads.length === 0 ? (
        <EmptyState
          title="No conversations yet"
          description="Start a real-time chat with any member or join a group server channel."
          action={
            <button
              type="button"
              onClick={openNewMessagePicker}
              className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold"
            >
              Start a Conversation
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[500px]">
          {/* Thread List with Search */}
          <aside className="md:col-span-4 rounded-2xl ayt-surface p-2.5 flex flex-col gap-2 max-h-[560px]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search conversations…"
                className="w-full h-9 ps-8 pe-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-1">
              {filteredThreads.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">No matching conversations.</p>
              ) : (
                filteredThreads.map((thread) => {
                  const other = thread.members.find((m) => m.id !== user.id) ?? thread.members[0];
                  const label = thread.title || other?.displayName || 'Conversation';
                  const active = thread.id === activeThreadId;
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => setActiveThreadId(thread.id)}
                      className={`flex items-center gap-3 p-3 rounded-xl text-start transition-colors ${
                        active
                          ? 'bg-violet-500/15 border border-violet-500/30'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 border border-transparent'
                      }`}
                    >
                      <Avatar src={other?.avatarUrl} name={label} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold truncate">{label}</span>
                          {thread.lastMessage?.createdAt && (
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatRelativeTime(thread.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {thread.lastMessage?.content || 'No messages yet'}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Active Conversation */}
          <section className="md:col-span-8 rounded-2xl ayt-surface flex flex-col overflow-hidden max-h-[560px]">
            {activeThread && (
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800/80 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => activeOther && navigate(`/profile/${activeOther.username}`)}
                  className="flex items-center gap-2.5 min-w-0 text-start"
                >
                  <Avatar src={activeOther?.avatarUrl} name={activeOther?.displayName ?? 'Member'} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {activeThread.title || activeOther?.displayName || 'Conversation'}
                    </div>
                    {activeOther && (
                      <div className="text-[11px] text-slate-500">@{activeOther.username}</div>
                    )}
                  </div>
                </button>
              </div>
            )}

            <div className="flex-1 p-4 overflow-y-auto space-y-3">
              {messages.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-12">Send the first message below.</p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === user.id;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm break-words ${
                          mine
                            ? 'bg-gradient-to-br from-violet-600 to-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-[#080d1a] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {m.content}
                      </div>
                      <span className="text-[11px] text-slate-400 mt-1 px-1">
                        {mine ? 'You' : m.senderDisplayName} · {formatRelativeTime(m.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            <form
              onSubmit={sendMessage}
              className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Write a message…"
                className="flex-1 h-10 px-3.5 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-violet-500"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="ayt-btn-primary h-10 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{t.common.send}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* New Message Member Picker Modal */}
      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl ayt-surface p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Start a Direct Message</h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close member picker"
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search members by name or username…"
                className="w-full h-9 ps-9 pe-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div className="max-h-72 overflow-y-auto space-y-1.5">
              {filteredMembers.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No members found.</p>
              ) : (
                filteredMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => startThread(m.id)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/70 text-start transition-colors"
                  >
                    <Avatar src={m.avatarUrl} name={m.displayName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-sm font-semibold truncate">
                        <span className="truncate">{m.displayName}</span>
                        <VerifiedIcon show={m.isVerified} />
                      </div>
                      <div className="text-xs text-slate-500">@{m.username}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
