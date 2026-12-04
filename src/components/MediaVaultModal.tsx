import { useMemo, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Link2, Mic, X } from 'lucide-react';
import type { ChatMessage } from '../types/chat';
import { extractSafeLinks } from '../utils/messageFormat';
import { VoiceNotePlayer } from './VoiceNotePlayer';

interface MediaVaultModalProps {
  chatTitle: string;
  messages: ChatMessage[];
  onOpenImage: (url: string) => void;
  onClose: () => void;
}

type VaultTab = 'photos' | 'voice' | 'links';

export function MediaVaultModal({
  chatTitle,
  messages,
  onOpenImage,
  onClose,
}: MediaVaultModalProps) {
  const [tab, setTab] = useState<VaultTab>('photos');

  const photos = useMemo(
    () =>
      messages
        .filter((m) => Boolean(m.imageUrl) && !m.viewOnce)
        .sort((a, b) => b.createdAt - a.createdAt),
    [messages],
  );

  const voiceNotes = useMemo(
    () =>
      messages
        .filter((m) => Boolean(m.audioUrl) && !m.viewOnce)
        .sort((a, b) => b.createdAt - a.createdAt),
    [messages],
  );

  const links = useMemo(() => {
    const items: { id: string; sender: string; createdAt: number; href: string; displayUrl: string; hostname: string }[] = [];
    for (const m of [...messages].sort((a, b) => b.createdAt - a.createdAt)) {
      if (!m.content || m.viewOnce) continue;
      for (const link of extractSafeLinks(m.content)) {
        items.push({
          id: `${m.id}_${link.href}`,
          sender: m.senderDisplayName,
          createdAt: m.createdAt,
          ...link,
        });
      }
    }
    return items;
  }, [messages]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Shared Media Vault
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{chatTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shared media vault"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('photos')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'photos'
                ? 'bg-slate-900 text-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Photos ({photos.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('voice')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'voice'
                ? 'bg-slate-900 text-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            Voice Notes ({voiceNotes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('links')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'links'
                ? 'bg-slate-900 text-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Links ({links.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'photos' && (
            <>
              {photos.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No shared photos in this conversation yet.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                  {photos.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => m.imageUrl && onOpenImage(m.imageUrl)}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800"
                    >
                      <img
                        src={m.imageUrl || ''}
                        alt={`Shared by ${m.senderDisplayName}`}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'voice' && (
            <>
              {voiceNotes.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No voice notes shared in this conversation yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {voiceNotes.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {m.senderDisplayName}
                        </span>
                        <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                      </div>
                      {m.audioUrl && (
                        <VoiceNotePlayer
                          src={m.audioUrl}
                          durationMs={m.audioDurationMs}
                          variant="peer"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'links' && (
            <>
              {links.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No links shared in this conversation yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {links.map((item) => (
                    <a
                      key={item.id}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/60 dark:hover:bg-slate-800"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {item.hostname}
                        </p>
                        <p className="truncate text-[11px] text-blue-600 dark:text-blue-400">
                          {item.displayUrl}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {item.sender} · {new Date(item.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
