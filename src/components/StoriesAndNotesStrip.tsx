import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  HeartHandshake,
  MessageSquareText,
  Pencil,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createStory,
  deleteStory,
  fetchStoryViews,
  markStoryViewed,
  MAX_MEDIA_DATA_URL_LENGTH,
  sendStoryReplyToFriend,
  STORY_REACTION_EMOJIS,
  subscribeStoryReactions,
  toggleStoryReaction,
  updateMyStatusNote,
} from '../services/firestoreChat';
import type {
  PublicUser,
  StoryItem,
  StoryReactionItem,
  StoryViewItem,
} from '../types/chat';
import {
  IOS_BACKDROP_TRANSITION,
  IOS_EASE,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
  IOS_TAP_BUTTON,
} from '../utils/iosMotion';
import { Avatar } from './Avatar';
import { PhotoEditorModal } from './PhotoEditorModal';

interface StoriesAndNotesStripProps {
  currentUser: PublicUser;
  friends: PublicUser[];
  stories: StoryItem[];
  closeFriendIds?: string[];
  onOpenFriendChat?: (friendId: string) => void;
}

function formatTimeAgo(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function StoriesAndNotesStrip({
  currentUser,
  friends,
  stories,
  closeFriendIds = [],
  onOpenFriendChat,
}: StoriesAndNotesStripProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerTab, setComposerTab] = useState<'note' | 'story'>('note');
  const [noteDraft, setNoteDraft] = useState('');
  const [storyImageUrl, setStoryImageUrl] = useState<string | null>(null);
  const [storyCaption, setStoryCaption] = useState('');
  const [closeFriendsOnly, setCloseFriendsOnly] = useState(false);
  const [photoEditorOpen, setPhotoEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewerStories, setViewerStories] = useState<StoryItem[] | null>(null);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerAuthor, setViewerAuthor] = useState<PublicUser | null>(null);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => new Set());
  const [ownViews, setOwnViews] = useState<StoryViewItem[]>([]);
  const [storyReactions, setStoryReactions] = useState<StoryReactionItem[]>([]);
  const [showViewersList, setShowViewersList] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyNotice, setReplyNotice] = useState<string | null>(null);

  const [notePreviewUser, setNotePreviewUser] = useState<PublicUser | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const now = Date.now();
  const userById = useMemo(() => {
    const map = new Map<string, PublicUser>();
    map.set(currentUser.id, currentUser);
    for (const f of friends) map.set(f.id, f);
    return map;
  }, [currentUser, friends]);

  const storiesByAuthor = useMemo(() => {
    const map = new Map<string, StoryItem[]>();
    for (const s of stories) {
      if (s.expiresAtMs <= now) continue;
      const list = map.get(s.authorId) ?? [];
      list.push(s);
      map.set(s.authorId, list);
    }
    return map;
  }, [stories, now]);

  const myActiveNote =
    currentUser.statusNote &&
    currentUser.statusNoteExpiresAtMs &&
    currentUser.statusNoteExpiresAtMs > now
      ? currentUser.statusNote
      : '';

  const myStories = storiesByAuthor.get(currentUser.id) ?? [];

  const friendItems = useMemo(() => {
    return friends
      .map((f) => {
        const fStories = storiesByAuthor.get(f.id) ?? [];
        const hasActiveNote =
          Boolean(f.statusNote) && Boolean(f.statusNoteExpiresAtMs && f.statusNoteExpiresAtMs > now);
        return {
          user: f,
          stories: fStories,
          note: hasActiveNote ? f.statusNote || '' : '',
        };
      })
      .filter((item) => item.stories.length > 0 || item.note.length > 0);
  }, [friends, storiesByAuthor, now]);

  const activeStory = viewerStories ? viewerStories[viewerIndex] ?? null : null;

  useEffect(() => {
    setReplyDraft('');
    setReplyNotice(null);
    if (!activeStory) {
      setOwnViews([]);
      setStoryReactions([]);
      setShowViewersList(false);
      return;
    }

    const unsubReactions = subscribeStoryReactions({
      storyId: activeStory.id,
      authorId: activeStory.authorId,
      myUid: currentUser.id,
      onReactions: setStoryReactions,
    });

    if (activeStory.authorId === currentUser.id) {
      void fetchStoryViews(activeStory.id, activeStory.authorId).then(setOwnViews);
    } else {
      setOwnViews([]);
      setShowViewersList(false);
      if (!viewedStoryIds.has(activeStory.id)) {
        setViewedStoryIds((prev) => new Set(prev).add(activeStory.id));
        void markStoryViewed(activeStory.id, currentUser.id, activeStory.authorId);
      }
    }

    return () => unsubReactions();
  }, [activeStory, currentUser.id, viewedStoryIds]);

  function openComposer(tab: 'note' | 'story') {
    setComposerTab(tab);
    setNoteDraft(myActiveNote);
    setStoryImageUrl(null);
    setStoryCaption('');
    setCloseFriendsOnly(false);
    setError(null);
    setComposerOpen(true);
  }

  function openStoryViewer(author: PublicUser, authorStories: StoryItem[]) {
    if (authorStories.length === 0) return;
    setViewerAuthor(author);
    setViewerStories(authorStories);
    setViewerIndex(0);
    setShowViewersList(false);
  }

  function handleStoryFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Please pick a PNG, JPG, WEBP, or GIF image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image must be under 10 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!rawUrl) return;
      if (file.type === 'image/gif' && rawUrl.length <= MAX_MEDIA_DATA_URL_LENGTH) {
        setStoryImageUrl(rawUrl);
        setError(null);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const compress = (maxDim: number, q: number): string | null => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', q);
        };
        let out = compress(1080, 0.8);
        if (out && out.length > MAX_MEDIA_DATA_URL_LENGTH) out = compress(900, 0.7);
        if (out && out.length > MAX_MEDIA_DATA_URL_LENGTH) out = compress(720, 0.6);
        if (!out || out.length > MAX_MEDIA_DATA_URL_LENGTH) {
          setError('Photo is too large after compression.');
          return;
        }
        setStoryImageUrl(out);
        setError(null);
      };
      img.onerror = () => setError('Could not load image.');
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveNote() {
    setSaving(true);
    setError(null);
    try {
      await updateMyStatusNote(currentUser.id, noteDraft);
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update note.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearNote() {
    setSaving(true);
    setError(null);
    try {
      await updateMyStatusNote(currentUser.id, '');
      setNoteDraft('');
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear note.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishStory() {
    if (!storyImageUrl) {
      setError('Pick a photo for your 24h story.');
      return;
    }
    const targetFriendIds = closeFriendsOnly
      ? friends.filter((f) => closeFriendIds.includes(f.id)).map((f) => f.id)
      : friends.map((f) => f.id);

    if (closeFriendsOnly && targetFriendIds.length === 0) {
      setError('Add at least one Close Friend in Settings -> Privacy first.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await createStory({
        authorId: currentUser.id,
        friendIds: targetFriendIds,
        imageUrl: storyImageUrl,
        caption: storyCaption,
        closeFriendsOnly,
      });
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post story.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCurrentStory() {
    if (!activeStory || activeStory.authorId !== currentUser.id) return;
    const idToDelete = activeStory.id;
    try {
      await deleteStory(idToDelete);
      if (viewerStories && viewerStories.length > 1) {
        const remaining = viewerStories.filter((s) => s.id !== idToDelete);
        setViewerStories(remaining);
        setViewerIndex((idx) => Math.min(idx, remaining.length - 1));
      } else {
        setViewerStories(null);
      }
    } catch {
      // Ignore error
    }
  }

  async function handleSendStoryReply(e: FormEvent) {
    e.preventDefault();
    if (!activeStory || !viewerAuthor || activeStory.authorId === currentUser.id) return;
    if (!replyDraft.trim() || sendingReply) return;
    setSendingReply(true);
    setReplyNotice(null);
    try {
      await sendStoryReplyToFriend({
        myUid: currentUser.id,
        friendUser: viewerAuthor,
        storyId: activeStory.id,
        storyCaption: activeStory.caption,
        replyText: replyDraft,
      });
      setReplyDraft('');
      setReplyNotice('Reply sent to DM!');
    } catch (err) {
      setReplyNotice(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setSendingReply(false);
    }
  }

  const myStoryReaction = storyReactions.find((r) => r.userId === currentUser.id);
  const reactionByUserId = new Map<string, string>();
  for (const r of storyReactions) {
    reactionByUserId.set(r.userId, r.emoji);
  }

  return (
    <div className="border-b border-slate-200/80 px-3.5 py-3 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between mb-2.5">
        <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
          Stories &amp; Notes
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openComposer('note')}
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {myActiveNote ? 'Edit Note' : '+ Note'}
          </button>
          <button
            type="button"
            onClick={() => openComposer('story')}
            className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-[#FFEC1F] hover:bg-slate-800 transition-colors whitespace-nowrap dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
          >
            + Story
          </button>
        </div>
      </div>

      <div className="flex items-start gap-3 overflow-x-auto no-scrollbar pb-0.5 pt-1">
        <div className="flex w-16 shrink-0 flex-col items-center">
          <button
            type="button"
            onClick={() => {
              if (myStories.length > 0) {
                openStoryViewer(currentUser, myStories);
              } else {
                openComposer('story');
              }
            }}
            className="group relative flex items-center justify-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            title={myStories.length > 0 ? 'View your 24h story' : 'Add 24h story or status note'}
          >
            <div
              className={`rounded-2xl p-[2.5px] transition-transform group-hover:scale-[1.03] ${
                myStories.length > 0
                  ? myStories.some((s) => s.closeFriendsOnly)
                    ? 'bg-gradient-to-tr from-emerald-400 via-teal-500 to-emerald-600'
                    : 'bg-gradient-to-tr from-[#FFEC1F] via-amber-500 to-blue-600'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            >
              <div className="rounded-[13px] bg-white p-[2px] dark:bg-slate-900">
                <Avatar
                  name={currentUser.displayName}
                  color={currentUser.avatarColor}
                  avatarUrl={currentUser.avatarUrl}
                  size="md"
                />
              </div>
            </div>
            <span className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-[#FFEC1F] shadow-xs dark:border-slate-900">
              <Plus className="h-3 w-3 stroke-[2.75]" aria-hidden="true" />
            </span>
          </button>
          <span className="mt-1.5 max-w-full truncate text-[11px] font-semibold text-slate-800 dark:text-slate-200">
            My Story
          </span>
          {myActiveNote && (
            <button
              type="button"
              onClick={() => openComposer('note')}
              title={myActiveNote}
              className="mt-0.5 max-w-full truncate text-[10px] font-medium text-blue-600 hover:underline dark:text-[#FFEC1F]"
            >
              “{myActiveNote}”
            </button>
          )}
        </div>

        {friendItems.map((item) => {
          const hasStories = item.stories.length > 0;
          const allSeen = hasStories && item.stories.every((s) => viewedStoryIds.has(s.id));
          const hasCloseFriendsStory = item.stories.some((s) => s.closeFriendsOnly);

          return (
            <div key={item.user.id} className="flex w-16 shrink-0 flex-col items-center">
              <button
                type="button"
                onClick={() => {
                  if (hasStories) {
                    openStoryViewer(item.user, item.stories);
                  } else {
                    setNotePreviewUser(item.user);
                  }
                }}
                className="group relative flex items-center justify-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                title={
                  hasStories
                    ? `View ${item.user.displayName}'s story`
                    : `${item.user.displayName}'s note`
                }
              >
                <div
                  className={`rounded-2xl p-[2.5px] transition-transform group-hover:scale-[1.03] ${
                    hasStories
                      ? allSeen
                        ? 'bg-slate-300 dark:bg-slate-600'
                        : hasCloseFriendsStory
                          ? 'bg-gradient-to-tr from-emerald-400 via-teal-500 to-emerald-600'
                          : 'bg-gradient-to-tr from-[#FFEC1F] via-amber-500 to-blue-600'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <div className="rounded-[13px] bg-white p-[2px] dark:bg-slate-900">
                    <Avatar
                      name={item.user.displayName}
                      color={item.user.avatarColor}
                      avatarUrl={item.user.avatarUrl}
                      size="md"
                    />
                  </div>
                </div>
              </button>
              <span className="mt-1.5 max-w-full truncate text-[11px] font-medium text-slate-700 dark:text-slate-300">
                {item.user.displayName.split(' ')[0]}
              </span>
              {item.note && (
                <button
                  type="button"
                  onClick={() => setNotePreviewUser(item.user)}
                  title={item.note}
                  className="mt-0.5 max-w-full truncate text-[10px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  “{item.note}”
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Note & Story Composer Modal */}
      <AnimatePresence>
        {composerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={IOS_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-sm p-2 sm:p-4"
            onClick={() => !saving && setComposerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Share 24-hour note or story"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 18 }}
              transition={IOS_SPRING_SHEET}
              className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  24h Status &amp; Story
                </h2>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setComposerOpen(false)}
                  aria-label="Close modal"
                  className="ios-press flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="relative grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 mb-4 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setComposerTab('note');
                    setError(null);
                  }}
                  className={`relative z-10 flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    composerTab === 'note'
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {composerTab === 'note' && (
                    <motion.span
                      layoutId="story-composer-tab"
                      transition={IOS_SPRING_SNAPPY}
                      className="absolute inset-0 -z-10 rounded-xl bg-white shadow-xs dark:bg-slate-700"
                    />
                  )}
                  <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Status Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerTab('story');
                    setError(null);
                  }}
                  className={`relative z-10 flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    composerTab === 'story'
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {composerTab === 'story' && (
                    <motion.span
                      layoutId="story-composer-tab"
                      transition={IOS_SPRING_SNAPPY}
                      className="absolute inset-0 -z-10 rounded-xl bg-white shadow-xs dark:bg-slate-700"
                    />
                  )}
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Photo Story</span>
                </button>
              </div>

              {error && (
                <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                  {error}
                </div>
              )}

              {composerTab === 'note' ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Share a quick 60-character status note visible to your friends for 24 hours.
                  </p>
                  <div>
                    <input
                      type="text"
                      maxLength={60}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="What's on your mind right now?"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                    />
                    <div className="mt-1 flex justify-end font-mono text-[11px] text-slate-400 tabular-nums">
                      {noteDraft.length}/60
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    {myActiveNote && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleClearNote()}
                        className="min-h-[40px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        Clear Note
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveNote()}
                      className="min-h-[40px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                    >
                      {saving ? 'Saving...' : 'Save Note'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Post a photo story visible for 24 hours. Choose All Friends or Close Friends only.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleStoryFileChange}
                    className="hidden"
                  />
                  {storyImageUrl ? (
                    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 dark:border-slate-700">
                      <img
                        src={storyImageUrl}
                        alt="Story preview"
                        className="max-h-60 w-full object-contain"
                      />
                      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPhotoEditorOpen(true)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-slate-900/85 px-2.5 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Draw / Text</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStoryImageUrl(null)}
                          aria-label="Remove selected story photo"
                          className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900/85 text-white hover:bg-slate-900"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full min-h-[124px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-4 text-xs font-semibold text-slate-600 hover:border-slate-900 hover:bg-slate-100/70 transition-colors dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-[#FFEC1F]"
                    >
                      <Camera className="h-6 w-6 text-slate-900 dark:text-[#FFEC1F]" aria-hidden="true" />
                      <span>Choose a photo for your story</span>
                    </button>
                  )}

                  {/* Audience Selector */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCloseFriendsOnly(false)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        !closeFriendsOnly
                          ? 'border-slate-900 bg-slate-900 text-[#FFEC1F] dark:border-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>All Friends ({friends.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloseFriendsOnly(true)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        closeFriendsOnly
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Close Friends ({closeFriendIds.length})</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    maxLength={150}
                    value={storyCaption}
                    onChange={(e) => setStoryCaption(e.target.value)}
                    placeholder="Add a caption (optional)"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                  />

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {myStories.length > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setComposerOpen(false);
                          openStoryViewer(currentUser, myStories);
                        }}
                        className="min-h-[40px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        View My Story ({myStories.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving || !storyImageUrl}
                      onClick={() => void handlePublishStory()}
                      className="min-h-[40px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                    >
                      {saving ? 'Posting...' : 'Share Story'}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Photo Editor for Story */}
      <AnimatePresence>
        {photoEditorOpen && storyImageUrl && (
          <PhotoEditorModal
            imageUrl={storyImageUrl}
            onSave={(edited) => {
              setStoryImageUrl(edited);
              setPhotoEditorOpen(false);
            }}
            onClose={() => setPhotoEditorOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Friend Status Note Preview Modal */}
      <AnimatePresence>
        {notePreviewUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={IOS_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4"
            onClick={() => setNotePreviewUser(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Friend status note"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={IOS_SPRING_SHEET}
              className="w-full max-w-xs rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3">
                <Avatar
                  name={notePreviewUser.displayName}
                  color={notePreviewUser.avatarColor}
                  avatarUrl={notePreviewUser.avatarUrl}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {notePreviewUser.displayName}
                  </p>
                  <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                    @{notePreviewUser.username}
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                {notePreviewUser.statusNote}
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNotePreviewUser(null)}
                  className="ios-press min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                {onOpenFriendChat && (
                  <button
                    type="button"
                    onClick={() => {
                      const uid = notePreviewUser.id;
                      setNotePreviewUser(null);
                      onOpenFriendChat(uid);
                    }}
                    className="ios-press min-h-[38px] rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#FFEC1F] dark:text-slate-950"
                  >
                    Reply in Chat
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Screen Story Viewer */}
      <AnimatePresence>
        {viewerStories && activeStory && viewerAuthor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={IOS_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 backdrop-blur-md p-3 sm:p-6"
            onClick={() => setViewerStories(null)}
            role="dialog"
            aria-modal="true"
            aria-label="Story viewer"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 14 }}
              transition={IOS_SPRING_SHEET}
              className="relative flex h-full max-h-[780px] w-full max-w-md flex-col justify-between overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 text-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="z-10 bg-gradient-to-b from-black/80 via-black/40 to-transparent p-4">
                <div className="flex items-center gap-1 mb-3">
                  {viewerStories.map((s, idx) => (
                    <div key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                      <div
                        className={`h-full transition-all ${
                          idx <= viewerIndex ? 'w-full bg-[#FFEC1F]' : 'w-0'
                        }`}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={viewerAuthor.displayName}
                      color={viewerAuthor.avatarColor}
                      avatarUrl={viewerAuthor.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold">{viewerAuthor.displayName}</p>
                        {activeStory.closeFriendsOnly && (
                          <span className="rounded-md bg-emerald-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            Close Friends
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300">
                        {formatTimeAgo(activeStory.createdAtMs)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeStory.authorId === currentUser.id && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCurrentStory()}
                        aria-label="Delete story"
                        title="Delete story"
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewerStories(null)}
                      aria-label="Close story viewer"
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={activeStory.id}
                    src={activeStory.imageUrl}
                    alt={activeStory.caption || `Story by ${viewerAuthor.displayName}`}
                    referrerPolicy="no-referrer"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: IOS_EASE }}
                    className="max-h-full max-w-full object-contain"
                  />
                </AnimatePresence>
                {viewerIndex > 0 && (
                  <motion.button
                    type="button"
                    whileTap={IOS_TAP_BUTTON}
                    onClick={() => setViewerIndex((i) => Math.max(0, i - 1))}
                    aria-label="Previous story"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </motion.button>
                )}
                {viewerIndex < viewerStories.length - 1 && (
                  <motion.button
                    type="button"
                    whileTap={IOS_TAP_BUTTON}
                    onClick={() =>
                      setViewerIndex((i) => Math.min(viewerStories.length - 1, i + 1))
                    }
                    aria-label="Next story"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </motion.button>
                )}
              </div>

              <div className="z-10 bg-gradient-to-t from-black/95 via-black/80 to-transparent p-4 space-y-2.5">
                {activeStory.caption && (
                  <p className="text-center text-sm text-white leading-relaxed">
                    {activeStory.caption}
                  </p>
                )}

                {activeStory.authorId === currentUser.id ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowViewersList((v) => !v)}
                      className="ios-press mx-auto flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Seen by {ownViews.filter((v) => v.viewerId !== currentUser.id).length}
                        {storyReactions.length > 0 ? ` · ${storyReactions.length} reactions` : ''}
                      </span>
                    </button>

                    <AnimatePresence>
                      {showViewersList && (
                        <motion.div
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 6 }}
                          transition={IOS_SPRING_SNAPPY}
                          className="mt-2.5 max-h-40 overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-3 space-y-1.5"
                        >
                          {ownViews.filter((v) => v.viewerId !== currentUser.id).length === 0 ? (
                            <p className="text-center text-xs text-slate-400">No friend views yet</p>
                          ) : (
                            ownViews
                              .filter((v) => v.viewerId !== currentUser.id)
                              .map((v) => {
                                const u = userById.get(v.viewerId);
                                const reaction = reactionByUserId.get(v.viewerId);
                                return (
                                  <div
                                    key={v.viewerId}
                                    className="flex items-center justify-between gap-2 text-xs"
                                  >
                                    <span className="truncate font-medium text-slate-100">
                                      {u?.displayName || 'Friend'}
                                      {reaction ? ` · ${reaction}` : ''}
                                    </span>
                                    <span className="text-[11px] text-slate-400">
                                      {formatTimeAgo(v.viewedAt)}
                                    </span>
                                  </div>
                                );
                              })
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-center gap-1.5">
                      {STORY_REACTION_EMOJIS.map((emoji) => {
                        const selected = myStoryReaction?.emoji === emoji;
                        return (
                          <motion.button
                            key={emoji}
                            type="button"
                            whileTap={{ scale: 0.82 }}
                            whileHover={{ scale: 1.15 }}
                            transition={IOS_SPRING_SNAPPY}
                            onClick={() =>
                              void toggleStoryReaction({
                                storyId: activeStory.id,
                                authorId: activeStory.authorId,
                                myUid: currentUser.id,
                                emoji,
                              })
                            }
                            className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition-colors ${
                              selected
                                ? 'bg-[#FFEC1F] ring-2 ring-white'
                                : 'bg-white/10 hover:bg-white/20'
                            }`}
                          >
                            {emoji}
                          </motion.button>
                        );
                      })}
                    </div>

                    <form onSubmit={(e) => void handleSendStoryReply(e)} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={500}
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder={`Reply to ${viewerAuthor.displayName.split(' ')[0]}'s story...`}
                        className="flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-slate-300 focus:border-[#FFEC1F] focus:outline-none"
                      />
                      <motion.button
                        type="submit"
                        disabled={sendingReply || !replyDraft.trim()}
                        whileTap={IOS_TAP_BUTTON}
                        aria-label="Send story reply"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEC1F] text-slate-950 hover:bg-[#f5e100] disabled:opacity-50"
                      >
                        {replyNotice === 'Reply sent to DM!' ? (
                          <Check className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Send className="h-4 w-4" aria-hidden="true" />
                        )}
                      </motion.button>
                    </form>
                    {replyNotice && (
                      <p className="text-center text-[11px] font-medium text-[#FFEC1F]">
                        {replyNotice}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
