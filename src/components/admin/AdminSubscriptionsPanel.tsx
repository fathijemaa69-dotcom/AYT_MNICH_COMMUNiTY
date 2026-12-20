import { useCallback, useEffect, useState } from 'react';
import { Crown, RefreshCw, Tag, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../lib/firebase.ts';
import { useApp } from '../../context/AppContext.tsx';

function fmtMoney(cents: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function AdminSubscriptionsPanel() {
  const { toast } = useApp();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  const [planDrafts, setPlanDrafts] = useState<Record<string, { monthlyPriceCents: number; annualPriceCents: number; trialDays: number; trialEnabled: boolean; isActive: boolean }>>({});
  const [newCoupon, setNewCoupon] = useState({
    code: '',
    description: '',
    discountType: 'percent' as 'percent' | 'fixed',
    discountValue: 15,
    maxRedemptions: 100,
    perUserLimit: 1,
    campaignTag: '',
  });
  const [ticketReplies, setTicketReplies] = useState<Record<number, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/api/admin/subscriptions/overview', {}, true);
      setData(res);
      const drafts: typeof planDrafts = {};
      for (const p of res.plans ?? []) {
        drafts[p.code] = {
          monthlyPriceCents: p.monthlyPriceCents,
          annualPriceCents: p.annualPriceCents,
          trialDays: p.trialDays,
          trialEnabled: p.trialEnabled,
          isActive: p.isActive,
        };
      }
      setPlanDrafts(drafts);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load subscriptions dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const savePlan = async (code: string) => {
    const draft = planDrafts[code];
    if (!draft) return;
    try {
      await apiFetch(`/api/admin/subscriptions/plans/${code}`, { method: 'PUT', body: JSON.stringify(draft) }, true);
      toast(`Updated ${code} pricing & configuration.`, 'success');
      await loadOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save plan.', 'error');
    }
  };

  const toggleBenefit = async (id: number, isEnabled: boolean) => {
    try {
      await apiFetch(`/api/admin/subscriptions/benefits/${id}`, { method: 'PUT', body: JSON.stringify({ isEnabled }) }, true);
      toast('Benefit status updated.', 'success');
      await loadOverview();
    } catch {
      toast('Failed to update benefit.', 'error');
    }
  };

  const createCoupon = async () => {
    try {
      await apiFetch(
        '/api/admin/subscriptions/coupons',
        { method: 'POST', body: JSON.stringify({ ...newCoupon, code: newCoupon.code.trim().toUpperCase() }) },
        true,
      );
      setNewCoupon({ code: '', description: '', discountType: 'percent', discountValue: 15, maxRedemptions: 100, perUserLimit: 1, campaignTag: '' });
      toast('Discount coupon created.', 'success');
      await loadOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create coupon.', 'error');
    }
  };

  const toggleCoupon = async (id: number, isActive: boolean) => {
    try {
      await apiFetch(`/api/admin/subscriptions/coupons/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }, true);
      await loadOverview();
    } catch {
      toast('Failed to toggle coupon.', 'error');
    }
  };

  const respondTicket = async (id: number, status: 'in_progress' | 'resolved' | 'closed') => {
    const reply = (ticketReplies[id] || '').trim();
    if (!reply) {
      toast('Write a response first.', 'info');
      return;
    }
    try {
      await apiFetch(
        `/api/admin/subscriptions/support-tickets/${id}`,
        { method: 'PATCH', body: JSON.stringify({ status, adminResponse: reply }) },
        true,
      );
      setTicketReplies((prev) => ({ ...prev, [id]: '' }));
      toast(`Ticket #${id} updated to ${status}.`, 'success');
      await loadOverview();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update ticket.', 'error');
    }
  };

  const kpis = data?.kpis ?? {};
  const totalSubs = Math.max(1, Number(kpis.totalSubscribers || 1));

  return (
    <div className="space-y-5">
      {/* Header & Provider Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <Crown className="w-4 h-4 text-violet-500" />
          <span className="font-bold">Subscriptions, Pricing &amp; Billing Administration</span>
          {data?.provider?.configured ? (
            <span className="inline-flex items-center gap-1 text-emerald-500 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Stripe ({data.provider.mode})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-amber-500 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5" /> Provider unconfigured
            </span>
          )}
        </div>
        <button type="button" onClick={loadOverview} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs inline-flex items-center gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Accurate Billing KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Subscribers', val: Number(kpis.totalSubscribers ?? 0).toLocaleString() },
          { label: 'Active Paid', val: Number(kpis.activePaid ?? 0).toLocaleString() },
          { label: 'Free Memberships', val: Number(kpis.freeMemberships ?? 0).toLocaleString() },
          { label: 'New (7d)', val: Number(kpis.newSubscriptions7d ?? 0).toLocaleString() },
          { label: 'Verified MRR', val: fmtMoney(Number(kpis.mrrCents ?? 0)) },
          { label: 'Verified ARR', val: fmtMoney(Number(kpis.arrCents ?? 0)) },
          { label: 'Failed / Past Due', val: Number(kpis.failedPayments ?? 0).toLocaleString() },
          { label: 'Cancellations / Refunds', val: `${kpis.cancelledCount ?? 0} / ${kpis.refundCount ?? 0}` },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl ayt-surface p-4">
            <div className="text-[11px] text-slate-500">{item.label}</div>
            <div className="text-xl font-bold font-mono-tabular mt-0.5">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Plan Distribution */}
      <section className="rounded-2xl ayt-surface p-5 space-y-3">
        <h3 className="font-display text-sm font-bold">Plan Distribution</h3>
        <div className="space-y-2 text-xs">
          {Object.entries(data?.planDistribution ?? {}).map(([planCode, count]) => {
            const pct = Math.round((Number(count) / totalSubs) * 100);
            return (
              <div key={planCode} className="space-y-1">
                <div className="flex justify-between font-mono-tabular">
                  <span className="font-semibold">{planCode.replace('_', ' ')}</span>
                  <span>{String(count)} ({pct}%)</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-violet-600 to-blue-500" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dynamic Plan & Pricing Editor (No Code Changes Needed) */}
      <section className="rounded-2xl ayt-surface p-5 space-y-3">
        <h3 className="font-display text-sm font-bold">Configurable Plans &amp; Pricing (cents)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {(data?.plans ?? []).map((p: any) => {
            const d = planDrafts[p.code];
            if (!d) return null;
            return (
              <div key={p.code} className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-2.5 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{p.name} ({p.code})</span>
                  <button type="button" onClick={() => savePlan(p.code)} className="ayt-btn-primary px-3 py-1 rounded-lg font-semibold">Save</button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-500">Monthly (¢)</span>
                    <input type="number" value={d.monthlyPriceCents} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.code]: { ...d, monthlyPriceCents: Number(e.target.value) } }))} className="w-full h-8 px-2 rounded bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono-tabular" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-500">Annual (¢)</span>
                    <input type="number" value={d.annualPriceCents} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.code]: { ...d, annualPriceCents: Number(e.target.value) } }))} className="w-full h-8 px-2 rounded bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono-tabular" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-slate-500">Trial Days</span>
                    <input type="number" value={d.trialDays} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.code]: { ...d, trialDays: Number(e.target.value) } }))} className="w-full h-8 px-2 rounded bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 font-mono-tabular" />
                  </label>
                </div>
                <div className="flex gap-4">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={d.trialEnabled} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.code]: { ...d, trialEnabled: e.target.checked } }))} className="accent-violet-600" />
                    Trial Enabled
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={d.isActive} onChange={(e) => setPlanDrafts((prev) => ({ ...prev, [p.code]: { ...d, isActive: e.target.checked } }))} className="accent-violet-600" />
                    Active
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Benefits Engine Controls */}
      <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
        <h3 className="font-display text-sm font-bold">Membership Benefits Engine ({(data?.benefits ?? []).length})</h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800/70 max-h-64 overflow-y-auto">
          {(data?.benefits ?? []).map((b: any) => (
            <div key={b.id} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold truncate">{b.name} <span className="text-slate-500 font-mono-tabular">({b.benefitKey})</span></div>
                <div className="text-[11px] text-slate-500 truncate">{JSON.stringify(b.applicablePlans)}</div>
              </div>
              <button
                type="button"
                onClick={() => toggleBenefit(b.id, !b.isEnabled)}
                className={`px-2.5 py-1 rounded-md font-semibold shrink-0 ${b.isEnabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}
              >
                {b.isEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Coupons Management */}
      <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
        <h3 className="font-display text-sm font-bold flex items-center gap-1.5"><Tag className="w-4 h-4 text-violet-500" /> Promotional Coupons ({kpis.couponRedemptionsTotal ?? 0} total redemptions)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input type="text" value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} placeholder="CODE" className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 uppercase" />
          <select value={newCoupon.discountType} onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value as 'percent' | 'fixed' })} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
            <option value="percent">% Percent</option>
            <option value="fixed">Fixed (¢)</option>
          </select>
          <input type="number" min={1} value={newCoupon.discountValue} onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: Number(e.target.value) })} className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          <button type="button" onClick={createCoupon} className="ayt-btn-primary h-9 rounded-lg font-semibold">Create Coupon</button>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
          {(data?.coupons ?? []).map((c: any) => (
            <div key={c.id} className="py-2 flex items-center justify-between gap-2">
              <div>
                <span className="font-mono-tabular font-bold">{c.code}</span> · {c.discountType === 'percent' ? `${c.discountValue}%` : fmtMoney(c.discountValue, c.currency)} · {c.redemptionsCount}/{c.maxRedemptions} used
              </div>
              <button type="button" onClick={() => toggleCoupon(c.id, !c.isActive)} className={`px-2.5 py-1 rounded text-[11px] font-semibold ${c.isActive ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/15 text-slate-400'}`}>
                {c.isActive ? 'Active' : 'Paused'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Billing Support Tickets & Webhook Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <section className="rounded-2xl ayt-surface p-5 space-y-3">
          <h3 className="font-display text-sm font-bold">Billing Support Queue ({(data?.tickets ?? []).length})</h3>
          {(data?.tickets ?? []).length === 0 ? (
            <p className="text-slate-500">No billing tickets open.</p>
          ) : (
            (data?.tickets ?? []).map((t: any) => (
              <div key={t.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-2">
                <div className="flex justify-between font-bold">
                  <span>{t.subject}</span>
                  <span className="uppercase text-[10px] text-violet-500">{t.status}</span>
                </div>
                <p className="text-slate-500">{t.description}</p>
                <div className="flex gap-2">
                  <input type="text" value={ticketReplies[t.id] ?? ''} onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))} placeholder="Reply to member…" className="flex-1 h-8 px-2 rounded bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800" />
                  <button type="button" onClick={() => respondTicket(t.id, 'resolved')} className="px-3 h-8 rounded bg-emerald-600 text-white font-semibold">Resolve</button>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="rounded-2xl ayt-surface p-5 space-y-2">
          <h3 className="font-display text-sm font-bold">Verified Webhook Events ({(data?.webhooks ?? []).length})</h3>
          {(data?.webhooks ?? []).length === 0 ? (
            <p className="text-slate-500">No signed webhook deliveries received yet.</p>
          ) : (
            (data?.webhooks ?? []).map((w: any) => (
              <div key={w.id} className="py-1.5 border-b border-slate-200 dark:border-slate-800/70 flex justify-between gap-2">
                <span className="font-mono-tabular truncate">{w.eventType}</span>
                <span className={w.processingStatus === 'processed' ? 'text-emerald-500' : 'text-amber-500'}>{w.processingStatus}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
