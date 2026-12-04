import { useState } from 'react';
import { motion } from 'motion/react';
import { Forward, Search, Send, Users, X } from 'lucide-react';
import type { ChatMessage, GroupChat, Room } from '../types/chat';
import { IOS_BACKDROP_TRANSITION, IOS_SPRING_SHEET } from '../utils/iosMotion';
import { formatReadableMessagePreview } from '../utils/messageFormat';
import { Avatar } from './Avatar';

interface ForwardModalProps {
  message: ChatMessage;
  rooms: Room[];
  groups: GroupChat[];
  onForwardToRoom: (room: Room) => Promise<void>;
  onForwardToGroup: (group: GroupChat) => Promise<void>;
  onClose: () => void;
}

export function ForwardModal({
  message,
  rooms,
  groups,
  onForwardToRoom,
  onForwardToGroup,
  onClose,
}: ForwardModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [sentKeys, setSentKeys] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();

  const filteredRooms = rooms.filter((r) => {
    const label = `${r.otherUser?.displayName || r.name} ${r.otherUser?.username || ''}`.toLowerCase();
    return !q || label.includes(q);
  });

  const filteredGroups = groups.filter((g) => !q || g.name.toLowerCase().includes(q));

  async function handleSendRoom(room: Room) {
    const key = `room:${room.id}`;
    if (sendingKey || sentKeys.has(key)) return;
    setSendingKey(key);
    setError(null);
    try {
      await onForwardToRoom(room);
      setSentKeys((prev) => new Set([...prev, key]));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not forward message.');
    } finally {
      setSendingKey(null);
    }
  }

  async function handleSendGroup(group: GroupChat) {
    const key = `group:${group.id}`;
    if (sendingKey || sentKeys.has(key)) return;
    setSendingKey(key);
    setError(null);
    try {
      await onForwardToGroup(group);
      setSentKeys((prev) => new Set([...prev, key]));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not forward message.');
    } finally {
      setSendingKey(null);
    }
  }

  const previewText =
    formatReadableMessagePreview(message.content) ||
    (message.imageUrl ? 'Photo' : message.audioUrl ? 'Voice note' : 'Message');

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
      aria-label="Forward message"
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
            <Forward className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Forward Message
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close forward modal"
            className="ios-press rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-slate-100 bg-slate-50 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/50">
          <p className="truncate text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">Preview: </span>
            {previewText}
          </p>
        </div>

        <div className="px-5 pt-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search friends or groups..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
            />
          </div>
          {error && (
            <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}
        </div>

        <div className="ios-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {filteredRooms.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Friends
              </p>
              <div className="space-y-1.5">
                {filteredRooms.map((room) => {
                  const key = `room:${room.id}`;
                  const isSent = sentKeys.has(key);
                  const isSending = sendingKey === key;
                  return (
                    <div
                      key={room.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          name={room.otherUser?.displayName || room.name}
                          color={room.otherUser?.avatarColor || '#2563EB'}
                          avatarUrl={room.otherUser?.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {room.otherUser?.displayName || room.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            @{room.otherUser?.username || 'friend'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSent || Boolean(sendingKey)}
                        onClick={() => void handleSendRoom(room)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isSent
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-900 text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950'
                        }`}
                      >
                        <Send className="h-3 w-3" aria-hidden="true" />
                        {isSent ? 'Sent' : isSending ? 'Sending...' : 'Send'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredGroups.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Groups
              </p>
              <div className="space-y-1.5">
                {filteredGroups.map((group) => {
                  const key = `group:${group.id}`;
                  const isSent = sentKeys.has(key);
                  const isSending = sendingKey === key;
                  return (
                    <div
                      key={group.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: group.avatarColor }}
                        >
                          <Users className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {group.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {group.memberIds.length} members
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSent || Boolean(sendingKey)}
                        onClick={() => void handleSendGroup(group)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isSent
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-900 text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950'
                        }`}
                      >
                        <Send className="h-3 w-3" aria-hidden="true" />
                        {isSent ? 'Sent' : isSending ? 'Sending...' : 'Send'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredRooms.length === 0 && filteredGroups.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching friends or groups found.
            </p>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
