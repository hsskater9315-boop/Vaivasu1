import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Bell,
  Bookmark,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  HeartHandshake,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  MessageSquareHeart,
  Monitor,
  Palette,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  User,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import {
  changeUserPassword,
  getAccountAuthInfo,
  isUsernameAvailable,
  linkOrUpdateAccountEmail,
  MAX_AVATAR_DATA_URL_LENGTH,
  refreshCurrentUserAuthStatus,
  resendCurrentUserEmailVerification,
  subscribeMyFeedbacks,
  submitFeedback,
  unblockUser,
  updateAccountDetails,
  updateMyAvatar,
  updateMyStatusNote,
  updateUserSettings,
} from '../services/firestoreChat';
import type {
  FeedbackCategory,
  FeedbackItem,
  NotificationTone,
  PublicUser,
  UserModerationRecord,
  UserSettings,
} from '../types/chat';
import { hashAppPin, isValidPinFormat } from '../utils/appLock';
import {
  IOS_BACKDROP_TRANSITION,
  IOS_EASE,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
} from '../utils/iosMotion';
import { NOTIFICATION_TONES, playNotificationChime } from '../utils/sound';
import { Avatar, isUserVerified, VerifiedBadge } from './Avatar';

interface SettingsModalProps {
  open: boolean;
  currentUser: PublicUser;
  blockedUsers: PublicUser[];
  friends?: PublicUser[];
  settings: UserSettings;
  savedCount: number;
  moderationMap?: Record<string, UserModerationRecord>;
  onClose: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onUnblocked: (targetUserId: string) => void;
  onOpenSaved: () => void;
  onRequestSignOut: () => void;
  onLockAppNow?: () => void;
  onOpenChangelog?: () => void;
}

type SettingsSection =
  | 'account'
  | 'security'
  | 'privacy'
  | 'chats'
  | 'display'
  | 'feedback';

const AVATAR_COLORS = [
  '#2563EB',
  '#0F766E',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#059669',
  '#4F46E5',
  '#0284C7',
  '#0F172A',
] as const;

const FEEDBACK_CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'feature', label: 'Feature Idea' },
  { id: 'bug', label: 'Bug Report' },
  { id: 'ui', label: 'UI / Design' },
  { id: 'privacy', label: 'Privacy & Safety' },
  { id: 'general', label: 'General' },
];

const NAV_ITEMS: {
  id: SettingsSection;
  label: string;
  subtitle: string;
  icon: typeof User;
}[] = [
  {
    id: 'account',
    label: 'Account Center',
    subtitle: 'Profile, name, handle & bio',
    icon: User,
  },
  {
    id: 'security',
    label: 'Password & Security',
    subtitle: 'Password, App Lock PIN & session',
    icon: KeyRound,
  },
  {
    id: 'privacy',
    label: 'Privacy & Close Friends',
    subtitle: 'Status, Close Friends & blocked',
    icon: Shield,
  },
  {
    id: 'chats',
    label: 'Notifications & Chats',
    subtitle: 'Tones, 24h timer & Enter key',
    icon: Bell,
  },
  {
    id: 'display',
    label: 'Display & Accessibility',
    subtitle: 'Dark mode, contrast & changelog',
    icon: Monitor,
  },
  {
    id: 'feedback',
    label: 'Send Feedback',
    subtitle: 'Report bugs & share ideas',
    icon: MessageSquareHeart,
  },
];

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
}

function SettingToggleRow({
  title,
  description,
  checked,
  disabled,
  onToggle,
}: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onToggle(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 dark:focus-visible:ring-[#FFEC1F] ${
          checked
            ? 'justify-end bg-slate-900 dark:bg-[#FFEC1F]'
            : 'justify-start bg-slate-200 dark:bg-slate-700'
        }`}
      >
        <motion.span
          layout
          transition={IOS_SPRING_SNAPPY}
          className="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm dark:bg-slate-950"
        />
      </button>
    </div>
  );
}

function getPasswordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: '', score: 0, color: 'bg-slate-200' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Weak', score: 1, color: 'bg-red-500' };
  if (score === 2) return { label: 'Fair', score: 2, color: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 3, color: 'bg-blue-600' };
  return { label: 'Strong', score: 4, color: 'bg-emerald-600' };
}

export function SettingsModal({
  open,
  currentUser,
  blockedUsers,
  friends = [],
  settings,
  savedCount,
  moderationMap,
  onClose,
  onUserUpdated,
  onUnblocked,
  onOpenSaved,
  onRequestSignOut,
  onLockAppNow,
  onOpenChangelog,
}: SettingsModalProps) {
  const [section, setSection] = useState<SettingsSection>('account');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  // Account edit states
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio ?? '');
  const [avatarColor, setAvatarColor] = useState(currentUser.avatarColor);
  const [statusNote, setStatusNote] = useState(currentUser.statusNote ?? '');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>(
    'idle',
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountMsg, setAccountMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Password change states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Optional App Lock (4-digit PIN) states
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Privacy & chats action feedback
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [savingSettingKey, setSavingSettingKey] = useState<string | null>(null);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  // Feedback states
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('feature');
  const [fbRating, setFbRating] = useState(5);
  const [fbMessage, setFbMessage] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbNotice, setFbNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [myFeedbacks, setMyFeedbacks] = useState<FeedbackItem[]>([]);

  const [authInfo, setAuthInfo] = useState(() => getAccountAuthInfo());

  // Email linking & verification states
  const [emailInput, setEmailInput] = useState('');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [editingEmail, setEditingEmail] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [refreshingEmail, setRefreshingEmail] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Reset form fields when modal opens or currentUser updates
  useEffect(() => {
    if (!open) return;
    setAuthInfo(getAccountAuthInfo());
    setDisplayName(currentUser.displayName);
    setUsername(currentUser.username);
    setBio(currentUser.bio ?? '');
    setAvatarColor(currentUser.avatarColor);
    const activeNote =
      currentUser.statusNote &&
      (!currentUser.statusNoteExpiresAtMs || currentUser.statusNoteExpiresAtMs > Date.now())
        ? currentUser.statusNote
        : '';
    setStatusNote(activeNote);
    setAccountMsg(null);
    setPasswordMsg(null);
    setEmailInput('');
    setEmailConfirmPassword('');
    setEditingEmail(false);
    setEmailMsg(null);
    setPinInput('');
    setPinConfirm('');
    setPinMsg(null);
    setFbNotice(null);
    setPrefsNotice(null);
    setUsernameStatus('idle');
  }, [
    open,
    currentUser.displayName,
    currentUser.username,
    currentUser.bio,
    currentUser.avatarColor,
    currentUser.statusNote,
    currentUser.statusNoteExpiresAtMs,
  ]);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeMyFeedbacks(currentUser.id, setMyFeedbacks);
    return () => unsub();
  }, [open, currentUser.id]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || authInfo.isPasswordAccount) {
      setUsernameStatus('idle');
      return;
    }
    const clean = username.trim().replace(/^@+/, '');
    if (!clean || clean.toLowerCase() === currentUser.username.toLowerCase() || clean.length < 3) {
      setUsernameStatus('idle');
      return;
    }
    setUsernameStatus('checking');
    const timer = window.setTimeout(() => {
      void isUsernameAvailable(clean)
        .then((avail) => setUsernameStatus(avail ? 'available' : 'taken'))
        .catch(() => setUsernameStatus('idle'));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [open, username, currentUser.username, authInfo.isPasswordAccount]);

  async function handleAvatarFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAccountMsg({ type: 'err', text: 'Please select a JPEG, PNG, or WebP image.' });
      return;
    }
    setUploadingAvatar(true);
    setAccountMsg(null);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        setUploadingAvatar(false);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        let { width, height } = img;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setUploadingAvatar(false);
          setAccountMsg({ type: 'err', text: 'Could not process image.' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        if (compressed.length > MAX_AVATAR_DATA_URL_LENGTH) {
          setUploadingAvatar(false);
          setAccountMsg({ type: 'err', text: 'Photo is too large. Pick a smaller one.' });
          return;
        }
        void updateMyAvatar(currentUser.id, compressed)
          .then((updated) => {
            onUserUpdated(updated);
            setAccountMsg({ type: 'ok', text: 'Profile photo updated.' });
          })
          .catch((err) => {
            setAccountMsg({
              type: 'err',
              text: err instanceof Error ? err.message : 'Failed to upload photo.',
            });
          })
          .finally(() => setUploadingAvatar(false));
      };
      img.onerror = () => {
        setUploadingAvatar(false);
        setAccountMsg({ type: 'err', text: 'Could not read image.' });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  }

  async function handleRemoveAvatar() {
    setUploadingAvatar(true);
    setAccountMsg(null);
    try {
      const updated = await updateMyAvatar(currentUser.id, null);
      onUserUpdated(updated);
      setAccountMsg({ type: 'ok', text: 'Profile photo removed.' });
    } catch (err) {
      setAccountMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not remove photo.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveAccount(e: FormEvent) {
    e.preventDefault();
    setSavingAccount(true);
    setAccountMsg(null);

    try {
      const updated = await updateAccountDetails({
        uid: currentUser.id,
        displayName,
        bio,
        avatarColor,
        username: authInfo.isPasswordAccount ? undefined : username,
      });

      const trimmedNote = statusNote.trim().slice(0, 60);
      const currentActiveNote =
        currentUser.statusNote &&
        (!currentUser.statusNoteExpiresAtMs || currentUser.statusNoteExpiresAtMs > Date.now())
          ? currentUser.statusNote
          : '';
      if (trimmedNote !== currentActiveNote) {
        await updateMyStatusNote(currentUser.id, trimmedNote);
      }

      onUserUpdated({
        ...updated,
        statusNote: trimmedNote,
        statusNoteExpiresAtMs: trimmedNote ? Date.now() + 24 * 60 * 60 * 1000 : 0,
      });
      setAccountMsg({ type: 'ok', text: 'Account information saved.' });
    } catch (err) {
      setAccountMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save changes.',
      });
    } finally {
      setSavingAccount(false);
    }
  }

  async function handleSavePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }

    setSavingPassword(true);
    try {
      await changeUserPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg({ type: 'ok', text: 'Password changed successfully.' });
    } catch (err) {
      setPasswordMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not change password.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLinkOrUpdateEmail(e: FormEvent) {
    e.preventDefault();
    setEmailMsg(null);
    setSavingEmail(true);
    try {
      const res = await linkOrUpdateAccountEmail({
        uid: currentUser.id,
        username: currentUser.username,
        newEmail: emailInput,
        currentPassword: emailConfirmPassword,
      });
      setAuthInfo(getAccountAuthInfo());
      setEmailInput('');
      setEmailConfirmPassword('');
      setEditingEmail(false);
      if (res.status === 'linked_and_verification_sent') {
        setEmailMsg({
          type: 'ok',
          text: `Linked ${res.email}! A verification link was sent to your inbox. You can now reset your password or log in with this email.`,
        });
      } else {
        setEmailMsg({
          type: 'ok',
          text: `Verification link sent to ${res.email}! Click the link in your email to finish linking it, then tap Refresh Status.`,
        });
      }
    } catch (err) {
      setEmailMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not link email address.',
      });
    } finally {
      setSavingEmail(false);
    }
  }

  async function handleResendVerification() {
    setEmailMsg(null);
    setSendingVerify(true);
    try {
      await resendCurrentUserEmailVerification();
      setEmailMsg({
        type: 'ok',
        text: `Verification link sent to ${authInfo.email}! Check your inbox and spam folder.`,
      });
    } catch (err) {
      setEmailMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send verification email.',
      });
    } finally {
      setSendingVerify(false);
    }
  }

  async function handleRefreshEmailStatus() {
    setEmailMsg(null);
    setRefreshingEmail(true);
    try {
      const updated = await refreshCurrentUserAuthStatus(currentUser.id, currentUser.username);
      setAuthInfo(updated);
      if (updated.isEmailVerified) {
        setEmailMsg({
          type: 'ok',
          text: `${updated.email} is verified and ready for recovery & app news!`,
        });
      } else {
        setEmailMsg({
          type: 'err',
          text: 'Email is not verified yet. Open the link we sent to your inbox, then tap Refresh.',
        });
      }
    } finally {
      setRefreshingEmail(false);
    }
  }

  async function handleSaveAppPin(e: FormEvent) {
    e.preventDefault();
    setPinMsg(null);
    if (!isValidPinFormat(pinInput)) {
      setPinMsg({ type: 'err', text: 'PIN must be exactly 4 digits (0-9).' });
      return;
    }
    if (pinInput !== pinConfirm) {
      setPinMsg({ type: 'err', text: 'PIN and confirmation PIN do not match.' });
      return;
    }
    setSavingPin(true);
    try {
      const hash = await hashAppPin(currentUser.id, pinInput);
      await updateUserSettings(currentUser.id, {
        appLockEnabled: true,
        appLockPinHash: hash,
      });
      setPinInput('');
      setPinConfirm('');
      setPinMsg({
        type: 'ok',
        text: settings.appLockEnabled
          ? 'App Lock PIN updated.'
          : 'App Lock enabled! Your PIN will protect ForUs when opened or locked.',
      });
    } catch (err) {
      setPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save App Lock PIN.',
      });
    } finally {
      setSavingPin(false);
    }
  }

  async function handleDisableAppPin() {
    setSavingPin(true);
    setPinMsg(null);
    try {
      await updateUserSettings(currentUser.id, {
        appLockEnabled: false,
        appLockPinHash: null,
      });
      setPinInput('');
      setPinConfirm('');
      setPinMsg({ type: 'ok', text: 'App Lock PIN removed.' });
    } catch {
      setPinMsg({ type: 'err', text: 'Could not disable App Lock.' });
    } finally {
      setSavingPin(false);
    }
  }

  async function handleToggleSetting<K extends keyof UserSettings>(key: K, value: UserSettings[K]) {
    setSavingSettingKey(key);
    try {
      await updateUserSettings(currentUser.id, { [key]: value });
    } catch {
      setPrefsNotice('Could not save setting. Please try again.');
    } finally {
      setSavingSettingKey(null);
    }
  }

  async function handleToggleCloseFriend(friendId: string) {
    const exists = settings.closeFriendIds.includes(friendId);
    const next = exists
      ? settings.closeFriendIds.filter((id) => id !== friendId)
      : [...settings.closeFriendIds, friendId].slice(0, 100);
    await handleToggleSetting('closeFriendIds', next);
  }

  async function handleUnblock(userId: string) {
    setUnblockingId(userId);
    try {
      await unblockUser(currentUser.id, userId);
      onUnblocked(userId);
    } catch {
      setPrefsNotice('Could not unblock account.');
    } finally {
      setUnblockingId(null);
    }
  }

  function handleResetLocalPrefs() {
    try {
      const storageKey = `forus_chat_prefs_v1_${currentUser.id}`;
      localStorage.removeItem(storageKey);
      window.dispatchEvent(new StorageEvent('storage', { key: storageKey }));
      setPrefsNotice('Local chat themes, wallpapers, and mute settings were reset.');
    } catch {
      setPrefsNotice('Could not clear local chat cache.');
    }
  }

  async function handleSubmitFeedback(e: FormEvent) {
    e.preventDefault();
    setFbNotice(null);
    setSubmittingFb(true);
    try {
      await submitFeedback({
        author: currentUser,
        category: fbCategory,
        rating: fbRating,
        message: fbMessage,
      });
      setFbMessage('');
      setFbRating(5);
      setFbNotice({
        type: 'ok',
        text: 'Thank you! Your feedback has been sent directly to the developer inbox.',
      });
    } catch (err) {
      setFbNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send feedback.',
      });
    } finally {
      setSubmittingFb(false);
    }
  }

  async function handleCopyUid() {
    try {
      await navigator.clipboard.writeText(currentUser.id);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  const currentNavItem = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];
  const pwStrength = getPasswordStrength(newPassword);
  const appLockActive = Boolean(settings.appLockEnabled && settings.appLockPinHash);

  const renderSectionBody = () => {
    switch (section) {
      case 'account':
        return (
          <form onSubmit={handleSaveAccount} className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <Avatar
                    name={displayName || currentUser.displayName}
                    color={avatarColor}
                    avatarUrl={currentUser.avatarUrl}
                    size="xl"
                  />
                  <label
                    htmlFor="settings-avatar-input"
                    className="absolute -right-1 -bottom-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-slate-900 text-[#FFEC1F] shadow-xs hover:bg-slate-800 dark:border-slate-900"
                    title="Change photo"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <input
                      id="settings-avatar-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingAvatar}
                      onChange={handleAvatarFile}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {currentUser.displayName}
                    </p>
                    {isUserVerified(currentUser, moderationMap) && <VerifiedBadge size="sm" />}
                  </div>
                  <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                    @{currentUser.username}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {uploadingAvatar ? 'Updating photo...' : 'Tap the camera badge to change photo'}
                  </p>
                </div>
              </div>

              {currentUser.avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex min-h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove Photo</span>
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                <Palette className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>Avatar Theme Color</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {AVATAR_COLORS.map((hex) => {
                  const selected = avatarColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAvatarColor(hex)}
                      aria-label={`Select color ${hex}`}
                      className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-105 ${
                        selected
                          ? 'border-slate-900 ring-2 ring-slate-900/20 scale-105 dark:border-[#FFEC1F] dark:ring-[#FFEC1F]/30'
                          : 'border-white shadow-xs dark:border-slate-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                required
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="settings-username"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Username
                </label>
                {authInfo.isPasswordAccount ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Locked for password sign-in</span>
                  </span>
                ) : usernameStatus === 'checking' ? (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Checking availability...
                  </span>
                ) : usernameStatus === 'available' ? (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Available
                  </span>
                ) : usernameStatus === 'taken' ? (
                  <span className="text-[11px] font-semibold text-red-600 dark:text-rose-400">
                    Already taken
                  </span>
                ) : null}
              </div>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-sm text-slate-400">
                  @
                </span>
                <input
                  id="settings-username"
                  type="text"
                  maxLength={24}
                  disabled={authInfo.isPasswordAccount}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white py-2 pr-3.5 pl-8 font-mono text-sm text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:disabled:bg-slate-800/50 dark:disabled:text-slate-500"
                />
              </div>
              {authInfo.isPasswordAccount && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Your @username is used as your login handle so renaming it is disabled to protect access.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="settings-bio"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Bio
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {bio.trim().length}/160
                </span>
              </div>
              <textarea
                id="settings-bio"
                rows={3}
                maxLength={160}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell friends a bit about yourself..."
                className="mt-1.5 block w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="settings-status-note"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  24h Status Note
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {statusNote.trim().length}/60
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="settings-status-note"
                  type="text"
                  maxLength={60}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="What are you up to right now?"
                  className="block flex-1 min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                />
                {statusNote && (
                  <button
                    type="button"
                    onClick={() => setStatusNote('')}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs dark:border-slate-800 dark:bg-slate-800/40">
              <p className="font-bold uppercase tracking-wider text-[11px] text-slate-500 dark:text-slate-400">
                Account Details
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Sign-in Method</span>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {authInfo.provider === 'google'
                    ? 'Google Account'
                    : authInfo.provider === 'password'
                      ? 'Username & Password'
                      : 'Verified Session'}
                </span>
              </div>
              {authInfo.email && authInfo.provider === 'google' ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Google Email</span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200 truncate">
                    <span className="truncate">{authInfo.email}</span>
                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      Verified
                    </span>
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Recovery &amp; News Email</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!authInfo.isSynthetic && authInfo.email ? (
                      <>
                        <span className="font-mono text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                          {authInfo.email}
                        </span>
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            authInfo.isEmailVerified
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {authInfo.isEmailVerified ? 'Verified' : 'Unverified'}
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">Not linked (Optional)</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setSection('security')}
                      className="shrink-0 font-semibold text-blue-600 hover:underline dark:text-[#FFEC1F]"
                    >
                      {!authInfo.isSynthetic && authInfo.email ? 'Manage' : 'Add'}
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Joined</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {new Date(currentUser.createdAt).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">User ID</span>
                <button
                  type="button"
                  onClick={() => void handleCopyUid()}
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                >
                  <span className="truncate max-w-[160px]">{currentUser.id}</span>
                  {copiedUid ? (
                    <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {accountMsg && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  accountMsg.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-red-200 bg-red-50 text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {accountMsg.type === 'ok' ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-rose-400" />
                )}
                <span>{accountMsg.text}</span>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingAccount || usernameStatus === 'taken'}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50 transition-colors dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
              >
                <Check className="h-4 w-4 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                <span>{savingAccount ? 'Saving...' : 'Save Account Changes'}</span>
              </button>
            </div>
          </form>
        );

      case 'security':
        return (
          <div className="space-y-6">
            {/* Optional Email Linking, Verification & Recovery */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white dark:bg-[#FFEC1F] dark:text-slate-950">
                    {authInfo.isEmailVerified ? (
                      <MailCheck className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Email, Recovery &amp; App News
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Optional — used for Forgot Password resets, email login, and ForUs news updates.
                    </p>
                  </div>
                </div>
                {authInfo.provider === 'google' || (!authInfo.isSynthetic && authInfo.email) ? (
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      authInfo.isEmailVerified || authInfo.provider === 'google'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {authInfo.isEmailVerified || authInfo.provider === 'google'
                      ? 'Verified'
                      : 'Unverified'}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    Optional
                  </span>
                )}
              </div>

              {!authInfo.isPasswordAccount ? (
                <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
                  Signed in with Google ({authInfo.email || 'Verified'}). Your email is automatically verified.
                </div>
              ) : (
                <div className="mt-4 space-y-3.5">
                  {!authInfo.isSynthetic && authInfo.email && !editingEmail && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Linked Email
                          </p>
                          <p className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                            {authInfo.email}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmail(true);
                            setEmailMsg(null);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          Change Email
                        </button>
                      </div>

                      {!authInfo.isEmailVerified && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-700">
                          <button
                            type="button"
                            disabled={sendingVerify}
                            onClick={() => void handleResendVerification()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                          >
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{sendingVerify ? 'Sending...' : 'Send Verification Link'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={refreshingEmail}
                            onClick={() => void handleRefreshEmailStatus()}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${refreshingEmail ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>{refreshingEmail ? 'Checking...' : 'Refresh Status'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {(authInfo.isSynthetic || editingEmail) && (
                    <form onSubmit={handleLinkOrUpdateEmail} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="settings-recovery-email"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {authInfo.isSynthetic ? 'Add Email Address' : 'New Email Address'}
                          </label>
                          <input
                            id="settings-recovery-email"
                            type="email"
                            required
                            maxLength={320}
                            autoComplete="email"
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                            placeholder="you@example.com"
                            className="mt-1 block w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="settings-email-confirm-pw"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Current Password
                          </label>
                          <input
                            id="settings-email-confirm-pw"
                            type="password"
                            required
                            autoComplete="current-password"
                            value={emailConfirmPassword}
                            onChange={(e) => setEmailConfirmPassword(e.target.value)}
                            placeholder="Confirm with password"
                            className="mt-1 block w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {editingEmail && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEmail(false);
                              setEmailInput('');
                              setEmailConfirmPassword('');
                              setEmailMsg(null);
                            }}
                            className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={savingEmail || !emailInput.trim() || !emailConfirmPassword}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                        >
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {savingEmail ? 'Saving...' : 'Link Email & Send Verification'}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}

                  {emailMsg && (
                    <div
                      role="status"
                      className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        emailMsg.type === 'ok'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-red-200 bg-red-50 text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      {emailMsg.type === 'ok' ? (
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-rose-400" />
                      )}
                      <div className="flex-1 space-y-1">
                        <p>{emailMsg.text}</p>
                        {emailMsg.type === 'ok' && !authInfo.isEmailVerified && (
                          <button
                            type="button"
                            disabled={refreshingEmail}
                            onClick={() => void handleRefreshEmailStatus()}
                            className="inline-flex items-center gap-1 font-bold underline"
                          >
                            <RefreshCw className={`h-3 w-3 ${refreshingEmail ? 'animate-spin' : ''}`} />
                            <span>Refresh verification status</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Optional App Lock (4-digit PIN) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFEC1F] text-slate-950">
                    {appLockActive ? (
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Unlock className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Optional App Lock (4-Digit PIN)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Lock the entire ForUs app with your personal 4-digit PIN. Set or remove anytime.
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    appLockActive
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {appLockActive ? 'Enabled' : 'Off'}
                </span>
              </div>

              <form onSubmit={handleSaveAppPin} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-app-pin"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {appLockActive ? 'New 4-Digit PIN' : 'Set 4-Digit PIN'}
                    </label>
                    <input
                      id="settings-app-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="\d{4}"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-base tracking-[0.4em] text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-app-pin-confirm"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Confirm 4-Digit PIN
                    </label>
                    <input
                      id="settings-app-pin-confirm"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      pattern="\d{4}"
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-base tracking-[0.4em] text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                    />
                  </div>
                </div>

                {pinMsg && (
                  <div
                    role="status"
                    className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                      pinMsg.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-red-200 bg-red-50 text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{pinMsg.text}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {appLockActive && onLockAppNow && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onLockAppNow();
                        }}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Lock App Now</span>
                      </button>
                    )}
                    {appLockActive && (
                      <button
                        type="button"
                        disabled={savingPin}
                        onClick={() => void handleDisableAppPin()}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      >
                        Disable PIN
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={savingPin || pinInput.length !== 4 || pinConfirm.length !== 4}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-[#FFEC1F] hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingPin ? 'Saving...' : appLockActive ? 'Change PIN' : 'Enable App Lock'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Password Section */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center gap-2.5 mb-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-[#FFEC1F] dark:bg-slate-800">
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Change Password</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Keep your ForUs account protected with a strong password.
                  </p>
                </div>
              </div>

              {!authInfo.isPasswordAccount ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-xs text-blue-900 leading-relaxed dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                  You signed in with <strong>Google</strong>
                  {authInfo.email ? ` (${authInfo.email})` : ''}. Your password and 2-Step
                  Verification are managed directly through your Google Account settings.
                </div>
              ) : (
                <form onSubmit={handleSavePassword} className="space-y-3.5 mt-4">
                  <div>
                    <label
                      htmlFor="settings-current-pw"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Current Password
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="settings-current-pw"
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current password"
                        className="block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw((v) => !v)}
                        aria-label={showCurrentPw ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-new-pw"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      New Password
                    </label>
                    <div className="relative mt-1">
                      <input
                        id="settings-new-pw"
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-3.5 text-sm text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    {newPassword && (
                      <div className="mt-2 flex items-center gap-2">
                        <div className="flex flex-1 gap-1">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-1.5 flex-1 rounded-full transition-colors ${
                                step <= pwStrength.score
                                  ? pwStrength.color
                                  : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {pwStrength.label}
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="settings-confirm-pw"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="settings-confirm-pw"
                      type="password"
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1 block w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                    />
                  </div>

                  {passwordMsg && (
                    <div
                      role="status"
                      className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                        passwordMsg.type === 'ok'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-red-200 bg-red-50 text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      {passwordMsg.type === 'ok' ? (
                        <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-rose-400" />
                      )}
                      <span>{passwordMsg.text}</span>
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                      <span>{savingPassword ? 'Updating Password...' : 'Update Password'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Session &amp; Device
              </h3>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sign out of ForUs
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Signs you out on this browser and clears cached session data.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRequestSignOut}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors dark:border-rose-900 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          </div>
        );

      case 'privacy':
        return (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900/70 dark:divide-slate-800">
              <SettingToggleRow
                title="Show Activity Status"
                description="Allow friends to see when you are Active now or your last seen timestamp."
                checked={settings.showActivityStatus}
                disabled={savingSettingKey === 'showActivityStatus'}
                onToggle={(v) => void handleToggleSetting('showActivityStatus', v)}
              />
              <SettingToggleRow
                title="Read Receipts (Seen)"
                description="Let friends see double-blue checks when you open and read their messages."
                checked={settings.sendReadReceipts}
                disabled={savingSettingKey === 'sendReadReceipts'}
                onToggle={(v) => void handleToggleSetting('sendReadReceipts', v)}
              />
              <SettingToggleRow
                title="Typing Indicator"
                description="Show a live typing pulse when you are composing a reply in chats or groups."
                checked={settings.showTypingIndicator}
                disabled={savingSettingKey === 'showTypingIndicator'}
                onToggle={(v) => void handleToggleSetting('showTypingIndicator', v)}
              />
              <SettingToggleRow
                title="Allow Friend Requests"
                description="Allow other users to discover your handle and send you friend requests."
                checked={settings.allowFriendRequests}
                disabled={savingSettingKey === 'allowFriendRequests'}
                onToggle={(v) => void handleToggleSetting('allowFriendRequests', v)}
              />
            </div>

            {/* Close Friends Checklist */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <HeartHandshake className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Close Friends ({settings.closeFriendIds.length})
                  </h3>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Share private Close Friends stories exclusively with the friends selected below.
              </p>

              {friends.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Add friends first to build your Close Friends list.
                </p>
              ) : (
                <ul className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {friends.map((f) => {
                    const isClose = settings.closeFriendIds.includes(f.id);
                    return (
                      <li
                        key={f.id}
                        className="flex items-center justify-between gap-3 py-2 first:pt-1 last:pb-1"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={f.displayName}
                            color={f.avatarColor}
                            avatarUrl={f.avatarUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                              {f.displayName}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              @{f.username}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={savingSettingKey === 'closeFriendIds'}
                          onClick={() => void handleToggleCloseFriend(f.id)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            isClose
                              ? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isClose ? 'Close Friend' : 'Add'}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Blocked Accounts Manager */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldOff className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Blocked Accounts ({blockedUsers.length})
                  </h3>
                </div>
              </div>
              {blockedUsers.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  You haven&apos;t blocked anyone. Blocked users cannot message or find you.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {blockedUsers.map((u) => (
                    <li
                      key={u.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-1"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={u.displayName}
                          color={u.avatarColor}
                          avatarUrl={u.avatarUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {u.displayName}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            @{u.username}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={unblockingId === u.id}
                        onClick={() => void handleUnblock(u.id)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {unblockingId === u.id ? 'Unblocking...' : 'Unblock'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );

      case 'chats':
        return (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900/70 dark:divide-slate-800">
              <SettingToggleRow
                title="Notification Sounds"
                description="Play a gentle chime when new messages or friend requests arrive."
                checked={settings.soundEffects}
                disabled={savingSettingKey === 'soundEffects'}
                onToggle={(v) => void handleToggleSetting('soundEffects', v)}
              />
              <SettingToggleRow
                title="Hide Unread Message Details"
                description="Show a quiet activity indicator instead of exact unread counts in the sidebar."
                checked={settings.hideMessagePreview}
                disabled={savingSettingKey === 'hideMessagePreview'}
                onToggle={(v) => void handleToggleSetting('hideMessagePreview', v)}
              />
              <SettingToggleRow
                title="Default 24h Disappearing Mode"
                description="Turn on the 24-hour auto-delete timer automatically when opening chats."
                checked={settings.defaultDisappear24h}
                disabled={savingSettingKey === 'defaultDisappear24h'}
                onToggle={(v) => void handleToggleSetting('defaultDisappear24h', v)}
              />
              <SettingToggleRow
                title="Press Enter to Send"
                description="Send messages immediately with Enter (disable to use Enter for new lines)."
                checked={settings.enterToSend}
                disabled={savingSettingKey === 'enterToSend'}
                onToggle={(v) => void handleToggleSetting('enterToSend', v)}
              />
            </div>

            {/* Notification Tone Selector */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center gap-2 mb-3">
                <Volume2 className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Notification Tone
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Choose and preview the sound played for incoming messages.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {NOTIFICATION_TONES.map((tone) => {
                  const selected = settings.notificationTone === tone.id;
                  return (
                    <div
                      key={tone.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? 'border-slate-900 bg-slate-900/5 dark:border-[#FFEC1F] dark:bg-[#FFEC1F]/10'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void handleToggleSetting('notificationTone', tone.id as NotificationTone);
                          playNotificationChime('message', tone.id);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {tone.label}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {tone.description}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => playNotificationChime('message', tone.id)}
                        className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Preview
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Bookmarks &amp; Local Storage
              </h3>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Saved Messages ({savedCount})
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    View all starred messages, photos, and voice notes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenSaved}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Bookmark className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>Open Saved</span>
                </button>
              </div>
              <div className="h-px bg-slate-200/80 dark:bg-slate-700" />
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Reset Chat Themes, Wallpapers &amp; Pins
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Clears custom chat backgrounds, mute states, and pin preferences stored on this device.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetLocalPrefs}
                  className="min-h-[36px] shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Reset
                </button>
              </div>
              {prefsNotice && (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {prefsNotice}
                </p>
              )}
            </div>
          </div>
        );

      case 'display':
        return (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 divide-y divide-slate-100 dark:border-slate-800 dark:bg-slate-900/70 dark:divide-slate-800">
              <SettingToggleRow
                title="App-Wide Dark Mode"
                description="Switch the entire ForUs interface, sidebars, modals, and inputs into dark theme."
                checked={settings.themeMode === 'dark'}
                disabled={savingSettingKey === 'themeMode'}
                onToggle={(v) => void handleToggleSetting('themeMode', v ? 'dark' : 'light')}
              />
              <SettingToggleRow
                title="Compact Chat Spacing"
                description="Reduce vertical padding between messages so more conversation fits on screen."
                checked={settings.compactMode}
                disabled={savingSettingKey === 'compactMode'}
                onToggle={(v) => void handleToggleSetting('compactMode', v)}
              />
              <SettingToggleRow
                title="High Contrast Chat Bubbles"
                description="Boost contrast and borders on sent and received bubbles for sharper readability."
                checked={settings.highContrastBubbles}
                disabled={savingSettingKey === 'highContrastBubbles'}
                onToggle={(v) => void handleToggleSetting('highContrastBubbles', v)}
              />
              <SettingToggleRow
                title="Reduced Motion"
                description="Minimize spring and fade transitions across modals and message lists."
                checked={settings.reducedMotion}
                disabled={savingSettingKey === 'reducedMotion'}
                onToggle={(v) => void handleToggleSetting('reducedMotion', v)}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-600 dark:text-[#FFEC1F]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    About ForUs Studio
                  </h3>
                </div>
                {onOpenChangelog && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChangelog();
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    What&apos;s New
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                ForUs is a real-time private messaging studio with friends-only groups, group polls,
                24h Close Friends stories, voice notes, photo drawing editor, and optional App Lock PIN.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Developer: <strong className="text-slate-800 dark:text-slate-100">Himanshu</strong>
                </span>
                <a
                  href="https://instagram.com/hmxerr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-blue-600 hover:underline dark:text-[#FFEC1F]"
                >
                  Instagram: @hmxerr
                </a>
              </div>
            </div>
          </div>
        );

      case 'feedback':
        return (
          <div className="space-y-6">
            <form
              onSubmit={handleSubmitFeedback}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Send Feedback to Developer
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  All submissions go directly to the ForUs Developer Console inbox.
                </p>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Category
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {FEEDBACK_CATEGORIES.map((cat) => {
                    const active = fbCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFbCategory(cat.id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-[#FFEC1F] dark:border-[#FFEC1F] dark:bg-[#FFEC1F] dark:text-slate-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Rate Your Experience ({fbRating}/5)
                </span>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setFbRating(num)}
                      aria-label={`Rate ${num} stars`}
                      className="rounded-lg p-1.5 hover:bg-amber-50 transition-colors dark:hover:bg-amber-950/30"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          num <= fbRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="settings-feedback-message"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Your Feedback
                  </label>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {fbMessage.trim().length}/1500
                  </span>
                </div>
                <textarea
                  id="settings-feedback-message"
                  rows={4}
                  required
                  minLength={5}
                  maxLength={1500}
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                  placeholder="Describe a bug, suggest a new feature, or share what you love..."
                  className="mt-1.5 block w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-[#FFEC1F]"
                />
              </div>

              {fbNotice && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    fbNotice.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                  }`}
                >
                  {fbNotice.type === 'ok' ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-rose-400" />
                  )}
                  <span>{fbNotice.text}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">Sent as @{currentUser.username}</span>
                <button
                  type="submit"
                  disabled={submittingFb || fbMessage.trim().length < 5}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors dark:bg-[#FFEC1F] dark:text-slate-950 dark:hover:bg-[#f5e100]"
                >
                  <Send className="h-3.5 w-3.5 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                  <span>{submittingFb ? 'Sending...' : 'Submit Feedback'}</span>
                </button>
              </div>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  My Submitted Feedbacks ({myFeedbacks.length})
                </h3>
                <HelpCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </div>

              {myFeedbacks.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  You haven&apos;t sent any feedback yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {myFeedbacks.map((fb) => {
                    const statusBadge =
                      fb.status === 'resolved'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : fb.status === 'reviewed'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
                    return (
                      <li
                        key={fb.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {fb.category}
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              {fb.rating}
                            </span>
                          </div>
                          <span
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge}`}
                          >
                            {fb.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                          {fb.message}
                        </p>
                        {fb.developerNote && (
                          <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-2.5 py-2 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <UserCheck className="h-3 w-3" aria-hidden="true" />
                              Developer Reply:
                            </span>{' '}
                            <span>{fb.developerNote}</span>
                          </div>
                        )}
                        <p className="text-[10px] text-slate-400">
                          {new Date(fb.createdAtMs).toLocaleString()}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        );
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={IOS_BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={IOS_SPRING_SHEET}
            className="flex h-[92dvh] sm:h-[90vh] max-h-[760px] w-full max-w-4xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2.5 min-w-0">
                {mobileShowDetail && (
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    aria-label="Back to settings categories"
                    className="ios-press flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 md:hidden dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
                <div className="min-w-0">
                  <h2
                    id="settings-modal-title"
                    className="font-display text-base font-bold text-slate-900 dark:text-white truncate"
                  >
                    {mobileShowDetail ? currentNavItem.label : 'Settings & Privacy'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    @{currentUser.username} · Account, App Lock PIN, privacy &amp; preferences
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="ios-press flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 overflow-hidden">
              <aside
                className={`ios-scroll ${
                  mobileShowDetail ? 'hidden md:flex' : 'flex'
                } w-full md:w-[270px] shrink-0 flex-col justify-between overflow-y-auto border-r border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60`}
              >
                <div className="space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSection(item.id);
                          setMobileShowDetail(true);
                        }}
                        className={`ios-press flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                          active
                            ? 'bg-slate-900 text-white shadow-xs dark:bg-[#FFEC1F] dark:text-slate-950'
                            : 'text-slate-700 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              active
                                ? 'bg-white/15 text-[#FFEC1F] dark:bg-slate-950/15 dark:text-slate-950'
                                : 'bg-white border border-slate-200 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold">{item.label}</span>
                            <span
                              className={`block truncate text-[11px] ${
                                active
                                  ? 'text-slate-300 dark:text-slate-800'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {item.subtitle}
                            </span>
                          </span>
                        </span>
                        <ChevronRight
                          className={`h-4 w-4 shrink-0 md:hidden ${
                            active ? 'text-slate-300 dark:text-slate-800' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 px-1">
                  <button
                    type="button"
                    onClick={onRequestSignOut}
                    className="ios-press flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Log Out (@{currentUser.username})</span>
                  </button>
                </div>
              </aside>

              <main
                className={`ios-scroll ${
                  mobileShowDetail ? 'block' : 'hidden md:block'
                } flex-1 overflow-y-auto bg-white p-4 sm:p-6 dark:bg-slate-900`}
              >
                <AnimatePresence mode="wait">
                  <motion.div
                    key={section}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: IOS_EASE }}
                  >
                    <div className="mb-4 hidden md:block">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {currentNavItem.label}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {currentNavItem.subtitle}
                      </p>
                    </div>
                    {renderSectionBody()}
                  </motion.div>
                </AnimatePresence>
              </main>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
