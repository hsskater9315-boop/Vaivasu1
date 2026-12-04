import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import { MessageSquare, WifiOff } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { AppLockOverlay } from './components/AppLockOverlay';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import { auth } from './firebase';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  IOS_EASE,
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
} from './utils/iosMotion';
import {
  DEFAULT_USER_SETTINGS,
  fetchPublicUser,
  readCachedThemeMode,
  readLocalSettings,
  subscribePublicUser,
  subscribeUserSettings,
  updateMyPresence,
} from './services/firestoreChat';
import type { PublicUser, UserSettings } from './types/chat';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<PublicUser | null>(() => {
    try {
      const cached = localStorage.getItem('forvasu_local_profile');
      if (cached) return JSON.parse(cached);
    } catch {}
    return null;
  });
  const [checkingSession, setCheckingSession] = useState(true);
  const [userSettings, setUserSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_USER_SETTINGS,
    themeMode: readCachedThemeMode(),
  }));
  const [isAppLocked, setIsAppLocked] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem('forvasu_local_profile');
      if (cached) {
        const parsed = JSON.parse(cached) as PublicUser;
        const local = readLocalSettings(parsed.id);
        return Boolean(local.appLockEnabled && local.appLockPinHash);
      }
    } catch {}
    return false;
  });
  const isOnline = useOnlineStatus();

  useEffect(() => {
    const isDark = userSettings.themeMode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#020617' : '#ffffff');
    }
  }, [userSettings.themeMode]);

  useEffect(() => {
    if (!profile?.id) {
      setIsAppLocked(false);
      setUserSettings({
        ...DEFAULT_USER_SETTINGS,
        themeMode: readCachedThemeMode(),
      });
      return;
    }

    const local = readLocalSettings(profile.id);
    setUserSettings(local);
    if (local.appLockEnabled && local.appLockPinHash) {
      setIsAppLocked(true);
    }

    const unsubSettings = subscribeUserSettings(profile.id, (next) => {
      setUserSettings(next);
      if (!next.appLockEnabled || !next.appLockPinHash) {
        setIsAppLocked(false);
      }
    });

    return () => unsubSettings();
  }, [profile?.id]);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(fbUser);
      if (!fbUser) {
        setCheckingSession(false);
        return;
      }

      try {
        const existing = await fetchPublicUser(fbUser.uid);
        if (existing) {
          setProfile(existing);
          try {
            localStorage.setItem('forvasu_local_profile', JSON.stringify(existing));
          } catch {}
        }
        unsubProfile = subscribePublicUser(fbUser.uid, (updated) => {
          if (updated) {
            setProfile(updated);
            try {
              localStorage.setItem('forvasu_local_profile', JSON.stringify(updated));
            } catch {}
          }
        });
      } catch {
        // Keep cached profile if offline or fetch fails
      } finally {
        setCheckingSession(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      localStorage.removeItem('forvasu_local_profile');
    } catch {}
    setIsAppLocked(false);
    if (firebaseUser) {
      await updateMyPresence(firebaseUser.uid, false).catch(() => {});
    }
    try {
      await signOut(auth);
    } catch {
      // ignore
    } finally {
      setProfile(null);
    }
  }, [firebaseUser]);

  const pinHashForLock =
    userSettings.appLockEnabled && userSettings.appLockPinHash ? userSettings.appLockPinHash : null;

  return (
    <MotionConfig reducedMotion={userSettings.reducedMotion ? 'always' : 'user'}>
      <AnimatePresence mode="wait">
        {checkingSession && !profile ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.22, ease: IOS_EASE }}
            className="min-h-dvh bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center px-4"
          >
            <motion.div
              initial={{ scale: 0.86, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={IOS_SPRING_SHEET}
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm"
            >
              <MessageSquare className="h-6 w-6" aria-hidden="true" />
            </motion.div>
            <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              Loading ForUs...
            </p>
          </motion.div>
        ) : !profile ? (
          <motion.div
            key="auth"
            initial={{ opacity: 0, scale: 0.985, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: -8 }}
            transition={{ duration: 0.28, ease: IOS_EASE }}
          >
            <AuthScreen
              firebaseUser={firebaseUser}
              onProfileCreated={(createdUser) => {
                try {
                  localStorage.setItem('forvasu_local_profile', JSON.stringify(createdUser));
                } catch {}
                setProfile(createdUser);
              }}
            />
          </motion.div>
        ) : isAppLocked && pinHashForLock ? (
          <AppLockOverlay
            key="applock"
            uid={profile.id}
            displayName={profile.displayName}
            username={profile.username}
            pinHash={pinHashForLock}
            onUnlock={() => setIsAppLocked(false)}
            onSignOut={() => {
              void handleSignOut();
            }}
          />
        ) : (
          <motion.div
            key="workspace"
            initial={{ opacity: 0, scale: 0.988 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.26, ease: IOS_EASE }}
            className="h-full"
          >
            <ChatWorkspace
              currentUser={profile}
              onUserUpdated={(updatedUser) => {
                setProfile(updatedUser);
              }}
              onLockAppNow={() => {
                if (userSettings.appLockEnabled && userSettings.appLockPinHash) {
                  setIsAppLocked(true);
                }
              }}
              onSignOut={() => {
                void handleSignOut();
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!isOnline && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={IOS_SPRING_SNAPPY}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-amber-900 shadow-md dark:border-amber-800 dark:bg-amber-950/90 dark:text-amber-200"
            role="status"
          >
            <WifiOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            <span>Offline mode — waiting for connection</span>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
