import React from 'react';
import { AlertCircle, BadgeCheck, Inbox, Loader2, LogIn } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800/80">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 max-w-2xl">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function Avatar({
  src,
  name,
  size = 'md',
  frame = 'minimal',
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  frame?: string;
}) {
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-lg'
        : size === 'xl'
          ? 'w-20 h-20 text-2xl'
          : 'w-10 h-10 text-sm';

  const frameClass =
    frame === 'orbit'
      ? 'ring-2 ring-violet-500/70 ring-offset-2 ring-offset-white dark:ring-offset-[#0c1222]'
      : frame === 'electric'
        ? 'ring-2 ring-blue-500/80 ring-offset-2 ring-offset-white dark:ring-offset-[#0c1222]'
        : frame === 'prism'
          ? 'ring-2 ring-cyan-400/80 ring-offset-2 ring-offset-white dark:ring-offset-[#0c1222]'
          : '';

  const initials = (name || 'AM')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return src ? (
    <img
      src={src}
      alt={name}
      referrerPolicy="no-referrer"
      className={`${dims} ${frameClass} rounded-full object-cover shrink-0 bg-slate-800`}
    />
  ) : (
    <div
      aria-label={name}
      className={`${dims} ${frameClass} rounded-full shrink-0 bg-gradient-to-br from-violet-600 to-blue-600 text-white font-semibold flex items-center justify-center`}
    >
      {initials || 'AM'}
    </div>
  );
}

export function VerifiedIcon({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <BadgeCheck
      className="w-4 h-4 text-blue-500 dark:text-sky-400 shrink-0 inline-block"
      aria-label="Verified member"
    />
  );
}

export function LoadingState({ label }: { label?: string }) {
  const { t } = useApp();
  return (
    <div className="flex items-center justify-center gap-2.5 py-16 text-sm text-slate-500 dark:text-slate-400">
      <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
      <span>{label ?? t.common.loading}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useApp();
  return (
    <div className="rounded-xl border border-red-300 dark:border-red-500/30 bg-red-50/70 dark:bg-red-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
        <p className="text-sm text-red-800 dark:text-red-200">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 text-white hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 ayt-focus"
        >
          {t.common.retry}
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="rounded-2xl ayt-surface px-6 py-12 text-center flex flex-col items-center gap-3">
      <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-500 dark:text-slate-400">
        <Icon className="w-5 h-5" />
      </div>
      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function SignInGate({ title, description }: { title: string; description?: string }) {
  const { handleSignIn, t } = useApp();
  return (
    <div className="rounded-2xl ayt-surface px-6 py-12 text-center flex flex-col items-center gap-4">
      <div className="w-12 h-12 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-600 dark:text-violet-400">
        <LogIn className="w-5 h-5" />
      </div>
      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md">
        {description ?? t.common.signInRequired}
      </p>
      <button
        type="button"
        onClick={handleSignIn}
        className="ayt-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap ayt-focus"
      >
        {t.signIn}
      </button>
    </div>
  );
}

export function ModuleStatusLabel({ status, phase }: { status: string; phase?: number }) {
  const { t } = useApp();
  const label =
    status === 'active'
      ? t.common.active
      : status === 'foundation'
        ? t.common.foundation
        : t.common.planned;
  const tone =
    status === 'active'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'foundation'
        ? 'text-blue-700 dark:text-sky-400'
        : 'text-slate-500 dark:text-slate-400';

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
      {phase !== undefined && (
        <>
          <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
            {t.common.phase} {phase}
          </span>
          <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>
        </>
      )}
      <span className={tone}>{label}</span>
    </span>
  );
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const sec = Math.max(0, Math.floor(diff / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}
