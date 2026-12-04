import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  BadgeCheck,
  Ban,
  Check,
  Database,
  Inbox,
  Megaphone,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../supabase';
import type {
  ChangelogItem,
  FeedbackItem,
  FeedbackStatus,
  PublicUser,
  UserModerationRecord,
} from '../types/chat';
import { Avatar, VerifiedBadge } from './Avatar';
import {
  deleteChangelog,
  deleteFeedbackItem,
  getPairInfo,
  isDeveloperUser,
  publishChangelog,
  setUserModeration,
  subscribeAllFeedbacksForDeveloper,
  subscribeAllModerationRecords,
  subscribeChangelogs,
  updateFeedbackStatus,
} from '../services/firestoreChat';
import {
  IOS_BACKDROP_TRANSITION,
  IOS_EASE,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
} from '../utils/iosMotion';

interface AdminModalProps {
  open: boolean;
  currentUser: PublicUser;
  onClose: () => void;
  onOpenChat: (roomId: string) => void;
  onSelectProfile: (userId: string) => void;
  moderationMap?: Record<string, UserModerationRecord>;
  onModerationUpdated?: (record: UserModerationRecord) => void;
}

interface AppStats {
  totalUsers: number;
  totalRooms: number;
  totalMessages: number;
  totalStories: number;
}

export function AdminModal({
  open,
  currentUser,
  onClose,
  onSelectProfile,
  moderationMap: initialModerationMap,
  onModerationUpdated,
}: AdminModalProps) {
  const [activeTab, setActiveTab] = useState<
    'stats' | 'feedback' | 'broadcast' | 'users' | 'changelogs'
  >('stats');
  const [stats, setStats] = useState<AppStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [usersList, setUsersList] = useState<PublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchUserQuery, setSearchUserQuery] = useState('');

  // Developer Feedback Inbox states
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | FeedbackStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, FeedbackStatus>>({});
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Broadcast states
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastSuccess, setBroadcastSuccess] = useState<string | null>(null);
  const [broadcastError, setBroadcastError] = useState<string | null>(null);

  // Sync feed states
  const [syncingFeed, setSyncingFeed] = useState(false);
  const [syncFeedMessage, setSyncFeedMessage] = useState<string | null>(null);

  // Moderation & Changelog states
  const [moderationMap, setModerationMap] = useState<Record<string, UserModerationRecord>>(
    initialModerationMap ?? {},
  );
  const [busyModerationUid, setBusyModerationUid] = useState<string | null>(null);
  const [moderationNotice, setModerationNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialModerationMap) {
      setModerationMap((prev) => ({ ...prev, ...initialModerationMap }));
    }
  }, [initialModerationMap]);

  const [changelogs, setChangelogs] = useState<ChangelogItem[]>([]);
  const [chgVersion, setChgVersion] = useState('v2.4');
  const [chgTitle, setChgTitle] = useState('');
  const [chgSummary, setChgSummary] = useState('');
  const [publishingChg, setPublishingChg] = useState(false);
  const [chgNotice, setChgNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void loadStats();
    void loadUsers();
    const unsubFeedbacks = subscribeAllFeedbacksForDeveloper((list) => {
      setFeedbacks(list);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (!(item.id in next)) {
            next[item.id] = item.developerNote ?? '';
          }
        }
        return next;
      });
      setStatusDrafts((prev) => {
        const next = { ...prev };
        for (const item of list) {
          if (!(item.id in next)) {
            next[item.id] = item.status;
          }
        }
        return next;
      });
    });
    const unsubModeration = subscribeAllModerationRecords(setModerationMap);
    const unsubChangelogs = subscribeChangelogs(setChangelogs);
    return () => {
      unsubFeedbacks();
      unsubModeration();
      unsubChangelogs();
    };
  }, [open]);

  async function loadStats() {
    setLoadingStats(true);
    try {
      const [usersRes, roomsRes, msgRes, storyRes] = await Promise.all([
        supabase.from('public_users').select('id', { count: 'exact', head: true }),
        supabase.from('rooms').select('id', { count: 'exact', head: true }),
        supabase.from('messages').select('id', { count: 'exact', head: true }),
        supabase.from('stories').select('id', { count: 'exact', head: true }),
      ]);

      setStats({
        totalUsers: usersRes.count ?? 0,
        totalRooms: roomsRes.count ?? 0,
        totalMessages: msgRes.count ?? 0,
        totalStories: storyRes.count ?? 0,
      });
    } catch (err) {
      console.warn('Failed to load admin stats:', err);
    } finally {
      setLoadingStats(false);
    }
  }

  async function loadUsers() {
    setLoadingUsers(true);
    try {
      const { data } = await supabase
        .from('public_users')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (data) {
        setUsersList(
          data.map((d) => ({
            id: String(d.id),
            username: String(d.username),
            displayName: String(d.display_name || d.username),
            avatarColor: String(d.avatar_color || '#2563EB'),
            avatarUrl: d.avatar_url || null,
            bio: d.bio || '',
            online: Boolean(d.online),
            lastSeenAt: Number(d.last_seen_at || 0),
            createdAt: new Date(String(d.created_at)).getTime(),
          })),
        );
      }
    } catch (err) {
      console.warn('Failed to load users:', err);
    } finally {
      setLoadingUsers(false);
    }
  }

  async function handleToggleVerified(u: PublicUser) {
    setBusyModerationUid(u.id);
    setModerationNotice(null);
    const existing = moderationMap[u.id];
    const nextVerified = !(existing?.verifiedOverride ?? false);
    const nextRecord: UserModerationRecord = {
      uid: u.id,
      suspended: existing?.suspended ?? false,
      verifiedOverride: nextVerified,
      reason: existing?.reason ?? '',
      updatedAtMs: Date.now(),
    };

    // Immediate optimistic update in UI
    setModerationMap((prev) => ({
      ...prev,
      [u.id]: nextRecord,
    }));
    if (onModerationUpdated) {
      onModerationUpdated(nextRecord);
    }

    try {
      await setUserModeration(nextRecord);
      setModerationNotice(
        nextVerified
          ? `Granted Instagram Verified badge to @${u.username}.`
          : `Removed Verified badge from @${u.username}.`,
      );
    } catch (err) {
      setModerationNotice(err instanceof Error ? err.message : 'Could not update moderation.');
    } finally {
      setBusyModerationUid(null);
    }
  }

  async function handleToggleSuspended(u: PublicUser) {
    if (u.id === currentUser.id || isDeveloperUser(u.username)) return;
    setBusyModerationUid(u.id);
    setModerationNotice(null);
    const existing = moderationMap[u.id];
    const nextSuspended = !(existing?.suspended ?? false);
    const nextRecord: UserModerationRecord = {
      uid: u.id,
      suspended: nextSuspended,
      verifiedOverride: existing?.verifiedOverride ?? false,
      reason: nextSuspended ? 'Suspended by ForUs moderation team.' : '',
      updatedAtMs: Date.now(),
    };

    setModerationMap((prev) => ({
      ...prev,
      [u.id]: nextRecord,
    }));
    if (onModerationUpdated) {
      onModerationUpdated(nextRecord);
    }

    try {
      await setUserModeration(nextRecord);
      setModerationNotice(
        nextSuspended ? `Suspended @${u.username}.` : `Restored @${u.username}'s account.`,
      );
    } catch (err) {
      setModerationNotice(err instanceof Error ? err.message : 'Could not update suspension.');
    } finally {
      setBusyModerationUid(null);
    }
  }

  async function handlePublishChangelog(e: FormEvent) {
    e.preventDefault();
    if (publishingChg) return;
    setPublishingChg(true);
    setChgNotice(null);
    try {
      await publishChangelog({
        version: chgVersion,
        title: chgTitle,
        summary: chgSummary,
        authorUsername: currentUser.username,
      });
      setChgTitle('');
      setChgSummary('');
      setChgNotice('Published changelog to all users!');
    } catch (err) {
      setChgNotice(err instanceof Error ? err.message : 'Could not publish changelog.');
    } finally {
      setPublishingChg(false);
    }
  }

  async function handleDeleteChangelog(id: string) {
    try {
      await deleteChangelog(id);
    } catch {
      setChgNotice('Could not delete changelog.');
    }
  }

  async function handleSendBroadcast(e: FormEvent) {
    e.preventDefault();
    const content = broadcastText.trim();
    if (!content) return;

    setBroadcasting(true);
    setBroadcastSuccess(null);
    setBroadcastError(null);

    try {
      const { data: allUsers } = await supabase
        .from('public_users')
        .select('id, username')
        .neq('id', currentUser.id);

      if (!allUsers || allUsers.length === 0) {
        setBroadcastError('No other users found to broadcast to.');
        return;
      }

      const now = Date.now();
      let sentCount = 0;

      for (const u of allUsers) {
        const { pairId, userA, userB } = getPairInfo(currentUser.id, u.id);

        await supabase.from('rooms').upsert({
          id: pairId,
          type: 'dm',
          user_a: userA,
          user_b: userB,
          created_by: currentUser.id,
          user_a_last_delivered_at: now,
          user_a_last_seen_at: now,
          user_b_last_delivered_at: now,
          user_b_last_seen_at: now,
          typing_user_a_until: 0,
          typing_user_b_until: 0,
          last_message_at: now,
        });

        await supabase.from('messages').insert({
          id: `msg_broadcast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          room_id: pairId,
          user_a: userA,
          user_b: userB,
          sender_id: currentUser.id,
          content: `📢 [Admin Broadcast from @${currentUser.username}]:\n${content}`,
          created_at_ms: now,
        });
        sentCount++;
      }

      setBroadcastSuccess(`Broadcast successfully sent to ${sentCount} users!`);
      setBroadcastText('');
      void loadStats();
    } catch (err) {
      setBroadcastError(err instanceof Error ? err.message : 'Broadcast failed.');
    } finally {
      setBroadcasting(false);
    }
  }

  async function handleSyncAllUsersFeed() {
    setSyncingFeed(true);
    setSyncFeedMessage(null);
    try {
      const { data: allUsers } = await supabase
        .from('public_users')
        .select('*')
        .neq('id', currentUser.id);

      if (!allUsers) {
        setSyncFeedMessage('No users found.');
        return;
      }

      const now = Date.now();
      let connectedCount = 0;

      for (const u of allUsers) {
        const { pairId, userA, userB } = getPairInfo(currentUser.id, u.id);

        await supabase.from('friend_requests').upsert({
          id: pairId,
          sender_id: currentUser.id,
          receiver_id: u.id,
          status: 'accepted',
        });

        await supabase.from('rooms').upsert({
          id: pairId,
          type: 'dm',
          user_a: userA,
          user_b: userB,
          created_by: currentUser.id,
          user_a_last_delivered_at: now,
          user_a_last_seen_at: now,
          user_b_last_delivered_at: now,
          user_b_last_seen_at: now,
          typing_user_a_until: 0,
          typing_user_b_until: 0,
          last_message_at: now,
        });

        connectedCount++;
      }

      setSyncFeedMessage(
        `Successfully connected @${currentUser.username} with ${connectedCount} users!`,
      );
      void loadStats();
    } catch (err) {
      setSyncFeedMessage(err instanceof Error ? err.message : 'Feed sync failed.');
    } finally {
      setSyncingFeed(false);
    }
  }

  async function handleSaveFeedbackUpdate(item: FeedbackItem) {
    setBusyFeedbackId(item.id);
    setFeedbackBanner(null);
    try {
      const nextStatus = statusDrafts[item.id] ?? item.status;
      const nextNote = noteDrafts[item.id] ?? item.developerNote ?? '';
      await updateFeedbackStatus({
        feedbackId: item.id,
        status: nextStatus,
        developerNote: nextNote,
      });
      setFeedbackBanner(`Saved update for @${item.authorUsername}'s feedback.`);
    } catch (err) {
      setFeedbackBanner(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not update feedback.',
      );
    } finally {
      setBusyFeedbackId(null);
    }
  }

  async function handleDeleteFeedback(feedbackId: string) {
    setBusyFeedbackId(feedbackId);
    setFeedbackBanner(null);
    try {
      await deleteFeedbackItem(feedbackId);
      setFeedbackBanner('Feedback deleted.');
    } catch (err) {
      setFeedbackBanner(
        err instanceof Error && !err.message.startsWith('{')
          ? err.message
          : 'Could not delete feedback.',
      );
    } finally {
      setBusyFeedbackId(null);
    }
  }

  const filteredUsers = usersList.filter(
    (u) =>
      u.displayName.toLowerCase().includes(searchUserQuery.toLowerCase()) ||
      u.username.toLowerCase().includes(searchUserQuery.toLowerCase()),
  );

  const openFeedbackCount = feedbacks.filter((f) => f.status === 'open').length;
  const filteredFeedbacks =
    feedbackFilter === 'all'
      ? feedbacks
      : feedbacks.filter((f) => f.status === feedbackFilter);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="admin-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={IOS_BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 26 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={IOS_SPRING_SHEET}
            className="flex h-[90dvh] sm:h-[88vh] max-h-[720px] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-6 py-4 text-white dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 id="admin-modal-title" className="text-base font-bold">
                      ForUs Admin &amp; Developer Console
                    </h2>
                    <VerifiedBadge title="Verified Admin & Lead Developer" />
                  </div>
                  <p className="text-xs text-slate-300">
                    Logged in as <span className="font-semibold text-white">@{currentUser.username}</span> (Lead Developer)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="ios-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex border-b border-slate-200 bg-slate-50 px-4 sm:px-6 overflow-x-auto no-scrollbar dark:border-slate-800 dark:bg-slate-950/60">
              <button
                type="button"
                onClick={() => setActiveTab('stats')}
                className={`relative flex items-center gap-2 py-3 px-3 text-xs font-semibold transition-colors whitespace-nowrap ios-press ${
                  activeTab === 'stats'
                    ? 'text-blue-600 dark:text-[#FFEC1F]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Database className="h-4 w-4" aria-hidden="true" />
                <span>Overview</span>
                {activeTab === 'stats' && (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-blue-600 dark:bg-[#FFEC1F]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('feedback')}
                className={`relative flex items-center gap-2 py-3 px-3 text-xs font-semibold transition-colors whitespace-nowrap ios-press ${
                  activeTab === 'feedback'
                    ? 'text-blue-600 dark:text-[#FFEC1F]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Inbox className="h-4 w-4" aria-hidden="true" />
                <span>Feedback ({feedbacks.length})</span>
                {openFeedbackCount > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                    {openFeedbackCount}
                  </span>
                )}
                {activeTab === 'feedback' && (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-blue-600 dark:bg-[#FFEC1F]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`relative flex items-center gap-2 py-3 px-3 text-xs font-semibold transition-colors whitespace-nowrap ios-press ${
                  activeTab === 'users'
                    ? 'text-blue-600 dark:text-[#FFEC1F]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Users ({usersList.length})</span>
                {activeTab === 'users' && (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-blue-600 dark:bg-[#FFEC1F]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('changelogs')}
                className={`relative flex items-center gap-2 py-3 px-3 text-xs font-semibold transition-colors whitespace-nowrap ios-press ${
                  activeTab === 'changelogs'
                    ? 'text-blue-600 dark:text-[#FFEC1F]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Changelog ({changelogs.length})</span>
                {activeTab === 'changelogs' && (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-blue-600 dark:bg-[#FFEC1F]"
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('broadcast')}
                className={`relative flex items-center gap-2 py-3 px-3 text-xs font-semibold transition-colors whitespace-nowrap ios-press ${
                  activeTab === 'broadcast'
                    ? 'text-blue-600 dark:text-[#FFEC1F]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                <span>Broadcast</span>
                {activeTab === 'broadcast' && (
                  <motion.span
                    layoutId="admin-tab-underline"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute right-1.5 bottom-0 left-1.5 h-0.5 rounded-full bg-blue-600 dark:bg-[#FFEC1F]"
                  />
                )}
              </button>
            </div>

            <div className="ios-scroll flex-1 overflow-y-auto p-6">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: IOS_EASE }}
                >
              {activeTab === 'stats' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-blue-100 bg-blue-50/80 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={currentUser.displayName}
                        color={currentUser.avatarColor}
                        avatarUrl={currentUser.avatarUrl}
                        size="md"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {currentUser.displayName}
                          </p>
                          <VerifiedBadge />
                        </div>
                        <p className="text-xs text-blue-700 font-medium dark:text-blue-300">
                          @{currentUser.username} · Official Lead Developer &amp; Super Admin
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                      <span>Operational</span>
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Live App Metrics
                    </h3>
                    <button
                      type="button"
                      onClick={() => void loadStats()}
                      disabled={loadingStats}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-[#FFEC1F]"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingStats ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/50">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Registered Users
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {stats?.totalUsers ?? '...'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/50">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Chat Rooms
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {stats?.totalRooms ?? '...'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/50">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Total Messages
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {stats?.totalMessages ?? '...'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-800/50">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Active Stories
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {stats?.totalStories ?? '...'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Radio className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
                        <span>Feed Injection Sync</span>
                      </h4>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        Clicking this links your account (@{currentUser.username}) to all registered users&apos; chat feeds so anyone can message you directly.
                      </p>
                      {syncFeedMessage && (
                        <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {syncFeedMessage}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={syncingFeed}
                      onClick={() => void handleSyncAllUsersFeed()}
                      className="shrink-0 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60 transition-colors"
                    >
                      {syncingFeed ? 'Syncing...' : 'Sync to All Feeds'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'feedback' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', 'open', 'reviewed', 'resolved'] as const).map((statusKey) => {
                      const active = feedbackFilter === statusKey;
                      const count =
                        statusKey === 'all'
                          ? feedbacks.length
                          : feedbacks.filter((f) => f.status === statusKey).length;
                      return (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => setFeedbackFilter(statusKey)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-[#FFEC1F] dark:border-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {statusKey} ({count})
                        </button>
                      );
                    })}
                  </div>
                </div>

                {feedbackBanner && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                    {feedbackBanner}
                  </div>
                )}

                {filteredFeedbacks.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center dark:border-slate-800 dark:bg-slate-800/40">
                    <Inbox className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                      No feedback in this view
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredFeedbacks.map((fb) => {
                      const draftStatus = statusDrafts[fb.id] ?? fb.status;
                      const draftNote = noteDrafts[fb.id] ?? fb.developerNote ?? '';
                      const isBusy = busyFeedbackId === fb.id;
                      return (
                        <div
                          key={fb.id}
                          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3 dark:border-slate-800 dark:bg-slate-800/50"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectProfile(fb.authorId);
                                onClose();
                              }}
                              className="flex items-center gap-2.5 text-left hover:opacity-85 min-w-0"
                            >
                              <Avatar
                                name={fb.authorDisplayName}
                                color={fb.authorAvatarColor}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                  {fb.authorDisplayName}
                                </p>
                                <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  @{fb.authorUsername} · {new Date(fb.createdAtMs).toLocaleDateString()}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                {fb.category}
                              </span>
                              <span className="inline-flex items-center gap-0.5 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {fb.rating}
                              </span>
                            </div>
                          </div>

                          <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed dark:bg-slate-900 dark:text-slate-200">
                            {fb.message}
                          </p>

                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                            <select
                              aria-label="Feedback status"
                              value={draftStatus}
                              disabled={isBusy}
                              onChange={(e) =>
                                setStatusDrafts((prev) => ({
                                  ...prev,
                                  [fb.id]: e.target.value as FeedbackStatus,
                                }))
                              }
                              className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                              <option value="open">Open</option>
                              <option value="reviewed">Reviewed</option>
                              <option value="resolved">Resolved</option>
                            </select>

                            <input
                              type="text"
                              maxLength={500}
                              disabled={isBusy}
                              value={draftNote}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))
                              }
                              placeholder="Write a developer reply visible to the user..."
                              className="min-h-[36px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleSaveFeedbackUpdate(fb)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteFeedback(fb.id)}
                                aria-label="Delete feedback"
                                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'users' && (
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchUserQuery}
                    onChange={(e) => setSearchUserQuery(e.target.value)}
                    placeholder="Search users by name or username..."
                    className="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {moderationNotice && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                    {moderationNotice}
                  </div>
                )}

                {loadingUsers ? (
                  <p className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                    Loading user directory...
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/60">
                    {filteredUsers.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">No users found.</p>
                    ) : (
                      filteredUsers.map((u) => {
                        const isThisDev = isDeveloperUser(u.username);
                        const mod = moderationMap[u.id];
                        const isVerified = isThisDev || Boolean(mod?.verifiedOverride);
                        const isSuspended = Boolean(mod?.suspended);
                        const isBusy = busyModerationUid === u.id;

                        return (
                          <div
                            key={u.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 hover:bg-slate-50/80 transition-colors dark:hover:bg-slate-800/40"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Avatar
                                name={u.displayName}
                                color={u.avatarColor}
                                avatarUrl={u.avatarUrl}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {u.displayName}
                                  </p>
                                  {isVerified && <VerifiedBadge size="sm" />}
                                  {isSuspended && (
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                      Suspended
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  @{u.username} · Joined {new Date(u.createdAt).toLocaleDateString()}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {!isThisDev && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleToggleVerified(u)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                      mod?.verifiedOverride
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                                    }`}
                                  >
                                    <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                                    {mod?.verifiedOverride ? 'Verified' : 'Verify'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleToggleSuspended(u)}
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                      isSuspended
                                        ? 'border-emerald-600 bg-emerald-600 text-white'
                                        : 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40'
                                    }`}
                                  >
                                    <Ban className="h-3 w-3" aria-hidden="true" />
                                    {isSuspended ? 'Unsuspend' : 'Suspend'}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectProfile(u.id);
                                  onClose();
                                }}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                Profile
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'changelogs' && (
              <div className="space-y-5">
                <form
                  onSubmit={(e) => void handlePublishChangelog(e)}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Publish New Changelog Banner
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      maxLength={32}
                      value={chgVersion}
                      onChange={(e) => setChgVersion(e.target.value)}
                      placeholder="v2.4"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={chgTitle}
                      onChange={(e) => setChgTitle(e.target.value)}
                      placeholder="Release title (e.g. Dark Mode & App Lock)"
                      className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <textarea
                    rows={3}
                    required
                    maxLength={1200}
                    value={chgSummary}
                    onChange={(e) => setChgSummary(e.target.value)}
                    placeholder="What's new in this release?"
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  {chgNotice && (
                    <p className="text-xs font-medium text-blue-700 dark:text-[#FFEC1F]">
                      {chgNotice}
                    </p>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={publishingChg}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {publishingChg ? 'Publishing...' : 'Publish What’s New'}
                    </button>
                  </div>
                </form>

                <div className="space-y-2.5">
                  {changelogs.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-blue-600 dark:text-[#FFEC1F]">
                            {item.version}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {item.title}
                          </span>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                          {item.summary}
                        </p>
                        <p className="mt-1 text-[10px] text-slate-400">
                          {new Date(item.createdAtMs).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteChangelog(item.id)}
                        aria-label="Delete changelog"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'broadcast' && (
              <form onSubmit={(e) => void handleSendBroadcast(e)} className="space-y-4">
                <div>
                  <label
                    htmlFor="broadcast-message"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Official Admin Announcement Message
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    This message will be broadcast to every registered user&apos;s inbox from your verified account.
                  </p>
                  <textarea
                    id="broadcast-message"
                    rows={5}
                    required
                    value={broadcastText}
                    onChange={(e) => setBroadcastText(e.target.value)}
                    placeholder="Type your official announcement here..."
                    className="mt-2 block w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                {broadcastSuccess && (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{broadcastSuccess}</span>
                  </div>
                )}

                {broadcastError && (
                  <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                    <span>{broadcastError}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={broadcasting || !broadcastText.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60 transition-colors"
                  >
                    <Megaphone className="h-4 w-4" aria-hidden="true" />
                    <span>{broadcasting ? 'Broadcasting...' : 'Send Broadcast to All Users'}</span>
                  </button>
                </div>
              </form>
            )}
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
