import { useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { IOS_SPRING_BUBBLE, IOS_SPRING_SNAPPY } from '../utils/iosMotion';
import { BUILT_IN_STICKERS, getStickerById } from '../utils/messageFormat';
import type { StickerPackItem } from '../utils/messageFormat';

interface StickerDrawerProps {
  onSelectSticker: (sticker: StickerPackItem) => void;
  onClose: () => void;
}

const CATEGORIES: StickerPackItem['category'][] = ['Greetings', 'Moods', 'Vibes'];

export function StickerCard({ stickerId }: { stickerId: string }) {
  const sticker = getStickerById(stickerId);
  if (!sticker) {
    return (
      <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
        Sticker
      </div>
    );
  }

  return (
    <div
      className="inline-flex min-w-[116px] flex-col items-center justify-center rounded-2xl border border-black/10 px-4 py-3 shadow-sm select-none"
      style={{ backgroundColor: sticker.bg, color: sticker.accent }}
    >
      <span className="text-4xl leading-none">{sticker.emoji}</span>
      <span className="mt-1.5 font-display text-xs font-extrabold tracking-wider uppercase">
        {sticker.caption}
      </span>
    </div>
  );
}

export function StickerDrawer({ onSelectSticker, onClose }: StickerDrawerProps) {
  const [activeCategory, setActiveCategory] = useState<StickerPackItem['category']>('Greetings');

  const visible = BUILT_IN_STICKERS.filter((s) => s.category === activeCategory);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/95 backdrop-blur-xl p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900/95">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`relative z-10 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ios-press ${
                  active
                    ? 'text-[#FFEC1F] dark:text-slate-950'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sticker-cat-pill"
                    transition={IOS_SPRING_SNAPPY}
                    className="absolute inset-0 -z-10 rounded-lg bg-slate-900 dark:bg-[#FFEC1F]"
                  />
                )}
                {cat}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sticker drawer"
          className="ios-press rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {visible.map((sticker) => (
          <motion.button
            key={sticker.id}
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.91 }}
            transition={IOS_SPRING_BUBBLE}
            onClick={() => onSelectSticker(sticker)}
            className="group flex flex-col items-center justify-center rounded-xl border border-black/10 px-2 py-2.5"
            style={{ backgroundColor: sticker.bg, color: sticker.accent }}
          >
            <span className="text-3xl leading-none">{sticker.emoji}</span>
            <span className="mt-1 font-display text-[11px] font-extrabold tracking-wide uppercase">
              {sticker.caption}
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  );
}
