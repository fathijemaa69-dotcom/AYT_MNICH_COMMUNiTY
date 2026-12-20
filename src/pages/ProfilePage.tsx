import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Ban,
  Camera,
  Check,
  Flag,
  Gamepad2,
  Globe,
  Link2,
  Lock,
  MessageSquare,
  Monitor,
  Palette,
  Save,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import {
  BANNER_PRESETS,
  CARD_STYLES,
  DECORATIONS,
  DESIGN_CATEGORIES,
  STATUS_OPTIONS,
  resolveProfileDesign,
} from '../lib/profile-designs.ts';
import type {
  AchievementItem,
  BookmarkItem,
  CommunityItem,
  MarketplaceItem,
  PostItem,
  ProfileDesignConfig,
  SavedDesignItem,
  UserProfile,
} from '../types.ts';
import { ImageCropModal } from '../components/modals/ImageCropModal.tsx';
import {
  Avatar,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SignInGate,
  VerifiedIcon,
  formatRelativeTime,
} from '../components/ui/Primitives.tsx';

type ProfileTab =
  | 'overview'
  | 'posts'
  | 'videos'
  | 'photos'
  | 'likes'
  | 'comments'
  | 'saved'
  | 'communities'
  | 'servers'
  | 'gaming'
  | 'achievements'
  | 'marketplace'
  | 'about';

interface ProfileResponse {
  user: UserProfile;
  canViewFull: boolean;
  isSelf: boolean;
  relationship: {
    isFollowing: boolean;
    followStatus: string | null;
    friendshipStatus: string | null;
    friendshipId: number | null;
    isFriend: boolean;
    isBlocked: boolean;
  };
  privacy: {
    canViewFollowers: boolean;
    canViewFriends: boolean;
    showStatus: boolean;
    showGaming: boolean;
  };
  stats: {
    followers: number;
    following: number;
    friends: number;
    posts: number;
    communities: number;
    achievementsPoints: number;
  };
  tabs: {
    posts: PostItem[];
    photos: Array<{ id: number; dataUrl: string; caption: string | null; createdAt: string }>;
    likes: Array<{ id: number; title: string | null; content: string; createdAt: string }>;
    comments: Array<{ id: number; content: string; postId: number; createdAt: string }>;
    saved: BookmarkItem[];
    communities: CommunityItem[];
    servers: CommunityItem[];
    achievements: AchievementItem[];
    marketplace: MarketplaceItem[];
    followers: Array<{ id: number; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean }>;
    following: Array<{ id: number; username: string; displayName: string; avatarUrl: string | null; isVerified: boolean }>;
  };
}

export function ProfilePage() {
  const { user, routeParam, routeSearch, refreshMe, recordVisit, toast, t, navigate } = useApp();
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');

  // Editor & Design Studio state
  const [editing, setEditing] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [cropType, setCropType] = useState<'avatar' | 'banner' | 'photo' | null>(null);
  const [savedDesigns, setSavedDesigns] = useState<SavedDesignItem[]>([]);
  const [designSaveName, setDesignSaveName] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [usernameEdit, setUsernameEdit] = useState('');
  const [bio, setBio] = useState('');
  const [country, setCountry] = useState('');
  const [statusMode, setStatusMode] = useState<'online' | 'idle' | 'dnd' | 'invisible' | 'offline'>('online');
  const [customStatus, setCustomStatus] = useState('');
  const [gamingStatus, setGamingStatus] = useState('');
  const [gamesText, setGamesText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [websiteLink, setWebsiteLink] = useState('');
  const [githubLink, setGithubLink] = useState('');
  const [discordTag, setDiscordTag] = useState('');
  const [design, setDesign] = useState<ProfileDesignConfig>(() => resolveProfileDesign());
  const [saving, setSaving] = useState(false);

  const [reportingOpen, setReportingOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  const targetUsername = routeParam || user?.username || '';
  const isViewingSelf = !routeParam || Boolean(user && routeParam.toLowerCase() === user.username.toLowerCase());

  const loadProfile = useCallback(async () => {
    if (!targetUsername) {
      setLoading(false);
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ProfileResponse>(`/api/profile/${encodeURIComponent(targetUsername)}`);
      setData(res);
      if (!res.isSelf) {
        recordVisit({
          visitType: 'profile',
          targetKey: `user:${res.user.username}`,
          title: res.user.displayName,
          route: `/profile/${res.user.username}`,
        });
      } else {
        setDisplayName(res.user.displayName);
        setUsernameEdit(res.user.username);
        setBio(res.user.bio ?? '');
        setCountry(res.user.country ?? '');
        setStatusMode((res.user.statusMode as typeof statusMode) || 'online');
        setCustomStatus(res.user.customStatus ?? '');
        setGamingStatus(res.user.gamingStatus ?? '');
        setGamesText((res.user.favoriteGames ?? []).join(', '));
        setInterestsText((res.user.interests ?? []).join(', '));
        setWebsiteLink(res.user.socialLinks?.website ?? '');
        setGithubLink(res.user.socialLinks?.github ?? '');
        setDiscordTag(res.user.socialLinks?.discord ?? '');
        setDesign(resolveProfileDesign(res.user.profileDesign));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile not found.');
    } finally {
      setLoading(false);
    }
  }, [targetUsername, recordVisit]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile, user?.id]);

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    if (params.get('tab') === 'edit' && isViewingSelf && user) {
      setEditing(true);
    }
  }, [routeSearch, isViewingSelf, user]);

  useEffect(() => {
    if (editing && isViewingSelf && user) {
      apiFetch<{ designs: SavedDesignItem[] }>('/api/profile/designs', {}, true)
        .then((res) => setSavedDesigns(res.designs))
        .catch(() => {});
    }
  }, [editing, isViewingSelf, user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const links: Record<string, string> = {};
      if (websiteLink.trim()) links.website = websiteLink.trim();
      if (githubLink.trim()) links.github = githubLink.trim();
      if (discordTag.trim()) links.discord = discordTag.trim();

      await apiFetch(
        '/api/profile/me',
        {
          method: 'PATCH',
          body: JSON.stringify({
            displayName: displayName.trim(),
            username: usernameEdit.trim().toLowerCase() !== data?.user.username ? usernameEdit.trim().toLowerCase() : undefined,
            bio: bio.trim(),
            country: country.trim(),
            statusMode,
            customStatus: customStatus.trim(),
            gamingStatus: gamingStatus.trim(),
            favoriteGames: gamesText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 16),
            interests: interestsText.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 16),
            socialLinks: links,
            profileDesign: design,
          }),
        },
        true,
      );
      await refreshMe();
      await loadProfile();
      setEditing(false);
      toast('Profile & design saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveDesignPreset = async () => {
    if (!designSaveName.trim()) {
      toast('Enter a name for this saved design.', 'info');
      return;
    }
    try {
      const res = await apiFetch<{ design: SavedDesignItem }>(
        '/api/profile/designs',
        { method: 'POST', body: JSON.stringify({ name: designSaveName.trim(), config: design }) },
        true,
      );
      setSavedDesigns((prev) => [res.design, ...prev]);
      setDesignSaveName('');
      toast(`Saved design "${res.design.name}".`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save design.', 'error');
    }
  };

  const deleteSavedDesign = async (id: number) => {
    try {
      await apiFetch(`/api/profile/designs/${id}`, { method: 'DELETE' }, true);
      setSavedDesigns((prev) => prev.filter((d) => d.id !== id));
    } catch {
      toast('Could not delete preset.', 'error');
    }
  };

  const toggleFollow = async () => {
    if (!user || !data) {
      toast('Sign in to follow members.', 'info');
      return;
    }
    try {
      if (data.relationship.followStatus) {
        await apiFetch(`/api/users/${data.user.id}/follow`, { method: 'DELETE' }, true);
        toast('Unfollowed.', 'info');
      } else {
        const res = await apiFetch<{ status: string }>(`/api/users/${data.user.id}/follow`, { method: 'POST' }, true);
        toast(res.status === 'pending' ? 'Follow request sent.' : `Now following ${data.user.displayName}.`, 'success');
      }
      loadProfile();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const sendFriendRequest = async () => {
    if (!user || !data) return;
    try {
      await apiFetch('/api/friends/request', { method: 'POST', body: JSON.stringify({ addresseeId: data.user.id }) }, true);
      toast('Friend request sent.', 'success');
      loadProfile();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send request.', 'error');
    }
  };

  const startMessage = async () => {
    if (!user || !data) return;
    try {
      await apiFetch('/api/dm/threads', { method: 'POST', body: JSON.stringify({ targetUserId: data.user.id }) }, true);
      navigate('/messages');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open message.', 'error');
    }
  };

  const shareProfile = async () => {
    const url = `${window.location.origin}/profile/${data?.user.username}`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Profile link copied to clipboard.', 'success');
    } catch {
      toast(url, 'info');
    }
  };

  const blockTarget = async () => {
    if (!user || !data) return;
    try {
      await apiFetch('/api/blocks', { method: 'POST', body: JSON.stringify({ blockedId: data.user.id }) }, true);
      toast(`Blocked ${data.user.displayName}.`, 'info');
      loadProfile();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not block user.', 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || reportReason.trim().length < 5) return;
    try {
      await apiFetch(
        '/api/reports',
        { method: 'POST', body: JSON.stringify({ targetType: 'user', targetId: data.user.id, reason: reportReason.trim() }) },
        true,
      );
      setReportingOpen(false);
      setReportReason('');
      toast('Profile report submitted for review.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Report failed.', 'error');
    }
  };

  if (isViewingSelf && !user) {
    return (
      <div className="space-y-6">
        <PageHeader title={t.nav.profile} subtitle="Customize your identity, 100+ profile designs, banners, achievements, and privacy." />
        <SignInGate title="Sign in to view and customize your profile" />
      </div>
    );
  }

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={loadProfile} />;
  if (!data) return null;

  const profile = data.user;
  const activeDesign = editing ? design : resolveProfileDesign(profile.profileDesign);
  const bannerPreset = BANNER_PRESETS.find((b) => b.id === activeDesign.bannerId) ?? BANNER_PRESETS[0];
  const cardStyle = CARD_STYLES.find((c) => c.id === activeDesign.cardStyle) ?? CARD_STYLES[0];
  const decoration = DECORATIONS.find((d) => d.id === activeDesign.decoration) ?? DECORATIONS[0];
  const statusObj = STATUS_OPTIONS.find((s) => s.id === (editing ? statusMode : profile.statusMode)) ?? STATUS_OPTIONS[4];

  const TABS: Array<{ id: ProfileTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'posts', label: `Posts (${data.stats.posts})` },
    { id: 'videos', label: 'Videos' },
    { id: 'photos', label: `Photos (${data.tabs.photos.length})` },
    { id: 'likes', label: 'Likes' },
    { id: 'comments', label: 'Comments' },
    ...(data.isSelf ? [{ id: 'saved' as ProfileTab, label: 'Saved' }] : []),
    { id: 'communities', label: `Communities (${data.tabs.communities.length})` },
    { id: 'servers', label: `Servers (${data.tabs.servers.length})` },
    { id: 'gaming', label: 'Gaming' },
    { id: 'achievements', label: `Achievements (${data.tabs.achievements.length})` },
    { id: 'marketplace', label: 'Marketplace' },
    { id: 'about', label: 'About' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.isSelf ? 'My Profile' : profile.displayName}
        subtitle={`@${profile.username} · ${profile.role.replace('_', ' ')}${profile.country ? ` · ${profile.country}` : ''}`}
        action={
          data.isSelf ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={shareProfile}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Palette className="w-3.5 h-3.5" />
                <span>{editing ? 'Close Studio' : 'Design Studio'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={shareProfile}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Copy Link</span>
            </button>
          )
        }
      />

      {/* Preview Mode Switcher when Editing */}
      {editing && data.isSelf && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 font-medium">Live Profile Preview</span>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg ayt-surface">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium ${previewDevice === 'desktop' ? 'bg-violet-600 text-white' : 'text-slate-500'}`}
            >
              <Monitor className="w-3.5 h-3.5" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 font-medium ${previewDevice === 'mobile' ? 'bg-violet-600 text-white' : 'text-slate-500'}`}
            >
              <Smartphone className="w-3.5 h-3.5" /> Mobile
            </button>
          </div>
        </div>
      )}

      {/* Profile Hero Card */}
      <div className={editing && previewDevice === 'mobile' ? 'max-w-sm mx-auto transition-all' : 'transition-all'}>
        <section
          className={`rounded-2xl overflow-hidden ${cardStyle.className}`}
          style={activeDesign.borderEffect === 'neon' ? { borderColor: activeDesign.accentHex, boxShadow: `0 0 28px ${activeDesign.accentHex}33` } : undefined}
        >
          {/* Banner */}
          <div
            className={`h-40 sm:h-48 relative bg-gradient-to-br ${bannerPreset.gradient} ${activeDesign.animatedBg ? 'animate-pulse' : ''}`}
            style={
              profile.bannerUrl
                ? {
                    backgroundImage: `url(${profile.bannerUrl})`,
                    backgroundSize: 'cover',
                    backgroundPosition: `center ${activeDesign.bannerPosY}%`,
                  }
                : undefined
            }
          >
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
            {data.isSelf && editing && (
              <button
                type="button"
                onClick={() => setCropType('banner')}
                className="absolute top-3 end-3 px-3 py-1.5 rounded-lg bg-black/55 backdrop-blur-md text-white text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/75"
              >
                <Camera className="w-3.5 h-3.5" /> Upload Banner
              </button>
            )}
            <div className="absolute bottom-3 start-4 text-[11px] font-medium text-white/90 bg-black/40 backdrop-blur-sm px-2.5 py-1 rounded-md">
              {bannerPreset.label} · {activeDesign.category}
            </div>
          </div>

          {/* Identity Bar */}
          <div className={`px-6 pb-6 ${activeDesign.headerStyle === 'centered' ? 'text-center' : ''}`}>
            <div
              className={`-mt-12 flex flex-col gap-4 ${
                activeDesign.headerStyle === 'centered'
                  ? 'items-center'
                  : 'sm:flex-row sm:items-end justify-between'
              }`}
            >
              <div className="relative inline-block w-fit">
                <div className={`rounded-full p-0.5 ${decoration.ringClass}`}>
                  <Avatar
                    src={profile.avatarUrl}
                    name={editing ? displayName || profile.displayName : profile.displayName}
                    size="xl"
                    frame="minimal"
                  />
                </div>
                {data.privacy.showStatus && (
                  <span
                    title={statusObj.label}
                    className={`w-4 h-4 rounded-full border-2 border-white dark:border-[#0c1222] absolute bottom-1 end-1 ${statusObj.dot}`}
                  />
                )}
                {data.isSelf && editing && (
                  <button
                    type="button"
                    onClick={() => setCropType('avatar')}
                    aria-label="Upload avatar"
                    className="absolute -bottom-1 -start-1 p-1.5 rounded-full bg-violet-600 text-white shadow-lg hover:bg-violet-500"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Action Buttons */}
              {!data.isSelf && user && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleFollow}
                    className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                      data.relationship.followStatus
                        ? 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'ayt-btn-primary'
                    }`}
                  >
                    {data.relationship.followStatus ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>
                      {data.relationship.followStatus === 'accepted'
                        ? 'Following'
                        : data.relationship.followStatus === 'pending'
                          ? 'Requested'
                          : 'Follow'}
                    </span>
                  </button>
                  {!data.relationship.isFriend && !data.relationship.friendshipStatus && (
                    <button
                      type="button"
                      onClick={sendFriendRequest}
                      className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Add Friend
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startMessage}
                    className="h-9 px-3 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportingOpen(true)}
                    aria-label="Report profile"
                    title="Report"
                    className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-amber-500"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={blockTarget}
                    aria-label="Block user"
                    title="Block"
                    className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-red-500"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              <div className={`flex items-center gap-2 flex-wrap ${activeDesign.headerStyle === 'centered' ? 'justify-center' : ''}`}>
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {editing ? displayName || profile.displayName : profile.displayName}
                </h2>
                <VerifiedIcon show={profile.isVerified} />
                {profile.isPrivate && <Lock className="w-4 h-4 text-slate-400" />}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                @{profile.username}
                {profile.isFounder && <span className="text-violet-600 dark:text-violet-400 font-semibold"> · Founder</span>}
                {data.privacy.showStatus && (editing ? customStatus : profile.customStatus) && (
                  <span className="text-sky-600 dark:text-sky-400"> · {editing ? customStatus : profile.customStatus}</span>
                )}
                {profile.createdAt && <span> · Joined {new Date(profile.createdAt).toLocaleDateString()}</span>}
              </div>
              <p className={`text-sm text-slate-700 dark:text-slate-300 leading-relaxed ${activeDesign.headerStyle === 'centered' ? 'mx-auto max-w-xl' : 'max-w-2xl'}`}>
                {(editing ? bio : profile.bio) || 'No biography added yet.'}
              </p>

              {/* Profile Stats */}
              <div className={`flex flex-wrap gap-5 pt-2 text-xs ${activeDesign.headerStyle === 'centered' ? 'justify-center' : ''}`}>
                {[
                  { label: 'Followers', value: data.stats.followers },
                  { label: 'Following', value: data.stats.following },
                  { label: 'Friends', value: data.stats.friends },
                  { label: 'Posts', value: data.stats.posts },
                  { label: 'Achievement Pts', value: data.stats.achievementsPoints },
                ].map((s) => (
                  <div key={s.label}>
                    <span className="font-mono-tabular font-bold text-sm text-slate-900 dark:text-white">{s.value}</span>{' '}
                    <span className="text-slate-500">{s.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Composable Design Studio & Editor */}
      {editing && data.isSelf && (
        <form onSubmit={handleSaveProfile} className="rounded-2xl ayt-surface p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold">Profile Customization & Design Studio</h3>
              <p className="text-xs text-slate-500">Combine 17 categories, 20 banners, 8 decorations, 4 card styles, 4 layouts, and 3 header modes.</p>
            </div>
            <button
              type="button"
              onClick={() => setCropType('photo')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" /> Add Gallery Photo
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-medium">
            <label className="space-y-1">
              <span>Display Name</span>
              <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Username (14-day cooldown)</span>
              <input type="text" value={usernameEdit} onChange={(e) => setUsernameEdit(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())} className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Country</span>
              <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Morocco, France…" className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Presence Status</span>
              <select value={statusMode} onChange={(e) => setStatusMode(e.target.value as typeof statusMode)} className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {STATUS_OPTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>Custom Status Message</span>
              <input type="text" maxLength={80} value={customStatus} onChange={(e) => setCustomStatus(e.target.value)} placeholder="Building the future…" className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Gaming Status (self-declared)</span>
              <input type="text" maxLength={80} value={gamingStatus} onChange={(e) => setGamingStatus(e.target.value)} placeholder="Playing Minecraft" className="w-full h-9 px-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1 md:col-span-2 lg:col-span-3">
              <span>Biography</span>
              <textarea rows={2} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full p-3 rounded-lg text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Favorite Games (comma separated)</span>
              <input type="text" value={gamesText} onChange={(e) => setGamesText(e.target.value)} placeholder="Minecraft, Valorant" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Interests (comma separated)</span>
              <input type="text" value={interestsText} onChange={(e) => setInterestsText(e.target.value)} placeholder="Design, Coding, Music" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Website Link</span>
              <input type="url" value={websiteLink} onChange={(e) => setWebsiteLink(e.target.value)} placeholder="https://…" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>GitHub Link</span>
              <input type="url" value={githubLink} onChange={(e) => setGithubLink(e.target.value)} placeholder="https://github.com/…" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
            <label className="space-y-1">
              <span>Portfolio / Link 2</span>
              <input type="url" value={discordTag} onChange={(e) => setDiscordTag(e.target.value)} placeholder="https://…" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            </label>
          </div>

          {/* Composable Design Controls */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs font-medium">
            <label className="space-y-1">
              <span>Design Category (17)</span>
              <select value={design.category} onChange={(e) => setDesign((d) => ({ ...d, category: e.target.value }))} className="w-full h-9 px-3 rounded-lg capitalize bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {DESIGN_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>Banner Preset (20)</span>
              <select value={design.bannerId} onChange={(e) => setDesign((d) => ({ ...d, bannerId: e.target.value }))} className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {BANNER_PRESETS.map((b) => <option key={b.id} value={b.id}>{b.label} ({b.category})</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>Avatar Decoration</span>
              <select value={design.decoration} onChange={(e) => setDesign((d) => ({ ...d, decoration: e.target.value as ProfileDesignConfig['decoration'] }))} className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {DECORATIONS.map((dec) => <option key={dec.id} value={dec.id}>{dec.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>Card Surface Style</span>
              <select value={design.cardStyle} onChange={(e) => setDesign((d) => ({ ...d, cardStyle: e.target.value as ProfileDesignConfig['cardStyle'] }))} className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                {CARD_STYLES.map((cs) => <option key={cs.id} value={cs.id}>{cs.label}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>Header Alignment</span>
              <select value={design.headerStyle} onChange={(e) => setDesign((d) => ({ ...d, headerStyle: e.target.value as ProfileDesignConfig['headerStyle'] }))} className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="hero">Left Hero</option>
                <option value="centered">Centered Showcase</option>
                <option value="minimal">Compact Minimal</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Accent Border Effect</span>
              <select value={design.borderEffect} onChange={(e) => setDesign((d) => ({ ...d, borderEffect: e.target.value as ProfileDesignConfig['borderEffect'] }))} className="w-full h-9 px-3 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="none">None</option>
                <option value="soft">Soft</option>
                <option value="neon">Neon Accent Glow</option>
                <option value="prism">Prism</option>
              </select>
            </label>
            <label className="space-y-1">
              <span>Banner Vertical Position ({design.bannerPosY}%)</span>
              <input type="range" min="0" max="100" value={design.bannerPosY} onChange={(e) => setDesign((d) => ({ ...d, bannerPosY: Number(e.target.value) }))} className="w-full accent-violet-600" />
            </label>
            <label className="space-y-1">
              <span>Accent Color</span>
              <input type="color" value={design.accentHex} onChange={(e) => setDesign((d) => ({ ...d, accentHex: e.target.value }))} className="w-16 h-9 rounded-lg cursor-pointer bg-transparent" />
            </label>
            <label className="flex items-center gap-2.5 pt-5 cursor-pointer">
              <input type="checkbox" checked={design.animatedBg} onChange={(e) => setDesign((d) => ({ ...d, animatedBg: e.target.checked }))} className="accent-violet-600 w-4 h-4 rounded" />
              <span>Subtle Animated Banner Pulse</span>
            </label>
          </div>

          {/* Save Multiple Designs */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={designSaveName}
                onChange={(e) => setDesignSaveName(e.target.value)}
                placeholder="Save current look as preset…"
                maxLength={40}
                className="flex-1 min-w-[180px] h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
              />
              <button type="button" onClick={saveDesignPreset} className="h-9 px-3.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800">
                Save Preset
              </button>
            </div>
            {savedDesigns.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {savedDesigns.map((sd) => (
                  <div key={sd.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 text-xs">
                    <button type="button" onClick={() => setDesign(resolveProfileDesign(sd.config))} className="font-medium hover:text-violet-500">
                      {sd.name}
                    </button>
                    <button type="button" onClick={() => deleteSavedDesign(sd.id)} aria-label="Delete saved design" className="text-slate-400 hover:text-red-500">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-lg text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-800">
              {t.common.cancel}
            </button>
            <button type="submit" disabled={saving} className="ayt-btn-primary px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving…' : 'Save Profile & Design'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Privacy Gate */}
      {!data.canViewFull ? (
        <div className="rounded-2xl ayt-surface p-10 text-center space-y-2">
          <Lock className="w-7 h-7 mx-auto text-slate-400" />
          <h3 className="font-display text-base font-bold">This profile is private</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Follow this member or wait for approval to view their posts, photos, communities, and activity.
          </p>
        </div>
      ) : (
        <>
          {/* 13 Profile Content Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800/80">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-t-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-violet-600/15 text-violet-700 dark:text-white border-b-2 border-violet-500'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 space-y-4">
                <h3 className="font-display text-sm font-bold text-slate-500">Recent Posts</h3>
                {data.tabs.posts.length === 0 ? (
                  <EmptyState title="No posts yet" description="Permanent posts published in the Social Feed appear here." />
                ) : (
                  data.tabs.posts.slice(0, 5).map((p) => (
                    <article key={p.id} className="rounded-xl ayt-surface p-4 space-y-1.5">
                      <div className="text-xs text-slate-500">{p.category} · {formatRelativeTime(p.createdAt)}</div>
                      {p.title && <h4 className="font-display text-sm font-semibold">{p.title}</h4>}
                      <p className="text-sm text-slate-700 dark:text-slate-300">{p.content}</p>
                    </article>
                  ))
                )}
              </div>
              <div className="lg:col-span-4 space-y-4">
                <section className="rounded-xl ayt-surface p-4 space-y-2.5">
                  <h4 className="font-display text-sm font-bold flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-500" /> Achievements
                  </h4>
                  {data.tabs.achievements.slice(0, 4).map((a) => (
                    <div key={a.id} className="text-xs flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{a.name}</span>
                      <span className="font-mono-tabular text-amber-500">+{a.points}</span>
                    </div>
                  ))}
                </section>
                {data.privacy.showGaming && profile.gamingStatus && (
                  <section className="rounded-xl ayt-surface p-4 space-y-1">
                    <h4 className="font-display text-sm font-bold flex items-center gap-1.5">
                      <Gamepad2 className="w-4 h-4 text-sky-500" /> Gaming Status
                    </h4>
                    <p className="text-xs text-sky-600 dark:text-sky-400">{profile.gamingStatus}</p>
                  </section>
                )}
                {profile.socialLinks && Object.keys(profile.socialLinks).length > 0 && (
                  <section className="rounded-xl ayt-surface p-4 space-y-2">
                    <h4 className="font-display text-sm font-bold flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-violet-500" /> Links
                    </h4>
                    {Object.entries(profile.socialLinks).map(([k, url]) => (
                      <a key={k} href={url} target="_blank" rel="noopener noreferrer" className="block text-xs text-sky-600 dark:text-sky-400 hover:underline truncate capitalize">
                        {k}: {url}
                      </a>
                    ))}
                  </section>
                )}
              </div>
            </div>
          )}

          {activeTab === 'posts' && (
            <div className="space-y-3">
              {data.tabs.posts.length === 0 ? <EmptyState title="No posts yet" description="" /> : data.tabs.posts.map((p) => (
                <article key={p.id} className="rounded-xl ayt-surface p-4 space-y-1.5">
                  <div className="text-xs text-slate-500">{p.category} · {formatRelativeTime(p.createdAt)}</div>
                  {p.title && <h4 className="font-display text-sm font-semibold">{p.title}</h4>}
                  <p className="text-sm text-slate-700 dark:text-slate-300">{p.content}</p>
                </article>
              ))}
            </div>
          )}

          {activeTab === 'videos' && (
            <EmptyState title="Video channels activate in Part 04" description="Creator video uploads and reels are scheduled for the upcoming content update." />
          )}

          {activeTab === 'photos' && (
            data.tabs.photos.length === 0 ? (
              <EmptyState title="No uploaded photos yet" description="Use Design Studio to upload validated gallery photos." />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {data.tabs.photos.map((ph) => (
                  <div key={ph.id} className="rounded-xl overflow-hidden ayt-surface">
                    <img src={ph.dataUrl} alt={ph.caption || 'Member photo'} className="w-full h-44 object-cover" />
                    {ph.caption && <div className="p-2 text-xs text-slate-500 truncate">{ph.caption}</div>}
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'likes' && (
            data.tabs.likes.length === 0 ? <EmptyState title="No liked posts yet" description="" /> : (
              <div className="space-y-2.5">
                {data.tabs.likes.map((l) => (
                  <div key={l.id} className="rounded-xl ayt-surface p-4 text-sm">
                    {l.title && <div className="font-semibold">{l.title}</div>}
                    <p className="text-xs text-slate-500 line-clamp-2 mt-1">{l.content}</p>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'comments' && (
            data.tabs.comments.length === 0 ? <EmptyState title="No comments yet" description="" /> : (
              <div className="space-y-2.5">
                {data.tabs.comments.map((c) => (
                  <div key={c.id} className="rounded-xl ayt-surface p-3.5 text-sm">
                    <p>{c.content}</p>
                    <div className="text-[11px] text-slate-500 mt-1">{formatRelativeTime(c.createdAt)}</div>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'saved' && data.isSelf && (
            data.tabs.saved.length === 0 ? <EmptyState title="No saved bookmarks yet" description="" /> : (
              <div className="space-y-2.5">
                {data.tabs.saved.map((bm) => (
                  <div key={bm.id} className="rounded-xl ayt-surface p-3.5 flex items-center justify-between text-sm">
                    <span className="font-medium truncate">{bm.title}</span>
                    <span className="text-xs text-slate-500 capitalize">{bm.itemType.replace('_', ' ')}</span>
                  </div>
                ))}
              </div>
            )
          )}

          {(activeTab === 'communities' || activeTab === 'servers') && (
            (activeTab === 'communities' ? data.tabs.communities : data.tabs.servers).length === 0 ? (
              <EmptyState title={`No ${activeTab} joined yet`} description="" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(activeTab === 'communities' ? data.tabs.communities : data.tabs.servers).map((c) => (
                  <button key={c.id} type="button" onClick={() => navigate(`/servers/${c.slug}`)} className="rounded-xl ayt-surface p-4 flex items-center gap-3 text-start hover:border-violet-500/40">
                    <div className="w-10 h-10 rounded-lg text-white font-bold flex items-center justify-center shrink-0" style={{ backgroundColor: c.accentColor }}>
                      {c.iconLabel}
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold truncate">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.memberCount} members</div>
                    </div>
                  </button>
                ))}
              </div>
            )
          )}

          {activeTab === 'gaming' && (
            <div className="rounded-2xl ayt-surface p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Gamepad2 className="w-4 h-4 text-sky-500" />
                <span>Self-Declared Gaming Profile</span>
              </div>
              <p className="text-sm text-sky-600 dark:text-sky-400">
                {data.privacy.showGaming && profile.gamingStatus ? profile.gamingStatus : 'No public gaming status set.'}
              </p>
              {data.privacy.showGaming && Array.isArray(profile.favoriteGames) && profile.favoriteGames.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {profile.favoriteGames.map((g) => (
                    <span key={g} className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">{g}</span>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-slate-500 pt-2">External game API activity sync is scheduled for a future phase.</p>
            </div>
          )}

          {activeTab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.tabs.achievements.map((a) => (
                <div key={a.id} className="rounded-xl ayt-surface p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                      <Award className="w-4 h-4 text-amber-500" />
                      {a.name}
                    </span>
                    <span className="font-mono-tabular text-xs font-bold text-amber-500">+{a.points}</span>
                  </div>
                  <p className="text-xs text-slate-500">{a.description}</p>
                  <div className="text-[11px] text-slate-400 capitalize pt-1">{a.category}</div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'marketplace' && (
            data.tabs.marketplace.length === 0 ? <EmptyState title="No marketplace listings yet" description="" /> : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {data.tabs.marketplace.map((m) => (
                  <div key={m.id} className="rounded-xl ayt-surface overflow-hidden">
                    <div className={`h-24 bg-gradient-to-br ${m.previewGradient}`} />
                    <div className="p-4">
                      <div className="font-display text-sm font-bold">{m.title}</div>
                      <div className="text-xs font-mono-tabular text-slate-500 mt-1">{m.price === 0 ? 'Free' : `${m.price} ${m.currency}`}</div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'about' && (
            <div className="rounded-2xl ayt-surface p-6 space-y-4 text-sm">
              <div><span className="text-slate-500">Display Name: </span><strong>{profile.displayName}</strong></div>
              <div><span className="text-slate-500">Username: </span><strong>@{profile.username}</strong></div>
              {profile.country && <div><span className="text-slate-500 inline-flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> Country: </span><strong>{profile.country}</strong></div>}
              {Array.isArray(profile.interests) && profile.interests.length > 0 && (
                <div>
                  <div className="text-slate-500 mb-1.5">Interests</div>
                  <div className="flex flex-wrap gap-2">
                    {profile.interests.map((it) => (
                      <span key={it} className="px-2.5 py-1 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">{it}</span>
                    ))}
                  </div>
                </div>
              )}
              {data.privacy.canViewFollowers && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Recent Followers ({data.tabs.followers.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data.tabs.followers.map((f) => (
                      <button key={f.id} type="button" onClick={() => navigate(`/profile/${f.username}`)} className="text-xs px-2.5 py-1 rounded-lg ayt-surface hover:border-violet-500/40">
                        {f.displayName}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Upload & Crop Modal */}
      <ImageCropModal
        open={cropType !== null}
        mediaType={cropType ?? 'avatar'}
        onClose={() => setCropType(null)}
        onUploaded={() => {
          refreshMe();
          loadProfile();
        }}
      />

      {/* Report Profile Modal */}
      {reportingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <form onSubmit={submitReport} className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Report Profile</h3>
              <button type="button" onClick={() => setReportingOpen(false)} aria-label="Close" className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain why you are reporting this profile…"
              className="w-full p-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportingOpen(false)} className="px-4 py-2 rounded-lg text-xs font-medium">Cancel</button>
              <button type="submit" className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">Submit Report</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
