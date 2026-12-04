import { motion } from 'motion/react';
import { ExternalLink, Globe, Sparkles, X } from 'lucide-react';
import type { ChangelogItem } from '../types/chat';
import { IOS_BACKDROP_TRANSITION, IOS_SPRING_SHEET } from '../utils/iosMotion';
import { extractSafeLinks } from '../utils/messageFormat';

export function LinkPreviewList({ text, isOwn }: { text: string; isOwn: boolean }) {
  const links = extractSafeLinks(text);
  if (links.length === 0) return null;

  return (
    <div className="mt-2 space-y-1.5">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
            isOwn
              ? 'border-white/20 bg-white/10 text-white hover:bg-white/15'
              : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Globe className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold">{link.hostname}</p>
              <p className="truncate text-[10px] opacity-75">{link.displayUrl}</p>
            </div>
          </div>
          <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

interface ChangelogModalProps {
  changelogs: ChangelogItem[];
  onClose: () => void;
}

export function ChangelogModal({ changelogs, onClose }: ChangelogModalProps) {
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
      aria-label="What's new in ForUs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 18 }}
        transition={IOS_SPRING_SHEET}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] sm:max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                What&apos;s New in ForUs
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Latest updates and release notes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close release notes"
            className="ios-press rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="ios-scroll flex-1 space-y-3 overflow-y-auto p-5">
          {changelogs.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No release notes published yet. Check back soon!
            </p>
          ) : (
            changelogs.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-blue-700 dark:text-[#FFEC1F]">
                    {item.version}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(item.createdAtMs).toLocaleDateString()} · @{item.authorUsername}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-sm font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {item.summary}
                </p>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
