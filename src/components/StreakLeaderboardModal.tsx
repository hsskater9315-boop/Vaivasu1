import { motion } from 'motion/react';
import { Award, Flame, Trophy, X } from 'lucide-react';
import type { PublicUser, Room } from '../types/chat';
import { IOS_BACKDROP_TRANSITION, IOS_SPRING_SHEET } from '../utils/iosMotion';
import { Avatar } from './Avatar';

export interface StreakEntry {
  room: Room;
  friend: PublicUser;
  streakDays: number;
}

interface StreakLeaderboardModalProps {
  entries: StreakEntry[];
  onSelectRoom: (roomId: string) => void;
  onClose: () => void;
}

export function getStreakMilestoneLabel(days: number): string | null {
  if (days >= 100) return '100d+ Legend';
  if (days >= 30) return '30d+ Gold';
  if (days >= 7) return '7d+ Rising';
  return null;
}

export function StreakLeaderboardModal({
  entries,
  onSelectRoom,
  onClose,
}: StreakLeaderboardModalProps) {
  const sorted = [...entries].sort((a, b) => b.streakDays - a.streakDays);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={IOS_BACKDROP_TRANSITION}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Snapstreaks leaderboard"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 18 }}
        transition={IOS_SPRING_SHEET}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] sm:max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Snapstreaks Leaderboard
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Daily back-and-forth streaks with friends
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close streaks leaderboard"
            className="ios-press rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="ios-scroll flex-1 space-y-2 overflow-y-auto p-5">
          {sorted.length === 0 ? (
            <div className="py-10 text-center">
              <Flame className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                Chat back and forth every day with friends to build streaks and unlock 7d, 30d, and 100d+ badges.
              </p>
            </div>
          ) : (
            sorted.map((entry, idx) => {
              const milestone = getStreakMilestoneLabel(entry.streakDays);
              return (
                <button
                  key={entry.room.id}
                  type="button"
                  onClick={() => {
                    onSelectRoom(entry.room.id);
                    onClose();
                  }}
                  className="ios-press flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:bg-slate-800"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        idx === 0
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1
                            ? 'bg-slate-300 text-slate-900'
                            : idx === 2
                              ? 'bg-orange-300 text-slate-900'
                              : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <Avatar
                      name={entry.friend.displayName}
                      color={entry.friend.avatarColor}
                      avatarUrl={entry.friend.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {entry.friend.displayName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        @{entry.friend.username}
                        {milestone ? ` · ${milestone}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 rounded-xl bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    {entry.streakDays >= 30 ? (
                      <Award className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{entry.streakDays}d</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
