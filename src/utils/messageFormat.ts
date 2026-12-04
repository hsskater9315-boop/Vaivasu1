import type { StoryReplyRef } from '../types/chat';

export interface StickerPackItem {
  id: string;
  label: string;
  category: 'Greetings' | 'Moods' | 'Vibes';
  bg: string;
  accent: string;
  caption: string;
  emoji: string;
}

export const BUILT_IN_STICKERS: StickerPackItem[] = [
  {
    id: 'stk_hi',
    label: 'Hey There!',
    category: 'Greetings',
    bg: '#FEF08A',
    accent: '#0F172A',
    caption: 'HEY!',
    emoji: '👋',
  },
  {
    id: 'stk_miss_you',
    label: 'Miss You',
    category: 'Greetings',
    bg: '#FCE7F3',
    accent: '#BE185D',
    caption: 'MISS U',
    emoji: '💌',
  },
  {
    id: 'stk_good_morning',
    label: 'Morning',
    category: 'Greetings',
    bg: '#DBEAFE',
    accent: '#1D4ED8',
    caption: 'GM!',
    emoji: '☀️',
  },
  {
    id: 'stk_good_night',
    label: 'Nighty Night',
    category: 'Greetings',
    bg: '#1E293B',
    accent: '#FFEC1F',
    caption: 'GN ✨',
    emoji: '🌙',
  },
  {
    id: 'stk_fire',
    label: 'Pure Fire',
    category: 'Moods',
    bg: '#FFEDD5',
    accent: '#C2410C',
    caption: 'LIT 🔥',
    emoji: '🔥',
  },
  {
    id: 'stk_haha',
    label: 'LMAO',
    category: 'Moods',
    bg: '#FEF9C3',
    accent: '#854D0E',
    caption: 'HAHA',
    emoji: '😂',
  },
  {
    id: 'stk_love_it',
    label: 'Love It',
    category: 'Moods',
    bg: '#FFE4E6',
    accent: '#E11D48',
    caption: 'LOVE',
    emoji: '❤️',
  },
  {
    id: 'stk_mind_blown',
    label: 'Whoa',
    category: 'Moods',
    bg: '#EDE9FE',
    accent: '#6D28D9',
    caption: 'WHOA!',
    emoji: '🤯',
  },
  {
    id: 'stk_cheers',
    label: 'GG / Cheers',
    category: 'Vibes',
    bg: '#DCFCE7',
    accent: '#15803D',
    caption: 'CHEERS',
    emoji: '🥂',
  },
  {
    id: 'stk_hundred',
    label: '100% Real',
    category: 'Vibes',
    bg: '#FEE2E2',
    accent: '#B91C1C',
    caption: 'REAL',
    emoji: '💯',
  },
  {
    id: 'stk_party',
    label: 'Celebrate',
    category: 'Vibes',
    bg: '#E0E7FF',
    accent: '#4338CA',
    caption: 'PARTY',
    emoji: '🥳',
  },
  {
    id: 'stk_coffee',
    label: 'Chai / Coffee',
    category: 'Vibes',
    bg: '#F3E8FF',
    accent: '#7E22CE',
    caption: 'BREAK',
    emoji: '☕',
  },
];

export function getStickerById(id?: string | null): StickerPackItem | null {
  if (!id) return null;
  return BUILT_IN_STICKERS.find((s) => s.id === id) ?? null;
}

export interface SafeLinkInfo {
  href: string;
  hostname: string;
  displayUrl: string;
}

const URL_CANDIDATE_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractSafeLinks(text: string): SafeLinkInfo[] {
  if (!text) return [];
  const matches = text.match(URL_CANDIDATE_REGEX) ?? [];
  const seen = new Set<string>();
  const list: SafeLinkInfo[] = [];

  for (const raw of matches) {
    const trimmed = raw.replace(/[.,!?;:)]+$/, '');
    if (!isSafeHttpUrl(trimmed) || seen.has(trimmed)) continue;
    try {
      const parsed = new URL(trimmed);
      seen.add(trimmed);
      const shortPath =
        parsed.pathname && parsed.pathname !== '/'
          ? `${parsed.hostname}${parsed.pathname}`.slice(0, 46)
          : parsed.hostname;
      list.push({
        href: parsed.toString(),
        hostname: parsed.hostname.replace(/^www\./, ''),
        displayUrl: shortPath,
      });
    } catch {
      // Ignore malformed URLs
    }
    if (list.length >= 3) break;
  }
  return list;
}

// Structured markers embedded cleanly in message content so zero Supabase schema migration is required.
const FWD_MARKER = '[[FORUS_FWD]]';
const STICKER_RE = /\[\[FORUS_STICKER:([a-zA-Z0-9_]+)\]\]/;
const POLL_RE = /\[\[FORUS_POLL:([a-zA-Z0-9_-]+)\]\]/;
const EDITED_RE = /\[\[FORUS_EDITED:(\d+)\]\]/;
const STORY_REPLY_RE = /\[\[FORUS_STORY_REPLY:([a-zA-Z0-9_-]+)\|([^\]]*)\]\]/;
const CF_STORY_PREFIX = '[[CF]]';

export interface DecodedMessageContent {
  content: string;
  forwarded: boolean;
  stickerId: string | null;
  pollId: string | null;
  editedAt: number | null;
  storyReply: StoryReplyRef | null;
}

export function encodeMessageContent(params: {
  content: string;
  forwarded?: boolean;
  stickerId?: string | null;
  pollId?: string | null;
  editedAt?: number | null;
  storyReply?: StoryReplyRef | null;
}): string {
  const parts: string[] = [];
  if (params.forwarded) parts.push(FWD_MARKER);
  if (params.stickerId) parts.push(`[[FORUS_STICKER:${params.stickerId}]]`);
  if (params.pollId) parts.push(`[[FORUS_POLL:${params.pollId}]]`);
  if (params.storyReply) {
    const safeCap = encodeURIComponent((params.storyReply.caption || '').slice(0, 80));
    parts.push(`[[FORUS_STORY_REPLY:${params.storyReply.storyId}|${safeCap}]]`);
  }
  const cleanBody = params.content.trim();
  if (cleanBody) parts.push(cleanBody);
  if (params.editedAt) parts.push(`[[FORUS_EDITED:${params.editedAt}]]`);
  return parts.join('\n').slice(0, 2000);
}

export function decodeMessageContent(rawContent: string): DecodedMessageContent {
  let working = rawContent || '';
  let forwarded = false;
  let stickerId: string | null = null;
  let pollId: string | null = null;
  let editedAt: number | null = null;
  let storyReply: StoryReplyRef | null = null;

  if (working.includes(FWD_MARKER)) {
    forwarded = true;
    working = working.replace(FWD_MARKER, '');
  }

  const stickerMatch = working.match(STICKER_RE);
  if (stickerMatch) {
    stickerId = stickerMatch[1];
    working = working.replace(STICKER_RE, '');
  }

  const pollMatch = working.match(POLL_RE);
  if (pollMatch) {
    pollId = pollMatch[1];
    working = working.replace(POLL_RE, '');
  }

  const storyMatch = working.match(STORY_REPLY_RE);
  if (storyMatch) {
    let caption = '';
    try {
      caption = decodeURIComponent(storyMatch[2] || '');
    } catch {
      caption = '';
    }
    storyReply = { storyId: storyMatch[1], caption };
    working = working.replace(STORY_REPLY_RE, '');
  }

  const editedMatch = working.match(EDITED_RE);
  if (editedMatch) {
    const parsed = Number(editedMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      editedAt = parsed;
    }
    working = working.replace(EDITED_RE, '');
  }

  return {
    content: working.trim(),
    forwarded,
    stickerId,
    pollId,
    editedAt,
    storyReply,
  };
}

export function encodeStoryCaption(caption: string, closeFriendsOnly: boolean): string {
  const clean = caption.trim().slice(0, 150);
  return closeFriendsOnly ? `${CF_STORY_PREFIX}${clean}` : clean;
}

export function decodeStoryCaption(rawCaption: string): {
  caption: string;
  closeFriendsOnly: boolean;
} {
  if (rawCaption.startsWith(CF_STORY_PREFIX)) {
    return {
      caption: rawCaption.slice(CF_STORY_PREFIX.length),
      closeFriendsOnly: true,
    };
  }
  return { caption: rawCaption, closeFriendsOnly: false };
}

export function formatReadableMessagePreview(rawContent: string): string {
  const decoded = decodeMessageContent(rawContent);
  if (decoded.stickerId) {
    const stk = getStickerById(decoded.stickerId);
    return stk ? `${stk.emoji} ${stk.label}` : 'Sticker';
  }
  if (decoded.pollId) {
    return decoded.content ? `📊 Poll: ${decoded.content}` : '📊 Group Poll';
  }
  return decoded.content;
}
