import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bookmark,
  Clock,
  Edit3,
  Eye,
  Flag,
  FolderPlus,
  Hash,
  Heart,
  History,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquare,
  Pin,
  Plus,
  Repeat2,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { apiFetch } from '../lib/firebase.ts';
import type { PostItem } from '../types.ts';
import { Avatar, EmptyState, LoadingState, PageHeader, VerifiedIcon, formatRelativeTime } from '../components/ui/Primitives.tsx';

type FeedTab = 'recommended' | 'latest' | 'popular' | 'following' | 'friends' | 'trending' | 'saved';

interface ExtendedPost extends PostItem {
  myReaction?: string | null;
  sharesCount?: number;
  reactionsSummary?: Record<string, number>;
  contentWarning?: string | null;
  commentsDisabled?: boolean;
  editHistory?: Array<{ content: string; editedAt: string }>;
  quotedPost?: { id: number; content: string; authorDisplayName: string; authorUsername: string; createdAt: string } | null;
}

interface StoryItem {
  id: number;
  storyType: string;
  mediaUrl: string | null;
  caption: string | null;
  bgGradient: string | null;
  musicLink: string | null;
  stickers: string[] | null;
  visibility: string;
  durationHours: number;
  viewsCount: number;
  expiresAt: string;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  viewedByMe?: boolean;
}

interface NestedComment {
  id: number;
  postId: number;
  parentId: number | null;
  content: string;
  isPinned: boolean;
  isEdited: boolean;
  likesCount: number;
  createdAt: string;
  authorId: number;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
  authorIsVerified: boolean;
  likedByMe?: boolean;
}

const REACTIONS: Array<{ id: string; emoji: string; label: string }> = [
  { id: 'like', emoji: '👍', label: 'Like' },
  { id: 'love', emoji: '❤️', label: 'Love' },
  { id: 'laugh', emoji: '😂', label: 'Laugh' },
  { id: 'wow', emoji: '😮', label: 'Wow' },
  { id: 'sad', emoji: '😢', label: 'Sad' },
  { id: 'support', emoji: '🤝', label: 'Support' },
];

const STORY_GRADIENTS = [
  'from-violet-700 via-indigo-700 to-blue-700',
  'from-rose-700 via-pink-700 to-purple-800',
  'from-emerald-700 via-teal-700 to-cyan-800',
  'from-amber-600 via-orange-700 to-rose-800',
  'from-slate-900 via-blue-900 to-indigo-900',
];

const CATEGORIES = ['all', 'general', 'gaming', 'design', 'tech', 'culture', 'community'] as const;

export function FeedPage() {
  const { user, navigate, handleSignIn, toast, t } = useApp();

  const [tab, setTab] = useState<FeedTab>('recommended');
  const [category, setCategory] = useState<string>('all');
  const [activeTag, setActiveTag] = useState<string>('');
  const [posts, setPosts] = useState<ExtendedPost[]>([]);
  const [recNote, setRecNote] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hashtags, setHashtags] = useState<Array<{ id: number; tag: string; postsCount: number }>>([]);

  // Stories state
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [showStoryCreate, setShowStoryCreate] = useState(false);
  const [viewingStory, setViewingStory] = useState<StoryItem | null>(null);
  const [showStoryArchive, setShowStoryArchive] = useState(false);
  const [storyArchive, setStoryArchive] = useState<StoryItem[]>([]);
  const [storyCaption, setStoryCaption] = useState('');
  const [storyType, setStoryType] = useState<'text' | 'image' | 'video' | 'music'>('text');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyMusicUrl, setStoryMusicUrl] = useState('');
  const [storyDuration, setStoryDuration] = useState('24');
  const [storyVisibility, setStoryVisibility] = useState<'public' | 'followers' | 'friends'>('public');
  const [storyGradient, setStoryGradient] = useState(STORY_GRADIENTS[0]);

  // Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [postType, setPostType] = useState<'text' | 'announcement' | 'gaming' | 'design' | 'question'>('text');
  const [postCategory, setPostCategory] = useState<'general' | 'gaming' | 'design' | 'tech' | 'culture' | 'community'>('general');
  const [visibility, setVisibility] = useState<'public' | 'followers' | 'friends' | 'private'>('public');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video' | 'link' | 'poll'>('none');
  const [linkUrl, setLinkUrl] = useState('');
  const [contentWarning, setContentWarning] = useState('');
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [tagsText, setTagsText] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [submitting, setSubmitting] = useState(false);

  // Per-post interactive states
  const [openCommentsId, setOpenCommentsId] = useState<number | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<number, NestedComment[]>>({});
  const [commentText, setCommentText] = useState('');
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [commentSort, setCommentSort] = useState<'oldest' | 'popular'>('oldest');
  const [reactionPickerId, setReactionPickerId] = useState<number | null>(null);
  const [revealedCw, setRevealedCw] = useState<Set<number>>(new Set());

  // Modals
  const [editingPost, setEditingPost] = useState<ExtendedPost | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editVisibility, setEditVisibility] = useState<'public' | 'followers' | 'friends' | 'private'>('public');
  const [historyPost, setHistoryPost] = useState<ExtendedPost | null>(null);
  const [quotePost, setQuotePost] = useState<ExtendedPost | null>(null);
  const [quoteText, setQuoteText] = useState('');
  const [reportPost, setReportPost] = useState<ExtendedPost | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [collectionsModalPostId, setCollectionsModalPostId] = useState<number | null>(null);
  const [collections, setCollections] = useState<Array<{ id: number; name: string }>>([]);

  const loadFeed = useCallback(async (offsetVal = 0, append = false) => {
    if (!append) setLoading(true);
    try {
      const qs = new URLSearchParams({
        tab,
        category,
        limit: '20',
        offset: String(offsetVal),
      });
      if (activeTag) qs.set('tag', activeTag);
      const res = await apiFetch<{ posts: ExtendedPost[]; hasMore: boolean; recommendationNote: string | null }>(
        `/api/social/feed?${qs.toString()}`,
      );
      setPosts((prev) => (append ? [...prev, ...res.posts] : res.posts));
      setHasMore(res.hasMore);
      setRecNote(res.recommendationNote);
    } catch {
      toast('Unable to load social feed.', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, category, activeTag, toast]);

  const loadStoriesAndTags = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        apiFetch<{ stories: StoryItem[] }>('/api/stories'),
        apiFetch<{ hashtags: Array<{ id: number; tag: string; postsCount: number }> }>('/api/hashtags/trending'),
      ]);
      setStories(sRes.stories ?? []);
      setHashtags(hRes.hashtags ?? []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void loadFeed(0, false);
  }, [loadFeed]);

  useEffect(() => {
    void loadStoriesAndTags();
  }, [loadStoriesAndTags]);

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { handleSignIn(); return; }
    try {
      await apiFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          storyType,
          caption: storyCaption.trim(),
          mediaUrl: storyMediaUrl.trim() || undefined,
          musicLink: storyMusicUrl.trim() || undefined,
          durationHours: Number(storyDuration),
          visibility: storyVisibility,
          bgGradient: storyGradient,
        }),
      }, true);
      toast('Story published.', 'success');
      setShowStoryCreate(false);
      setStoryCaption('');
      setStoryMediaUrl('');
      setStoryMusicUrl('');
      void loadStoriesAndTags();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not post story.', 'error');
    }
  };

  const openStory = async (s: StoryItem) => {
    setViewingStory(s);
    if (user && !s.viewedByMe) {
      try {
        await apiFetch(`/api/stories/${s.id}/view`, { method: 'POST' }, true);
        setStories((prev) => prev.map((x) => (x.id === s.id ? { ...x, viewedByMe: true, viewsCount: x.viewsCount + 1 } : x)));
      } catch {
        // ignore
      }
    }
  };

  const openArchive = async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ archive: StoryItem[] }>('/api/stories/archive', {}, true);
      setStoryArchive(res.archive ?? []);
      setShowStoryArchive(true);
    } catch {
      toast('Could not load story archive.', 'error');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { handleSignIn(); return; }
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      const tags = tagsText.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean);
      const validPoll = mediaType === 'poll' && pollQuestion.trim() && pollOptions.filter((o) => o.trim()).length >= 2
        ? { question: pollQuestion.trim(), options: pollOptions.map((o) => o.trim()).filter(Boolean) }
        : undefined;
      await apiFetch('/api/social/posts', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || undefined,
          content: content.trim(),
          postType,
          category: postCategory,
          visibility,
          tags,
          mediaType,
          mediaUrl: mediaUrl.trim() || undefined,
          linkUrl: linkUrl.trim() || undefined,
          contentWarning: contentWarning.trim() || undefined,
          commentsDisabled,
          poll: validPoll,
        }),
      }, true);
      toast('Permanent post published.', 'success');
      setShowComposer(false);
      setTitle('');
      setContent('');
      setMediaUrl('');
      setLinkUrl('');
      setContentWarning('');
      setTagsText('');
      setPollQuestion('');
      setPollOptions(['', '']);
      setMediaType('none');
      void loadFeed(0, false);
      void loadStoriesAndTags();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to publish post.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!user) { handleSignIn(); return; }
    try {
      await apiFetch('/api/creator/drafts', {
        method: 'POST',
        body: JSON.stringify({ title, content, postType, category: postCategory, visibility, contentWarning }),
      }, true);
      toast('Saved to Creator Studio drafts.', 'success');
      setShowComposer(false);
    } catch {
      toast('Could not save draft.', 'error');
    }
  };

  const handleReact = async (postId: number, reaction: string) => {
    if (!user) { handleSignIn(); return; }
    setReactionPickerId(null);
    try {
      const res = await apiFetch<{ myReaction: string | null; likesCount: number; reactionsSummary: Record<string, number> }>(
        `/api/posts/${postId}/react`,
        { method: 'POST', body: JSON.stringify({ reaction }) },
        true,
      );
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, myReaction: res.myReaction, likesCount: res.likesCount, reactionsSummary: res.reactionsSummary, likedByMe: Boolean(res.myReaction) } : p)));
    } catch {
      toast('Could not update reaction.', 'error');
    }
  };

  const handleBookmark = async (p: ExtendedPost) => {
    if (!user) { handleSignIn(); return; }
    try {
      const res = await apiFetch<{ saved: boolean }>('/api/bookmarks', {
        method: 'POST',
        body: JSON.stringify({ itemType: 'post', itemId: p.id, title: p.title || p.content.slice(0, 60) }),
      }, true);
      setPosts((prev) => prev.map((x) => (x.id === p.id ? { ...x, bookmarkedByMe: res.saved } : x)));
      toast(res.saved ? 'Saved to Library.' : 'Removed from Library.', 'info');
    } catch {
      toast('Could not save post.', 'error');
    }
  };

  const loadComments = async (postId: number, sortVal = commentSort) => {
    try {
      const res = await apiFetch<{ comments: NestedComment[] }>(`/api/posts/${postId}/comments-full?sort=${sortVal}`);
      setCommentsMap((prev) => ({ ...prev, [postId]: res.comments }));
    } catch {
      toast('Unable to load comments.', 'error');
    }
  };

  const toggleComments = (postId: number) => {
    if (openCommentsId === postId) { setOpenCommentsId(null); return; }
    setOpenCommentsId(postId);
    setReplyToId(null);
    void loadComments(postId);
  };

  const submitComment = async (postId: number) => {
    if (!user) { handleSignIn(); return; }
    if (!commentText.trim()) return;
    try {
      await apiFetch(`/api/posts/${postId}/comments-full`, {
        method: 'POST',
        body: JSON.stringify({ content: commentText.trim(), parentId: replyToId }),
      }, true);
      setCommentText('');
      setReplyToId(null);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p)));
      void loadComments(postId);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Comment failed.', 'error');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingPost) return;
    try {
      const res = await apiFetch<{ post: ExtendedPost }>(`/api/posts/${editingPost.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: editContent.trim(), visibility: editVisibility }),
      }, true);
      setPosts((prev) => prev.map((p) => (p.id === editingPost.id ? { ...p, ...res.post } : p)));
      setEditingPost(null);
      toast('Post updated (edit history saved).', 'success');
    } catch {
      toast('Could not update post.', 'error');
    }
  };

  const handleDeletePost = async (id: number) => {
    try {
      await apiFetch(`/api/posts/${id}`, { method: 'DELETE' }, true);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast('Post deleted.', 'info');
    } catch {
      toast('Could not delete post.', 'error');
    }
  };

  const handleQuotePost = async () => {
    if (!quotePost || !user) return;
    try {
      await apiFetch('/api/social/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: quoteText.trim() || `Reposted from @${quotePost.authorUsername}`,
          postType: 'text',
          category: (quotePost.category as typeof postCategory) || 'general',
          visibility: 'public',
          shareSourceId: quotePost.id,
        }),
      }, true);
      setQuotePost(null);
      setQuoteText('');
      toast('Quote post published.', 'success');
      void loadFeed(0, false);
    } catch {
      toast('Could not quote post.', 'error');
    }
  };

  const handleReportSubmit = async () => {
    if (!reportPost || !reportReason.trim()) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: reportPost.id, reason: reportReason.trim() }),
      }, true);
      setReportPost(null);
      setReportReason('');
      toast('Report submitted for moderation review.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Report failed.', 'error');
    }
  };

  const openCollectionPicker = async (postId: number) => {
    if (!user) { handleSignIn(); return; }
    setCollectionsModalPostId(postId);
    try {
      const res = await apiFetch<{ collections: Array<{ id: number; name: string }> }>('/api/collections', {}, true);
      setCollections(res.collections ?? []);
    } catch {
      setCollections([]);
    }
  };

  const addToCollection = async (collectionId: number, postId: number) => {
    try {
      await apiFetch(`/api/collections/${collectionId}/items`, { method: 'POST', body: JSON.stringify({ postId }) }, true);
      setCollectionsModalPostId(null);
      toast('Added to private collection.', 'success');
    } catch {
      toast('Could not add to collection.', 'error');
    }
  };

  const handleCopyLink = async (postId: number) => {
    await navigator.clipboard?.writeText(`${window.location.origin}/feed?post=${postId}`).catch(() => {});
    if (user) {
      await apiFetch(`/api/posts/${postId}/share`, { method: 'POST', body: JSON.stringify({ shareType: 'copy' }) }, true).catch(() => {});
    }
    toast('Post link copied.', 'success');
  };

  const handleVote = async (pollId: number, optionIndex: number) => {
    if (!user) { handleSignIn(); return; }
    try {
      await apiFetch(`/api/polls/${pollId}/vote`, { method: 'POST', body: JSON.stringify({ optionIndex }) }, true);
      void loadFeed(0, false);
    } catch {
      toast('Vote failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.nav.feed}
        subtitle="Permanent posts, 6-type reactions, nested discussions, hashtags, mentions, and optional expiring stories."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => (user ? setShowStoryCreate(true) : handleSignIn())}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-500" /> Add Story
            </button>
            <button
              type="button"
              onClick={() => (user ? setShowComposer((v) => !v) : handleSignIn())}
              className="ayt-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> New Post
            </button>
          </div>
        }
      />

      {/* Temporary Stories Strip */}
      <section className="rounded-2xl ayt-surface p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Temporary Stories</div>
          {user && (
            <button type="button" onClick={openArchive} className="text-xs font-medium text-violet-600 dark:text-violet-400 hover:underline inline-flex items-center gap-1">
              <Archive className="w-3.5 h-3.5" /> Archive
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => (user ? setShowStoryCreate(true) : handleSignIn())}
            className="shrink-0 w-20 flex flex-col items-center gap-1.5 group"
          >
            <div className="w-14 h-14 rounded-2xl border-2 border-dashed border-violet-500/60 flex items-center justify-center bg-violet-500/10 group-hover:bg-violet-500/20 transition-colors">
              <Plus className="w-5 h-5 text-violet-500" />
            </div>
            <span className="text-[11px] font-medium truncate w-full text-center">Create</span>
          </button>
          {stories.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openStory(s)}
              className="shrink-0 w-20 flex flex-col items-center gap-1.5 group"
            >
              <div className={`p-0.5 rounded-2xl bg-gradient-to-br ${s.viewedByMe ? 'from-slate-400 to-slate-500 opacity-70' : 'from-violet-500 via-fuchsia-500 to-cyan-400'}`}>
                <div className={`w-13 h-13 rounded-[14px] overflow-hidden bg-gradient-to-br ${s.bgGradient || STORY_GRADIENTS[0]} flex items-center justify-center text-white text-xs font-bold`}>
                  {s.mediaUrl && s.storyType === 'image' ? (
                    <img src={s.mediaUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span>{s.authorDisplayName.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
              </div>
              <span className="text-[11px] font-medium truncate w-full text-center">{s.authorDisplayName.split(' ')[0]}</span>
            </button>
          ))}
          {stories.length === 0 && (
            <span className="text-xs text-slate-500 ps-2">No active stories right now. Share a 24h, 48h, 3-day, or 7-day story.</span>
          )}
        </div>
      </section>

      {/* Advanced Post Composer */}
      {showComposer && (
        <form onSubmit={handlePublish} className="rounded-2xl ayt-surface p-5 space-y-4 border border-violet-500/30">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Compose Permanent Post</h2>
            <button type="button" onClick={() => setShowComposer(false)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional headline…"
              className="sm:col-span-2 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            />
            <select value={postType} onChange={(e) => setPostType(e.target.value as typeof postType)} className="h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              <option value="text">Text Post</option>
              <option value="question">Question</option>
              <option value="gaming">Gaming Update</option>
              <option value="design">Design Showcase</option>
              <option value="announcement">Announcement</option>
            </select>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)} className="h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              <option value="public">Public</option>
              <option value="followers">Followers Only</option>
              <option value="friends">Friends Only</option>
              <option value="private">Private (Only Me)</option>
            </select>
          </div>

          <textarea
            required
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write something permanent… Use #hashtags and @mentions to connect discussions."
            className="w-full p-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
          />

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { id: 'none', label: 'Text', icon: Edit3 },
              { id: 'image', label: 'Image URL', icon: ImageIcon },
              { id: 'video', label: 'Video URL', icon: Video },
              { id: 'link', label: 'Link', icon: Link2 },
              { id: 'poll', label: 'Poll', icon: Hash },
            ].map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMediaType(opt.id as typeof mediaType)}
                  className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1 ${
                    mediaType === opt.id ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {opt.label}
                </button>
              );
            })}
            <select value={postCategory} onChange={(e) => setPostCategory(e.target.value as typeof postCategory)} className="h-8 px-2 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 capitalize ms-auto">
              {CATEGORIES.filter((c) => c !== 'all').map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {(mediaType === 'image' || mediaType === 'video') && (
            <input type="url" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder={`https://... (${mediaType} URL)`} className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          )}
          {mediaType === 'link' && (
            <input type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://example.com" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          )}
          {mediaType === 'poll' && (
            <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-2 border border-slate-200 dark:border-slate-800">
              <input type="text" value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)} placeholder="Poll question…" className="w-full h-9 px-3 rounded-lg text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
              {pollOptions.map((opt, idx) => (
                <input key={idx} type="text" value={opt} onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))} placeholder={`Option ${idx + 1}`} className="w-full h-8 px-3 rounded-lg text-xs bg-white dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800" />
              ))}
              {pollOptions.length < 5 && (
                <button type="button" onClick={() => setPollOptions((prev) => [...prev, ''])} className="text-xs text-violet-500 font-medium">+ Add option</button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input type="text" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="Tags (comma-separated, e.g. minecraft, ui)" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <input type="text" value={contentWarning} onChange={(e) => setContentWarning(e.target.value)} placeholder="Optional content warning (e.g. Spoilers)" className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input type="checkbox" checked={commentsDisabled} onChange={(e) => setCommentsDisabled(e.target.checked)} className="accent-violet-600" />
              Disable comments on this post
            </label>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleSaveDraft} className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800/60">
                Save Draft
              </button>
              <button type="submit" disabled={submitting} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
                <Send className="w-3.5 h-3.5" /> {submitting ? 'Publishing…' : 'Publish'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Layout: Feed + Trending Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-4">
          {/* Feed Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {([
              { id: 'recommended', label: 'Recommended' },
              { id: 'latest', label: 'Latest' },
              { id: 'popular', label: 'Most Popular' },
              { id: 'trending', label: 'Trending' },
              { id: 'following', label: 'Following' },
              { id: 'friends', label: 'Friends' },
              { id: 'saved', label: 'Saved' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  tab === item.id ? 'bg-violet-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-[#0d1426] border border-slate-200 dark:border-slate-800 capitalize">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c === 'all' ? 'All categories' : c}</option>)}
            </select>
            {activeTag && (
              <button type="button" onClick={() => setActiveTag('')} className="px-2.5 py-1 rounded-lg bg-violet-500/15 text-violet-700 dark:text-violet-300 font-semibold inline-flex items-center gap-1">
                #{activeTag} <X className="w-3 h-3" />
              </button>
            )}
            {recNote && <span className="text-[11px] text-slate-500">{recNote}</span>}
          </div>

          {/* Posts List */}
          {loading ? (
            <LoadingState />
          ) : posts.length === 0 ? (
            <EmptyState
              title="No posts in this feed yet"
              description={tab === 'following' || tab === 'friends' ? 'Follow creators or add friends to populate this stream.' : 'Publish the first permanent post for the community.'}
            />
          ) : (
            <div className="space-y-4">
              {posts.map((p) => {
                const isCwHidden = Boolean(p.contentWarning) && !revealedCw.has(p.id);
                const myRx = REACTIONS.find((r) => r.id === p.myReaction);
                const isOwner = user?.id === p.authorId;
                const postComments = commentsMap[p.id] ?? [];
                const topComments = postComments.filter((c) => !c.parentId);

                return (
                  <article key={p.id} className="rounded-2xl ayt-surface p-5 space-y-3.5">
                    {/* Author Header */}
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => navigate(`/profile/${p.authorUsername}`)} className="flex items-center gap-3 min-w-0 text-start">
                        <Avatar name={p.authorDisplayName} src={p.authorAvatarUrl} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold flex items-center gap-1 truncate">
                            <span>{p.authorDisplayName}</span>
                            {p.authorIsVerified && <VerifiedIcon />}
                            {p.isPinned && <Pin className="w-3 h-3 text-violet-500 ms-1" />}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            @{p.authorUsername} · {formatRelativeTime(p.createdAt)} · <span className="capitalize">{p.category}</span>
                            {p.visibility !== 'public' && <span className="inline-flex items-center gap-0.5 ms-1">· <Lock className="w-3 h-3" /> {p.visibility}</span>}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {p.editHistory && p.editHistory.length > 0 && (
                          <button type="button" onClick={() => setHistoryPost(p)} title="View edit history" className="p-1.5 rounded-lg text-slate-400 hover:text-violet-400">
                            <History className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => { setEditingPost(p); setEditContent(p.content); setEditVisibility(p.visibility as typeof editVisibility); }}
                              title="Edit post"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-violet-400"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => handleDeletePost(p.id)} title="Delete post" className="p-1.5 rounded-lg text-slate-400 hover:text-red-500">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button type="button" onClick={() => setReportPost(p)} title="Report post" className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500">
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Content Warning Gate */}
                    {isCwHidden ? (
                      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 font-semibold">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          Content Warning: {p.contentWarning}
                        </div>
                        <button
                          type="button"
                          onClick={() => setRevealedCw((prev) => new Set(prev).add(p.id))}
                          className="px-3 py-1 rounded-lg text-xs font-semibold border border-amber-500/40 hover:bg-amber-500/20"
                        >
                          Show
                        </button>
                      </div>
                    ) : (
                      <>
                        {p.title && <h3 className="font-display text-base font-bold">{p.title}</h3>}
                        <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{p.content}</p>

                        {p.mediaUrl && p.mediaType === 'image' && (
                          <img src={p.mediaUrl} alt="" loading="lazy" className="rounded-xl max-h-96 w-full object-cover border border-slate-200 dark:border-slate-800" />
                        )}
                        {p.mediaUrl && p.mediaType === 'video' && (
                          <video src={p.mediaUrl} controls muted preload="metadata" className="rounded-xl w-full max-h-96 bg-black" />
                        )}
                        {p.linkUrl && (
                          <a href={p.linkUrl} target="_blank" rel="noopener noreferrer" className="block p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 text-xs text-violet-600 dark:text-violet-400 hover:underline truncate">
                            {p.linkUrl}
                          </a>
                        )}

                        {p.poll && (
                          <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="text-xs font-bold">{p.poll.question}</div>
                            {p.poll.options.map((opt, idx) => {
                              const votes = p.poll!.counts[idx] ?? 0;
                              const pct = p.poll!.totalVotes > 0 ? Math.round((votes / p.poll!.totalVotes) * 100) : 0;
                              const chosen = p.poll!.myVote === idx;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleVote(p.poll!.id, idx)}
                                  className={`w-full text-start p-2.5 rounded-lg border text-xs relative overflow-hidden ${chosen ? 'border-violet-500' : 'border-slate-200 dark:border-slate-800'}`}
                                >
                                  <div className="absolute inset-y-0 start-0 bg-violet-500/20" style={{ width: `${pct}%` }} />
                                  <div className="relative flex justify-between font-medium">
                                    <span>{opt}</span>
                                    <span className="font-mono-tabular">{pct}% ({votes})</span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {p.quotedPost && (
                          <div className="p-3.5 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800 space-y-1">
                            <div className="text-xs font-semibold text-slate-500">
                              <Repeat2 className="w-3 h-3 inline me-1" />
                              {p.quotedPost.authorDisplayName} · @{p.quotedPost.authorUsername}
                            </div>
                            <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-3">{p.quotedPost.content}</p>
                          </div>
                        )}

                        {p.tags && p.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 text-xs">
                            {p.tags.map((tg) => (
                              <button key={tg} type="button" onClick={() => setActiveTag(tg.replace(/^#/, ''))} className="text-violet-600 dark:text-violet-400 hover:underline font-medium">
                                #{tg.replace(/^#/, '')}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {/* Action Bar */}
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 relative">
                        <button
                          type="button"
                          onClick={() => handleReact(p.id, myRx?.id || 'like')}
                          onContextMenu={(e) => { e.preventDefault(); setReactionPickerId(reactionPickerId === p.id ? null : p.id); }}
                          className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold transition-colors ${myRx ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300' : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'}`}
                        >
                          <span>{myRx ? myRx.emoji : '👍'}</span>
                          <span className="font-mono-tabular">{p.likesCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setReactionPickerId(reactionPickerId === p.id ? null : p.id)}
                          title="Choose reaction"
                          className="px-1.5 py-1.5 rounded-lg text-slate-400 hover:text-violet-400"
                        >
                          +
                        </button>
                        {reactionPickerId === p.id && (
                          <div className="absolute bottom-full start-0 mb-1.5 z-20 flex items-center gap-1 p-1.5 rounded-xl bg-white dark:bg-[#111932] border border-slate-200 dark:border-slate-700 shadow-xl">
                            {REACTIONS.map((rx) => (
                              <button key={rx.id} type="button" onClick={() => handleReact(p.id, rx.id)} title={rx.label} className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-base transition-transform hover:scale-110">
                                {rx.emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleComments(p.id)}
                          className="px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 font-medium"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span className="font-mono-tabular">{p.commentsCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => (user ? setQuotePost(p) : handleSignIn())}
                          className="px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 font-medium"
                        >
                          <Repeat2 className="w-3.5 h-3.5" />
                          <span className="font-mono-tabular">{p.sharesCount ?? 0}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => handleCopyLink(p.id)} title="Copy link" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60">
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => openCollectionPicker(p.id)} title="Save to collection" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60">
                          <FolderPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBookmark(p)}
                          title="Bookmark post"
                          className={`p-1.5 rounded-lg ${p.bookmarkedByMe ? 'text-violet-500' : 'text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'}`}
                        >
                          <Bookmark className="w-3.5 h-3.5" fill={p.bookmarkedByMe ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>

                    {/* Nested Comments Drawer */}
                    {openCommentsId === p.id && (
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-500">Discussion</span>
                          <select
                            value={commentSort}
                            onChange={(e) => { const s = e.target.value as 'oldest' | 'popular'; setCommentSort(s); void loadComments(p.id, s); }}
                            className="h-7 px-2 rounded bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                          >
                            <option value="oldest">Oldest</option>
                            <option value="popular">Most Liked</option>
                          </select>
                        </div>

                        <div className="space-y-2.5 max-h-80 overflow-y-auto pe-1">
                          {topComments.map((c) => {
                            const replies = postComments.filter((r) => r.parentId === c.id);
                            return (
                              <div key={c.id} className="space-y-2">
                                <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] space-y-1">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-bold flex items-center gap-1">
                                      {c.isPinned && <Pin className="w-3 h-3 text-violet-500" />}
                                      {c.authorDisplayName}
                                      <span className="font-normal text-slate-500">· {formatRelativeTime(c.createdAt)}</span>
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          if (!user) return handleSignIn();
                                          const r = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/comments/${c.id}/like`, { method: 'POST' }, true);
                                          setCommentsMap((prev) => ({ ...prev, [p.id]: (prev[p.id] ?? []).map((x) => (x.id === c.id ? { ...x, likedByMe: r.liked, likesCount: r.likesCount } : x)) }));
                                        }}
                                        className={`inline-flex items-center gap-0.5 ${c.likedByMe ? 'text-rose-500 font-semibold' : 'text-slate-500'}`}
                                      >
                                        <Heart className="w-3 h-3" /> {c.likesCount}
                                      </button>
                                      <button type="button" onClick={() => setReplyToId(c.id)} className="text-violet-500 hover:underline">Reply</button>
                                      {isOwner && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await apiFetch(`/api/comments/${c.id}`, { method: 'PATCH', body: JSON.stringify({ isPinned: !c.isPinned }) }, true);
                                            void loadComments(p.id);
                                          }}
                                          className="text-slate-500 hover:text-violet-400"
                                        >
                                          {c.isPinned ? 'Unpin' : 'Pin'}
                                        </button>
                                      )}
                                      {user?.id === c.authorId && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await apiFetch(`/api/comments/${c.id}`, { method: 'DELETE' }, true);
                                            void loadComments(p.id);
                                          }}
                                          className="text-slate-400 hover:text-red-500"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <p className="text-xs text-slate-700 dark:text-slate-300">{c.content}</p>
                                </div>
                                {replies.length > 0 && (
                                  <div className="ps-6 space-y-1.5 border-s-2 border-violet-500/30 ms-2">
                                    {replies.map((r) => (
                                      <div key={r.id} className="p-2.5 rounded-lg bg-slate-100/50 dark:bg-[#0b1224] text-xs space-y-0.5">
                                        <div className="font-semibold">{r.authorDisplayName} <span className="font-normal text-slate-500">· {formatRelativeTime(r.createdAt)}</span></div>
                                        <p className="text-slate-700 dark:text-slate-300">{r.content}</p>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {topComments.length === 0 && <p className="text-xs text-slate-500">No comments yet.</p>}
                        </div>

                        {(!p.commentsDisabled || isOwner) ? (
                          <div className="space-y-1.5">
                            {replyToId && (
                              <div className="text-[11px] text-violet-500 flex items-center gap-2">
                                Replying to comment #{replyToId}
                                <button type="button" onClick={() => setReplyToId(null)} className="underline">Cancel</button>
                              </div>
                            )}
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={commentText}
                                onChange={(e) => setCommentText(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') void submitComment(p.id); }}
                                placeholder="Write a comment (use @username to mention)…"
                                className="flex-1 h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                              />
                              <button type="button" onClick={() => submitComment(p.id)} className="ayt-btn-primary px-3 rounded-lg text-xs font-semibold">Post</button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500 italic">Comments are disabled by the author.</p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}

              {hasMore && (
                <button type="button" onClick={() => loadFeed(posts.length, true)} className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-200/60 dark:hover:bg-slate-800/60">
                  Load More Posts
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar: Trending Hashtags */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl ayt-surface p-5 space-y-3 lg:sticky lg:top-20">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Hash className="w-4 h-4 text-violet-500" /> Trending Hashtags
            </h2>
            {hashtags.length === 0 ? (
              <p className="text-xs text-slate-500">Use #hashtags in your posts to build discovery topics.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
                {hashtags.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setActiveTag(h.tag)}
                    className="w-full py-2.5 flex items-center justify-between text-xs hover:text-violet-500 text-start"
                  >
                    <span className="font-semibold">#{h.tag}</span>
                    <span className="text-slate-500 font-mono-tabular">{h.postsCount} post{h.postsCount === 1 ? '' : 's'}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Create Story Modal */}
      {showStoryCreate && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleCreateStory} className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-4 border border-violet-500/30">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Publish Temporary Story</h3>
              <button type="button" onClick={() => setShowStoryCreate(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <select value={storyType} onChange={(e) => setStoryType(e.target.value as typeof storyType)} className="h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="text">Text Story</option>
                <option value="image">Photo Story</option>
                <option value="video">Short Video Link</option>
                <option value="music">Music Link</option>
              </select>
              <select value={storyDuration} onChange={(e) => setStoryDuration(e.target.value)} className="h-9 px-2.5 rounded-lg bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
                <option value="24">Expires in 24 hours</option>
                <option value="48">Expires in 48 hours</option>
                <option value="72">Expires in 3 days</option>
                <option value="168">Expires in 7 days</option>
              </select>
            </div>
            <textarea rows={3} value={storyCaption} onChange={(e) => setStoryCaption(e.target.value)} placeholder="Story caption or message…" className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            {(storyType === 'image' || storyType === 'video') && (
              <input type="url" value={storyMediaUrl} onChange={(e) => setStoryMediaUrl(e.target.value)} placeholder="https://... media URL" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            )}
            {storyType === 'music' && (
              <input type="url" value={storyMusicUrl} onChange={(e) => setStoryMusicUrl(e.target.value)} placeholder="https://... music track link" className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            )}
            <div className="flex gap-2">
              {STORY_GRADIENTS.map((g) => (
                <button key={g} type="button" onClick={() => setStoryGradient(g)} className={`h-8 flex-1 rounded-lg bg-gradient-to-br ${g} border-2 ${storyGradient === g ? 'border-white' : 'border-transparent'}`} />
              ))}
            </div>
            <select value={storyVisibility} onChange={(e) => setStoryVisibility(e.target.value as typeof storyVisibility)} className="w-full h-9 px-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              <option value="public">Visible to Public</option>
              <option value="followers">Visible to Followers</option>
              <option value="friends">Visible to Friends</option>
            </select>
            <button type="submit" className="ayt-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold">Share Story</button>
          </form>
        </div>
      )}

      {/* Story Viewer Modal */}
      {viewingStory && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setViewingStory(null)}>
          <div className={`w-full max-w-sm rounded-3xl overflow-hidden bg-gradient-to-br ${viewingStory.bgGradient || STORY_GRADIENTS[0]} text-white shadow-2xl relative min-h-[420px] flex flex-col justify-between p-5`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Avatar name={viewingStory.authorDisplayName} src={viewingStory.authorAvatarUrl} size="sm" />
                <div>
                  <div className="text-sm font-bold">{viewingStory.authorDisplayName}</div>
                  <div className="text-[11px] opacity-80 flex items-center gap-1"><Clock className="w-3 h-3" /> {viewingStory.durationHours}h story · <Eye className="w-3 h-3" /> {viewingStory.viewsCount}</div>
                </div>
              </div>
              <button type="button" onClick={() => setViewingStory(null)} className="p-1.5 rounded-full bg-black/30"><X className="w-4 h-4" /></button>
            </div>
            <div className="my-4 space-y-3 text-center">
              {viewingStory.mediaUrl && viewingStory.storyType === 'image' && <img src={viewingStory.mediaUrl} alt="" className="rounded-xl max-h-64 w-full object-cover" />}
              {viewingStory.mediaUrl && viewingStory.storyType === 'video' && <video src={viewingStory.mediaUrl} controls muted className="rounded-xl max-h-64 w-full bg-black" />}
              {viewingStory.caption && <p className="text-base font-semibold leading-snug">{viewingStory.caption}</p>}
              {viewingStory.musicLink && <a href={viewingStory.musicLink} target="_blank" rel="noopener noreferrer" className="inline-block text-xs underline bg-black/30 px-3 py-1 rounded-full">Listen to Music Link</a>}
            </div>
            {user?.id === viewingStory.authorId && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/stories/${viewingStory.id}`, { method: 'DELETE' }, true);
                  setStories((prev) => prev.filter((x) => x.id !== viewingStory.id));
                  setViewingStory(null);
                  toast('Story deleted.', 'info');
                }}
                className="self-center px-3 py-1 rounded-lg bg-red-600/80 text-xs font-semibold"
              >
                Delete Story
              </button>
            )}
          </div>
        </div>
      )}

      {/* Story Archive Modal */}
      {showStoryArchive && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setShowStoryArchive(false)}>
          <div className="w-full max-w-lg rounded-2xl ayt-surface p-6 space-y-4 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-display text-base font-bold">My Story Archive</h3><button type="button" onClick={() => setShowStoryArchive(false)}><X className="w-4 h-4" /></button></div>
            {storyArchive.length === 0 ? <p className="text-xs text-slate-500">No archived stories yet.</p> : storyArchive.map((s) => (
              <div key={s.id} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0"><div className="font-semibold truncate">{s.caption || s.storyType}</div><div className="text-slate-500">{s.viewsCount} views · {formatRelativeTime(s.createdAt)}</div></div>
                <span className="text-slate-500">{new Date(s.expiresAt) < new Date() ? 'Expired' : 'Active'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit Post Modal */}
      {editingPost && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl ayt-surface p-6 space-y-4">
            <h3 className="font-display text-base font-bold">Edit Post</h3>
            <textarea rows={4} value={editContent} onChange={(e) => setEditContent(e.target.value)} className="w-full p-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <select value={editVisibility} onChange={(e) => setEditVisibility(e.target.value as typeof editVisibility)} className="h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800">
              <option value="public">Public</option>
              <option value="followers">Followers</option>
              <option value="friends">Friends</option>
              <option value="private">Private</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingPost(null)} className="px-3.5 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="button" onClick={handleSaveEdit} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit History Modal */}
      {historyPost && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setHistoryPost(null)}>
          <div className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-base font-bold">Post Edit History</h3>
            {(historyPost.editHistory ?? []).map((h, i) => (
              <div key={i} className="p-3 rounded-xl bg-slate-100/70 dark:bg-[#080d1a] text-xs space-y-1">
                <div className="text-slate-500">{formatRelativeTime(h.editedAt)}</div>
                <p>{h.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Quote Post Modal */}
      {quotePost && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3">
            <h3 className="font-display text-base font-bold">Quote / Repost</h3>
            <textarea rows={3} value={quoteText} onChange={(e) => setQuoteText(e.target.value)} placeholder="Add your commentary…" className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <div className="p-3 rounded-xl bg-slate-100/60 dark:bg-[#080d1a] text-xs text-slate-500">Original by @{quotePost.authorUsername}: {quotePost.content.slice(0, 140)}</div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setQuotePost(null)} className="px-3.5 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="button" onClick={handleQuotePost} className="ayt-btn-primary px-4 py-2 rounded-lg text-xs font-semibold">Publish Repost</button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportPost && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl ayt-surface p-6 space-y-3">
            <h3 className="font-display text-base font-bold">Report Post</h3>
            <textarea rows={3} value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder="Describe the concern (spam, harassment, impersonation, copyright)…" className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportPost(null)} className="px-3.5 py-2 rounded-lg text-xs border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="button" onClick={handleReportSubmit} className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white">Submit Report</button>
            </div>
          </div>
        </div>
      )}

      {/* Add to Collection Modal */}
      {collectionsModalPostId && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setCollectionsModalPostId(null)}>
          <div className="w-full max-w-sm rounded-2xl ayt-surface p-6 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-base font-bold">Save to Collection</h3>
            {collections.length === 0 ? (
              <p className="text-xs text-slate-500">Create private folders inside your <button type="button" onClick={() => { setCollectionsModalPostId(null); navigate('/library'); }} className="text-violet-500 underline">Library</button>.</p>
            ) : (
              collections.map((c) => (
                <button key={c.id} type="button" onClick={() => addToCollection(c.id, collectionsModalPostId)} className="w-full p-3 rounded-xl text-start text-xs font-semibold bg-slate-100 dark:bg-[#080d1a] hover:bg-violet-500/15 border border-slate-200 dark:border-slate-800">
                  {c.name}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
