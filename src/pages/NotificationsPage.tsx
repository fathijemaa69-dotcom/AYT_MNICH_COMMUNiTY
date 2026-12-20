import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { NotificationItem } from '../types.ts';
import { EmptyState, LoadingState, PageHeader, SignInGate, formatRelativeTime } from '../components/ui/Primitives.tsx';

export function NotificationsPage() {
  const { user, setUnreadNotifications, navigate, toast, subscribeWs, t } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications', {}, true);
      setItems(res.notifications);
      setUnreadNotifications(res.notifications.filter((n) => !n.isRead).length);
    } catch {
      toast('Could not load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, setUnreadNotifications, toast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return subscribeWs((msg) => {
      if (msg.type === 'notification:new') {
        const incoming = msg.payload as NotificationItem;
        setItems((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
      }
    });
  }, [subscribeWs]);

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' }, true);
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadNotifications(0);
      toast('All notifications marked read.', 'success');
    } catch {
      toast('Failed to update notifications.', 'error');
    }
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' }, true).catch(() => {});
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadNotifications((c) => Math.max(0, c - 1));
    }
    if (item.linkPath) navigate(item.linkPath);
  };

  if (!user) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.nav.notifications} subtitle="Real-time alerts for comments, friend requests, and platform announcements." />
        <SignInGate title="Sign in to view your notifications" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.notifications}
        subtitle="Real-time updates delivered over WebSockets and stored in PostgreSQL."
        action={
          items.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={markAllRead}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark all read</span>
            </button>
          )
        }
      />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="You’re all caught up"
          description="New comments, friend requests, and platform alerts will appear here."
        />
      ) : (
        <div className="space-y-2">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => openNotification(n)}
              className={`w-full rounded-xl ayt-surface p-4 text-start flex items-start gap-3 transition-colors hover:border-violet-500/40 ${
                !n.isRead ? 'bg-violet-500/5 dark:bg-violet-500/10 border-violet-500/30' : ''
              }`}
            >
              <Bell className={`w-4 h-4 mt-0.5 shrink-0 ${!n.isRead ? 'text-violet-500' : 'text-slate-400'}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{n.title}</span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                </div>
                {n.body && <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{n.body}</p>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
