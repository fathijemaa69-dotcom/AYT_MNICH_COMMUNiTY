import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, FileText, Send, Sparkles, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import { PageHeader, SignInGate, formatRelativeTime } from '../components/ui/Primitives.tsx';

const GRADIENT_CHOICES = [
  { label: 'Cosmic Violet', value: 'from-violet-600 via-indigo-600 to-blue-500' },
  { label: 'Atlas Sunset', value: 'from-rose-700 via-amber-600 to-indigo-900' },
  { label: 'Olive Horizon', value: 'from-emerald-800 via-teal-700 to-slate-900' },
  { label: 'Midnight Cyber', value: 'from-blue-600 via-violet-600 to-purple-700' },
  { label: 'Ocean Cyan', value: 'from-cyan-600 via-blue-700 to-slate-900' },
];

interface DraftRow {
  id: number;
  title: string;
  content: string;
  category: string;
  postType: string;
  visibility: string;
  updatedAt: string;
}

interface AnalyticsData {
  stats: {
    totalPosts: number;
    totalReactions: number;
    totalComments: number;
    totalShares: number;
    followers: number;
    totalVideos: number;
    totalDrafts: number;
  };
  recentPosts: Array<{ id: number; title: string | null; content: string; likesCount: number; commentsCount: number; sharesCount: number; createdAt: string }>;
}

export function CreatorStudioPage() {
  const { user, navigate, toast, t } = useApp();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'banner' | 'frame' | 'country_bg' | 'background' | 'theme' | 'overlay' | 'template'>('frame');
  const [section, setSection] = useState<'marketplace' | 'design_market'>('design_market');
  const [currency, setCurrency] = useState<'coins' | 'diamonds'>('coins');
  const [price, setPrice] = useState('250');
  const [previewGradient, setPreviewGradient] = useState(GRADIENT_CHOICES[0].value);
  const [submitting, setSubmitting] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [drafts, setDrafts] = useState<DraftRow[]>([]);

  const loadStudio = useCallback(async () => {
    if (!user) return;
    try {
      const [aRes, dRes] = await Promise.all([
        apiFetch<AnalyticsData>('/api/creator/analytics', {}, true),
        apiFetch<{ drafts: DraftRow[] }>('/api/creator/drafts', {}, true),
      ]);
      setAnalytics(aRes);
      setDrafts(dRes.drafts ?? []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => { void loadStudio(); }, [loadStudio]);

  if (!user) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.nav.creator_studio} subtitle="Real PostgreSQL analytics, drafts manager, and digital catalog publishing." />
        <SignInGate title="Sign in to open Creator Studio" />
      </div>
    );
  }

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/marketplace', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), description: description.trim(), category, section, currency, price: Math.max(0, Math.floor(Number(price) || 0)), previewGradient }),
      }, true);
      toast('Listing published to the catalog.', 'success');
      setTitle('');
      setDescription('');
      navigate(section === 'design_market' ? '/design-market' : '/marketplace');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to publish listing.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const publishDraft = async (d: DraftRow) => {
    try {
      await apiFetch('/api/social/posts', {
        method: 'POST',
        body: JSON.stringify({ title: d.title || undefined, content: d.content, category: d.category, postType: d.postType, visibility: d.visibility }),
      }, true);
      await apiFetch(`/api/creator/drafts/${d.id}`, { method: 'DELETE' }, true);
      setDrafts((prev) => prev.filter((x) => x.id !== d.id));
      toast('Draft published to Social Feed.', 'success');
      void loadStudio();
    } catch {
      toast('Could not publish draft.', 'error');
    }
  };

  const deleteDraft = async (id: number) => {
    await apiFetch(`/api/creator/drafts/${id}`, { method: 'DELETE' }, true);
    setDrafts((prev) => prev.filter((x) => x.id !== id));
    toast('Draft deleted.', 'info');
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t.nav.creator_studio} subtitle="Real engagement counts from PostgreSQL, saved post drafts, and digital listing publisher." />

      {/* Real Analytics Cards (never fabricated) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Published Posts', value: analytics?.stats.totalPosts ?? 0 },
          { label: 'Reactions', value: analytics?.stats.totalReactions ?? 0 },
          { label: 'Comments', value: analytics?.stats.totalComments ?? 0 },
          { label: 'Shares', value: analytics?.stats.totalShares ?? 0 },
          { label: 'Followers', value: analytics?.stats.followers ?? 0 },
          { label: 'Videos', value: analytics?.stats.totalVideos ?? 0 },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl ayt-surface p-4">
            <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
            <div className="font-mono-tabular text-2xl font-bold mt-0.5">{stat.value.toLocaleString()}</div>
          </div>
        ))}
      </section>

      {/* Drafts Manager */}
      <section className="rounded-2xl ayt-surface p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold flex items-center gap-2"><FileText className="w-4 h-4 text-violet-500" /> Post Drafts ({drafts.length})</h2>
          <button type="button" onClick={() => navigate('/feed')} className="text-xs text-violet-500 hover:underline">Open Feed Composer</button>
        </div>
        {drafts.length === 0 ? (
          <p className="text-xs text-slate-500">No saved drafts. Use “Save Draft” in the Social Feed composer.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {drafts.map((d) => (
              <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{d.title || 'Untitled draft'}</div>
                  <div className="text-xs text-slate-500 truncate">{d.content} · Updated {formatRelativeTime(d.updatedAt)}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => publishDraft(d)} className="ayt-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><Send className="w-3 h-3" /> Publish</button>
                  <button type="button" onClick={() => deleteDraft(d.id)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-500"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recent Post Performance */}
      {analytics && analytics.recentPosts.length > 0 && (
        <section className="rounded-2xl ayt-surface p-5 space-y-3">
          <h2 className="font-display text-sm font-bold flex items-center gap-2"><BarChart3 className="w-4 h-4 text-violet-500" /> Post Performance</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 text-start font-medium">Post</th>
                  <th className="py-2 text-end font-medium">Reactions</th>
                  <th className="py-2 text-end font-medium">Comments</th>
                  <th className="py-2 text-end font-medium">Shares</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {analytics.recentPosts.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pe-4 max-w-xs truncate font-medium">{p.title || p.content}</td>
                    <td className="py-2.5 text-end font-mono-tabular">{p.likesCount}</td>
                    <td className="py-2.5 text-end font-mono-tabular">{p.commentsCount}</td>
                    <td className="py-2.5 text-end font-mono-tabular">{p.sharesCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Existing Marketplace Publisher */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handlePublish} className="lg:col-span-7 rounded-2xl ayt-surface p-6 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-bold">
            <Sparkles className="w-4 h-4 text-violet-500" />
            <span>Publish Digital Listing</span>
          </div>
          <label className="block space-y-1.5 text-xs font-medium">
            <span>Title</span>
            <input type="text" required minLength={3} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Atlas Dusk Profile Banner" className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          </label>
          <label className="block space-y-1.5 text-xs font-medium">
            <span>Description</span>
            <textarea required minLength={10} maxLength={500} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the design, resolution, and intended use…" className="w-full p-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5 text-xs font-medium">
              <span>Section</span>
              <select value={section} onChange={(e) => setSection(e.target.value as 'marketplace' | 'design_market')} className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="design_market">AYT Design Market</option>
                <option value="marketplace">Marketplace</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="frame">Avatar Frame</option>
                <option value="banner">Profile Banner</option>
                <option value="country_bg">Country Background</option>
                <option value="background">Abstract Background</option>
                <option value="theme">UI Theme</option>
                <option value="overlay">Stream Overlay</option>
                <option value="template">Creator Template</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span>Currency</span>
              <select value={currency} onChange={(e) => setCurrency(e.target.value as 'coins' | 'diamonds')} className="w-full h-10 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="coins">AYT Coins</option>
                <option value="diamonds">Diamonds</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span>Price (0 = Free)</span>
              <input type="number" min={0} max={100000} value={price} onChange={(e) => setPrice(e.target.value)} className="w-full h-10 px-3 rounded-lg text-sm font-mono-tabular bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {GRADIENT_CHOICES.map((g) => (
              <button key={g.value} type="button" onClick={() => setPreviewGradient(g.value)} title={g.label} className={`h-10 rounded-lg bg-gradient-to-br ${g.value} border-2 ${previewGradient === g.value ? 'border-white scale-105' : 'border-transparent'}`} />
            ))}
          </div>
          <button type="submit" disabled={submitting} className="ayt-btn-primary w-full h-10 rounded-xl text-sm font-semibold disabled:opacity-50">
            {submitting ? 'Publishing…' : 'Publish to Catalog'}
          </button>
        </form>

        <aside className="lg:col-span-5 space-y-3">
          <div className="text-xs font-semibold text-slate-500">Live Card Preview</div>
          <div className="rounded-2xl ayt-surface overflow-hidden">
            <div className={`h-36 bg-gradient-to-br ${previewGradient} p-4 flex items-end`}>
              <span className="text-[11px] font-medium text-white bg-black/35 backdrop-blur-sm px-2 py-0.5 rounded capitalize">{category.replace('_', ' ')}</span>
            </div>
            <div className="p-5 space-y-2">
              <h3 className="font-display text-base font-bold">{title || 'Your listing title'}</h3>
              <p className="text-xs text-slate-500 leading-relaxed">{description || 'A concise preview of your digital asset description appears here.'}</p>
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500">By {user.displayName}</span>
                <span className="font-mono-tabular font-bold">{Number(price) === 0 ? 'Free' : `${Number(price || 0).toLocaleString()} ${currency === 'diamonds' ? 'Diamonds' : 'Coins'}`}</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
