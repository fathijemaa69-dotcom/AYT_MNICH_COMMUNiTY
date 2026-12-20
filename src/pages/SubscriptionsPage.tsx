import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Download,
  ExternalLink,
  Headphones,
  HelpCircle,
  Lock,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch, getIdToken } from '../lib/firebase.ts';
import { EmptyState, PageHeader } from '../components/ui/Primitives.tsx';

type SubTab = 'plans' | 'manage' | 'billing' | 'support';

interface PlanRow {
  id: number;
  code: string;
  name: string;
  tagline: string;
  description: string;
  currency: string;
  monthlyPriceCents: number;
  annualPriceCents: number;
  introPriceCents: number | null;
  introDurationDays: number | null;
  trialEnabled: boolean;
  trialDays: number;
  badgeLabel: string | null;
  accentGradient: string;
  availableCurrencies: string[];
}

interface BenefitRow {
  id: number;
  benefitKey: string;
  name: string;
  description: string;
  category: string;
  valueType: 'boolean' | 'limit' | 'tier' | string;
  applicablePlans: Record<string, boolean | number | string>;
}

function formatMoney(cents: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

function renderBenefitValue(val: boolean | number | string | undefined) {
  if (val === true) return <Check className="w-4 h-4 text-emerald-500 mx-auto" aria-label="Included" />;
  if (val === false || val === undefined || val === 'none') return <X className="w-4 h-4 text-slate-400/60 mx-auto" aria-label="Not included" />;
  return <span className="text-xs font-semibold font-mono-tabular capitalize">{String(val)}</span>;
}

export function SubscriptionsPage() {
  const { user, routeSearch, handleSignIn, toast } = useApp();

  const [tab, setTab] = useState<SubTab>('plans');
  const [viewBanner, setViewBanner] = useState<'success' | 'failed' | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [currency, setCurrency] = useState('USD');
  const [loading, setLoading] = useState(true);

  const [catalog, setCatalog] = useState<{
    plans: PlanRow[];
    benefits: BenefitRow[];
    provider: { name: string; configured: boolean; mode: string; webhookConfigured: boolean };
    policies: { cancellation: string; trialDisclosure: string; safetyGuarantee: string };
    faq: Array<{ q: string; a: string }>;
  } | null>(null);

  const [mySub, setMySub] = useState<any | null>(null);
  const [history, setHistory] = useState<{
    transactions: any[];
    invoices: any[];
    refunds: any[];
    paymentMethods: any[];
  }>({ transactions: [], invoices: [], refunds: [], paymentMethods: [] });
  const [tickets, setTickets] = useState<any[]>([]);

  // Checkout / coupon state
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState<any | null>(null);
  const [consentRenewals, setConsentRenewals] = useState(false);
  const [requestTrial, setRequestTrial] = useState(false);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [ticketForm, setTicketForm] = useState({
    category: 'billing_problem' as 'billing_problem' | 'benefits_question' | 'cancellation_help' | 'payment_status' | 'refund_request',
    subject: '',
    description: '',
  });

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const tParam = params.get('tab') as SubTab | null;
    if (tParam && ['plans', 'manage', 'billing', 'support'].includes(tParam)) setTab(tParam);
    const vParam = params.get('view');
    if (vParam === 'success' || vParam === 'failed') setViewBanner(vParam);
  }, [routeSearch]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<NonNullable<typeof catalog>>(`/api/subscriptions/plans?currency=${encodeURIComponent(currency)}`);
      setCatalog(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load membership plans.', 'error');
    } finally {
      setLoading(false);
    }
  }, [currency, toast]);

  const loadMySub = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<any>('/api/subscriptions/me', {}, true);
      setMySub(res);
    } catch {
      // non-fatal
    }
  }, [user]);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<typeof history>('/api/subscriptions/billing-history', {}, true);
      setHistory(res);
    } catch {
      // non-fatal
    }
  }, [user]);

  const loadTickets = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ tickets: any[] }>('/api/subscriptions/support-tickets', {}, true);
      setTickets(res.tickets ?? []);
    } catch {
      // non-fatal
    }
  }, [user]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    if (user) {
      void loadMySub();
      if (tab === 'billing') void loadHistory();
      if (tab === 'support') void loadTickets();
    }
  }, [user, tab, loadMySub, loadHistory, loadTickets]);

  const effectivePlan = mySub?.effectivePlanCode || 'FREE';

  const handleValidateCoupon = async (planCode = 'AYT_PRO') => {
    if (!user) return handleSignIn();
    if (!couponCode.trim()) return;
    try {
      const res = await apiFetch<any>(
        '/api/subscriptions/coupons/validate',
        {
          method: 'POST',
          body: JSON.stringify({ code: couponCode.trim(), planCode, billingCycle, currency }),
        },
        true,
      );
      setCouponPreview(res);
      toast(`Coupon ${res.code} valid: -${formatMoney(res.discountCents, res.currency)}`, 'success');
    } catch (err) {
      setCouponPreview(null);
      toast(err instanceof Error ? err.message : 'Coupon is not valid.', 'error');
    }
  };

  const handleSubscribe = async (plan: PlanRow) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    if (plan.code !== 'FREE' && !consentRenewals) {
      toast('Please check the renewal & cancellation consent box before continuing.', 'info');
      return;
    }
    setBusyPlan(plan.code);
    try {
      const res = await apiFetch<{ checkoutUrl?: string; mode?: string }>(
        '/api/subscriptions/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            planCode: plan.code,
            billingCycle,
            currency,
            couponCode: couponPreview?.code || undefined,
            requestTrial: plan.trialEnabled && requestTrial,
            consentRenewals,
          }),
        },
        true,
      );
      if (res.mode === 'free') {
        toast('Switched to Free Membership.', 'success');
        await loadMySub();
        setTab('manage');
      } else if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Checkout unavailable.', 'error');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleCancel = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/subscriptions/cancel', { method: 'POST' }, true);
      toast(res.message, 'info');
      await loadMySub();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not cancel subscription.', 'error');
    }
  };

  const handleResume = async () => {
    try {
      await apiFetch('/api/subscriptions/resume', { method: 'POST' }, true);
      toast('Subscription auto-renewal resumed.', 'success');
      await loadMySub();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not resume subscription.', 'error');
    }
  };

  const handleOpenPortal = async () => {
    try {
      const res = await apiFetch<{ url: string }>('/api/subscriptions/billing-portal', { method: 'POST' }, true);
      if (res.url) window.location.assign(res.url);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Billing portal unavailable.', 'error');
    }
  };

  const handleUpdateNotifPrefs = async (key: 'notifyRenewals' | 'notifyPromos', val: boolean) => {
    try {
      await apiFetch('/api/subscriptions/preferences', { method: 'PATCH', body: JSON.stringify({ [key]: val }) }, true);
      await loadMySub();
      toast('Notification preference updated.', 'success');
    } catch {
      toast('Failed to save preference.', 'error');
    }
  };

  const handleDownloadInvoice = async (invoiceId: number, invoiceNumber: string) => {
    try {
      const token = await getIdToken();
      const resp = await fetch(`/api/subscriptions/invoices/${invoiceId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('Unable to download invoice.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${invoiceNumber}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const handleSubmitTicket = async () => {
    try {
      await apiFetch('/api/subscriptions/support-tickets', { method: 'POST', body: JSON.stringify(ticketForm) }, true);
      setTicketForm({ category: 'billing_problem', subject: '', description: '' });
      toast('Billing support ticket submitted.', 'success');
      await loadTickets();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Please complete the ticket form.', 'error');
    }
  };

  const currencies = catalog?.plans?.[0]?.availableCurrencies ?? ['USD', 'EUR', 'MAD', 'GBP'];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Memberships & Subscriptions"
        subtitle="Configurable tiers, transparent benefits, verified billing webhooks, and full freedom to upgrade, downgrade, or cancel anytime."
        action={
          <div className="flex items-center gap-2">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="h-9 px-3 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              aria-label="Currency selector"
            >
              {currencies.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            {user && (
              <span className="px-3 py-1.5 rounded-xl bg-violet-600/15 border border-violet-500/35 text-xs font-bold text-violet-700 dark:text-violet-300 inline-flex items-center gap-1.5 whitespace-nowrap">
                <Crown className="w-3.5 h-3.5" /> {effectivePlan.replace('_', ' ')}
              </span>
            )}
          </div>
        }
      />

      {/* Post-Checkout Confirmation or Failure Banners (Re-checked against server, never blindly trusted) */}
      {viewBanner === 'success' && (
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
            <div>
              <div className="font-bold text-sm">Checkout Session Returned</div>
              <p className="mt-0.5">
                Your live subscription status is verified directly from signed provider webhooks. Current verified status: <strong>{mySub?.subscription?.status || 'Loading…'}</strong>.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setViewBanner(null)} className="p-1.5 rounded-lg hover:bg-emerald-500/15">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {viewBanner === 'failed' && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
            <XCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <div>
              <div className="font-bold text-sm">Checkout Cancelled or Payment Failed</div>
              <p className="mt-0.5">No subscription upgrade was applied. You can retry whenever ready or contact Billing Support for assistance.</p>
            </div>
          </div>
          <button type="button" onClick={() => setViewBanner(null)} className="p-1.5 rounded-lg hover:bg-rose-500/15">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Honest Provider Status Banner */}
      {catalog && !catalog.provider.configured && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Payment Provider Not Connected:</strong> Live card checkout requires <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> in server environment variables. No fake charges or simulated paid upgrades are ever created. Plan comparison, benefits engine, coupons, billing records, and support tickets are active.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'plans', label: 'Plans & Comparison', icon: Sparkles },
          { id: 'manage', label: 'My Subscription', icon: Crown },
          { id: 'billing', label: 'Billing & Invoices', icon: Receipt },
          { id: 'support', label: 'Billing Support', icon: Headphones },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as SubTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-violet-600/15 border-violet-500/40 text-violet-700 dark:text-white'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* PLANS & COMPARISON TAB */}
      {tab === 'plans' && (
        <div className="space-y-8">
          {/* Controls bar: Billing Cycle + Coupon + Consent */}
          <div className="rounded-2xl ayt-surface p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border ${billingCycle === 'monthly' ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white' : 'border-slate-200 dark:border-slate-800'}`}
              >
                Monthly Billing
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${billingCycle === 'annual' ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-white' : 'border-slate-200 dark:border-slate-800'}`}
              >
                Annual Billing
                <span className="text-[10px] font-bold text-emerald-500">Save ~17%</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Tag className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Coupon (e.g. LAUNCH20)"
                  className="h-9 ps-8 pe-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 uppercase"
                />
              </div>
              <button
                type="button"
                onClick={() => handleValidateCoupon('AYT_PRO')}
                className="h-9 px-3.5 rounded-xl text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10"
              >
                Apply
              </button>
            </div>
          </div>

          {couponPreview && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400 px-1">
              Coupon <strong>{couponPreview.code}</strong> ready: {couponPreview.discountType === 'percent' ? `${couponPreview.discountValue}% off` : formatMoney(couponPreview.discountCents, couponPreview.currency)} — {couponPreview.description}
            </div>
          )}

          {/* Explicit Disclosure & Consent Checkboxes */}
          <div className="rounded-xl ayt-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={consentRenewals}
                onChange={(e) => setConsentRenewals(e.target.checked)}
                className="mt-0.5 accent-violet-600"
              />
              <span>
                I understand paid plans renew automatically until cancelled, and I can cancel anytime from <strong>My Subscription</strong>.
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={requestTrial}
                onChange={(e) => setRequestTrial(e.target.checked)}
                className="accent-violet-600"
              />
              <span>Request eligible free trial</span>
            </label>
          </div>

          {/* 4 Membership Plan Cards */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-80 rounded-2xl ayt-surface animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
              {(catalog?.plans ?? []).map((plan) => {
                const isCurrent = user && effectivePlan === plan.code;
                const priceCents = billingCycle === 'annual' ? plan.annualPriceCents : plan.monthlyPriceCents;
                const perMonth = billingCycle === 'annual' ? Math.round(plan.annualPriceCents / 12) : plan.monthlyPriceCents;
                const keyHighlights = (catalog?.benefits ?? [])
                  .filter((b) => {
                    const val = b.applicablePlans?.[plan.code];
                    return val === true || (typeof val === 'number' && val > 0) || (typeof val === 'string' && val !== 'none');
                  })
                  .slice(0, 6);

                return (
                  <div
                    key={plan.code}
                    className={`rounded-2xl ayt-surface overflow-hidden flex flex-col border transition-transform duration-200 hover:-translate-y-0.5 ${
                      isCurrent ? 'border-emerald-500/60 ring-1 ring-emerald-500/30' : plan.code === 'AYT_PRO' ? 'border-violet-500/50' : ''
                    }`}
                  >
                    <div className={`h-2 bg-gradient-to-r ${plan.accentGradient}`} />
                    <div className="p-5 flex-1 flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                          <p className="text-xs text-slate-500 mt-0.5">{plan.tagline}</p>
                        </div>
                        {isCurrent ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-500 text-[10px] font-bold uppercase whitespace-nowrap">
                            Current
                          </span>
                        ) : plan.badgeLabel ? (
                          <span className="px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-500 text-[10px] font-bold uppercase whitespace-nowrap">
                            {plan.badgeLabel}
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-baseline gap-1 font-mono-tabular">
                          <span className="text-3xl font-extrabold">{priceCents === 0 ? 'Free' : formatMoney(priceCents, plan.currency)}</span>
                          {priceCents > 0 && <span className="text-xs text-slate-500">/{billingCycle === 'annual' ? 'year' : 'month'}</span>}
                        </div>
                        {billingCycle === 'annual' && priceCents > 0 && (
                          <div className="text-[11px] text-slate-500 font-mono-tabular">≈ {formatMoney(perMonth, plan.currency)}/month billed annually</div>
                        )}
                        {plan.trialEnabled && plan.trialDays > 0 && (
                          <div className="text-[11px] text-cyan-500 font-semibold">{plan.trialDays}-day free trial for eligible accounts</div>
                        )}
                      </div>

                      <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 flex-1">
                        {keyHighlights.map((b) => {
                          const v = b.applicablePlans?.[plan.code];
                          return (
                            <li key={b.benefitKey} className="flex items-start gap-2">
                              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                              <span>
                                {b.name}
                                {typeof v === 'number' ? `: ${v}` : typeof v === 'string' ? `: ${v}` : ''}
                              </span>
                            </li>
                          );
                        })}
                      </ul>

                      <button
                        type="button"
                        disabled={Boolean(isCurrent) || busyPlan === plan.code}
                        onClick={() => handleSubscribe(plan)}
                        className={`w-full h-10 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 ${
                          isCurrent ? 'border border-emerald-500/40 text-emerald-500' : 'ayt-btn-primary'
                        }`}
                      >
                        {isCurrent
                          ? 'Active Plan'
                          : busyPlan === plan.code
                            ? 'Preparing Checkout…'
                            : plan.code === 'FREE'
                              ? 'Switch to Free'
                              : `Choose ${plan.name}`}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Feature Comparison Matrix */}
          <section className="rounded-2xl ayt-surface p-5 space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-bold">Complete Plan Feature Comparison</h2>
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-3 text-start">Benefit</th>
                  {(catalog?.plans ?? []).map((p) => (
                    <th key={p.code} className="py-3 text-center font-bold text-slate-800 dark:text-slate-100">{p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {(catalog?.benefits ?? []).map((b) => (
                  <tr key={b.benefitKey}>
                    <td className="py-3 pe-4">
                      <div className="font-semibold">{b.name}</div>
                      <div className="text-[11px] text-slate-500">{b.description}</div>
                    </td>
                    {(catalog?.plans ?? []).map((p) => (
                      <td key={p.code} className="py-3 text-center">
                        {renderBenefitValue(b.applicablePlans?.[p.code])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Policies & FAQ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
              <h2 className="font-display text-base font-bold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-500" /> Terms, Trial &amp; Cancellation</h2>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{catalog?.policies.safetyGuarantee}</p>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{catalog?.policies.cancellation}</p>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{catalog?.policies.trialDisclosure}</p>
            </section>
            <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
              <h2 className="font-display text-base font-bold flex items-center gap-2"><HelpCircle className="w-4 h-4 text-violet-500" /> Frequently Asked Questions</h2>
              {(catalog?.faq ?? []).map((f) => (
                <div key={f.q} className="pb-2 border-b border-slate-200 dark:border-slate-800/70 last:border-0">
                  <div className="font-bold">{f.q}</div>
                  <p className="text-slate-500 mt-0.5">{f.a}</p>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}

      {/* MANAGE SUBSCRIPTION TAB */}
      {tab === 'manage' && (
        <div className="space-y-5">
          {!user ? (
            <EmptyState
              icon={Crown}
              title="Sign in to manage your subscription"
              description="View your active plan, renewal dates, benefits quotas, and cancellation options."
              action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>}
            />
          ) : (
            <>
              <section className="rounded-2xl ayt-surface p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-violet-500">Current Membership</div>
                    <h2 className="font-display text-2xl font-bold mt-0.5">{mySub?.plan?.name || effectivePlan}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Status: <strong className="uppercase">{mySub?.subscription?.status || 'FREE'}</strong>
                      {mySub?.subscription?.billingCycle && mySub.subscription.billingCycle !== 'none' && ` · ${mySub.subscription.billingCycle}`}
                      {mySub?.subscription?.currentPeriodEnd && ` · Renews / Ends ${formatDate(mySub.subscription.currentPeriodEnd)}`}
                      {mySub?.subscription?.cancelAtPeriodEnd && ' · (Cancellation scheduled at period end)'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setTab('plans')} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                      Change Plan
                    </button>
                    <button type="button" onClick={handleOpenPortal} className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5" /> Update Payment Method <ExternalLink className="w-3 h-3" />
                    </button>
                    {mySub?.subscription?.planCode !== 'FREE' && (
                      mySub?.subscription?.cancelAtPeriodEnd ? (
                        <button type="button" onClick={handleResume} className="px-4 py-2 rounded-xl text-xs font-semibold border border-emerald-500/40 text-emerald-500">
                          Resume Auto-Renewal
                        </button>
                      ) : (
                        <button type="button" onClick={handleCancel} className="px-4 py-2 rounded-xl text-xs font-semibold border border-rose-500/40 text-rose-500">
                          Cancel Future Renewals
                        </button>
                      )
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-500 border-t border-slate-200 dark:border-slate-800 pt-3">
                  Cancellation takes effect at the end of your current billing period—you keep full paid access until then, and no further charges will be made.
                </p>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl ayt-surface p-5 space-y-3">
                  <h3 className="font-display text-sm font-bold">Active Benefits Snapshot</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
                    {(mySub?.benefits ?? []).map((b: any) => (
                      <div key={b.benefitKey} className="py-2 flex items-center justify-between gap-2">
                        <span>{b.name}</span>
                        <span className="font-mono-tabular font-semibold">{String(b.value)}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <div className="space-y-5">
                  <section className="rounded-2xl ayt-surface p-5 space-y-3 text-xs">
                    <h3 className="font-display text-sm font-bold">Subscription Notifications</h3>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span>Upcoming renewals &amp; trial reminders</span>
                      <input type="checkbox" checked={mySub?.subscription?.notifyRenewals !== false} onChange={(e) => handleUpdateNotifPrefs('notifyRenewals', e.target.checked)} className="accent-violet-600" />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span>Promotional discounts &amp; seasonal offers</span>
                      <input type="checkbox" checked={Boolean(mySub?.subscription?.notifyPromos)} onChange={(e) => handleUpdateNotifPrefs('notifyPromos', e.target.checked)} className="accent-violet-600" />
                    </label>
                  </section>

                  <section className="rounded-2xl ayt-surface p-5 space-y-2 text-xs">
                    <h3 className="font-display text-sm font-bold">Recent Lifecycle Events</h3>
                    {(mySub?.events ?? []).length === 0 ? (
                      <p className="text-slate-500">No subscription events recorded yet.</p>
                    ) : (
                      (mySub?.events ?? []).slice(0, 8).map((ev: any) => (
                        <div key={ev.id} className="py-1.5 border-b border-slate-200 dark:border-slate-800/60 flex justify-between gap-2">
                          <span className="capitalize">{ev.eventType.replace(/_/g, ' ')}</span>
                          <span className="text-slate-500 font-mono-tabular">{formatDate(ev.createdAt)}</span>
                        </div>
                      ))
                    )}
                  </section>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* BILLING & INVOICES TAB */}
      {tab === 'billing' && (
        <div className="space-y-5">
          {!user ? (
            <EmptyState icon={Receipt} title="Sign in for billing history" description="Review verified transactions, download invoices, and manage saved payment references." action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>} />
          ) : (
            <>
              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Saved Payment Method References</h2>
                <p className="text-xs text-slate-500 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Full card numbers and CVVs are never stored on AYT MNICH servers.</p>
                {history.paymentMethods.length === 0 ? (
                  <p className="text-xs text-slate-500">No saved payment method references yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {history.paymentMethods.map((m) => (
                      <div key={m.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex items-center justify-between">
                        <span className="font-semibold uppercase">{m.brand || m.methodType} •••• {m.last4 || '****'}</span>
                        <span className="text-slate-500 font-mono-tabular">{m.expMonth}/{m.expYear}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Transactions &amp; Invoices</h2>
                {history.invoices.length === 0 && history.transactions.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No verified payment transactions or invoices yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800/70 text-xs">
                    {history.invoices.map((inv) => (
                      <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold font-mono-tabular">{inv.invoiceNumber}</div>
                          <div className="text-slate-500">{inv.status} · {formatDate(inv.issuedAt)}</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono-tabular font-bold">{formatMoney(inv.totalCents, inv.currency)}</span>
                          <button type="button" onClick={() => handleDownloadInvoice(inv.id, inv.invoiceNumber)} className="px-2.5 py-1 rounded-lg border border-violet-500/40 text-violet-500 inline-flex items-center gap-1">
                            <Download className="w-3 h-3" /> Invoice
                          </button>
                        </div>
                      </div>
                    ))}
                    {history.transactions.map((tx) => (
                      <div key={`tx-${tx.id}`} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold capitalize">{tx.paymentType} · {tx.status}</div>
                          <div className="text-slate-500">{formatDate(tx.createdAt)}</div>
                        </div>
                        <span className="font-mono-tabular font-bold">{formatMoney(tx.totalCents, tx.currency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* BILLING SUPPORT TAB */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {!user ? (
            <div className="lg:col-span-12">
              <EmptyState icon={Headphones} title="Sign in for billing support" description="Report billing problems, ask about benefits, or request refund assistance." action={<button type="button" onClick={handleSignIn} className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">Sign in</button>} />
            </div>
          ) : (
            <>
              <section className="lg:col-span-5 rounded-2xl ayt-surface p-5 space-y-3">
                <h2 className="font-display text-base font-bold">Open Billing Support Ticket</h2>
                <select value={ticketForm.category} onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value as typeof ticketForm.category })} className="w-full h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                  <option value="billing_problem">Billing Problem</option>
                  <option value="benefits_question">Subscription Benefits Question</option>
                  <option value="cancellation_help">Cancellation Help</option>
                  <option value="payment_status">Incorrect Payment Status</option>
                  <option value="refund_request">Refund Request</option>
                </select>
                <input type="text" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} placeholder="Subject" className="w-full h-10 px-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <textarea rows={4} value={ticketForm.description} onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })} placeholder="Describe your billing issue or request…" className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                <button type="button" onClick={handleSubmitTicket} className="w-full h-10 rounded-xl ayt-btn-primary text-xs font-semibold">Submit Ticket</button>
              </section>

              <section className="lg:col-span-7 rounded-2xl ayt-surface p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold">My Billing Tickets ({tickets.length})</h2>
                  <button type="button" onClick={loadTickets} className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                {tickets.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6">No billing support tickets submitted yet.</p>
                ) : (
                  <div className="space-y-3 text-xs">
                    {tickets.map((t) => (
                      <div key={t.id} className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">{t.subject}</span>
                          <span className="uppercase text-[10px] font-bold text-violet-500">{t.status}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{t.description}</p>
                        {t.adminResponse && (
                          <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-emerald-600 dark:text-emerald-400">
                            <strong>Support Reply:</strong> {t.adminResponse}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}
