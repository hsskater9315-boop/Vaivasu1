import { useState } from 'react';
import type { FormEvent } from 'react';
import { motion } from 'motion/react';
import { BarChart3, Check, Plus, Trash2, X } from 'lucide-react';
import type { GroupChat, GroupPoll } from '../types/chat';
import { createGroupPoll } from '../services/firestoreChat';
import {
  IOS_BACKDROP_TRANSITION,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
} from '../utils/iosMotion';

interface GroupPollModalProps {
  group: GroupChat;
  myUid: string;
  onClose: () => void;
}

export function GroupPollCard({
  poll,
  myUid,
  isOwn,
  onVote,
}: {
  poll?: GroupPoll;
  myUid: string;
  isOwn: boolean;
  onVote: (pollId: string, optionIndex: number) => void;
}) {
  if (!poll) {
    return (
      <div className="mt-1 rounded-xl border border-current/15 px-3 py-2 text-xs opacity-75">
        Loading poll...
      </div>
    );
  }

  const voteEntries = Object.entries(poll.votesByUser || {});
  const totalVotes = voteEntries.length;
  const myChoice = poll.votesByUser?.[myUid];

  return (
    <div
      className={`mt-1.5 min-w-[220px] rounded-2xl border p-3 ${
        isOwn
          ? 'border-white/15 bg-white/10 text-white'
          : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100'
      }`}
    >
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold opacity-80">
        <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Group Poll · {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}</span>
      </div>
      <p className="mb-2.5 text-xs font-bold leading-snug">{poll.question}</p>
      <div className="space-y-1.5">
        {poll.options.map((opt, idx) => {
          const count = voteEntries.filter(([, choice]) => choice === idx).length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const selected = myChoice === idx;

          return (
            <button
              key={idx}
              type="button"
              onClick={() => onVote(poll.id, idx)}
              className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                selected
                  ? isOwn
                    ? 'border-[#FFEC1F] bg-white/15 font-semibold'
                    : 'border-blue-600 bg-blue-50/70 font-semibold dark:border-[#FFEC1F] dark:bg-slate-700/80'
                  : isOwn
                    ? 'border-white/20 hover:bg-white/10'
                    : 'border-slate-200 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/60 dark:hover:bg-slate-800'
              }`}
            >
              <motion.div
                initial={false}
                animate={{ width: `${pct}%` }}
                transition={IOS_SPRING_SNAPPY}
                className={`pointer-events-none absolute inset-y-0 left-0 ${
                  isOwn ? 'bg-[#FFEC1F]/25' : 'bg-blue-500/15 dark:bg-[#FFEC1F]/20'
                }`}
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 truncate">
                  {selected && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  <span className="truncate">{opt}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] opacity-80">{pct}%</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function GroupPollModal({ group, myUid, onClose }: GroupPollModalProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateOption(idx: number, val: string) {
    setOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  }

  function addOption() {
    if (options.length >= 5) return;
    setOptions((prev) => [...prev, '']);
  }

  function removeOption(idx: number) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await createGroupPoll({
        group,
        myUid,
        question,
        options,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create poll.');
    } finally {
      setSubmitting(false);
    }
  }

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
      aria-label="Create group poll"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 18 }}
        transition={IOS_SPRING_SHEET}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Create Group Poll
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poll creator"
            className="ios-press rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Question
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Where should we meet this weekend?"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Options (2–5)
              </label>
              {options.length < 5 && (
                <button
                  type="button"
                  onClick={addOption}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-[#FFEC1F]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Option
                </button>
              )}
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={opt}
                  onChange={(e) => updateOption(idx, e.target.value)}
                  placeholder={`Option ${idx + 1}`}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(idx)}
                    aria-label={`Remove option ${idx + 1}`}
                    className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="ios-press rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
            >
              {submitting ? 'Posting...' : 'Post Poll'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
