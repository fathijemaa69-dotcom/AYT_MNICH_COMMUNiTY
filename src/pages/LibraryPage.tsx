import { useCallback, useEffect, useState } from 'react';
import { Folder, FolderPlus, Lock, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { BookmarkItem } from '../types.ts';
import { EmptyState, LoadingState, PageHeader, SignInGate, formatRelativeTime } from '../components/ui/Primitives.tsx';

interface CollectionRow {
  id: number;
  name: string;
  description: string | null;
  isPrivate: boolean;
  items: Array<{ postId: number; title: string | null; content: string; category: string }>;
}

export function LibraryPage() {
  const { user, wallet, transactions, toast, t } = useApp();
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [collections, setCollections] = useState<CollectionRow[]>([]);
  const [newColName, setNewColName] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [bmRes, colRes] = await Promise.all([
        apiFetch<{ bookmarks: BookmarkItem[] }>('/api/bookmarks', {}, true),
        apiFetch<{ collections: CollectionRow[] }>('/api/collections', {}, true),
      ]);
      setBookmarks(bmRes.bookmarks ?? []);
      setCollections(colRes.collections ?? []);
    } catch {
      toast('Could not load saved items.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, toast]);

  useEffect(() => { void load(); }, [load]);

  const removeBookmark = async (id: number) => {
    try {
      await apiFetch(`/api/bookmarks/${id}`, { method: 'DELETE' }, true);
      setBookmarks((prev) => prev.filter((b) => b.id !== id));
      toast('Removed from Library.', 'info');
    } catch {
      toast('Could not remove item.', 'error');
    }
  };

  const createCollection = async () => {
    if (!newColName.trim()) return;
    try {
      const res = await apiFetch<{ collection: CollectionRow }>('/api/collections', {
        method: 'POST',
        body: JSON.stringify({ name: newColName.trim(), isPrivate: true }),
      }, true);
      setCollections((prev) => [res.collection, ...prev]);
      setNewColName('');
      toast('Private collection created.', 'success');
    } catch {
      toast('Could not create collection.', 'error');
    }
  };

  const deleteCollection = async (id: number) => {
    try {
      await apiFetch(`/api/collections/${id}`, { method: 'DELETE' }, true);
      setCollections((prev) => prev.filter((c) => c.id !== id));
      toast('Collection removed.', 'info');
    } catch {
      toast('Could not delete collection.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.nav.library} subtitle="Your saved posts, private collections, and server-verified wallet ledger." />
        <SignInGate title="Sign in to open your library" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader title={t.nav.library} subtitle="Saved bookmarks, private collections, and server-validated AYT Coins & Diamonds ledger." />

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl ayt-surface p-6 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">AYT Coins Balance</div>
          <div className="font-display font-mono-tabular text-3xl font-bold">{(wallet?.aytCoins ?? 0).toLocaleString()}</div>
          <p className="text-xs text-slate-500 pt-1">Server-authoritative balance verified atomically during Marketplace checkout.</p>
        </div>
        <div className="rounded-2xl ayt-surface p-6 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Diamonds Balance</div>
          <div className="font-display font-mono-tabular text-3xl font-bold">{(wallet?.diamonds ?? 0).toLocaleString()}</div>
          <p className="text-xs text-slate-500 pt-1">Premium currency used for Design Market items and exclusive creator packs.</p>
        </div>
      </section>

      {/* Private Saved Collections */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2"><Folder className="w-4 h-4 text-violet-500" /> Saved Collections ({collections.length})</h2>
          <div className="flex items-center gap-2">
            <input value={newColName} onChange={(e) => setNewColName(e.target.value)} placeholder="New folder name…" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <button type="button" onClick={createCollection} className="ayt-btn-primary px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><FolderPlus className="w-3.5 h-3.5" /> Create</button>
          </div>
        </div>
        {collections.length === 0 ? (
          <div className="rounded-xl ayt-surface p-5 text-xs text-slate-500">Create private folders to organize saved posts, guides, and design ideas.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {collections.map((col) => (
              <div key={col.id} className="rounded-xl ayt-surface p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold flex items-center gap-1.5">
                    {col.isPrivate && <Lock className="w-3 h-3 text-slate-400" />}
                    {col.name}
                    <span className="text-xs font-normal text-slate-500">· {col.items.length}</span>
                  </div>
                  <button type="button" onClick={() => deleteCollection(col.id)} className="text-slate-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
                {col.items.slice(0, 3).map((it) => (
                  <div key={it.postId} className="text-xs text-slate-600 dark:text-slate-400 truncate border-t border-slate-200/70 dark:border-slate-800/70 pt-1.5">
                    {it.title || it.content}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">Wallet Transaction History</h2>
        {transactions.length === 0 ? (
          <div className="rounded-xl ayt-surface p-5 text-xs text-slate-500">No wallet transactions recorded yet.</div>
        ) : (
          <div className="rounded-2xl ayt-surface overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-start font-medium">Description</th>
                  <th className="py-3 px-4 text-start font-medium">Type</th>
                  <th className="py-3 px-4 text-end font-medium">Amount</th>
                  <th className="py-3 px-4 text-end font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-4 font-medium">{tx.description}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 capitalize">{tx.txType.replace('_', ' ')}</td>
                    <td className={`py-3 px-4 text-end font-mono-tabular font-semibold ${tx.amount >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} {tx.currency === 'diamonds' ? 'Diamonds' : 'Coins'}
                    </td>
                    <td className="py-3 px-4 text-end text-xs text-slate-500 whitespace-nowrap">{formatRelativeTime(tx.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">Saved Bookmarks ({bookmarks.length})</h2>
        {loading ? (
          <LoadingState />
        ) : bookmarks.length === 0 ? (
          <EmptyState title="No saved items yet" description="Click Save on posts in the Social Feed or items in the Marketplace to keep them here." />
        ) : (
          <div className="space-y-2">
            {bookmarks.map((bm) => (
              <div key={bm.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{bm.title}</div>
                  <div className="text-xs text-slate-500 capitalize">{bm.itemType.replace('_', ' ')} · {formatRelativeTime(bm.createdAt)}</div>
                </div>
                <button type="button" onClick={() => removeBookmark(bm.id)} aria-label="Remove bookmark" className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
