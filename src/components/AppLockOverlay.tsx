import { useEffect, useState } from 'react';
import { Delete, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { verifyAppPin } from '../utils/appLock';

interface AppLockOverlayProps {
  uid: string;
  displayName: string;
  username: string;
  pinHash: string;
  onUnlock: () => void;
  onSignOut: () => void;
}

export function AppLockOverlay({
  uid,
  displayName,
  username,
  pinHash,
  onUnlock,
  onSignOut,
}: AppLockOverlayProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function tryVerify(candidate: string) {
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyAppPin(uid, candidate, pinHash);
      if (ok) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } catch {
      setError('Could not verify PIN. Please try again.');
      setPin('');
    } finally {
      setChecking(false);
    }
  }

  function appendDigit(digit: string) {
    if (checking || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === 4) {
      void tryVerify(next);
    }
  }

  function handleBackspace() {
    if (checking || pin.length === 0) return;
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  }

  function handleClear() {
    if (checking) return;
    setPin('');
    setError(null);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (checking) return;
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-50 px-4 py-8 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFEC1F] text-slate-950 shadow-sm ring-1 ring-slate-900/10">
            <Lock className="h-6 w-6 stroke-[2.25]" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            ForUs is Locked
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enter your 4-digit PIN for{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {displayName || `@${username}`}
            </span>
          </p>

          <div className="mt-6 flex items-center justify-center gap-4" aria-label="PIN dots">
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <div
                  key={idx}
                  className={`h-4 w-4 rounded-full border-2 transition-all duration-150 ${
                    error
                      ? 'border-rose-500 bg-rose-500/20'
                      : filled
                        ? 'scale-110 border-slate-900 bg-slate-900 dark:border-[#FFEC1F] dark:bg-[#FFEC1F]'
                        : 'border-slate-300 bg-transparent dark:border-slate-600'
                  }`}
                />
              );
            })}
          </div>

          <div className="mt-3 min-h-[20px]">
            {error ? (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
            ) : checking ? (
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Verifying PIN...
              </p>
            ) : (
              <p className="flex items-center justify-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Protected by App Lock
              </p>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          {keys.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={checking}
              onClick={() => appendDigit(digit)}
              className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 font-display text-xl font-bold text-slate-900 transition-colors hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            disabled={checking || pin.length === 0}
            onClick={handleClear}
            className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={() => appendDigit('0')}
            className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 font-display text-xl font-bold text-slate-900 transition-colors hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            0
          </button>
          <button
            type="button"
            disabled={checking || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Delete last digit"
            className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Delete className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-rose-600 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Forgot PIN? Sign out
        </button>
      </div>
    </div>
  );
}
