import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PublicUser, UserModerationRecord } from '../types/chat';

interface AvatarProps {
  name: string;
  color: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  showPresence?: boolean;
}

export function isUserVerified(
  user?: Pick<PublicUser, 'id' | 'username' | 'isVerified'> | null,
  moderationMap?: Record<string, UserModerationRecord>,
): boolean {
  if (!user) return false;
  if (user.isVerified) return true;
  if (moderationMap && moderationMap[user.id]?.verifiedOverride) return true;
  return false;
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function VerifiedBadge({
  size = 'md',
  title = 'Verified Account',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  title?: string;
  className?: string;
}) {
  const sizeClass =
    size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-5 w-5' : 'h-4 w-4';

  return (
    <span
      title={title}
      className={`inline-flex items-center justify-center shrink-0 align-middle ml-1 select-none ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-label={title}
        className={`${sizeClass} drop-shadow-2xs`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          fill="#0095F6"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.67-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.34 2.19c-1.39-.46-2.9-.2-3.91.81s-1.27 2.52-.81 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.67-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
        />
        <path
          d="M7.4 12.3l3 3 6.4-6.5"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function DeveloperTag({ className = '' }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 ${className}`}
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Official Creator &amp; Admin</span>
    </span>
  );
}

export function Avatar({
  name,
  color,
  avatarUrl,
  size = 'md',
  online = false,
  showPresence = false,
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const sizeClasses =
    size === 'sm'
      ? 'h-9 w-9 text-xs rounded-xl'
      : size === 'xl'
        ? 'h-16 w-16 text-lg rounded-2xl'
        : size === 'lg'
          ? 'h-12 w-12 text-sm rounded-2xl'
          : 'h-10 w-10 text-xs rounded-xl';

  const presenceDotClass =
    size === 'xl'
      ? 'h-3.5 w-3.5 right-0 bottom-0'
      : size === 'lg'
        ? 'h-3 w-3 -right-0.5 -bottom-0.5'
        : 'h-2.5 w-2.5 -right-0.5 -bottom-0.5';

  const safeUrl =
    avatarUrl && (avatarUrl.startsWith('/api/uploads/') || avatarUrl.startsWith('data:image/'))
      ? avatarUrl
      : null;

  return (
    <div className="relative inline-flex shrink-0">
      {safeUrl && !imgFailed ? (
        <img
          src={safeUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`${sizeClasses} object-cover ring-1 ring-slate-900/10 select-none bg-slate-100 dark:ring-white/10 dark:bg-slate-800`}
        />
      ) : (
        <div
          className={`${sizeClasses} flex items-center justify-center font-display font-bold tracking-tight text-white select-none ring-1 ring-black/5`}
          style={{ backgroundColor: color }}
          aria-hidden="true"
        >
          {getInitials(name)}
        </div>
      )}
      {showPresence && (
        <span
          className={`absolute ${presenceDotClass} rounded-full ring-2 ring-white dark:ring-slate-900 ${
            online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
          }`}
          title={online ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}
