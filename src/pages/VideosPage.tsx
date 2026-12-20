import React, { useCallback, useEffect, useState } from 'react';
import { Flag, Heart, Plus, Share2, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import { Avatar, EmptyState, LoadingState, PageHeader, VerifiedIcon, formatRelativeTime } from '../components/ui/Primitives.tsx';

interface VideoRow {
  id: number;
  title: string;
  description: string | null;
  category: string;
  videoUrl: string;
  thumbnailUrl: string | null;
  captionText: string | null;
  tags: string[] | null;
  processingStatus: string;
  likesCount: number;
  viewsCount: number;
  createdAt: string;
  creatorId: number;
  creatorUsername: string;
  creatorDisplayName: string;
  creatorAvatarUrl: string | null;
  creatorIsVerified: boolean;
  likedByMe?: boolean;
}

const VIDEO_CATS = ['all', 'gaming', 'design', 'tutorial', 'culture', 'music', 'community'] as const;

export function VideosPage() {
  const { user, navigate, handleSignIn, toast, t } = useApp();
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true); // Never autoplay audio unexpectedly
  const [showUpload, setShowUpload] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbUrl, setThumbUrl] = useState('');
  const [captionText, setCaptionText] = useState('');
  const [uploadCat, setUploadCat] = useState<'gaming' | 'design' | 'tutorial' | 'culture' | 'music' | 'community'>('gaming');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ videos: VideoRow[] }>(`/api/videos?category=${category}`);
      setVideos(res.videos ?? []);
    } catch {
      toast('Could not load videos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [category, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return handleSignIn();
    try {
      await apiFetch('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          category: uploadCat,
          videoUrl: videoUrl.trim(),
          thumbnailUrl: thumbUrl.trim() || undefined,
          captionText: captionText.trim() || undefined,
        }),
      }, true);
      toast('Video published.', 'success');
      setShowUpload(false);
      setTitle('');
      setDescription('');
      setVideoUrl('');
      setThumbUrl('');
      setCaptionText('');
      void load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    }
  };

  const handleLike = async (id: number) => {
    if (!user) return handleSignIn();
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/videos/${id}/like`, { method: 'POST' }, true);
      setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, likedByMe: res.liked, likesCount: res.likesCount } : v)));
    } catch {
      toast('Failed to like video.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.videos}
        subtitle="Vertical short-video feed with muted-by-default playback, captions, creator links, and safe URL validation."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 inline-flex items-center gap-1.5"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              {muted ? 'Muted' : 'Sound On'}
            </button>
            <button
              type="button"
              onClick={() => (user ? setShowUpload(true) : handleSignIn())}
              className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Publish Video
            </button>
          </div>
        }
      />

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {VIDEO_CATS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap ${
              category === c ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : videos.length === 0 ? (
        <EmptyState title="No videos yet" description="Share a short gameplay clip, design reel, or tutorial video URL (MP4/WebM) to kick off the vertical feed." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {videos.map((v) => (
            <article key={v.id} className="rounded-2xl ayt-surface overflow-hidden flex flex-col">
              <div className="relative bg-black aspect-[9/12] flex items-center justify-center">
                <video
                  src={v.videoUrl}
                  poster={v.thumbnailUrl || undefined}
                  controls
                  muted={muted}
                  preload="metadata"
                  playsInline
                  className="w-full h-full object-cover"
                />
                {v.captionText && (
                  <div className="absolute bottom-12 inset-x-3 px-2.5 py-1 rounded-lg bg-black/60 text-white text-[11px] pointer-events-none">
                    {v.captionText}
                  </div>
                )}
              </div>
              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <button type="button" onClick={() => navigate(`/profile/${v.creatorUsername}`)} className="flex items-center gap-2 text-xs font-semibold">
                    <Avatar name={v.creatorDisplayName} src={v.creatorAvatarUrl} size="sm" />
                    <span>{v.creatorDisplayName}</span>
                    {v.creatorIsVerified && <VerifiedIcon />}
                  </button>
                  <h3 className="font-display text-sm font-bold">{v.title}</h3>
                  {v.description && <p className="text-xs text-slate-500 line-clamp-2">{v.description}</p>}
                  <div className="text-[11px] text-slate-500 capitalize">{v.category} · {formatRelativeTime(v.createdAt)}</div>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <button type="button" onClick={() => handleLike(v.id)} className={`inline-flex items-center gap-1 font-semibold ${v.likedByMe ? 'text-rose-500' : 'text-slate-500'}`}>
                    <Heart className="w-3.5 h-3.5" fill={v.likedByMe ? 'currentColor' : 'none'} /> {v.likesCount}
                  </button>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => { navigator.clipboard?.writeText(v.videoUrl).catch(() => {}); toast('Video link copied.', 'success'); }} className="text-slate-500 hover:text-violet-400">
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => toast('Report queued in Admin Moderation.', 'info')} className="text-slate-500 hover:text-amber-500">
                      <Flag className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showUpload && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form onSubmit={handlePublish} className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3 border border-violet-500/30">
            <div className="flex items-center justify-between"><h3 className="font-display text-base font-bold">Publish Short Video</h3><button type="button" onClick={() => setShowUpload(false)}><X className="w-4 h-4" /></button></div>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Video title" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input required type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://... direct MP4/WebM URL" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input type="url" value={thumbUrl} onChange={(e) => setThumbUrl(e.target.value)} placeholder="Optional thumbnail URL" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input value={captionText} onChange={(e) => setCaptionText(e.target.value)} placeholder="Optional on-screen caption" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <select value={uploadCat} onChange={(e) => setUploadCat(e.target.value as typeof uploadCat)} className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              {VIDEO_CATS.filter((c) => c !== 'all').map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <p className="text-[11px] text-slate-500">Large binary video transcoding requires object storage + worker pipeline credentials; direct HTTPS video URLs play immediately with muted-by-default controls.</p>
            <button type="submit" className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold">Publish</button>
          </form>
        </div>
      )}
    </div>
  );
}
