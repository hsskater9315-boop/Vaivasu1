import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updateEmail,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { supabase } from '../supabase';
import type {
  ChangelogItem,
  ChatMessage,
  ChatPref,
  ChatTheme,
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
  FriendRequestItem,
  GroupChat,
  GroupPoll,
  MessageReaction,
  NotificationTone,
  PublicUser,
  RelationshipStatus,
  ReplySnippet,
  Room,
  SavedMessageItem,
  SharedProfileImage,
  StoryItem,
  StoryReactionItem,
  StoryReplyRef,
  StoryViewItem,
  ThemeMode,
  UserModerationRecord,
  UserProfileData,
  UserSearchResult,
  UserSettings,
} from '../types/chat';
import {
  decodeMessageContent,
  decodeStoryCaption,
  encodeMessageContent,
  encodeStoryCaption,
  formatReadableMessagePreview,
} from '../utils/messageFormat';

export const ALLOWED_REACTION_EMOJIS = ['❤️', '😂', '👍', '🔥', '😮', '😢'] as const;
export const MAX_MEDIA_DATA_URL_LENGTH = 680_000;
export const MAX_AVATAR_DATA_URL_LENGTH = 115_000;
export const SYNTHETIC_EMAIL_DOMAIN = 'users.forvasu.app';

const AVATAR_PALETTE = [
  '#2563EB',
  '#0F766E',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#059669',
  '#4F46E5',
  '#0284C7',
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function getPairInfo(uid1: string, uid2: string): {
  pairId: string;
  userA: string;
  userB: string;
} {
  const [userA, userB] = uid1 < uid2 ? [uid1, uid2] : [uid2, uid1];
  return { pairId: `${userA}__${userB}`, userA, userB };
}

export function validateUsernameInput(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = raw.trim().replace(/^@+/, '');
  if (clean.length < 3 || clean.length > 24) {
    return { valid: false, clean, error: 'Username must be 3 to 24 characters.' };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Username can only use letters, numbers, dots, underscores, or hyphens.',
    };
  }
  return { valid: true, clean };
}

export function suggestUsername(displayName?: string | null, email?: string | null): string {
  const raw = (displayName || email?.split('@')[0] || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 18);
  const base = raw.length >= 3 ? raw : `user_${raw || 'chat'}`;
  const suffix = Math.floor(10 + Math.random() * 89);
  return `${base.slice(0, 21)}${suffix}`;
}

export function usernameToSyntheticEmail(rawUsername: string): string {
  const check = validateUsernameInput(rawUsername);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }
  return `${check.clean.toLowerCase()}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function isSyntheticEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`));
}

export function isValidEmailAddress(rawEmail: string): boolean {
  const trimmed = rawEmail.trim();
  return trimmed.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  return `${local[0]}${'*'.repeat(Math.min(5, local.length - 2))}${local[local.length - 1]}@${domain}`;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const msg = error instanceof Error ? error.message : '';

  if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
    return 'Enable Email/Password sign-in in Firebase Console (Authentication -> Sign-in method) to use username & password login.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('email-already-in-use')) {
    return 'That username or email is already registered. Try logging in instead.';
  }
  if (code === 'auth/invalid-email' || msg.includes('invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('invalid-credential')
  ) {
    return 'Invalid username/email or password. If you signed up with Google, use Continue with Google below.';
  }
  if (code === 'auth/weak-password' || msg.includes('weak-password')) {
    return 'Password must be at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection.';
  }
  if (msg && !msg.startsWith('{')) {
    return msg;
  }
  return 'Authentication failed. Please try again.';
}

export function isDeveloperUser(identifier?: string | null): boolean {
  if (!identifier) return false;
  const s = String(identifier).trim().toLowerCase().replace(/^@+/, '');
  return s === 'hmxerr' || s === `hmxerr@${SYNTHETIC_EMAIL_DOMAIN}`;
}

function mapPublicUserRow(data: Record<string, unknown>): PublicUser {
  const lastSeenAtMs = Number(data.last_seen_at || Date.now());
  const isOnline = Boolean(data.online) && Date.now() - lastSeenAtMs < 2 * 60 * 1000;
  const username = String(data.username || '');
  const id = String(data.id || '');
  const isDev = isDeveloperUser(username);
  const rawBio = typeof data.bio === 'string' ? data.bio : '';
  const cleanBio =
    !isDev && rawBio === 'Official Creator & Lead Developer of ForUs 🛡️' ? '' : rawBio;
  return {
    id,
    username,
    displayName: String(data.display_name || username || 'User'),
    avatarColor: String(data.avatar_color || '#2563EB'),
    avatarUrl: typeof data.avatar_url === 'string' ? data.avatar_url : null,
    bio: cleanBio,
    statusNote: typeof data.status_note === 'string' ? data.status_note : '',
    statusNoteExpiresAtMs: Number(data.status_note_expires_at || 0),
    friendsCount: Number(data.friends_count || 0),
    online: isOnline,
    lastSeenAt: lastSeenAtMs,
    createdAt: data.created_at ? new Date(String(data.created_at)).getTime() : Date.now(),
    isVerified: isDev,
    isAdmin: isDev,
  };
}

export async function fetchPublicUser(uid: string): Promise<PublicUser | null> {
  try {
    const { data, error } = await supabase
      .from('public_users')
      .select('*')
      .eq('id', uid)
      .maybeSingle();
    if (error || !data) return null;
    return mapPublicUserRow(data);
  } catch {
    return null;
  }
}

export async function isUsernameAvailable(rawUsername: string): Promise<boolean> {
  const lower = rawUsername.trim().replace(/^@+/, '').toLowerCase();
  if (!lower) return false;
  try {
    const { data } = await supabase
      .from('public_users')
      .select('id')
      .eq('username_lower', lower)
      .maybeSingle();
    return !data;
  } catch {
    return true;
  }
}

export async function claimUsernameAndCreateProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  username: string;
}): Promise<PublicUser> {
  const check = validateUsernameInput(params.username);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }
  const username = check.clean;
  const usernameLower = username.toLowerCase();
  const cleanDisplayName = params.displayName.trim().slice(0, 32);
  const safeDisplayName = cleanDisplayName.length >= 2 ? cleanDisplayName : username;
  const avatarColor = pickAvatarColor(params.uid);
  const now = Date.now();

  try {
    const { data: existingUser } = await supabase
      .from('public_users')
      .select('id')
      .eq('username_lower', usernameLower)
      .maybeSingle();

    if (existingUser && existingUser.id !== params.uid) {
      throw new Error('That username is already taken. Try another one.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
  }

  // Attempt usernames_claim insert gracefully without blocking signup
  try {
    await supabase.from('usernames_claim').insert({
      username_lower: usernameLower,
      uid: params.uid,
      username,
    });
  } catch {
    // Ignore usernames_claim permission/redundancy issues
  }

  void syncFirestoreIdentityRecords({
    uid: params.uid,
    username,
    email: params.email,
  });

  const isDev = isDeveloperUser(username);
  const profileRow = {
    id: params.uid,
    username,
    username_lower: usernameLower,
    display_name: safeDisplayName,
    avatar_color: avatarColor,
    avatar_url: null,
    bio: isDev ? 'Official Creator & Lead Developer of ForUs 🛡️' : '',
    status_note: '',
    status_note_expires_at: 0,
    friends_count: 0,
    online: true,
    last_seen_at: now,
  };

  const { error } = await supabase.from('public_users').upsert(profileRow);
  if (error) {
    throw new Error(error.message);
  }

  // Auto-connect developer account (hmxerr) for new users
  try {
    const { data: devRows } = await supabase
      .from('public_users')
      .select('*')
      .eq('username_lower', 'hmxerr');

    if (devRows && devRows.length > 0) {
      for (const devRow of devRows) {
        if (devRow.id !== params.uid) {
          const { pairId, userA, userB } = getPairInfo(params.uid, String(devRow.id));
          await supabase.from('friend_requests').upsert({
            id: pairId,
            sender_id: devRow.id,
            receiver_id: params.uid,
            status: 'accepted',
          });
          await supabase.from('rooms').upsert({
            id: pairId,
            type: 'dm',
            user_a: userA,
            user_b: userB,
            created_by: devRow.id,
            user_a_last_delivered_at: now,
            user_a_last_seen_at: now,
            user_b_last_delivered_at: now,
            user_b_last_seen_at: now,
            typing_user_a_until: 0,
            typing_user_b_until: 0,
            last_message_at: now,
          });
        }
      }
    }
  } catch {
    // Non-blocking auto-connect
  }

  return {
    id: params.uid,
    username,
    displayName: safeDisplayName,
    avatarColor,
    avatarUrl: null,
    bio: isDev ? 'Official Creator & Lead Developer of ForUs 🛡️' : '',
    friendsCount: 0,
    online: true,
    lastSeenAt: now,
    createdAt: now,
    isVerified: isDev,
    isAdmin: isDev,
  };
}

export async function ensureDeveloperChatForUser(myUid: string): Promise<void> {
  if (!myUid) return;
  try {
    const { data: devUser } = await supabase
      .from('public_users')
      .select('*')
      .eq('username_lower', 'hmxerr')
      .maybeSingle();

    if (!devUser || devUser.id === myUid) return;

    const { pairId, userA, userB } = getPairInfo(myUid, String(devUser.id));
    const now = Date.now();

    const { data: existingRoom } = await supabase
      .from('rooms')
      .select('id')
      .eq('id', pairId)
      .maybeSingle();

    if (!existingRoom) {
      await supabase.from('friend_requests').upsert({
        id: pairId,
        sender_id: devUser.id,
        receiver_id: myUid,
        status: 'accepted',
      });

      await supabase.from('rooms').upsert({
        id: pairId,
        type: 'dm',
        user_a: userA,
        user_b: userB,
        created_by: devUser.id,
        user_a_last_delivered_at: now,
        user_a_last_seen_at: now,
        user_b_last_delivered_at: now,
        user_b_last_seen_at: now,
        typing_user_a_until: 0,
        typing_user_b_until: 0,
        last_message_at: now,
      });

      await supabase.from('messages').insert({
        id: `msg_welcome_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        room_id: pairId,
        sender_id: devUser.id,
        sender_username: devUser.username,
        sender_display_name: devUser.display_name || devUser.username,
        content: '👋 Welcome to ForUs! I am Hmxerr, the official developer & admin. Feel free to message me anytime if you have any feedback or questions!',
        data_url: null,
        created_at_ms: now,
      });
    }
  } catch (err) {
    console.warn('ensureDeveloperChatForUser non-blocking warning:', err);
  }
}

export async function syncFirestoreIdentityRecords(params: {
  uid: string;
  username: string;
  email: string;
}): Promise<void> {
  const usernameLower = params.username.trim().replace(/^@+/, '').toLowerCase();
  if (!params.uid || !usernameLower) return;
  const cleanEmail = (params.email || '').trim().toLowerCase();

  try {
    const userRef = doc(db, 'users', params.uid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      if (userSnap.data()?.email !== cleanEmail) {
        await updateDoc(userRef, { email: cleanEmail });
      }
    } else {
      await setDoc(userRef, {
        uid: params.uid,
        username: params.username,
        email: cleanEmail,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking identity sync
  }

  try {
    const claimRef = doc(db, 'usernames', usernameLower);
    const claimSnap = await getDoc(claimRef);
    if (claimSnap.exists()) {
      if (claimSnap.data()?.uid === params.uid && claimSnap.data()?.email !== cleanEmail) {
        await updateDoc(claimRef, { email: cleanEmail });
      }
    } else {
      await setDoc(claimRef, {
        uid: params.uid,
        username: params.username,
        email: cleanEmail,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking username claim sync
  }
}

async function resolveLoginEmailForUsername(cleanUsername: string): Promise<string | null> {
  const lower = cleanUsername.trim().replace(/^@+/, '').toLowerCase();
  if (!lower) return null;
  try {
    const snap = await getDoc(doc(db, 'usernames', lower));
    if (snap.exists()) {
      const email = String(snap.data()?.email || '').trim().toLowerCase();
      if (email) return email;
    }
  } catch {
    // Ignore lookup failure and fall back to synthetic email
  }
  return null;
}

export async function registerWithUsernamePassword(params: {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}): Promise<{ user: PublicUser; verificationSent: boolean; emailUsed: string }> {
  const check = validateUsernameInput(params.username);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }
  if (params.password.length < 6 || params.password.length > 128) {
    throw new Error('Password must be 6 to 128 characters.');
  }
  const cleanDisplay = (params.displayName || '').trim().slice(0, 32);
  if (cleanDisplay.length > 0 && cleanDisplay.length < 2) {
    throw new Error('Display name must be at least 2 characters.');
  }

  const rawOptionalEmail = (params.email || '').trim().toLowerCase();
  if (rawOptionalEmail) {
    if (!isValidEmailAddress(rawOptionalEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (isSyntheticEmail(rawOptionalEmail)) {
      throw new Error('Please enter a personal email address (or leave Email blank).');
    }
  }

  const available = await isUsernameAvailable(check.clean);
  if (!available) {
    throw new Error('That username is already taken. Try another one.');
  }

  const emailToUse = rawOptionalEmail || `${check.clean.toLowerCase()}@${SYNTHETIC_EMAIL_DOMAIN}`;
  const cred = await createUserWithEmailAndPassword(auth, emailToUse, params.password);

  let verificationSent = false;
  if (rawOptionalEmail) {
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
  }

  try {
    const user = await claimUsernameAndCreateProfile({
      uid: cred.user.uid,
      email: emailToUse,
      displayName: cleanDisplay || check.clean,
      username: check.clean,
    });
    return { user, verificationSent, emailUsed: emailToUse };
  } catch (error) {
    await deleteUser(cred.user).catch(() => {});
    throw error;
  }
}

export async function loginWithUsernamePassword(params: {
  identifier?: string;
  username?: string;
  password: string;
}): Promise<PublicUser | null> {
  const rawIdentifier = (params.identifier ?? params.username ?? '').trim();
  if (!rawIdentifier) {
    throw new Error('Please enter your username or email.');
  }
  if (!params.password) {
    throw new Error('Please enter your password.');
  }

  if (rawIdentifier.includes('@')) {
    const cleanEmail = rawIdentifier.toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
    const existing = await fetchPublicUser(cred.user.uid);
    if (existing) {
      void syncFirestoreIdentityRecords({
        uid: cred.user.uid,
        username: existing.username,
        email: cred.user.email || cleanEmail,
      });
      return existing;
    }
    const fallbackUsername = suggestUsername(cred.user.displayName, cleanEmail);
    return await claimUsernameAndCreateProfile({
      uid: cred.user.uid,
      email: cleanEmail,
      displayName: cred.user.displayName || fallbackUsername,
      username: fallbackUsername,
    });
  }

  const check = validateUsernameInput(rawIdentifier);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }

  const syntheticEmail = `${check.clean.toLowerCase()}@${SYNTHETIC_EMAIL_DOMAIN}`;
  const mappedEmail = await resolveLoginEmailForUsername(check.clean);
  const primaryEmail = mappedEmail || syntheticEmail;

  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, primaryEmail, params.password);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      mappedEmail &&
      mappedEmail !== syntheticEmail &&
      (code === 'auth/user-not-found' || code === 'auth/invalid-credential')
    ) {
      cred = await signInWithEmailAndPassword(auth, syntheticEmail, params.password);
    } else {
      throw err;
    }
  }

  const existing = await fetchPublicUser(cred.user.uid);
  if (existing) {
    void syncFirestoreIdentityRecords({
      uid: cred.user.uid,
      username: existing.username,
      email: cred.user.email || primaryEmail,
    });
    return existing;
  }

  return await claimUsernameAndCreateProfile({
    uid: cred.user.uid,
    email: cred.user.email || primaryEmail,
    displayName: check.clean,
    username: check.clean,
  });
}

export async function sendUserPasswordReset(rawIdentifier: string): Promise<{ maskedEmail: string }> {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) {
    throw new Error('Please enter your email address or @username.');
  }

  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (isSyntheticEmail(cleanEmail)) {
      throw new Error(
        'That account does not have a recovery email linked yet. Log in and add an email in Settings.',
      );
    }
    await sendPasswordResetEmail(auth, cleanEmail);
    return { maskedEmail: maskEmailAddress(cleanEmail) };
  }

  const check = validateUsernameInput(trimmed);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid username.');
  }

  const linkedEmail = await resolveLoginEmailForUsername(check.clean);
  if (!linkedEmail || isSyntheticEmail(linkedEmail)) {
    throw new Error(
      `No recovery email is linked to @${check.clean}. Log in with your password and add an email in Settings.`,
    );
  }

  await sendPasswordResetEmail(auth, linkedEmail);
  return { maskedEmail: maskEmailAddress(linkedEmail) };
}

export function subscribePublicUser(
  uid: string,
  onUser: (user: PublicUser | null) => void,
): Unsubscribe {
  void fetchPublicUser(uid).then(onUser);
  const channel = supabase
    .channel(`public_user_${uid}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'public_users', filter: `id=eq.${uid}` },
      (payload) => {
        if (payload.new) {
          onUser(mapPublicUserRow(payload.new as Record<string, unknown>));
        }
      },
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function updateMyPresence(uid: string, online: boolean): Promise<void> {
  try {
    await supabase
      .from('public_users')
      .update({
        online,
        last_seen_at: Date.now(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', uid);
  } catch {
    // Ignore presence error
  }
}

export async function syncMyFriendsCount(uid: string, friendsCount: number): Promise<void> {
  const clamped = Math.max(0, Math.min(5000, Math.floor(friendsCount)));
  try {
    await supabase
      .from('public_users')
      .update({ friends_count: clamped, updated_at: new Date().toISOString() })
      .eq('id', uid);
  } catch {
    // Ignore
  }
}

export async function updateMyProfile(
  uid: string,
  displayName: string,
  bio: string,
): Promise<PublicUser> {
  const trimmedName = displayName.trim();
  const trimmedBio = bio.trim();
  if (trimmedName.length < 2 || trimmedName.length > 32) {
    throw new Error('Display name must be 2 to 32 characters.');
  }
  if (trimmedBio.length > 160) {
    throw new Error('Bio must be 160 characters or fewer.');
  }

  await supabase
    .from('public_users')
    .update({ display_name: trimmedName, bio: trimmedBio, updated_at: new Date().toISOString() })
    .eq('id', uid);

  const updated = await fetchPublicUser(uid);
  if (!updated) throw new Error('Profile not found.');
  return updated;
}

export async function updateMyAvatar(uid: string, avatarUrl: string | null): Promise<PublicUser> {
  if (avatarUrl !== null) {
    if (
      avatarUrl.length > MAX_AVATAR_DATA_URL_LENGTH ||
      !/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(avatarUrl)
    ) {
      throw new Error('Profile photo is too large or unsupported.');
    }
  }
  await supabase
    .from('public_users')
    .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
    .eq('id', uid);

  const updated = await fetchPublicUser(uid);
  if (!updated) throw new Error('Profile not found.');
  return updated;
}

export async function searchUsersByHandle(params: {
  queryText: string;
  myUid: string;
  blockedIds: Set<string>;
  incomingBySenderId: Map<string, FriendRequestItem>;
  outgoingByReceiverId: Map<string, FriendRequestItem>;
  roomByOtherUserId: Map<string, string>;
}): Promise<UserSearchResult[]> {
  const clean = params.queryText.trim().replace(/^@+/, '').toLowerCase();
  if (clean.length < 2) return [];

  const candidates = new Map<string, PublicUser>();

  try {
    const { data } = await supabase
      .from('public_users')
      .select('*')
      .ilike('username_lower', `%${clean}%`)
      .limit(15);

    if (data) {
      for (const row of data) {
        const uid = String(row.id);
        if (uid === params.myUid || params.blockedIds.has(uid)) continue;
        candidates.set(uid, mapPublicUserRow(row));
      }
    }
  } catch {
    // Ignore search error
  }

  return Array.from(candidates.values()).map((user) => {
    const existingRoomId = params.roomByOtherUserId.get(user.id);
    if (existingRoomId) {
      return { user, relationship: 'accepted', roomId: existingRoomId };
    }
    const incoming = params.incomingBySenderId.get(user.id);
    if (incoming) {
      return { user, relationship: 'pending_received', requestId: incoming.id };
    }
    const outgoing = params.outgoingByReceiverId.get(user.id);
    if (outgoing) {
      return { user, relationship: 'pending_sent', requestId: outgoing.id };
    }
    return { user, relationship: 'none' };
  });
}

export async function sendOrAutoAcceptFriendRequest(params: {
  myUid: string;
  targetUser: PublicUser;
  incomingBySenderId: Map<string, FriendRequestItem>;
}): Promise<{ status: 'pending' | 'accepted'; requestId: string; room?: Room }> {
  const { pairId } = getPairInfo(params.myUid, params.targetUser.id);
  const incoming = params.incomingBySenderId.get(params.targetUser.id);
  if (incoming) {
    const room = await acceptFriendRequest({
      requestId: incoming.id,
      myUid: params.myUid,
      otherUser: params.targetUser,
    });
    return { status: 'accepted', requestId: incoming.id, room };
  }

  await supabase.from('friend_requests').upsert({
    id: pairId,
    sender_id: params.myUid,
    receiver_id: params.targetUser.id,
    status: 'pending',
  });

  return { status: 'pending', requestId: pairId };
}

export async function acceptFriendRequest(params: {
  requestId: string;
  myUid: string;
  otherUser: PublicUser;
}): Promise<Room> {
  const { pairId, userA, userB } = getPairInfo(params.myUid, params.otherUser.id);
  const now = Date.now();

  await supabase
    .from('friend_requests')
    .update({ status: 'accepted', updated_at: new Date().toISOString() })
    .eq('id', params.requestId);

  await supabase.from('rooms').upsert({
    id: pairId,
    type: 'dm',
    user_a: userA,
    user_b: userB,
    created_by: params.myUid,
    user_a_last_delivered_at: now,
    user_a_last_seen_at: now,
    user_b_last_delivered_at: now,
    user_b_last_seen_at: now,
    typing_user_a_until: 0,
    typing_user_b_until: 0,
    last_message_at: now,
  });

  return {
    id: pairId,
    name: params.otherUser.displayName,
    slug: `@${params.otherUser.username}`,
    description: `@${params.otherUser.username}`,
    type: 'dm',
    createdBy: params.myUid,
    createdAt: now,
    memberIds: [userA, userB],
    otherUser: params.otherUser,
    userA,
    userB,
    userALastDeliveredAtMs: now,
    userALastSeenAtMs: now,
    userBLastDeliveredAtMs: now,
    userBLastSeenAtMs: now,
    typingUserAUntilMs: 0,
    typingUserBUntilMs: 0,
    lastMessageAtMs: now,
  };
}

export async function declineOrCancelFriendRequest(requestId: string): Promise<void> {
  await supabase.from('friend_requests').delete().eq('id', requestId);
}

export async function unfriendUser(myUid: string, targetUid: string): Promise<void> {
  const { pairId } = getPairInfo(myUid, targetUid);
  await supabase.from('rooms').delete().eq('id', pairId);
  await supabase.from('friend_requests').delete().eq('id', pairId);
}

export async function blockUser(myUid: string, targetUser: PublicUser): Promise<void> {
  const { pairId } = getPairInfo(myUid, targetUser.id);
  await supabase.from('rooms').delete().eq('id', pairId);
  await supabase.from('friend_requests').delete().eq('id', pairId);
}

export async function unblockUser(_myUid: string, _blockedUserId: string): Promise<void> {
  // no-op or handled locally
}

export function subscribeBlockedUsers(
  _myUid: string,
  onChange: (blocked: PublicUser[]) => void,
): Unsubscribe {
  onChange([]);
  return () => {};
}

export function subscribeFriendRequests(
  myUid: string,
  onChange: (incoming: FriendRequestItem[], outgoing: FriendRequestItem[]) => void,
): Unsubscribe {
  let active = true;

  async function fetchReqs() {
    try {
      const [{ data: inc }, { data: out }] = await Promise.all([
        supabase.from('friend_requests').select('*').eq('receiver_id', myUid).eq('status', 'pending'),
        supabase.from('friend_requests').select('*').eq('sender_id', myUid).eq('status', 'pending'),
      ]);

      if (!active) return;

      const uids = new Set<string>();
      for (const r of inc || []) uids.add(String(r.sender_id));
      for (const r of out || []) uids.add(String(r.receiver_id));

      const profiles = new Map<string, PublicUser>();
      await Promise.all(
        Array.from(uids).map(async (uid) => {
          const u = await fetchPublicUser(uid);
          if (u) profiles.set(uid, u);
        }),
      );

      if (!active) return;

      const incoming: FriendRequestItem[] = (inc || [])
        .flatMap((r): FriendRequestItem[] => {
          const u = profiles.get(String(r.sender_id));
          if (!u) return [];
          return [
            {
              id: String(r.id),
              senderId: String(r.sender_id),
              receiverId: String(r.receiver_id),
              status: 'pending',
              createdAt: new Date(String(r.created_at)).getTime(),
              user: u,
            },
          ];
        })
        .sort((a, b) => b.createdAt - a.createdAt);

      const outgoing: FriendRequestItem[] = (out || [])
        .flatMap((r): FriendRequestItem[] => {
          const u = profiles.get(String(r.receiver_id));
          if (!u) return [];
          return [
            {
              id: String(r.id),
              senderId: String(r.sender_id),
              receiverId: String(r.receiver_id),
              status: 'pending',
              createdAt: new Date(String(r.created_at)).getTime(),
              user: u,
            },
          ];
        })
        .sort((a, b) => b.createdAt - a.createdAt);

      onChange(incoming, outgoing);
    } catch {
      // Ignore
    }
  }

  void fetchReqs();
  const timer = window.setInterval(fetchReqs, 4000);

  return () => {
    active = false;
    window.clearInterval(timer);
  };
}

export interface RawRoomDoc {
  id: string;
  userA: string;
  userB: string;
  createdBy: string;
  createdAt: number;
  userALastDeliveredAtMs: number;
  userALastSeenAtMs: number;
  userBLastDeliveredAtMs: number;
  userBLastSeenAtMs: number;
  typingUserAUntilMs: number;
  typingUserBUntilMs: number;
  lastMessageAtMs: number;
}

export function subscribeUserRooms(
  myUid: string,
  onRoomsChanged: (rooms: RawRoomDoc[]) => void,
): Unsubscribe {
  let active = true;

  async function fetchRooms() {
    try {
      const { data } = await supabase
        .from('rooms')
        .select('*')
        .or(`user_a.eq.${myUid},user_b.eq.${myUid}`);

      if (!active || !data) return;

      const list: RawRoomDoc[] = data.map((d) => ({
        id: String(d.id),
        userA: String(d.user_a),
        userB: String(d.user_b),
        createdBy: String(d.created_by || d.user_a),
        createdAt: new Date(String(d.created_at)).getTime(),
        userALastDeliveredAtMs: Number(d.user_a_last_delivered_at || 0),
        userALastSeenAtMs: Number(d.user_a_last_seen_at || 0),
        userBLastDeliveredAtMs: Number(d.user_b_last_delivered_at || 0),
        userBLastSeenAtMs: Number(d.user_b_last_seen_at || 0),
        typingUserAUntilMs: Number(d.typing_user_a_until || 0),
        typingUserBUntilMs: Number(d.typing_user_b_until || 0),
        lastMessageAtMs: Number(d.last_message_at || 0),
      }));

      list.sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
      onRoomsChanged(list);
    } catch {
      // Ignore
    }
  }

  void fetchRooms();
  const timer = window.setInterval(fetchRooms, 3000);

  return () => {
    active = false;
    window.clearInterval(timer);
  };
}

export function buildReactionList(
  userA: string,
  userB: string,
  reactionsA: string[],
  reactionsB: string[],
): MessageReaction[] {
  const byEmoji = new Map<string, string[]>();
  for (const emoji of reactionsA) {
    byEmoji.set(emoji, [userA]);
  }
  for (const emoji of reactionsB) {
    const existing = byEmoji.get(emoji) ?? [];
    if (!existing.includes(userB)) {
      byEmoji.set(emoji, [...existing, userB]);
    }
  }
  return Array.from(byEmoji.entries()).map(([emoji, userIds]) => ({ emoji, userIds }));
}

export function subscribeRoomMessages(
  room: Room,
  myUid: string,
  senderLookup: (senderId: string) => PublicUser | undefined,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  let active = true;

  async function fetchMsgs() {
    try {
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('room_id', room.id)
        .order('created_at_ms', { ascending: true });

      if (!active || !data) return;

      const now = Date.now();
      const userA = room.userA || '';
      const userB = room.userB || '';
      const otherIsUserB = myUid === userA;
      const otherDeliveredAt = otherIsUserB
        ? (room.userBLastDeliveredAtMs ?? 0)
        : (room.userALastDeliveredAtMs ?? 0);
      const otherSeenAt = otherIsUserB
        ? (room.userBLastSeenAtMs ?? 0)
        : (room.userALastSeenAtMs ?? 0);

      const list: ChatMessage[] = [];
      for (const d of data) {
        const expiresAtMs = typeof d.expires_at_ms === 'number' ? d.expires_at_ms : null;
        if (expiresAtMs && expiresAtMs <= now) {
          void supabase.from('messages').delete().eq('id', d.id);
          continue;
        }
        const senderId = String(d.sender_id);
        const sender = senderLookup(senderId);
        const createdAtMs = Number(d.created_at_ms || new Date(String(d.created_at)).getTime());
        const rA = Array.isArray(d.reactions_a) ? (d.reactions_a as string[]) : [];
        const rB = Array.isArray(d.reactions_b) ? (d.reactions_b as string[]) : [];
        const isOwn = senderId === myUid;
        const decoded = decodeMessageContent(String(d.content || ''));

        list.push({
          id: String(d.id),
          roomId: room.id,
          userA: String(d.user_a || userA),
          userB: String(d.user_b || userB),
          senderId,
          senderName: sender?.username || 'user',
          senderDisplayName: sender?.displayName || 'User',
          senderColor: sender?.avatarColor || '#2563EB',
          senderAvatarUrl: sender?.avatarUrl ?? null,
          content: decoded.content,
          imageUrl: typeof d.image_url === 'string' ? d.image_url : null,
          audioUrl: typeof d.audio_url === 'string' ? d.audio_url : null,
          audioDurationMs: typeof d.audio_duration_ms === 'number' ? d.audio_duration_ms : null,
          replyToId: typeof d.reply_to_id === 'string' ? d.reply_to_id : null,
          replyTo: (d.reply_to as ReplySnippet | null | undefined) ?? null,
          viewOnce: Boolean(d.view_once),
          viewOnceConsumed: Boolean(d.view_once_consumed),
          expiresAt: expiresAtMs,
          deliveredAt: isOwn && otherDeliveredAt >= createdAtMs ? otherDeliveredAt : null,
          seenAt: isOwn && otherSeenAt >= createdAtMs ? otherSeenAt : null,
          editedAt: decoded.editedAt,
          stickerId: decoded.stickerId,
          forwarded: decoded.forwarded,
          pollId: decoded.pollId,
          storyReply: decoded.storyReply,
          reactionsA: rA,
          reactionsB: rB,
          reactions: buildReactionList(String(d.user_a || userA), String(d.user_b || userB), rA, rB),
          createdAt: createdAtMs,
        });
      }
      onMessages(list);
    } catch {
      // Ignore
    }
  }

  void fetchMsgs();
  const timer = window.setInterval(fetchMsgs, 2000);

  return () => {
    active = false;
    window.clearInterval(timer);
  };
}

export async function sendMessageToRoom(params: {
  room: Room;
  myUid: string;
  content: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  audioDurationMs?: number | null;
  replyTo?: ReplySnippet | null;
  viewOnce?: boolean;
  disappearAfterMs?: number | null;
  stickerId?: string | null;
  forwarded?: boolean;
  storyReply?: StoryReplyRef | null;
}): Promise<void> {
  const userA = params.room.userA;
  const userB = params.room.userB;
  if (!userA || !userB) throw new Error('Invalid room participants.');
  const trimmed = params.content.trim().slice(0, 1800);
  if (!trimmed && !params.imageUrl && !params.audioUrl && !params.stickerId) return;

  const now = Date.now();
  const isViewOnce = Boolean(params.viewOnce);
  const messageId = `msg_${Math.random().toString(36).slice(2)}_${now}`;
  const expiresAtMs =
    params.disappearAfterMs && params.disappearAfterMs > 0 ? now + params.disappearAfterMs : null;

  const encodedContent = isViewOnce
    ? ''
    : encodeMessageContent({
        content: trimmed,
        forwarded: params.forwarded,
        stickerId: params.stickerId,
        storyReply: params.storyReply,
      });

  const safeReply = params.replyTo
    ? {
        id: params.replyTo.id,
        senderDisplayName: params.replyTo.senderDisplayName.slice(0, 40),
        content: formatReadableMessagePreview(params.replyTo.content).slice(0, 300),
        hasImage: Boolean(params.replyTo.hasImage),
        hasAudio: Boolean(params.replyTo.hasAudio),
      }
    : null;

  const { error: insertError } = await supabase.from('messages').insert({
    id: messageId,
    room_id: params.room.id,
    user_a: userA,
    user_b: userB,
    sender_id: params.myUid,
    content: encodedContent,
    image_url: isViewOnce ? null : (params.imageUrl ?? null),
    audio_url: isViewOnce ? null : (params.audioUrl ?? null),
    audio_duration_ms: params.audioDurationMs ?? null,
    reply_to_id: safeReply?.id ?? null,
    reply_to: safeReply,
    view_once: isViewOnce,
    view_once_consumed: false,
    expires_at_ms: expiresAtMs,
    reactions_a: [],
    reactions_b: [],
    created_at_ms: now,
  });

  if (insertError) {
    throw new Error(insertError.message || 'Could not send message.');
  }

  const roomCursorField =
    params.myUid === userA
      ? { user_a_last_seen_at: now, user_a_last_delivered_at: now, typing_user_a_until: 0 }
      : { user_b_last_seen_at: now, user_b_last_delivered_at: now, typing_user_b_until: 0 };

  const { error: roomError } = await supabase
    .from('rooms')
    .update({ ...roomCursorField, last_message_at: now, updated_at: new Date().toISOString() })
    .eq('id', params.room.id);

  if (roomError) {
    console.warn('Room metadata update failed:', roomError.message);
  }
}

export async function toggleMessageReaction(
  room: Room,
  message: ChatMessage,
  myUid: string,
  emoji: string,
): Promise<void> {
  if (!ALLOWED_REACTION_EMOJIS.includes(emoji as (typeof ALLOWED_REACTION_EMOJIS)[number])) return;
  const isUserA = myUid === room.userA;
  const current = isUserA ? (message.reactionsA ?? []) : (message.reactionsB ?? []);
  const exists = current.includes(emoji);
  const next = exists ? current.filter((e) => e !== emoji) : [...current, emoji].slice(0, 6);
  const field = isUserA ? 'reactions_a' : 'reactions_b';

  await supabase
    .from('messages')
    .update({ [field]: next, updated_at: new Date().toISOString() })
    .eq('id', message.id);
}

export async function deleteMessageFromRoom(_roomId: string, messageId: string): Promise<void> {
  const { error } = await supabase.from('messages').delete().eq('id', messageId);
  if (error) {
    throw new Error(error.message || 'Could not unsend message.');
  }
}

export async function editMessageInRoom(params: {
  roomId: string;
  message: ChatMessage;
  myUid: string;
  newContent: string;
}): Promise<void> {
  if (params.message.senderId !== params.myUid) {
    throw new Error('You can only edit your own messages.');
  }
  if (Date.now() - params.message.createdAt > 15 * 60 * 1000) {
    throw new Error('Messages can only be edited within 15 minutes.');
  }
  const clean = params.newContent.trim().slice(0, 1800);
  if (!clean) {
    throw new Error('Message text cannot be empty.');
  }
  const encoded = encodeMessageContent({
    content: clean,
    forwarded: params.message.forwarded,
    storyReply: params.message.storyReply,
    editedAt: Date.now(),
  });
  const { error } = await supabase
    .from('messages')
    .update({ content: encoded, updated_at: new Date().toISOString() })
    .eq('id', params.message.id)
    .eq('room_id', params.roomId)
    .eq('sender_id', params.myUid);

  if (error) {
    throw new Error(error.message || 'Could not edit message.');
  }
}

export async function openAndBurnViewOnceSnap(
  _roomId: string,
  messageId: string,
): Promise<{ dataUrl: string | null; content: string }> {
  const { data } = await supabase.from('messages').select('*').eq('id', messageId).single();
  if (!data) {
    throw new Error('This view-once snap has already been opened or expired.');
  }

  await supabase
    .from('messages')
    .update({ view_once_consumed: true, updated_at: new Date().toISOString() })
    .eq('id', messageId);

  return {
    dataUrl: typeof data.image_url === 'string' ? data.image_url : null,
    content: typeof data.content === 'string' ? data.content : '',
  };
}

export async function updateRoomActivityCursor(params: {
  room: Room;
  myUid: string;
  deliveredAtMs?: number;
  seenAtMs?: number;
  typingUntilMs?: number;
}): Promise<void> {
  const isUserA = params.myUid === params.room.userA;
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (params.deliveredAtMs !== undefined) {
    patch[isUserA ? 'user_a_last_delivered_at' : 'user_b_last_delivered_at'] = params.deliveredAtMs;
  }
  if (params.seenAtMs !== undefined) {
    patch[isUserA ? 'user_a_last_seen_at' : 'user_b_last_seen_at'] = params.seenAtMs;
  }
  if (params.typingUntilMs !== undefined) {
    patch[isUserA ? 'typing_user_a_until' : 'typing_user_b_until'] = params.typingUntilMs;
  }
  try {
    await supabase.from('rooms').update(patch).eq('id', params.room.id);
  } catch {
    // Ignore
  }
}

export async function loadUserProfileData(params: {
  targetUserId: string;
  myUid: string;
  myRooms: Room[];
  incomingBySenderId: Map<string, FriendRequestItem>;
  outgoingByReceiverId: Map<string, FriendRequestItem>;
}): Promise<UserProfileData> {
  const isSelf = params.targetUserId === params.myUid;
  const followRowId = `follow__${params.myUid}__${params.targetUserId}`;

  const [targetUser, followersRes, followingRes, isFollowingRes] = await Promise.all([
    fetchPublicUser(params.targetUserId),
    supabase
      .from('friend_requests')
      .select('sender_id', { count: 'exact', head: true })
      .eq('receiver_id', params.targetUserId)
      .eq('status', 'following'),
    supabase
      .from('friend_requests')
      .select('receiver_id', { count: 'exact', head: true })
      .eq('sender_id', params.targetUserId)
      .eq('status', 'following'),
    !isSelf
      ? supabase
          .from('friend_requests')
          .select('id')
          .eq('id', followRowId)
          .eq('status', 'following')
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (!targetUser) {
    throw new Error('User not found.');
  }

  const myFriends = params.myRooms
    .map((r) => r.otherUser)
    .filter((u): u is PublicUser => Boolean(u));

  let relationship: RelationshipStatus = 'none';
  let requestId: string | undefined;
  let roomId: string | undefined;

  if (!isSelf) {
    const existingRoom = params.myRooms.find((r) => r.otherUser?.id === params.targetUserId);
    if (existingRoom) {
      relationship = 'accepted';
      roomId = existingRoom.id;
    } else {
      const incoming = params.incomingBySenderId.get(params.targetUserId);
      if (incoming) {
        relationship = 'pending_received';
        requestId = incoming.id;
      } else {
        const outgoing = params.outgoingByReceiverId.get(params.targetUserId);
        if (outgoing) {
          relationship = 'pending_sent';
          requestId = outgoing.id;
        }
      }
    }
  }

  const sharedImages: SharedProfileImage[] = [];
  const followersCount = followersRes.count ?? 0;
  const followingCount = followingRes.count ?? 0;
  const isFollowing = Boolean(isFollowingRes.data);

  return {
    user: {
      ...targetUser,
      followersCount,
      followingCount,
    },
    friendsCount: isSelf ? myFriends.length : (targetUser.friendsCount ?? 0),
    friends: isSelf ? myFriends : [],
    sharedImagesCount: sharedImages.length,
    sharedImages,
    isSelf,
    relationship,
    requestId,
    roomId,
    followersCount,
    followingCount,
    isFollowing,
  };
}

export async function toggleFollowUser(
  myUid: string,
  targetUid: string,
  shouldFollow: boolean,
): Promise<{ isFollowing: boolean }> {
  const followId = `follow__${myUid}__${targetUid}`;
  if (shouldFollow) {
    const { error } = await supabase.from('friend_requests').upsert({
      id: followId,
      sender_id: myUid,
      receiver_id: targetUid,
      status: 'following',
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { isFollowing: true };
  } else {
    const { error } = await supabase.from('friend_requests').delete().eq('id', followId);
    if (error) throw new Error(error.message);
    return { isFollowing: false };
  }
}

export async function fetchUsersByIds(userIds: string[]): Promise<PublicUser[]> {
  if (userIds.length === 0) return [];
  const unique = Array.from(new Set(userIds)).slice(0, 50);
  const { data } = await supabase
    .from('public_users')
    .select('*')
    .in('id', unique);
  if (!data) return [];
  return data.map(mapPublicUserRow);
}

export async function fetchFollowersList(userId: string): Promise<PublicUser[]> {
  const { data } = await supabase
    .from('friend_requests')
    .select('sender_id')
    .eq('receiver_id', userId)
    .eq('status', 'following');
  if (!data || data.length === 0) return [];
  const uids = data.map((d) => String(d.sender_id)).filter(Boolean);
  return await fetchUsersByIds(uids);
}

export async function fetchFollowingList(userId: string): Promise<PublicUser[]> {
  const { data } = await supabase
    .from('friend_requests')
    .select('receiver_id')
    .eq('sender_id', userId)
    .eq('status', 'following');
  if (!data || data.length === 0) return [];
  const uids = data.map((d) => String(d.receiver_id)).filter(Boolean);
  return await fetchUsersByIds(uids);
}

// ---------- 1. Status Notes & 24h Stories ----------

export async function updateMyStatusNote(uid: string, note: string): Promise<void> {
  const clean = note.trim().slice(0, 60);
  const expiresAtMs = clean ? Date.now() + 24 * 60 * 60 * 1000 : 0;
  await supabase
    .from('public_users')
    .update({
      status_note: clean,
      status_note_expires_at: expiresAtMs,
      updated_at: new Date().toISOString(),
    })
    .eq('id', uid);
}

export async function createStory(params: {
  authorId: string;
  friendIds: string[];
  imageUrl: string;
  caption: string;
  closeFriendsOnly?: boolean;
}): Promise<string> {
  const viewerIds = Array.from(
    new Set([params.authorId, ...params.friendIds.filter((id) => id && id !== params.authorId)]),
  ).slice(0, 500);
  const storyId = `story_${Math.random().toString(36).slice(2)}_${Date.now()}`;
  const now = Date.now();
  const expiresAtMs = now + 24 * 60 * 60 * 1000;
  const caption = encodeStoryCaption(params.caption, Boolean(params.closeFriendsOnly));

  const { error } = await supabase.from('stories').insert({
    id: storyId,
    author_id: params.authorId,
    viewer_ids: viewerIds,
    image_url: params.imageUrl,
    caption,
    created_at_ms: now,
    expires_at_ms: expiresAtMs,
  });
  if (error) {
    throw new Error(error.message || 'Could not publish story.');
  }
  return storyId;
}

export function subscribeStories(
  myUid: string,
  onStories: (stories: StoryItem[]) => void,
): Unsubscribe {
  let active = true;

  async function fetchSt() {
    try {
      const { data } = await supabase
        .from('stories')
        .select('*')
        .contains('viewer_ids', [myUid]);

      if (!active || !data) return;

      const now = Date.now();
      const list: StoryItem[] = [];
      for (const d of data) {
        const expiresAtMs = Number(d.expires_at_ms || 0);
        if (expiresAtMs <= now) {
          void supabase.from('stories').delete().eq('id', d.id);
          continue;
        }
        const decodedCap = decodeStoryCaption(String(d.caption || ''));
        list.push({
          id: String(d.id),
          authorId: String(d.author_id),
          viewerIds: Array.isArray(d.viewer_ids) ? (d.viewer_ids as string[]) : [],
          imageUrl: String(d.image_url || ''),
          caption: decodedCap.caption,
          closeFriendsOnly: decodedCap.closeFriendsOnly,
          createdAtMs: Number(d.created_at_ms || 0),
          expiresAtMs,
        });
      }
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      onStories(list);
    } catch {
      // Ignore
    }
  }

  void fetchSt();
  const timer = window.setInterval(fetchSt, 5000);

  return () => {
    active = false;
    window.clearInterval(timer);
  };
}

export async function markStoryViewed(
  storyId: string,
  viewerId: string,
  authorId?: string,
): Promise<void> {
  if (!storyId || !viewerId || !authorId || auth.currentUser?.uid !== viewerId) return;
  const viewId = `${storyId}__${viewerId}`;
  try {
    const ref = doc(db, 'storyViews', viewId);
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      id: viewId,
      storyId,
      authorId,
      viewerId,
      viewedAtMs: Date.now(),
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking view receipt write
  }
}

export async function fetchStoryViews(storyId: string, authorId?: string): Promise<StoryViewItem[]> {
  if (!storyId || !authorId || auth.currentUser?.uid !== authorId) return [];
  try {
    const q = query(
      collection(db, 'storyViews'),
      where('storyId', '==', storyId),
      where('authorId', '==', authorId),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          viewerId: String(data.viewerId || ''),
          viewedAt: Number(data.viewedAtMs || 0),
        };
      })
      .filter((v) => Boolean(v.viewerId))
      .sort((a, b) => b.viewedAt - a.viewedAt);
  } catch {
    return [];
  }
}

export const STORY_REACTION_EMOJIS = ['❤️', '🔥', '😂', '😮', '😍', '👏'] as const;

export async function toggleStoryReaction(params: {
  storyId: string;
  authorId: string;
  myUid: string;
  emoji: string;
}): Promise<void> {
  if (!STORY_REACTION_EMOJIS.includes(params.emoji as (typeof STORY_REACTION_EMOJIS)[number])) return;
  if (auth.currentUser?.uid !== params.myUid) return;
  const reactionId = `${params.storyId}__${params.myUid}`;
  const path = `storyReactions/${reactionId}`;
  const ref = doc(db, 'storyReactions', reactionId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const currentEmoji = existingSnap.data()?.emoji;
      if (currentEmoji === params.emoji) {
        await deleteDoc(ref);
        return;
      }
      await updateDoc(ref, {
        emoji: params.emoji,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: reactionId,
        storyId: params.storyId,
        authorId: params.authorId,
        userId: params.myUid,
        emoji: params.emoji,
        updatedAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeStoryReactions(params: {
  storyId: string;
  authorId: string;
  myUid: string;
  onReactions: (reactions: StoryReactionItem[]) => void;
}): Unsubscribe {
  if (!params.storyId || !params.myUid || auth.currentUser?.uid !== params.myUid) {
    params.onReactions([]);
    return () => {};
  }
  const isAuthor = params.authorId === params.myUid;
  const q = isAuthor
    ? query(
        collection(db, 'storyReactions'),
        where('storyId', '==', params.storyId),
        where('authorId', '==', params.myUid),
      )
    : query(
        collection(db, 'storyReactions'),
        where('storyId', '==', params.storyId),
        where('userId', '==', params.myUid),
      );

  return onSnapshot(
    q,
    (snap) => {
      const list: StoryReactionItem[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            storyId: String(data.storyId || ''),
            authorId: String(data.authorId || ''),
            userId: String(data.userId || ''),
            emoji: String(data.emoji || ''),
            updatedAtMs: Number(data.updatedAtMs || Date.now()),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      params.onReactions(list);
    },
    () => {
      params.onReactions([]);
    },
  );
}

export async function sendStoryReplyToFriend(params: {
  myUid: string;
  friendUser: PublicUser;
  storyId: string;
  storyCaption: string;
  replyText: string;
}): Promise<string> {
  const cleanReply = params.replyText.trim().slice(0, 1500);
  if (!cleanReply) {
    throw new Error('Please write a reply first.');
  }
  const { pairId, userA, userB } = getPairInfo(params.myUid, params.friendUser.id);
  const now = Date.now();

  const { data: existingRoom } = await supabase
    .from('rooms')
    .select('*')
    .eq('id', pairId)
    .maybeSingle();

  if (!existingRoom) {
    await supabase.from('rooms').upsert({
      id: pairId,
      type: 'dm',
      user_a: userA,
      user_b: userB,
      created_by: params.myUid,
      user_a_last_delivered_at: now,
      user_a_last_seen_at: now,
      user_b_last_delivered_at: now,
      user_b_last_seen_at: now,
      typing_user_a_until: 0,
      typing_user_b_until: 0,
      last_message_at: now,
    });
  }

  const roomObj: Room = {
    id: pairId,
    name: params.friendUser.displayName,
    slug: `@${params.friendUser.username}`,
    description: `@${params.friendUser.username}`,
    type: 'dm',
    createdBy: params.myUid,
    createdAt: now,
    userA,
    userB,
  };

  await sendMessageToRoom({
    room: roomObj,
    myUid: params.myUid,
    content: cleanReply,
    storyReply: {
      storyId: params.storyId,
      caption: params.storyCaption.slice(0, 80),
    },
  });

  return pairId;
}

export async function deleteStory(storyId: string): Promise<void> {
  await supabase.from('stories').delete().eq('id', storyId);
}

// ---------- 2. Daily Streak Helper & Chat Preferences ----------

function toLocalDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeChatStreak(messages: ChatMessage[], uidA: string, uidB: string): number {
  if (!uidA || !uidB || messages.length === 0) return 0;
  const daysA = new Set<string>();
  const daysB = new Set<string>();
  for (const m of messages) {
    const dayKey = toLocalDayKey(m.createdAt);
    if (m.senderId === uidA) daysA.add(dayKey);
    else if (m.senderId === uidB) daysB.add(dayKey);
  }
  const mutualDays = new Set<string>();
  for (const day of daysA) {
    if (daysB.has(day)) mutualDays.add(day);
  }
  if (mutualDays.size === 0) return 0;

  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  const todayKey = toLocalDayKey(cursor.getTime());
  if (!mutualDays.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    const yesterdayKey = toLocalDayKey(cursor.getTime());
    if (!mutualDays.has(yesterdayKey)) return 0;
  }

  let streak = 0;
  while (mutualDays.has(toLocalDayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// ---------- 2. Chat Preferences & Themes ----------

const CHAT_PREFS_STORAGE_KEY = 'forus_chat_prefs_v1';

export function subscribeChatPrefs(
  myUid: string,
  onChange: (prefsByRoomId: Record<string, ChatPref>) => void,
): Unsubscribe {
  if (!myUid) {
    onChange({});
    return () => {};
  }

  const loadPrefs = () => {
    try {
      const raw = localStorage.getItem(`${CHAT_PREFS_STORAGE_KEY}_${myUid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ChatPref>;
        onChange(parsed);
        return;
      }
    } catch {}
    onChange({});
  };

  loadPrefs();

  const handleStorage = (e: StorageEvent) => {
    if (e.key === `${CHAT_PREFS_STORAGE_KEY}_${myUid}`) {
      loadPrefs();
    }
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}

export async function upsertChatPref(params: {
  myUid: string;
  roomId: string;
  current?: ChatPref;
  patch: Partial<Pick<ChatPref, 'pinned' | 'theme' | 'wallpaperUrl' | 'mutedUntilMs' | 'clearedAtMs' | 'lastSeenAtMs'>>;
}): Promise<void> {
  if (!params.myUid || !params.roomId) return;
  try {
    const storageKey = `${CHAT_PREFS_STORAGE_KEY}_${params.myUid}`;
    const raw = localStorage.getItem(storageKey);
    const allPrefs = (raw ? JSON.parse(raw) : {}) as Record<string, ChatPref>;

    const existing = allPrefs[params.roomId] || params.current || {
      roomId: params.roomId,
      pinned: false,
      theme: 'default',
      wallpaperUrl: null,
      mutedUntilMs: 0,
      clearedAtMs: 0,
      lastSeenAtMs: Date.now(),
      updatedAt: Date.now(),
    };

    const updated: ChatPref = {
      ...existing,
      ...params.patch,
      updatedAt: Date.now(),
    };

    allPrefs[params.roomId] = updated;
    localStorage.setItem(storageKey, JSON.stringify(allPrefs));
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey }));
  } catch (err) {
    console.error('Failed to save chat pref:', err);
    throw err;
  }
}

// ---------- 3. Saved / Starred Messages ----------

const SAVED_MESSAGES_STORAGE_KEY = 'forus_saved_messages_v1';

export function subscribeSavedMessages(
  myUid: string,
  onChange: (items: SavedMessageItem[]) => void,
): Unsubscribe {
  if (!myUid) {
    onChange([]);
    return () => {};
  }

  const loadSaved = () => {
    try {
      const raw = localStorage.getItem(`${SAVED_MESSAGES_STORAGE_KEY}_${myUid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedMessageItem[];
        onChange(parsed);
        return;
      }
    } catch {}
    onChange([]);
  };

  loadSaved();

  const handleStorage = (e: StorageEvent) => {
    if (e.key === `${SAVED_MESSAGES_STORAGE_KEY}_${myUid}`) {
      loadSaved();
    }
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}

export async function saveMessageBookmark(params: {
  myUid: string;
  roomName: string;
  message: ChatMessage;
}): Promise<void> {
  if (!params.myUid || !params.message) return;
  try {
    const storageKey = `${SAVED_MESSAGES_STORAGE_KEY}_${params.myUid}`;
    const raw = localStorage.getItem(storageKey);
    const list = (raw ? JSON.parse(raw) : []) as SavedMessageItem[];

    if (list.some((item) => item.id === params.message.id)) return;

    const newItem: SavedMessageItem = {
      id: params.message.id,
      roomId: params.message.roomId,
      roomName: params.roomName,
      senderDisplayName: params.message.senderDisplayName,
      senderUsername: params.message.senderName,
      content: formatReadableMessagePreview(params.message.content),
      imageUrl: params.message.imageUrl,
      audioUrl: params.message.audioUrl,
      createdAtMs: params.message.createdAt,
      savedAt: Date.now(),
    };

    list.unshift(newItem);
    localStorage.setItem(storageKey, JSON.stringify(list));
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey }));
  } catch (err) {
    console.error('Failed to save bookmark:', err);
    throw err;
  }
}

export async function removeSavedMessage(myUid: string, messageId: string): Promise<void> {
  if (!myUid || !messageId) return;
  try {
    const storageKey = `${SAVED_MESSAGES_STORAGE_KEY}_${myUid}`;
    const raw = localStorage.getItem(storageKey);
    const list = (raw ? JSON.parse(raw) : []) as SavedMessageItem[];

    const filtered = list.filter((item) => item.id !== messageId);
    localStorage.setItem(storageKey, JSON.stringify(filtered));
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey }));
  } catch (err) {
    console.error('Failed to remove bookmark:', err);
    throw err;
  }
}

// ---------- 4. Friends-Only Group Chats ----------

const groupRefreshersByUid = new Map<string, Set<() => Promise<void>>>();
const groupMessageRefreshersByGroupId = new Map<string, Set<() => Promise<void>>>();

async function refreshGroupListenersForUsers(uids?: string[]) {
  const tasks: Promise<void>[] = [];
  if (uids && uids.length > 0) {
    const seen = new Set<() => Promise<void>>();
    for (const uid of uids) {
      const set = groupRefreshersByUid.get(uid);
      if (!set) continue;
      for (const fn of set) {
        if (!seen.has(fn)) {
          seen.add(fn);
          tasks.push(fn());
        }
      }
    }
  } else {
    for (const set of groupRefreshersByUid.values()) {
      for (const fn of set) {
        tasks.push(fn());
      }
    }
  }
  await Promise.allSettled(tasks);
}

async function refreshGroupMessages(groupId: string) {
  const set = groupMessageRefreshersByGroupId.get(groupId);
  if (!set || set.size === 0) return;
  await Promise.allSettled(Array.from(set).map((fn) => fn()));
}

function mapGroupRow(d: Record<string, unknown>): GroupChat {
  return {
    id: String(d.id),
    name: String(d.name || 'Group'),
    avatarColor: String(d.avatar_color || '#2563EB'),
    createdBy: String(d.created_by || ''),
    memberIds: Array.isArray(d.member_ids) ? (d.member_ids as string[]) : [],
    typingUid: typeof d.typing_uid === 'string' ? d.typing_uid : null,
    typingName: typeof d.typing_name === 'string' ? d.typing_name : null,
    typingUntilMs: Number(d.typing_until || 0),
    lastMessageAtMs: Number(d.last_message_at || 0),
    createdAt: d.created_at ? new Date(String(d.created_at)).getTime() : Date.now(),
  };
}

function buildGroupReactionList(reactionsByUser: Record<string, string[]>): MessageReaction[] {
  const byEmoji = new Map<string, string[]>();
  for (const [uid, emojis] of Object.entries(reactionsByUser)) {
    if (!Array.isArray(emojis)) continue;
    for (const emoji of emojis) {
      const existing = byEmoji.get(emoji) ?? [];
      if (!existing.includes(uid)) {
        byEmoji.set(emoji, [...existing, uid]);
      }
    }
  }
  return Array.from(byEmoji.entries()).map(([emoji, userIds]) => ({ emoji, userIds }));
}

export function subscribeUserGroups(
  myUid: string,
  onChange: (groups: GroupChat[]) => void,
): Unsubscribe {
  if (!myUid) {
    onChange([]);
    return () => {};
  }

  let active = true;

  async function fetchGroups() {
    try {
      const { data, error } = await supabase
        .from('groups')
        .select('*')
        .contains('member_ids', [myUid]);

      if (!active || error || !data) return;

      const list = data
        .map((row) => mapGroupRow(row as Record<string, unknown>))
        .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs || a.name.localeCompare(b.name));

      onChange(list);
    } catch {
      // Ignore transient network errors
    }
  }

  let set = groupRefreshersByUid.get(myUid);
  if (!set) {
    set = new Set();
    groupRefreshersByUid.set(myUid, set);
  }
  set.add(fetchGroups);

  void fetchGroups();
  const timer = window.setInterval(fetchGroups, 3000);

  return () => {
    active = false;
    window.clearInterval(timer);
    const currentSet = groupRefreshersByUid.get(myUid);
    if (currentSet) {
      currentSet.delete(fetchGroups);
      if (currentSet.size === 0) groupRefreshersByUid.delete(myUid);
    }
  };
}

export async function createGroup(params: {
  name: string;
  creatorUid: string;
  memberUids: string[];
}): Promise<GroupChat> {
  const cleanName = params.name.trim().slice(0, 40);
  if (cleanName.length < 2) {
    throw new Error('Group name must be at least 2 characters.');
  }
  const memberIds = Array.from(
    new Set([params.creatorUid, ...params.memberUids.filter(Boolean)]),
  ).slice(0, 30);
  if (memberIds.length < 2) {
    throw new Error('Select at least 1 friend to create a group.');
  }

  const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const avatarColor = pickAvatarColor(groupId);
  const now = Date.now();
  const isoNow = new Date(now).toISOString();

  const { data, error } = await supabase
    .from('groups')
    .insert({
      id: groupId,
      name: cleanName,
      avatar_color: avatarColor,
      created_by: params.creatorUid,
      member_ids: memberIds,
      typing_uid: null,
      typing_name: null,
      typing_until: 0,
      last_message_at: now,
      created_at: isoNow,
      updated_at: isoNow,
    })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'Could not create group.');
  }

  const created = data
    ? mapGroupRow(data as Record<string, unknown>)
    : {
        id: groupId,
        name: cleanName,
        avatarColor,
        createdBy: params.creatorUid,
        memberIds,
        typingUid: null,
        typingName: null,
        typingUntilMs: 0,
        lastMessageAtMs: now,
        createdAt: now,
      };

  await refreshGroupListenersForUsers(memberIds);
  return created;
}

export async function updateGroupMembers(params: {
  groupId: string;
  name: string;
  creatorUid: string;
  memberUids: string[];
}): Promise<void> {
  const cleanName = params.name.trim().slice(0, 40);
  if (cleanName.length < 2) {
    throw new Error('Group name must be at least 2 characters.');
  }
  const memberIds = Array.from(
    new Set([params.creatorUid, ...params.memberUids.filter(Boolean)]),
  ).slice(0, 30);
  if (memberIds.length < 2) {
    throw new Error('Group must have at least 2 members.');
  }

  const { error } = await supabase
    .from('groups')
    .update({
      name: cleanName,
      member_ids: memberIds,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.groupId);

  if (error) {
    throw new Error(error.message || 'Could not update group.');
  }

  await refreshGroupListenersForUsers();
}

export async function leaveGroup(
  groupId: string,
  myUid: string,
  currentMemberIds: string[],
): Promise<void> {
  const nextMembers = currentMemberIds.filter((id) => id !== myUid);
  if (nextMembers.length < 2) {
    throw new Error('Minimum 2 members required to keep a group active.');
  }

  const { error } = await supabase
    .from('groups')
    .update({
      member_ids: nextMembers,
      updated_at: new Date().toISOString(),
    })
    .eq('id', groupId);

  if (error) {
    throw new Error(error.message || 'Could not leave group.');
  }

  await refreshGroupListenersForUsers();
}

export async function deleteGroup(groupId: string): Promise<void> {
  await supabase.from('group_messages').delete().eq('group_id', groupId);
  const { error } = await supabase.from('groups').delete().eq('id', groupId);
  if (error) {
    throw new Error(error.message || 'Could not delete group.');
  }
  await refreshGroupListenersForUsers();
}

export async function updateGroupTypingCursor(params: {
  groupId: string;
  myUid: string;
  displayName: string;
  typingUntilMs: number;
}): Promise<void> {
  try {
    const isTyping = params.typingUntilMs > 0;
    await supabase
      .from('groups')
      .update({
        typing_uid: isTyping ? params.myUid : null,
        typing_name: isTyping ? params.displayName.slice(0, 40) : null,
        typing_until: params.typingUntilMs,
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.groupId);
  } catch {
    // Ignore transient typing cursor errors
  }
}

export function subscribeGroupMessages(
  groupId: string,
  _myUid: string,
  senderLookup: (senderId: string) => PublicUser | undefined,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  if (!groupId) {
    onMessages([]);
    return () => {};
  }

  let active = true;

  async function fetchGroupMsgs() {
    try {
      const { data, error } = await supabase
        .from('group_messages')
        .select('*')
        .eq('group_id', groupId)
        .order('created_at_ms', { ascending: true });

      if (!active || error || !data) return;

      const now = Date.now();
      const list: ChatMessage[] = [];
      for (const d of data) {
        const expiresAtMs = typeof d.expires_at_ms === 'number' ? d.expires_at_ms : null;
        if (expiresAtMs && expiresAtMs <= now) {
          void supabase.from('group_messages').delete().eq('id', d.id);
          continue;
        }
        const senderId = String(d.sender_id);
        const sender = senderLookup(senderId);
        const createdAtMs = Number(
          d.created_at_ms || new Date(String(d.created_at)).getTime(),
        );
        const reactionsByUser =
          d.reactions_by_user && typeof d.reactions_by_user === 'object'
            ? (d.reactions_by_user as Record<string, string[]>)
            : {};

        const decoded = decodeMessageContent(String(d.content || ''));

        list.push({
          id: String(d.id),
          roomId: groupId,
          groupId,
          memberIds: Array.isArray(d.member_ids) ? (d.member_ids as string[]) : [],
          senderId,
          senderName: sender?.username || 'user',
          senderDisplayName: sender?.displayName || 'User',
          senderColor: sender?.avatarColor || '#2563EB',
          senderAvatarUrl: sender?.avatarUrl ?? null,
          content: decoded.content,
          imageUrl: typeof d.image_url === 'string' ? d.image_url : null,
          audioUrl: typeof d.audio_url === 'string' ? d.audio_url : null,
          audioDurationMs: typeof d.audio_duration_ms === 'number' ? d.audio_duration_ms : null,
          replyToId: typeof d.reply_to_id === 'string' ? d.reply_to_id : null,
          replyTo: (d.reply_to as ReplySnippet | null | undefined) ?? null,
          expiresAt: expiresAtMs,
          editedAt: decoded.editedAt,
          stickerId: decoded.stickerId,
          forwarded: decoded.forwarded,
          pollId: decoded.pollId,
          storyReply: decoded.storyReply,
          reactionsByUser,
          reactions: buildGroupReactionList(reactionsByUser),
          createdAt: createdAtMs,
        });
      }
      onMessages(list);
    } catch {
      // Ignore transient polling errors
    }
  }

  let set = groupMessageRefreshersByGroupId.get(groupId);
  if (!set) {
    set = new Set();
    groupMessageRefreshersByGroupId.set(groupId, set);
  }
  set.add(fetchGroupMsgs);

  void fetchGroupMsgs();
  const timer = window.setInterval(fetchGroupMsgs, 2000);

  return () => {
    active = false;
    window.clearInterval(timer);
    const currentSet = groupMessageRefreshersByGroupId.get(groupId);
    if (currentSet) {
      currentSet.delete(fetchGroupMsgs);
      if (currentSet.size === 0) groupMessageRefreshersByGroupId.delete(groupId);
    }
  };
}

export async function sendMessageToGroup(params: {
  group: GroupChat;
  myUid: string;
  content: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  audioDurationMs?: number | null;
  replyTo?: ReplySnippet | null;
  disappearAfterMs?: number | null;
  stickerId?: string | null;
  forwarded?: boolean;
  pollId?: string | null;
}): Promise<void> {
  const trimmed = params.content.trim().slice(0, 1800);
  if (!trimmed && !params.imageUrl && !params.audioUrl && !params.stickerId && !params.pollId) return;

  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const messageId = `gmsg_${Math.random().toString(36).slice(2)}_${now}`;
  const expiresAtMs =
    params.disappearAfterMs && params.disappearAfterMs > 0
      ? now + params.disappearAfterMs
      : null;

  const encodedContent = encodeMessageContent({
    content: trimmed,
    forwarded: params.forwarded,
    stickerId: params.stickerId,
    pollId: params.pollId,
  });

  const safeReply = params.replyTo
    ? {
        id: params.replyTo.id,
        senderDisplayName: params.replyTo.senderDisplayName.slice(0, 40),
        content: formatReadableMessagePreview(params.replyTo.content).slice(0, 300),
        hasImage: Boolean(params.replyTo.hasImage),
        hasAudio: Boolean(params.replyTo.hasAudio),
      }
    : null;

  const { error: insertError } = await supabase.from('group_messages').insert({
    id: messageId,
    group_id: params.group.id,
    member_ids: params.group.memberIds,
    sender_id: params.myUid,
    content: encodedContent,
    image_url: params.imageUrl ?? null,
    audio_url: params.audioUrl ?? null,
    audio_duration_ms: params.audioDurationMs ?? null,
    reply_to_id: safeReply?.id ?? null,
    reply_to: safeReply,
    expires_at_ms: expiresAtMs,
    reactions_by_user: {},
    created_at_ms: now,
    created_at: isoNow,
    updated_at: isoNow,
  });

  if (insertError) {
    throw new Error(insertError.message || 'Could not send group message.');
  }

  await supabase
    .from('groups')
    .update({
      last_message_at: now,
      typing_uid: null,
      typing_name: null,
      typing_until: 0,
      updated_at: isoNow,
    })
    .eq('id', params.group.id);

  await Promise.all([
    refreshGroupMessages(params.group.id),
    refreshGroupListenersForUsers(params.group.memberIds),
  ]);
}

export async function toggleGroupMessageReaction(
  groupId: string,
  message: ChatMessage,
  myUid: string,
  emoji: string,
): Promise<void> {
  if (!ALLOWED_REACTION_EMOJIS.includes(emoji as (typeof ALLOWED_REACTION_EMOJIS)[number])) {
    return;
  }
  const currentMap: Record<string, string[]> = { ...(message.reactionsByUser ?? {}) };
  const mine = Array.isArray(currentMap[myUid]) ? currentMap[myUid] : [];
  const exists = mine.includes(emoji);
  const nextMine = exists ? mine.filter((e) => e !== emoji) : [...mine, emoji].slice(0, 6);
  if (nextMine.length === 0) {
    delete currentMap[myUid];
  } else {
    currentMap[myUid] = nextMine;
  }

  await supabase
    .from('group_messages')
    .update({
      reactions_by_user: currentMap,
      updated_at: new Date().toISOString(),
    })
    .eq('id', message.id)
    .eq('group_id', groupId);

  await refreshGroupMessages(groupId);
}

export async function deleteGroupMessage(groupId: string, messageId: string): Promise<void> {
  const { error } = await supabase
    .from('group_messages')
    .delete()
    .eq('id', messageId)
    .eq('group_id', groupId);

  if (error) {
    throw new Error(error.message || 'Could not unsend message.');
  }
  await refreshGroupMessages(groupId);
}

export async function editGroupMessage(params: {
  groupId: string;
  message: ChatMessage;
  myUid: string;
  newContent: string;
}): Promise<void> {
  if (params.message.senderId !== params.myUid) {
    throw new Error('You can only edit your own messages.');
  }
  if (Date.now() - params.message.createdAt > 15 * 60 * 1000) {
    throw new Error('Messages can only be edited within 15 minutes.');
  }
  const clean = params.newContent.trim().slice(0, 1800);
  if (!clean) {
    throw new Error('Message text cannot be empty.');
  }
  const encoded = encodeMessageContent({
    content: clean,
    forwarded: params.message.forwarded,
    editedAt: Date.now(),
  });
  const { error } = await supabase
    .from('group_messages')
    .update({ content: encoded, updated_at: new Date().toISOString() })
    .eq('id', params.message.id)
    .eq('group_id', params.groupId)
    .eq('sender_id', params.myUid);

  if (error) {
    throw new Error(error.message || 'Could not edit group message.');
  }
  await refreshGroupMessages(params.groupId);
}

export async function forwardMessageToTarget(params: {
  myUid: string;
  sourceMessage: ChatMessage;
  targetRoom?: Room;
  targetGroup?: GroupChat;
}): Promise<void> {
  if (params.sourceMessage.viewOnce) {
    throw new Error('View-once snaps cannot be forwarded.');
  }
  if (params.sourceMessage.pollId) {
    throw new Error('Interactive polls cannot be forwarded.');
  }

  const payload = {
    myUid: params.myUid,
    content: params.sourceMessage.content,
    imageUrl: params.sourceMessage.imageUrl ?? null,
    audioUrl: params.sourceMessage.audioUrl ?? null,
    audioDurationMs: params.sourceMessage.audioDurationMs ?? null,
    stickerId: params.sourceMessage.stickerId ?? null,
    forwarded: true,
  };

  if (params.targetRoom) {
    await sendMessageToRoom({
      room: params.targetRoom,
      ...payload,
    });
    return;
  }
  if (params.targetGroup) {
    await sendMessageToGroup({
      group: params.targetGroup,
      ...payload,
    });
    return;
  }
  throw new Error('Select a friend or group to forward to.');
}

// ---------- 4b. Group Polls ----------

export async function createGroupPoll(params: {
  group: GroupChat;
  myUid: string;
  question: string;
  options: string[];
}): Promise<GroupPoll> {
  const cleanQuestion = params.question.trim().slice(0, 180);
  if (cleanQuestion.length < 2) {
    throw new Error('Poll question must be at least 2 characters.');
  }
  const cleanOptions = params.options
    .map((o) => o.trim().slice(0, 80))
    .filter((o) => o.length > 0)
    .slice(0, 5);
  if (cleanOptions.length < 2) {
    throw new Error('Provide at least 2 poll options.');
  }

  const pollId = `poll_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = Date.now();
  const path = `groupPolls/${pollId}`;
  try {
    await setDoc(doc(db, 'groupPolls', pollId), {
      id: pollId,
      groupId: params.group.id,
      creatorId: params.myUid,
      memberIds: params.group.memberIds.slice(0, 30),
      question: cleanQuestion,
      options: cleanOptions,
      votesByUser: {},
      createdAtMs: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  await sendMessageToGroup({
    group: params.group,
    myUid: params.myUid,
    content: cleanQuestion,
    pollId,
  });

  return {
    id: pollId,
    groupId: params.group.id,
    creatorId: params.myUid,
    memberIds: params.group.memberIds,
    question: cleanQuestion,
    options: cleanOptions,
    votesByUser: {},
    createdAtMs: now,
  };
}

export function subscribeGroupPolls(
  groupId: string,
  myUid: string,
  onChange: (pollsById: Record<string, GroupPoll>) => void,
): Unsubscribe {
  if (!groupId || !myUid || auth.currentUser?.uid !== myUid) {
    onChange({});
    return () => {};
  }
  const q = query(
    collection(db, 'groupPolls'),
    where('groupId', '==', groupId),
    where('memberIds', 'array-contains', myUid),
  );
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, GroupPoll> = {};
      for (const d of snap.docs) {
        const data = d.data();
        next[d.id] = {
          id: d.id,
          groupId: String(data.groupId || groupId),
          creatorId: String(data.creatorId || ''),
          memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
          question: String(data.question || ''),
          options: Array.isArray(data.options) ? (data.options as string[]) : [],
          votesByUser:
            data.votesByUser && typeof data.votesByUser === 'object'
              ? (data.votesByUser as Record<string, number>)
              : {},
          createdAtMs: Number(data.createdAtMs || Date.now()),
        };
      }
      onChange(next);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'groupPolls');
    },
  );
}

export async function voteGroupPoll(
  pollId: string,
  myUid: string,
  optionIndex: number,
): Promise<void> {
  if (!pollId || !myUid || auth.currentUser?.uid !== myUid) return;
  const path = `groupPolls/${pollId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'groupPolls', pollId);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data();
      const options = Array.isArray(data.options) ? data.options : [];
      if (optionIndex < 0 || optionIndex >= options.length) return;
      const currentVotes =
        data.votesByUser && typeof data.votesByUser === 'object'
          ? { ...(data.votesByUser as Record<string, number>) }
          : {};
      if (currentVotes[myUid] === optionIndex) {
        delete currentVotes[myUid];
      } else {
        currentVotes[myUid] = optionIndex;
      }
      tx.update(ref, {
        votesByUser: currentVotes,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------- 5. Account Settings, Password & Preferences ----------

export const DEFAULT_USER_SETTINGS: UserSettings = {
  showActivityStatus: true,
  sendReadReceipts: true,
  showTypingIndicator: true,
  allowFriendRequests: true,
  defaultDisappear24h: false,
  enterToSend: true,
  soundEffects: true,
  compactMode: false,
  highContrastBubbles: false,
  reducedMotion: false,
  hideMessagePreview: false,
  themeMode: 'dark',
  notificationTone: 'classic',
  appLockEnabled: false,
  appLockPinHash: null,
  closeFriendIds: [],
  lastSeenChangelogMs: 0,
};

export function getAccountAuthInfo(): {
  email: string | null;
  isSynthetic: boolean;
  isEmailVerified: boolean;
  isPasswordAccount: boolean;
  provider: 'password' | 'google' | 'unknown';
} {
  const user = auth.currentUser;
  const email = user?.email ?? null;
  const isSynthetic = isSyntheticEmail(email);
  const isEmailVerified = Boolean(!isSynthetic && user?.emailVerified);
  const hasPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password'),
  );
  const hasGoogleProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'google.com'),
  );
  if (isSynthetic || hasPasswordProvider) {
    return { email, isSynthetic, isEmailVerified, isPasswordAccount: true, provider: 'password' };
  }
  if (hasGoogleProvider) {
    return { email, isSynthetic, isEmailVerified, isPasswordAccount: false, provider: 'google' };
  }
  return { email, isSynthetic, isEmailVerified, isPasswordAccount: false, provider: 'unknown' };
}

export async function linkOrUpdateAccountEmail(params: {
  uid: string;
  username: string;
  newEmail: string;
  currentPassword?: string;
}): Promise<{
  status: 'linked_and_verification_sent' | 'pending_verification_to_apply';
  email: string;
}> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in to manage your email.');
  }
  const authInfo = getAccountAuthInfo();
  if (!authInfo.isPasswordAccount) {
    throw new Error('Your Google account email is managed directly by Google.');
  }

  const cleanEmail = params.newEmail.trim().toLowerCase();
  if (!isValidEmailAddress(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (isSyntheticEmail(cleanEmail)) {
    throw new Error('Please enter a real personal email address.');
  }
  if (cleanEmail === user.email.toLowerCase()) {
    throw new Error('That email is already linked to your account.');
  }

  try {
    if (params.currentPassword) {
      const credential = EmailAuthProvider.credential(user.email, params.currentPassword);
      await reauthenticateWithCredential(user, credential);
    }

    try {
      await updateEmail(user, cleanEmail);
      await sendEmailVerification(user).catch(() => {});
      await syncFirestoreIdentityRecords({
        uid: params.uid,
        username: params.username,
        email: cleanEmail,
      });
      return { status: 'linked_and_verification_sent', email: cleanEmail };
    } catch (updateErr) {
      const updateCode =
        typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
          ? String((updateErr as { code?: unknown }).code || '')
          : '';
      if (updateCode === 'auth/operation-not-allowed') {
        await verifyBeforeUpdateEmail(user, cleanEmail);
        return { status: 'pending_verification_to_apply', email: cleanEmail };
      }
      throw updateErr;
    }
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('Current password is incorrect.');
    }
    if (code === 'auth/requires-recent-login') {
      throw new Error('Please enter your current password to confirm this change.');
    }
    if (code === 'auth/email-already-in-use') {
      throw new Error('That email is already linked to another ForUs account.');
    }
    if (code === 'auth/invalid-email') {
      throw new Error('Please enter a valid email address.');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Too many attempts. Please wait a moment and try again.');
    }
    throw err instanceof Error ? err : new Error('Could not update email address.');
  }
}

export async function resendCurrentUserEmailVerification(): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email || isSyntheticEmail(user.email)) {
    throw new Error('Please link a real email address first.');
  }
  if (user.emailVerified) {
    throw new Error('Your email is already verified.');
  }
  try {
    await sendEmailVerification(user);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'auth/too-many-requests') {
      throw new Error('Verification email sent recently. Please wait a minute and check your inbox.');
    }
    throw new Error('Could not send verification email right now.');
  }
}

export async function refreshCurrentUserAuthStatus(
  uid: string,
  username: string,
): Promise<ReturnType<typeof getAccountAuthInfo>> {
  const user = auth.currentUser;
  if (user) {
    await reload(user).catch(() => {});
    if (user.email && !isSyntheticEmail(user.email)) {
      await syncFirestoreIdentityRecords({
        uid,
        username,
        email: user.email,
      });
    }
  }
  return getAccountAuthInfo();
}

export async function updateAccountDetails(params: {
  uid: string;
  displayName: string;
  bio: string;
  avatarColor?: string;
  username?: string;
}): Promise<PublicUser> {
  const trimmedName = params.displayName.trim();
  const trimmedBio = params.bio.trim();
  if (trimmedName.length < 2 || trimmedName.length > 32) {
    throw new Error('Display name must be 2 to 32 characters.');
  }
  if (trimmedBio.length > 160) {
    throw new Error('Bio must be 160 characters or fewer.');
  }

  const patch: Record<string, unknown> = {
    display_name: trimmedName,
    bio: trimmedBio,
    updated_at: new Date().toISOString(),
  };

  if (params.avatarColor && /^#[0-9A-Fa-f]{6}$/.test(params.avatarColor)) {
    patch.avatar_color = params.avatarColor;
  }

  if (params.username !== undefined) {
    const authInfo = getAccountAuthInfo();
    const currentProfile = await fetchPublicUser(params.uid);
    const check = validateUsernameInput(params.username);
    if (!check.valid) {
      throw new Error(check.error || 'Invalid username.');
    }
    if (currentProfile && check.clean.toLowerCase() !== currentProfile.username.toLowerCase()) {
      if (authInfo.isPasswordAccount) {
        throw new Error(
          'Your @username is linked to your password login and cannot be renamed directly.',
        );
      }
      const { data: existingUser } = await supabase
        .from('public_users')
        .select('id')
        .eq('username_lower', check.clean.toLowerCase())
        .maybeSingle();

      if (existingUser && existingUser.id !== params.uid) {
        throw new Error('That username is already taken. Try another one.');
      }

      patch.username = check.clean;
      patch.username_lower = check.clean.toLowerCase();

      try {
        await supabase.from('usernames_claim').upsert({
          username_lower: check.clean.toLowerCase(),
          uid: params.uid,
          username: check.clean,
        });
      } catch {
        // Ignore claim table redundancy errors
      }
    }
  }

  const { error } = await supabase
    .from('public_users')
    .update(patch)
    .eq('id', params.uid);

  if (error) {
    throw new Error(error.message || 'Could not update account details.');
  }

  if (auth.currentUser && auth.currentUser.uid === params.uid) {
    await updateProfile(auth.currentUser, { displayName: trimmedName }).catch(() => {});
  }

  const updated = await fetchPublicUser(params.uid);
  if (!updated) throw new Error('Profile not found.');
  return updated;
}

export async function changeUserPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in to change your password.');
  }
  const authInfo = getAccountAuthInfo();
  if (!authInfo.isPasswordAccount) {
    throw new Error(
      'This account uses Google Sign-In. Manage your password in your Google Account settings.',
    );
  }
  if (!params.currentPassword) {
    throw new Error('Please enter your current password.');
  }
  if (params.newPassword.length < 6 || params.newPassword.length > 128) {
    throw new Error('New password must be 6 to 128 characters.');
  }
  if (params.currentPassword === params.newPassword) {
    throw new Error('New password must be different from your current password.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, params.currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, params.newPassword);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential'
    ) {
      throw new Error('Current password is incorrect.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('Please choose a stronger password (at least 6 characters).');
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Too many attempts. Please wait a moment and try again.');
    }
    if (code === 'auth/requires-recent-login') {
      throw new Error('Please sign out and sign back in before changing your password.');
    }
    throw new Error(err instanceof Error ? err.message : 'Could not change password.');
  }
}

const USER_SETTINGS_STORAGE_KEY = 'forus_user_settings_v1';
const LAST_THEME_MODE_KEY = 'forus_theme_mode_v1';

export function readCachedThemeMode(uid?: string | null): ThemeMode {
  try {
    if (uid) {
      const local = readLocalSettings(uid);
      return local.themeMode === 'light' ? 'light' : 'dark';
    }
    const stored = localStorage.getItem(LAST_THEME_MODE_KEY);
    return stored === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function readLocalSettings(myUid: string): UserSettings {
  try {
    const raw = localStorage.getItem(`${USER_SETTINGS_STORAGE_KEY}_${myUid}`);
    if (!raw) return DEFAULT_USER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_USER_SETTINGS,
      ...parsed,
      closeFriendIds: Array.isArray(parsed.closeFriendIds)
        ? parsed.closeFriendIds.filter((x): x is string => typeof x === 'string').slice(0, 100)
        : [],
    };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

function writeLocalSettings(myUid: string, settings: UserSettings) {
  try {
    const key = `${USER_SETTINGS_STORAGE_KEY}_${myUid}`;
    localStorage.setItem(key, JSON.stringify(settings));
    localStorage.setItem(LAST_THEME_MODE_KEY, settings.themeMode);
    window.dispatchEvent(new StorageEvent('storage', { key }));
  } catch {
    // Ignore storage errors
  }
}

export function subscribeUserSettings(
  myUid: string,
  onChange: (settings: UserSettings) => void,
): Unsubscribe {
  if (!myUid) {
    onChange(DEFAULT_USER_SETTINGS);
    return () => {};
  }

  onChange(readLocalSettings(myUid));

  const storageKey = `${USER_SETTINGS_STORAGE_KEY}_${myUid}`;
  const onStorage = (e: StorageEvent) => {
    if (e.key === storageKey || e.key === null) {
      onChange(readLocalSettings(myUid));
    }
  };
  window.addEventListener('storage', onStorage);

  let unsubSnapshot: Unsubscribe = () => {};
  if (auth.currentUser?.uid === myUid) {
    const settingsPath = `users/${myUid}/settings/preferences`;
    const ref = doc(db, 'users', myUid, 'settings', 'preferences');
    unsubSnapshot = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<UserSettings>;
        const validTones: NotificationTone[] = ['classic', 'chime', 'pop', 'soft'];
        const merged: UserSettings = {
          showActivityStatus:
            typeof data.showActivityStatus === 'boolean'
              ? data.showActivityStatus
              : DEFAULT_USER_SETTINGS.showActivityStatus,
          sendReadReceipts:
            typeof data.sendReadReceipts === 'boolean'
              ? data.sendReadReceipts
              : DEFAULT_USER_SETTINGS.sendReadReceipts,
          showTypingIndicator:
            typeof data.showTypingIndicator === 'boolean'
              ? data.showTypingIndicator
              : DEFAULT_USER_SETTINGS.showTypingIndicator,
          allowFriendRequests:
            typeof data.allowFriendRequests === 'boolean'
              ? data.allowFriendRequests
              : DEFAULT_USER_SETTINGS.allowFriendRequests,
          defaultDisappear24h:
            typeof data.defaultDisappear24h === 'boolean'
              ? data.defaultDisappear24h
              : DEFAULT_USER_SETTINGS.defaultDisappear24h,
          enterToSend:
            typeof data.enterToSend === 'boolean'
              ? data.enterToSend
              : DEFAULT_USER_SETTINGS.enterToSend,
          soundEffects:
            typeof data.soundEffects === 'boolean'
              ? data.soundEffects
              : DEFAULT_USER_SETTINGS.soundEffects,
          compactMode:
            typeof data.compactMode === 'boolean'
              ? data.compactMode
              : DEFAULT_USER_SETTINGS.compactMode,
          highContrastBubbles:
            typeof data.highContrastBubbles === 'boolean'
              ? data.highContrastBubbles
              : DEFAULT_USER_SETTINGS.highContrastBubbles,
          reducedMotion:
            typeof data.reducedMotion === 'boolean'
              ? data.reducedMotion
              : DEFAULT_USER_SETTINGS.reducedMotion,
          hideMessagePreview:
            typeof data.hideMessagePreview === 'boolean'
              ? data.hideMessagePreview
              : DEFAULT_USER_SETTINGS.hideMessagePreview,
          themeMode: data.themeMode === 'light' ? 'light' : 'dark',
          notificationTone: validTones.includes(data.notificationTone as NotificationTone)
            ? (data.notificationTone as NotificationTone)
            : DEFAULT_USER_SETTINGS.notificationTone,
          appLockEnabled:
            typeof data.appLockEnabled === 'boolean'
              ? data.appLockEnabled
              : DEFAULT_USER_SETTINGS.appLockEnabled,
          appLockPinHash:
            typeof data.appLockPinHash === 'string' && data.appLockPinHash.length <= 128
              ? data.appLockPinHash
              : null,
          closeFriendIds: Array.isArray(data.closeFriendIds)
            ? data.closeFriendIds.filter((id): id is string => typeof id === 'string').slice(0, 100)
            : [],
          lastSeenChangelogMs:
            typeof data.lastSeenChangelogMs === 'number' && data.lastSeenChangelogMs >= 0
              ? data.lastSeenChangelogMs
              : 0,
        };
        writeLocalSettings(myUid, merged);
        onChange(merged);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, settingsPath);
      },
    );
  }

  return () => {
    window.removeEventListener('storage', onStorage);
    unsubSnapshot();
  };
}

export async function updateUserSettings(
  myUid: string,
  patch: Partial<UserSettings>,
): Promise<UserSettings> {
  const current = readLocalSettings(myUid);
  const next: UserSettings = {
    ...current,
    ...patch,
    closeFriendIds: Array.isArray(patch.closeFriendIds ?? current.closeFriendIds)
      ? (patch.closeFriendIds ?? current.closeFriendIds).slice(0, 100)
      : [],
  };
  writeLocalSettings(myUid, next);

  if (auth.currentUser?.uid === myUid) {
    const settingsPath = `users/${myUid}/settings/preferences`;
    try {
      await setDoc(doc(db, 'users', myUid, 'settings', 'preferences'), {
        ...next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, settingsPath);
    }
  }
  return next;
}

// ---------- 6. User Feedback & Developer Feedback Inbox ----------

function mapFeedbackSnapshot(id: string, d: Record<string, unknown>): FeedbackItem {
  return {
    id,
    authorId: String(d.authorId || ''),
    authorUsername: String(d.authorUsername || 'user'),
    authorDisplayName: String(d.authorDisplayName || 'User'),
    authorAvatarColor: String(d.authorAvatarColor || '#2563EB'),
    category: (d.category as FeedbackCategory) || 'general',
    rating: Number(d.rating || 5),
    message: String(d.message || ''),
    deviceInfo: typeof d.deviceInfo === 'string' ? d.deviceInfo : null,
    status: (d.status as FeedbackStatus) || 'open',
    developerNote: typeof d.developerNote === 'string' ? d.developerNote : null,
    createdAtMs: Number(d.createdAtMs || Date.now()),
  };
}

export async function submitFeedback(params: {
  author: PublicUser;
  category: FeedbackCategory;
  rating: number;
  message: string;
}): Promise<FeedbackItem> {
  const trimmed = params.message.trim().slice(0, 1500);
  if (trimmed.length < 5) {
    throw new Error('Please write at least 5 characters of feedback.');
  }
  const safeRating = Math.max(1, Math.min(5, Math.round(params.rating)));
  const feedbackId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = Date.now();
  const deviceSummary =
    typeof navigator !== 'undefined'
      ? `${navigator.platform || 'Web'} · ${window.innerWidth}x${window.innerHeight}`.slice(0, 180)
      : 'Web';

  const path = `feedbacks/${feedbackId}`;
  try {
    await setDoc(doc(db, 'feedbacks', feedbackId), {
      id: feedbackId,
      authorId: params.author.id,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName.slice(0, 40) || params.author.username,
      authorAvatarColor: /^#[0-9A-Fa-f]{6}$/.test(params.author.avatarColor)
        ? params.author.avatarColor
        : '#2563EB',
      category: params.category,
      rating: safeRating,
      message: trimmed,
      deviceInfo: deviceSummary,
      status: 'open',
      developerNote: '',
      createdAtMs: now,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    id: feedbackId,
    authorId: params.author.id,
    authorUsername: params.author.username,
    authorDisplayName: params.author.displayName,
    authorAvatarColor: params.author.avatarColor,
    category: params.category,
    rating: safeRating,
    message: trimmed,
    deviceInfo: deviceSummary,
    status: 'open',
    developerNote: '',
    createdAtMs: now,
  };
}

export function subscribeMyFeedbacks(
  myUid: string,
  onChange: (items: FeedbackItem[]) => void,
): Unsubscribe {
  if (!myUid || auth.currentUser?.uid !== myUid) {
    onChange([]);
    return () => {};
  }

  const q = query(collection(db, 'feedbacks'), where('authorId', '==', myUid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapFeedbackSnapshot(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'feedbacks');
    },
  );
}

export function subscribeAllFeedbacksForDeveloper(
  onChange: (items: FeedbackItem[]) => void,
): Unsubscribe {
  if (!auth.currentUser) {
    onChange([]);
    return () => {};
  }

  const col = collection(db, 'feedbacks');
  return onSnapshot(
    col,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapFeedbackSnapshot(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'feedbacks');
    },
  );
}

export async function updateFeedbackStatus(params: {
  feedbackId: string;
  status: FeedbackStatus;
  developerNote?: string;
}): Promise<void> {
  const path = `feedbacks/${params.feedbackId}`;
  try {
    await updateDoc(doc(db, 'feedbacks', params.feedbackId), {
      status: params.status,
      developerNote: (params.developerNote ?? '').trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFeedbackItem(feedbackId: string): Promise<void> {
  const path = `feedbacks/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'feedbacks', feedbackId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------- 7. Developer User Moderation & App Changelogs ----------

const MODERATION_CACHE_KEY = 'forus_user_moderation_cache_v1';

function getCachedModeration(): Record<string, UserModerationRecord> {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(MODERATION_CACHE_KEY) : null;
    return raw ? (JSON.parse(raw) as Record<string, UserModerationRecord>) : {};
  } catch {
    return {};
  }
}

function saveCachedModeration(records: Record<string, UserModerationRecord>) {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(MODERATION_CACHE_KEY, JSON.stringify(records));
    }
  } catch {}
}

const moderationListeners = new Set<(records: Record<string, UserModerationRecord>) => void>();
let cachedModerationState: Record<string, UserModerationRecord> = getCachedModeration();

export function subscribeAllModerationRecords(
  onChange: (recordsByUid: Record<string, UserModerationRecord>) => void,
): Unsubscribe {
  onChange(cachedModerationState);
  moderationListeners.add(onChange);

  if (!auth.currentUser) {
    return () => {
      moderationListeners.delete(onChange);
    };
  }

  const q = collection(db, 'userModeration');
  const unsub = onSnapshot(
    q,
    (snap) => {
      const next: Record<string, UserModerationRecord> = { ...cachedModerationState };
      for (const d of snap.docs) {
        const data = d.data();
        next[d.id] = {
          uid: String(data.uid || d.id),
          suspended: Boolean(data.suspended),
          verifiedOverride: Boolean(data.verifiedOverride),
          reason: typeof data.reason === 'string' ? data.reason : '',
          updatedAtMs: Number(data.updatedAtMs || Date.now()),
        };
      }
      cachedModerationState = next;
      saveCachedModeration(next);
      for (const listener of moderationListeners) {
        listener(next);
      }
    },
    (err) => {
      console.warn('userModeration onSnapshot warning, retaining cached state:', err);
      onChange(cachedModerationState);
    },
  );

  return () => {
    moderationListeners.delete(onChange);
    unsub();
  };
}

export async function setUserModeration(params: {
  uid: string;
  suspended: boolean;
  verifiedOverride: boolean;
  reason?: string;
}): Promise<void> {
  const path = `userModeration/${params.uid}`;
  const now = Date.now();
  const nextRecord: UserModerationRecord = {
    uid: params.uid,
    suspended: Boolean(params.suspended),
    verifiedOverride: Boolean(params.verifiedOverride),
    reason: (params.reason ?? '').trim().slice(0, 300),
    updatedAtMs: now,
  };

  cachedModerationState = {
    ...cachedModerationState,
    [params.uid]: nextRecord,
  };
  saveCachedModeration(cachedModerationState);
  for (const listener of moderationListeners) {
    listener(cachedModerationState);
  }

  try {
    await setDoc(doc(db, 'userModeration', params.uid), {
      uid: params.uid,
      suspended: Boolean(params.suspended),
      verifiedOverride: Boolean(params.verifiedOverride),
      reason: (params.reason ?? '').trim().slice(0, 300),
      updatedAtMs: now,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeChangelogs(
  onChange: (items: ChangelogItem[]) => void,
): Unsubscribe {
  if (!auth.currentUser) {
    onChange([]);
    return () => {};
  }
  const q = query(collection(db, 'changelogs'), where('createdAtMs', '>', 0));
  return onSnapshot(
    q,
    (snap) => {
      const list: ChangelogItem[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            version: String(data.version || 'v1.0'),
            title: String(data.title || 'Update'),
            summary: String(data.summary || ''),
            authorUsername: String(data.authorUsername || 'hmxerr'),
            createdAtMs: Number(data.createdAtMs || Date.now()),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onChange(list);
    },
    () => {
      onChange([]);
    },
  );
}

export async function publishChangelog(params: {
  version: string;
  title: string;
  summary: string;
  authorUsername: string;
}): Promise<ChangelogItem> {
  const version = params.version.trim().slice(0, 32);
  const title = params.title.trim().slice(0, 80);
  const summary = params.summary.trim().slice(0, 1200);
  if (!version || title.length < 2 || summary.length < 5) {
    throw new Error('Version, title, and summary are required.');
  }
  const id = `chg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = Date.now();
  const path = `changelogs/${id}`;
  try {
    await setDoc(doc(db, 'changelogs', id), {
      id,
      version,
      title,
      summary,
      authorUsername: params.authorUsername,
      createdAtMs: now,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  return {
    id,
    version,
    title,
    summary,
    authorUsername: params.authorUsername,
    createdAtMs: now,
  };
}

export async function deleteChangelog(changelogId: string): Promise<void> {
  const path = `changelogs/${changelogId}`;
  try {
    await deleteDoc(doc(db, 'changelogs', changelogId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}


