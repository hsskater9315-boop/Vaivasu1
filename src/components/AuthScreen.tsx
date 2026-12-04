import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Mail,
  MessageSquare,
  Mic,
  Timer,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { auth } from '../firebase';
import {
  claimUsernameAndCreateProfile,
  formatFirebaseAuthError,
  isValidEmailAddress,
  loginWithUsernamePassword,
  registerWithUsernamePassword,
  sendUserPasswordReset,
  suggestUsername,
  SYNTHETIC_EMAIL_DOMAIN,
  validateUsernameInput,
} from '../services/firestoreChat';
import type { PublicUser } from '../types/chat';
import {
  IOS_EASE,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
  IOS_TAP_BUTTON,
} from '../utils/iosMotion';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  firebaseUser: FirebaseUser | null;
  onProfileCreated: (user: PublicUser) => void;
}

type AuthMode = 'login' | 'signup';

export function AuthScreen({ firebaseUser, onProfileCreated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [optionalEmail, setOptionalEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot password state
  const [forgotMode, setForgotMode] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetSending, setResetSending] = useState(false);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const isPasswordProvider = Boolean(
    firebaseUser?.providerData?.some((p) => p.providerId === 'password') ||
      firebaseUser?.email?.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`),
  );
  const needsGoogleUsernameSetup = Boolean(firebaseUser && !isPasswordProvider);

  useEffect(() => {
    if (firebaseUser && !isPasswordProvider) {
      setUsername((prev) => prev || suggestUsername(firebaseUser.displayName, firebaseUser.email));
      setDisplayName((prev) => prev || (firebaseUser.displayName || '').slice(0, 32));
      setError(null);
    }
  }, [firebaseUser, isPasswordProvider]);

  function handleModeSwitch(nextMode: AuthMode) {
    if (submitting || resetSending) return;
    setMode(nextMode);
    setForgotMode(false);
    setResetSuccess(null);
    setError(null);
  }

  async function handlePasswordAuth(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const rawId = username.trim();
    if (!rawId) {
      setError(mode === 'login' ? 'Please enter your username or email.' : 'Please enter a username.');
      return;
    }

    if (mode === 'login') {
      if (rawId.includes('@')) {
        if (!isValidEmailAddress(rawId)) {
          setError('Please enter a valid email address.');
          return;
        }
      } else {
        const check = validateUsernameInput(rawId);
        if (!check.valid) {
          setError(check.error || 'Invalid username.');
          return;
        }
      }
    } else {
      const check = validateUsernameInput(rawId);
      if (!check.valid) {
        setError(check.error || 'Invalid username.');
        return;
      }
      if (optionalEmail.trim() && !isValidEmailAddress(optionalEmail.trim())) {
        setError('Please enter a valid email address or leave Email blank.');
        return;
      }
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const profile = await loginWithUsernamePassword({
          identifier: rawId,
          password,
        });
        if (profile) {
          onProfileCreated(profile);
        }
      } else {
        const check = validateUsernameInput(rawId);
        const result = await registerWithUsernamePassword({
          username: check.clean,
          password,
          displayName,
          email: optionalEmail.trim() || undefined,
        });
        if (result.verificationSent) {
          try {
            sessionStorage.setItem('forus_verification_notice', result.emailUsed);
          } catch {}
        }
        onProfileCreated(result.user);
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResetSuccess(null);
    if (!resetIdentifier.trim()) {
      setError('Please enter your @username or linked email address.');
      return;
    }

    setResetSending(true);
    try {
      const res = await sendUserPasswordReset(resetIdentifier);
      setResetSuccess(
        `Password reset link sent to ${res.maskedEmail}! Check your inbox (and spam folder) to set a new password.`,
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setResetSending(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClaimUsername(e: FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);

    const check = validateUsernameInput(username);
    if (!check.valid) {
      setError(check.error || 'Invalid username.');
      return;
    }

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 32) {
      setError('Display name must be 2 to 32 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await claimUsernameAndCreateProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: trimmedName,
        username: check.clean,
      });
      onProfileCreated(profile);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const heading = needsGoogleUsernameSetup
    ? 'Claim your handle'
    : forgotMode
      ? 'Reset password'
      : mode === 'login'
        ? 'Welcome back'
        : 'Join ForUs';

  const subheading = needsGoogleUsernameSetup
    ? 'Pick a unique username ID so friends can find and follow you.'
    : forgotMode
      ? 'Enter your linked email or @username to receive a reset link.'
      : mode === 'login'
        ? 'Sign in with your @username or linked email.'
        : 'Sign up with a username — add an email optionally for recovery.';

  return (
    <div className="min-h-dvh bg-[#f4f6f9] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-6 sm:px-8 lg:px-12 transition-colors">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <img
              src="/icon.png"
              alt="ForUs Logo"
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              ForUs
            </span>
          </div>
        </div>
        <PWAInstallButton />
      </header>

      {/* Main Split Studio */}
      <main className="mx-auto my-auto w-full max-w-6xl py-6 lg:py-10">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Desktop Product Showcase */}
          <section className="hidden lg:col-span-7 lg:block">
            <h1 className="font-display text-4xl xl:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.1]">
              Snaps, stories, and instant chats{' '}
              <span className="relative inline-block">
                <span className="relative z-10">for real friends.</span>
                <span
                  aria-hidden="true"
                  className="absolute right-0 bottom-1 left-0 h-3 bg-[#FFEC1F]/80 dark:bg-[#FFEC1F]/30 -z-0 rounded-sm"
                />
              </span>
            </h1>
            <p className="mt-4 max-w-xl text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Send view-once snaps that burn after opening, share 24-hour status stories, build daily
              chat streaks, and drop instant voice notes.
            </p>

            {/* Realistic Tactile Chat Preview Stack */}
            <div className="mt-8 grid grid-cols-12 gap-4 max-w-xl">
              {/* Mini Story & Chat Preview Card */}
              <div className="col-span-7 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_14px_40px_rgba(15,23,42,0.06)]">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 dark:bg-slate-800 text-xs font-bold text-[#FFEC1F]">
                      HM
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">Hmxerr</p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">Online · 14d streak</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>

                <div className="mt-3.5 space-y-2.5">
                  <div className="max-w-[85%] rounded-2xl rounded-bl-xs bg-slate-100 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100">
                    Check out the new 24h stories &amp; voice notes!
                  </div>
                  <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-xs bg-blue-600 px-3.5 py-2 text-xs text-white">
                    Sending a view-once snap right now 🔥
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-xl bg-[#FFEC1F] px-3 py-2 text-xs font-bold text-slate-950 shadow-xs">
                    <Flame className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
                    <span>Tap to View Snap</span>
                  </div>
                </div>
              </div>

              {/* Side Highlight Cards */}
              <div className="col-span-5 flex flex-col gap-4">
                <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-900 p-4 text-white shadow-[0_14px_35px_rgba(15,23,42,0.12)]">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFEC1F] text-slate-950">
                    <Camera className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display text-sm font-bold">24h Stories &amp; Notes</p>
                  <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                    Share quick status thoughts and photo stories visible only to accepted friends.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_10px_28px_rgba(15,23,42,0.05)]">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400">
                      <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                      Disappearing Chats
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Toggle 24-hour auto-destruct timers or burn-on-open view-once snaps anytime.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Right Auth Card */}
          <section className="mx-auto w-full max-w-md lg:col-span-5 lg:max-w-none">
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={IOS_SPRING_SHEET}
              className="w-full rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-[0_20px_50px_rgba(15,23,42,0.07)]"
            >
              <div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={heading}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.18, ease: IOS_EASE }}
                  >
                    <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                      {heading}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">{subheading}</p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div
                    role="alert"
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.16 }}
                    className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait">
              {!needsGoogleUsernameSetup ? (
                forgotMode ? (
                  <motion.div
                    key="forgot-form"
                    initial={{ opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -14 }}
                    transition={{ duration: 0.22, ease: IOS_EASE }}
                    className="mt-6 space-y-4"
                  >
                    {resetSuccess && (
                      <motion.div
                        role="status"
                        initial={{ opacity: 0, scale: 0.97 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={IOS_SPRING_SNAPPY}
                        className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-3 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>{resetSuccess}</span>
                      </motion.div>
                    )}

                    <form onSubmit={handleForgotPasswordSubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="auth-reset-identifier"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Username or Linked Email
                        </label>
                        <div className="relative mt-1.5">
                          <KeyRound
                            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            id="auth-reset-identifier"
                            type="text"
                            maxLength={320}
                            required
                            value={resetIdentifier}
                            onChange={(e) => setResetIdentifier(e.target.value)}
                            placeholder="@username or name@email.com"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                          />
                        </div>
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          Works if you provided an email at signup or added one in Settings.
                        </p>
                      </div>

                      <motion.button
                        type="submit"
                        disabled={resetSending}
                        whileTap={IOS_TAP_BUTTON}
                        className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-[#FFEC1F] px-6 py-2.5 text-sm font-semibold text-white dark:text-slate-950 transition-colors hover:bg-slate-800 dark:hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Mail className="h-4 w-4 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                        <span>{resetSending ? 'Sending link...' : 'Send Reset Link'}</span>
                      </motion.button>
                    </form>

                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(false);
                        setResetSuccess(null);
                        setError(null);
                      }}
                      className="ios-press flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Back to Log In</span>
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="main-auth-form"
                    initial={{ opacity: 0, x: -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 14 }}
                    transition={{ duration: 0.22, ease: IOS_EASE }}
                    className="mt-6"
                  >
                    <div
                      role="tablist"
                      aria-label="Account mode"
                      className="relative grid grid-cols-2 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1"
                    >
                      {(['login', 'signup'] as const).map((tab) => {
                        const active = mode === tab;
                        return (
                          <button
                            key={tab}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleModeSwitch(tab)}
                            className={`relative z-10 min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
                              active
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="auth-mode-pill"
                                transition={IOS_SPRING_SNAPPY}
                                className="absolute inset-0 -z-10 rounded-xl bg-white dark:bg-slate-900 shadow-xs"
                              />
                            )}
                            {tab === 'login' ? 'Log In' : 'Sign Up'}
                          </button>
                        );
                      })}
                    </div>

                    <form onSubmit={handlePasswordAuth} className="mt-5 space-y-3.5" noValidate>
                      <AnimatePresence initial={false}>
                        {mode === 'signup' && (
                          <motion.div
                            key="signup-display-name"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.22, ease: IOS_EASE }}
                            className="overflow-hidden"
                          >
                            <label
                              htmlFor="auth-display-name"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                            >
                              Display Name <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                            </label>
                            <input
                              id="auth-display-name"
                              type="text"
                              maxLength={32}
                              autoComplete="name"
                              value={displayName}
                              onChange={(e) => setDisplayName(e.target.value)}
                              placeholder="Your name"
                              className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div>
                        <label
                          htmlFor="auth-username"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          {mode === 'login' ? 'Username or Email' : 'Username ID'}
                        </label>
                        <input
                          id="auth-username"
                          type="text"
                          maxLength={mode === 'login' ? 320 : 24}
                          required
                          autoComplete="username"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder={mode === 'login' ? '@username or you@email.com' : 'e.g. vasu_01'}
                          className={`mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none ${
                            mode === 'signup' ? 'font-mono' : ''
                          }`}
                        />
                      </div>

                      <AnimatePresence initial={false}>
                        {mode === 'signup' && (
                          <motion.div
                            key="signup-optional-email"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.22, ease: IOS_EASE }}
                            className="overflow-hidden"
                          >
                            <label
                              htmlFor="auth-optional-email"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                            >
                              Email <span className="font-normal text-slate-400 dark:text-slate-500">(optional — for password reset &amp; news)</span>
                            </label>
                            <div className="relative mt-1.5">
                              <Mail
                                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                                aria-hidden="true"
                              />
                              <input
                                id="auth-optional-email"
                                type="email"
                                maxLength={320}
                                autoComplete="email"
                                value={optionalEmail}
                                onChange={(e) => setOptionalEmail(e.target.value)}
                                placeholder="you@example.com (optional)"
                                className="block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 pl-10 pr-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              Verification is optional. You can also add or verify an email later in Settings.
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="auth-password"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            Password
                          </label>
                          {mode === 'login' && (
                            <button
                              type="button"
                              onClick={() => {
                                setResetIdentifier(username.trim());
                                setForgotMode(true);
                                setResetSuccess(null);
                                setError(null);
                              }}
                              className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 dark:text-[#FFEC1F] dark:hover:text-amber-300"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative mt-1.5">
                          <input
                            id="auth-password"
                            type={showPassword ? 'text' : 'password'}
                            maxLength={128}
                            required
                            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 pl-3.5 pr-11 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      <motion.button
                        type="submit"
                        disabled={submitting}
                        whileTap={{ scale: 0.985 }}
                        className="mt-2 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-[#FFEC1F] px-6 py-2.5 text-sm font-semibold text-white dark:text-slate-950 transition-colors hover:bg-slate-800 dark:hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>
                          {submitting
                            ? mode === 'login'
                              ? 'Logging in...'
                              : 'Creating account...'
                            : mode === 'login'
                              ? 'Log In'
                              : 'Create Account'}
                        </span>
                        <ArrowRight className="h-4 w-4 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                      </motion.button>
                    </form>

                    <div className="my-5 flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        or
                      </span>
                      <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    </div>

                  <motion.button
                    type="button"
                    disabled={submitting}
                    whileTap={{ scale: 0.985 }}
                    onClick={() => void handleGoogleLogin()}
                    className="flex w-full min-h-[46px] items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.49 1.16-4.22 1.16-3.24 0-5.98-2.19-6.96-5.13H1.03v3.14C3.04 21.14 7.21 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.04 14.02A7.18 7.18 0 0 1 4.66 12c0-.7.13-1.38.38-2.02V6.84H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.16l4.01-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.86 1.03 6.84l4.01 3.14c.98-2.94 3.72-5.23 6.96-5.23Z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </motion.button>
                  </motion.div>
                )
              ) : (
                <motion.form
                  key="google-claim-form"
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -14 }}
                  transition={{ duration: 0.22, ease: IOS_EASE }}
                  onSubmit={handleClaimUsername}
                  className="mt-6 space-y-4"
                  noValidate
                >
                  <div>
                    <label
                      htmlFor="setup-display-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Display Name
                    </label>
                    <input
                      id="setup-display-name"
                      type="text"
                      maxLength={32}
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-username"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Username ID
                    </label>
                    <input
                      id="setup-username"
                      type="text"
                      maxLength={24}
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. vasu_01"
                      className="mt-1.5 block w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3.5 py-2 font-mono text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-slate-900 dark:focus:border-[#FFEC1F] focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:outline-none"
                    />
                  </div>

                  <motion.button
                    type="submit"
                    disabled={submitting}
                    whileTap={IOS_TAP_BUTTON}
                    className="mt-2 flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-[#FFEC1F] px-6 py-2.5 text-sm font-semibold text-white dark:text-slate-950 transition-colors hover:bg-slate-800 dark:hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span>{submitting ? 'Saving...' : 'Start Messaging'}</span>
                    <ArrowRight className="h-4 w-4 text-[#FFEC1F] dark:text-slate-950" aria-hidden="true" />
                  </motion.button>

                  <button
                    type="button"
                    onClick={() => void signOut(auth)}
                    className="ios-press block w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  >
                    Use another account
                  </button>
                </motion.form>
              )}
              </AnimatePresence>
            </motion.div>
          </section>
        </div>
      </main>

      {/* Developer attribution footer */}
      <footer className="mx-auto flex w-full max-w-6xl flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 text-xs text-slate-500 dark:text-slate-400 font-medium py-2">
        <div className="flex items-center gap-1.5">
          <span>Developer:</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200">Himanshu</span>
        </div>
        <a
          href="https://instagram.com/hmxerr"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
        >
          <span>Follow on Instagram: @hmxerr</span>
        </a>
      </footer>
    </div>
  );
}
