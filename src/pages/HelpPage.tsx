import { BookOpen, Database, Lock, Rocket } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { PageHeader } from '../components/ui/Primitives.tsx';

export function HelpPage() {
  const { setShowOnboarding, navigate, t } = useApp();

  const sections = [
    {
      icon: Rocket,
      title: 'Part 01 Foundation',
      body: 'This release establishes the responsive application shell, official brand identity, 20 modular routes, multilingual RTL/LTR switching, customizable themes, Firebase authentication, PostgreSQL database schema, and real-time WebSocket hub.',
    },
    {
      icon: Database,
      title: 'Permanent Data & Honesty',
      body: 'Every post, comment, message, friendship, bookmark, and listing is stored in PostgreSQL. Upcoming modules (Video Hosting, Paid Checkout, Stories Expiration, Voice/Video Rooms, AI Assistance) are honestly labeled as planned across Parts 02–05.',
    },
    {
      icon: Lock,
      title: 'Security & Privacy',
      body: 'Authentication tokens are verified server-side on every protected API endpoint. All SQL queries use parameterized Drizzle ORM bindings. Admin routes enforce role-based access control.',
    },
    {
      icon: BookOpen,
      title: 'Ready for Part 02',
      body: 'The relational schema, WebSocket rooms, modular page structure, and API route patterns are structured so upcoming phases extend the ecosystem without rebuilding the foundation.',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.help}
        subtitle="Orientation, architecture decisions, and roadmap overview for AYT MNICH COMMUNITY."
        action={
          <button
            type="button"
            onClick={() => setShowOnboarding(true)}
            className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            Launch Quick Guide
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sections.map((s) => {
          const Icon = s.icon;
          return (
            <article key={s.title} className="rounded-2xl ayt-surface p-6 space-y-2.5">
              <Icon className="w-5 h-5 text-violet-500" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{s.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
            </article>
          );
        })}
      </div>

      <section className="rounded-2xl ayt-surface p-6 space-y-4">
        <h2 className="font-display text-base font-bold">Planned Development Roadmap</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            { phase: 'Phase 1', text: 'Brand shell, Auth, Profiles, Permanent Feed, Friends, Notifications, Admin.' },
            { phase: 'Phase 2', text: 'Expanded Messaging, Server Roles, Moderation Queues, Voice Channels, Groups.' },
            { phase: 'Phase 3', text: 'Stories with expiration, Short Reels, Video Channels, Official Gaming APIs, Events.' },
            { phase: 'Phase 4–5', text: 'Design Editor, Verified Wallet Checkout, Creator Payouts, Optional AI Assistant.' },
          ].map((item) => (
            <div key={item.phase} className="rounded-xl bg-slate-100/70 dark:bg-[#080d1a] p-4 border border-slate-200 dark:border-slate-800/80 space-y-1">
              <div className="font-display font-bold text-violet-600 dark:text-violet-400">{item.phase}</div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Customize Theme & Language
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Back to Dashboard
          </button>
        </div>
      </section>
    </div>
  );
}
