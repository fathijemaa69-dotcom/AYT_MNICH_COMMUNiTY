import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Gamepad2,
  Link2,
  Newspaper,
  Plus,
  Server,
  Star,
  ThumbsUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import { Avatar, EmptyState, LoadingState, PageHeader, VerifiedIcon, formatRelativeTime } from '../components/ui/Primitives.tsx';

type GamingTab = 'library' | 'minecraft' | 'roblox' | 'tournaments' | 'teams' | 'leaderboards' | 'events' | 'news' | 'integrations';

interface GameRow { id: number; slug: string; title: string; genre: string; platforms: string[]; description: string; officialUrl: string; coverGradient: string; isFavorite?: boolean; }
interface GameServerRow { id: number; gameSlug: string; name: string; address: string; version: string; category: string; edition: string; description: string; votesCount: number; isVerified: boolean; votedByMe?: boolean; ownerDisplayName?: string; }
interface TeamRow { id: number; name: string; gameSlug: string; description: string; accentColor: string; leaderDisplayName: string; membersCount: number; isMember?: boolean; }
interface TournamentRow { id: number; organizerId: number | null; title: string; gameSlug: string; description: string; format: string; maxParticipants: number; status: string; startsAt: string; organizerName?: string; participants: Array<{ userId: number; displayName: string; wins: number }>; matches: Array<{ id: number; round: number; playerOneId: number | null; playerTwoId: number | null; status: string }>; isRegistered?: boolean; }
interface LeaderRow { id: number; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean; achievementsCount: number; postsCount: number; tournamentWins: number; }
interface IntegrationRow { id: number; provider: string; handle: string; isVerified: boolean; statusNote: string; }

const STATUS_PRESETS = ['Playing Minecraft', 'In a Valorant Match', 'In a Roblox Lobby', 'Streaming Gameplay', 'Taking a Break', 'Offline'];
const PROVIDERS = [
  { id: 'minecraft_java', label: 'Minecraft Java' },
  { id: 'minecraft_bedrock', label: 'Minecraft Bedrock' },
  { id: 'roblox', label: 'Roblox' },
  { id: 'steam', label: 'Steam' },
  { id: 'discord', label: 'Discord' },
  { id: 'epic', label: 'Epic Games' },
  { id: 'xbox', label: 'Xbox' },
  { id: 'playstation', label: 'PlayStation' },
  { id: 'twitch', label: 'Twitch' },
];

export function GamingPage() {
  const { user, handleSignIn, navigate, refreshMe, toast, t } = useApp();
  const [tab, setTab] = useState<GamingTab>('library');
  const [games, setGames] = useState<GameRow[]>([]);
  const [genre, setGenre] = useState('all');
  const [gameQuery, setGameQuery] = useState('');
  const [manualStatus, setManualStatus] = useState(user?.gamingStatus || '');

  const [servers, setServers] = useState<GameServerRow[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [leaderFormula, setLeaderFormula] = useState('');
  const [events, setEvents] = useState<Array<{ id: number; title: string; gameSlug: string; eventType: string; description: string; startsAt: string }>>([]);
  const [news, setNews] = useState<Array<{ id: number; title: string; summary: string; sourceType: string; gameSlug: string; createdAt: string }>>([]);
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [showAddServer, setShowAddServer] = useState(false);
  const [srvName, setSrvName] = useState('');
  const [srvAddr, setSrvAddr] = useState('');
  const [srvVer, setSrvVer] = useState('1.21');
  const [srvEdition, setSrvEdition] = useState<'Java' | 'Bedrock' | 'Crossplay' | 'Roblox' | 'PC'>('Java');
  const [srvCat, setSrvCat] = useState<'Survival' | 'PvP' | 'Roleplay' | 'Creative' | 'Minigames' | 'Competitive'>('Survival');
  const [srvDesc, setSrvDesc] = useState('');

  const [showAddTeam, setShowAddTeam] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamGame, setTeamGame] = useState('minecraft');
  const [teamDesc, setTeamDesc] = useState('');

  const [showAddTourn, setShowAddTourn] = useState(false);
  const [tournTitle, setTournTitle] = useState('');
  const [tournGame, setTournGame] = useState('valorant');
  const [tournFormat, setTournFormat] = useState<'single_elimination' | 'double_elimination' | 'round_robin'>('single_elimination');
  const [tournDate, setTournDate] = useState('');

  const [linkProvider, setLinkProvider] = useState('minecraft_java');
  const [linkHandle, setLinkHandle] = useState('');

  const loadTab = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'library') {
        const res = await apiFetch<{ games: GameRow[] }>(`/api/games?genre=${encodeURIComponent(genre)}&q=${encodeURIComponent(gameQuery)}`);
        setGames(res.games ?? []);
      } else if (tab === 'minecraft' || tab === 'roblox') {
        const res = await apiFetch<{ servers: GameServerRow[] }>(`/api/game-servers?game=${tab}`);
        setServers(res.servers ?? []);
      } else if (tab === 'teams') {
        const res = await apiFetch<{ teams: TeamRow[] }>('/api/gaming/teams');
        setTeams(res.teams ?? []);
      } else if (tab === 'tournaments') {
        const res = await apiFetch<{ tournaments: TournamentRow[] }>('/api/tournaments');
        setTournaments(res.tournaments ?? []);
      } else if (tab === 'leaderboards') {
        const res = await apiFetch<{ formula: string; leaders: LeaderRow[] }>('/api/gaming/leaderboards');
        setLeaders(res.leaders ?? []);
        setLeaderFormula(res.formula);
      } else if (tab === 'events') {
        const res = await apiFetch<{ events: typeof events }>('/api/gaming/events');
        setEvents(res.events ?? []);
      } else if (tab === 'news') {
        const res = await apiFetch<{ news: typeof news }>('/api/gaming/news');
        setNews(res.news ?? []);
      } else if (tab === 'integrations' && user) {
        const res = await apiFetch<{ integrations: IntegrationRow[] }>('/api/gaming/integrations', {}, true);
        setIntegrations(res.integrations ?? []);
      }
    } catch {
      toast('Could not load gaming data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, genre, gameQuery, user, toast]);

  useEffect(() => { void loadTab(); }, [loadTab]);

  const saveManualStatus = async (val = manualStatus) => {
    if (!user) return handleSignIn();
    try {
      await apiFetch('/api/gaming/status', { method: 'PATCH', body: JSON.stringify({ gamingStatus: val }) }, true);
      setManualStatus(val);
      await refreshMe();
      toast('Manual gaming status updated.', 'success');
    } catch {
      toast('Failed to update status.', 'error');
    }
  };

  const toggleFavGame = async (id: number) => {
    if (!user) return handleSignIn();
    const res = await apiFetch<{ isFavorite: boolean }>(`/api/games/${id}/favorite`, { method: 'POST' }, true);
    setGames((prev) => prev.map((g) => (g.id === id ? { ...g, isFavorite: res.isFavorite } : g)));
  };

  const submitServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return handleSignIn();
    try {
      await apiFetch('/api/game-servers', {
        method: 'POST',
        body: JSON.stringify({ gameSlug: tab === 'roblox' ? 'roblox' : 'minecraft', name: srvName.trim(), address: srvAddr.trim(), version: srvVer.trim(), category: srvCat, edition: tab === 'roblox' ? 'Roblox' : srvEdition, description: srvDesc.trim() }),
      }, true);
      setShowAddServer(false); setSrvName(''); setSrvAddr(''); setSrvDesc('');
      toast('Server listing submitted.', 'success');
      void loadTab();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Submission failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.gaming}
        subtitle="Game Library, Minecraft & Roblox Centers, Teams, Tournaments, Leaderboards, and honest manual activity statuses."
      />

      {/* Manual Status Bar */}
      <section className="rounded-2xl ayt-surface p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <div className="space-y-0.5">
          <div className="text-xs font-bold flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-violet-500" />
            Manual Gaming Status
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">Self-Declared</span>
          </div>
          <p className="text-[11px] text-slate-500">Clearly labeled as manually entered. We never claim to scan running apps on your device.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={manualStatus} onChange={(e) => setManualStatus(e.target.value)} placeholder="e.g. Playing Minecraft" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          <select onChange={(e) => { if (e.target.value) void saveManualStatus(e.target.value); }} defaultValue="" className="h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
            <option value="">Quick preset…</option>
            {STATUS_PRESETS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <button type="button" onClick={() => saveManualStatus()} className="ayt-btn-primary px-3.5 h-9 rounded-lg text-xs font-semibold">Save</button>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {([
          { id: 'library', label: 'Discover Games' },
          { id: 'minecraft', label: 'Minecraft Center' },
          { id: 'roblox', label: 'Roblox Center' },
          { id: 'tournaments', label: 'Tournaments' },
          { id: 'teams', label: 'Teams' },
          { id: 'leaderboards', label: 'Leaderboards' },
          { id: 'events', label: 'Events' },
          { id: 'news', label: 'News' },
          { id: 'integrations', label: 'Integrations' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${tab === item.id ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? <LoadingState /> : (
        <>
          {tab === 'library' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <input value={gameQuery} onChange={(e) => setGameQuery(e.target.value)} placeholder="Search games…" className="flex-1 min-w-[200px] h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
                <select value={genre} onChange={(e) => setGenre(e.target.value)} className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800">
                  {['all', 'Sandbox', 'Survival', 'RPG', 'FPS', 'Battle Royale', 'Sports', 'Simulation'].map((g) => <option key={g} value={g}>{g === 'all' ? 'All genres' : g}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {games.map((g) => (
                  <div key={g.id} className="rounded-2xl ayt-surface overflow-hidden flex flex-col">
                    <div className={`h-28 bg-gradient-to-br ${g.coverGradient} p-4 flex items-end justify-between`}>
                      <span className="text-[11px] font-semibold bg-black/40 text-white px-2 py-0.5 rounded">{g.genre}</span>
                      <button type="button" onClick={() => toggleFavGame(g.id)} className={`p-1.5 rounded-full bg-black/40 ${g.isFavorite ? 'text-amber-400' : 'text-white/80'}`}>
                        <Star className="w-4 h-4" fill={g.isFavorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold">{g.title}</h3>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{g.description}</p>
                      </div>
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                        <span>{(g.platforms ?? []).join(' · ')}</span>
                        {g.officialUrl && <a href={g.officialUrl} target="_blank" rel="noopener noreferrer" className="text-violet-500 hover:underline inline-flex items-center gap-0.5">Site <ExternalLink className="w-3 h-3" /></a>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(tab === 'minecraft' || tab === 'roblox') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  Community-submitted {tab === 'minecraft' ? 'Minecraft Java & Bedrock' : 'Roblox'} directory. Live player counts and uptime are never fabricated.
                </p>
                <button type="button" onClick={() => (user ? setShowAddServer(true) : handleSignIn())} className="ayt-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Submit Server</button>
              </div>
              {servers.length === 0 ? (
                <EmptyState title={`No ${tab} listings yet`} description="Be the first community owner to submit a verified or community server listing." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {servers.map((s) => (
                    <div key={s.id} className="rounded-2xl ayt-surface p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-bold flex items-center gap-1.5"><Server className="w-4 h-4 text-emerald-500" /> {s.name}</div>
                          <div className="text-xs text-slate-500">{s.edition} · {s.category} · Version {s.version}</div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return handleSignIn();
                            const r = await apiFetch<{ voted: boolean; votesCount: number }>(`/api/game-servers/${s.id}/vote`, { method: 'POST' }, true);
                            setServers((prev) => prev.map((x) => (x.id === s.id ? { ...x, votedByMe: r.voted, votesCount: r.votesCount } : x)));
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border ${s.votedByMe ? 'border-violet-500 bg-violet-500/15 text-violet-500' : 'border-slate-300 dark:border-slate-700'}`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" /> {s.votesCount}
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{s.description}</p>
                      <div className="p-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] font-mono text-xs flex items-center justify-between">
                        <span className="truncate">{s.address}</span>
                        <button type="button" onClick={() => { navigator.clipboard?.writeText(s.address).catch(() => {}); toast('Address copied.', 'success'); }} className="text-violet-500 text-[11px] font-sans font-semibold">Copy</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'tournaments' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" onClick={() => (user ? setShowAddTourn(true) : handleSignIn())} className="ayt-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><Trophy className="w-3.5 h-3.5" /> Create Tournament</button>
              </div>
              {tournaments.length === 0 ? (
                <EmptyState title="No tournaments scheduled" description="Create a single-elimination, double-elimination, or round-robin community bracket." />
              ) : (
                <div className="space-y-4">
                  {tournaments.map((tr) => (
                    <div key={tr.id} className="rounded-2xl ayt-surface p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="font-display text-base font-bold">{tr.title}</div>
                          <div className="text-xs text-slate-500 capitalize">{tr.gameSlug} · {tr.format.replace('_', ' ')} · {tr.participants.length}/{tr.maxParticipants} registered · {tr.status}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!user) return handleSignIn();
                              const r = await apiFetch<{ isRegistered: boolean }>(`/api/tournaments/${tr.id}/register`, { method: 'POST' }, true);
                              toast(r.isRegistered ? 'Registered for tournament.' : 'Registration withdrawn.', 'success');
                              void loadTab();
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tr.isRegistered ? 'border border-slate-300 dark:border-slate-700' : 'ayt-btn-primary'}`}
                          >
                            {tr.isRegistered ? 'Withdraw' : 'Register'}
                          </button>
                          {user?.id === tr.organizerId && tr.participants.length >= 2 && tr.status === 'registration' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/tournaments/${tr.id}/generate-bracket`, { method: 'POST' }, true);
                                toast('Round 1 bracket generated.', 'success');
                                void loadTab();
                              }}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-500"
                            >
                              Generate Bracket
                            </button>
                          )}
                        </div>
                      </div>
                      {tr.matches.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                          {tr.matches.map((m) => (
                            <div key={m.id} className="p-2.5 rounded-lg bg-slate-100 dark:bg-[#080d1a] flex justify-between">
                              <span>Round {m.round} Match #{m.id}</span>
                              <span className="text-slate-500 capitalize">{m.status}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'teams' && (
            <div className="space-y-4">
              <div className="flex justify-end">
                <button type="button" onClick={() => (user ? setShowAddTeam(true) : handleSignIn())} className="ayt-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> Create Team</button>
              </div>
              {teams.length === 0 ? (
                <EmptyState title="No gaming teams yet" description="Form a squad for tournaments and community matches." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {teams.map((tm) => (
                    <div key={tm.id} className="rounded-2xl ayt-surface p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="font-display text-sm font-bold">{tm.name}</div>
                        <span className="text-[11px] text-slate-500 capitalize">{tm.gameSlug}</span>
                      </div>
                      <p className="text-xs text-slate-500">{tm.description || 'Recruiting teammates.'}</p>
                      <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-slate-500">{tm.membersCount} members · Lead: {tm.leaderDisplayName}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!user) return handleSignIn();
                            await apiFetch(`/api/gaming/teams/${tm.id}/join`, { method: 'POST' }, true);
                            void loadTab();
                          }}
                          className="text-violet-500 font-semibold hover:underline"
                        >
                          {tm.isMember ? 'Leave' : 'Join'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'leaderboards' && (
            <div className="rounded-2xl ayt-surface p-5 space-y-4">
              <div className="text-xs text-slate-500">{leaderFormula}</div>
              <table className="w-full text-xs text-start">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 text-start">#</th>
                    <th className="py-2 text-start">Member</th>
                    <th className="py-2 text-end">Wins</th>
                    <th className="py-2 text-end">Achievements</th>
                    <th className="py-2 text-end">Posts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
                  {leaders.map((l, i) => (
                    <tr key={l.id}>
                      <td className="py-2.5 font-mono-tabular font-bold">{i + 1}</td>
                      <td className="py-2.5">
                        <button type="button" onClick={() => navigate(`/profile/${l.username}`)} className="flex items-center gap-2 font-semibold">
                          <Avatar name={l.displayName} src={l.avatarUrl} size="sm" />
                          <span>{l.displayName}</span>
                          {l.isVerified && <VerifiedIcon />}
                        </button>
                      </td>
                      <td className="py-2.5 text-end font-mono-tabular font-semibold">{l.tournamentWins}</td>
                      <td className="py-2.5 text-end font-mono-tabular">{l.achievementsCount}</td>
                      <td className="py-2.5 text-end font-mono-tabular">{l.postsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'events' && (
            <div className="space-y-3">
              {events.length === 0 ? <EmptyState title="No upcoming gaming events" description="Check back soon for community matches and tournament nights." /> : events.map((ev) => (
                <div key={ev.id} className="rounded-xl ayt-surface p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5"><Calendar className="w-4 h-4 text-violet-500" /> {ev.title}</div>
                    <div className="text-xs text-slate-500">{ev.description} · {new Date(ev.startsAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'news' && (
            <div className="space-y-3">
              {news.map((n) => (
                <div key={n.id} className="rounded-2xl ayt-surface p-5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Newspaper className="w-3.5 h-3.5 text-violet-500" />
                    <span className={`font-semibold uppercase text-[10px] ${n.sourceType === 'official' ? 'text-emerald-500' : 'text-slate-500'}`}>{n.sourceType}</span>
                    <span className="text-slate-500">· {formatRelativeTime(n.createdAt)}</span>
                  </div>
                  <h3 className="font-display text-sm font-bold">{n.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{n.summary}</p>
                </div>
              ))}
            </div>
          )}

          {tab === 'integrations' && (
            <div className="rounded-2xl ayt-surface p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold flex items-center gap-2"><Link2 className="w-4 h-4 text-violet-500" /> Game Account Handles</h2>
                <p className="text-xs text-slate-500">We never ask for external account passwords. Linked handles are clearly marked unverified until provider OAuth/API keys are configured.</p>
              </div>
              {user && (
                <div className="flex flex-wrap gap-2">
                  <select value={linkProvider} onChange={(e) => setLinkProvider(e.target.value)} className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                    {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </select>
                  <input value={linkHandle} onChange={(e) => setLinkHandle(e.target.value)} placeholder="Your public username / tag" className="flex-1 min-w-[180px] h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!linkHandle.trim()) return;
                      await apiFetch('/api/gaming/integrations', { method: 'POST', body: JSON.stringify({ provider: linkProvider, handle: linkHandle.trim() }) }, true);
                      setLinkHandle('');
                      toast('Handle linked (self-declared).', 'success');
                      void loadTab();
                    }}
                    className="ayt-btn-primary px-4 h-9 rounded-lg text-xs font-semibold"
                  >
                    Link Handle
                  </button>
                </div>
              )}
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {integrations.map((intg) => (
                  <div key={intg.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold capitalize">{intg.provider.replace('_', ' ')}: <span className="font-mono">{intg.handle}</span></div>
                      <div className="text-slate-500">{intg.statusNote}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/gaming/integrations/${intg.id}`, { method: 'DELETE' }, true);
                        setIntegrations((prev) => prev.filter((x) => x.id !== intg.id));
                      }}
                      className="text-red-500 font-semibold hover:underline"
                    >
                      Disconnect
                    </button>
                  </div>
                ))}
                {integrations.length === 0 && <p className="py-3 text-xs text-slate-500">No external handles linked yet.</p>}
              </div>
            </div>
          )}
        </>
      )}

      {/* Submit Game Server Modal */}
      {showAddServer && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form onSubmit={submitServer} className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3 border border-violet-500/30">
            <div className="flex justify-between"><h3 className="font-display text-base font-bold">Submit {tab === 'roblox' ? 'Roblox' : 'Minecraft'} Server</h3><button type="button" onClick={() => setShowAddServer(false)}><X className="w-4 h-4" /></button></div>
            <input required value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="Server name" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input required value={srvAddr} onChange={(e) => setSrvAddr(e.target.value)} placeholder={tab === 'roblox' ? 'Roblox experience link or ID' : 'play.example.net'} className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <input value={srvVer} onChange={(e) => setSrvVer(e.target.value)} placeholder="Version" className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
              <select value={srvCat} onChange={(e) => setSrvCat(e.target.value as typeof srvCat)} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {['Survival', 'PvP', 'Roleplay', 'Creative', 'Minigames', 'Competitive'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {tab === 'minecraft' && (
                <select value={srvEdition} onChange={(e) => setSrvEdition(e.target.value as typeof srvEdition)} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                  <option value="Java">Java</option><option value="Bedrock">Bedrock</option><option value="Crossplay">Crossplay</option>
                </select>
              )}
            </div>
            <textarea rows={2} value={srvDesc} onChange={(e) => setSrvDesc(e.target.value)} placeholder="Server description…" className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <button type="submit" className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold">Submit Listing</button>
          </form>
        </div>
      )}

      {/* Create Team Modal */}
      {showAddTeam && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3 border border-violet-500/30">
            <div className="flex justify-between"><h3 className="font-display text-base font-bold">Create Gaming Team</h3><button type="button" onClick={() => setShowAddTeam(false)}><X className="w-4 h-4" /></button></div>
            <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team name" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input value={teamGame} onChange={(e) => setTeamGame(e.target.value)} placeholder="Main game (e.g. minecraft)" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <textarea rows={2} value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} placeholder="Team bio…" className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/gaming/teams', { method: 'POST', body: JSON.stringify({ name: teamName.trim(), gameSlug: teamGame.trim(), description: teamDesc.trim() }) }, true);
                setShowAddTeam(false); setTeamName(''); setTeamDesc('');
                toast('Team created.', 'success');
                void loadTab();
              }}
              className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold"
            >
              Create Team
            </button>
          </div>
        </div>
      )}

      {/* Create Tournament Modal */}
      {showAddTourn && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3 border border-violet-500/30">
            <div className="flex justify-between"><h3 className="font-display text-base font-bold">Create Tournament</h3><button type="button" onClick={() => setShowAddTourn(false)}><X className="w-4 h-4" /></button></div>
            <input value={tournTitle} onChange={(e) => setTournTitle(e.target.value)} placeholder="Tournament title" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input value={tournGame} onChange={(e) => setTournGame(e.target.value)} placeholder="Game slug" className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
              <select value={tournFormat} onChange={(e) => setTournFormat(e.target.value as typeof tournFormat)} className="h-9 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="single_elimination">Single Elimination</option>
                <option value="double_elimination">Double Elimination</option>
                <option value="round_robin">Round Robin</option>
              </select>
            </div>
            <input type="datetime-local" value={tournDate} onChange={(e) => setTournDate(e.target.value)} className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <button
              type="button"
              onClick={async () => {
                if (!tournTitle.trim() || !tournDate) return;
                await apiFetch('/api/tournaments', { method: 'POST', body: JSON.stringify({ title: tournTitle.trim(), gameSlug: tournGame.trim(), format: tournFormat, startsAt: new Date(tournDate).toISOString() }) }, true);
                setShowAddTourn(false); setTournTitle('');
                toast('Tournament created.', 'success');
                void loadTab();
              }}
              className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold"
            >
              Launch Tournament
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
