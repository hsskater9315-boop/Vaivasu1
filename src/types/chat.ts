export type NotificationTone = 'classic' | 'chime' | 'pop' | 'soft';
export type ThemeMode = 'light' | 'dark';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string | null;
  bio?: string;
  statusNote?: string;
  statusNoteExpiresAtMs?: number;
  friendsCount?: number;
  followersCount?: number;
  followingCount?: number;
  isVerified?: boolean;
  isAdmin?: boolean;
  suspended?: boolean;
  online?: boolean;
  lastSeenAt?: number | null;
  createdAt: number;
}

export type ChatTheme = 'default' | 'ocean' | 'lavender' | 'sunset' | 'forest' | 'midnight';

export interface ChatPref {
  roomId: string;
  pinned: boolean;
  theme: ChatTheme;
  wallpaperUrl?: string | null;
  mutedUntilMs?: number;
  clearedAtMs: number;
  lastSeenAtMs: number;
  updatedAt: number;
}

export interface SavedMessageItem {
  id: string;
  roomId: string;
  roomName: string;
  senderDisplayName: string;
  senderUsername: string;
  content: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  createdAtMs: number;
  savedAt: number;
}

export interface StoryItem {
  id: string;
  authorId: string;
  viewerIds: string[];
  imageUrl: string;
  caption: string;
  closeFriendsOnly?: boolean;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface StoryViewItem {
  viewerId: string;
  viewedAt: number;
}

export interface StoryReactionItem {
  id: string;
  storyId: string;
  authorId: string;
  userId: string;
  emoji: string;
  updatedAtMs: number;
}

export interface GroupChat {
  id: string;
  name: string;
  avatarColor: string;
  createdBy: string;
  memberIds: string[];
  typingUid?: string | null;
  typingName?: string | null;
  typingUntilMs: number;
  lastMessageAtMs: number;
  createdAt: number;
}

export interface GroupPoll {
  id: string;
  groupId: string;
  creatorId: string;
  memberIds: string[];
  question: string;
  options: string[];
  votesByUser: Record<string, number>;
  createdAtMs: number;
}

export interface Room {
  id: string;
  name: string;
  slug: string;
  description: string;
  type: 'dm';
  createdBy: string | null;
  createdAt: number;
  memberIds?: string[];
  otherUser?: PublicUser | null;
  userA?: string;
  userB?: string;
  userALastDeliveredAtMs?: number;
  userALastSeenAtMs?: number;
  userBLastDeliveredAtMs?: number;
  userBLastSeenAtMs?: number;
  typingUserAUntilMs?: number;
  typingUserBUntilMs?: number;
  lastMessageAtMs?: number;
}

export type RelationshipStatus = 'none' | 'pending_sent' | 'pending_received' | 'accepted';

export interface FriendRequestItem {
  id: string;
  senderId: string;
  receiverId: string;
  status: 'pending' | 'accepted';
  createdAt: number;
  user: PublicUser;
}

export interface UserSearchResult {
  user: PublicUser;
  relationship: RelationshipStatus;
  requestId?: string;
  roomId?: string;
}

export interface SharedProfileImage {
  id: string;
  imageUrl: string;
  createdAt: number;
}

export interface UserProfileData {
  user: PublicUser;
  friendsCount: number;
  friends: PublicUser[];
  sharedImagesCount: number;
  sharedImages: SharedProfileImage[];
  isSelf: boolean;
  relationship: RelationshipStatus;
  requestId?: string;
  roomId?: string;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface ReplySnippet {
  id: string;
  senderDisplayName: string;
  content: string;
  hasImage?: boolean;
  hasAudio?: boolean;
}

export interface StoryReplyRef {
  storyId: string;
  caption?: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  groupId?: string;
  memberIds?: string[];
  userA?: string;
  userB?: string;
  senderId: string;
  senderName: string;
  senderDisplayName: string;
  senderColor: string;
  senderAvatarUrl?: string | null;
  content: string;
  imageUrl?: string | null;
  audioUrl?: string | null;
  audioDurationMs?: number | null;
  replyToId?: string | null;
  replyTo?: ReplySnippet | null;
  viewOnce?: boolean;
  viewOnceConsumed?: boolean;
  expiresAt?: number | null;
  deliveredAt?: number | null;
  seenAt?: number | null;
  editedAt?: number | null;
  stickerId?: string | null;
  forwarded?: boolean;
  pollId?: string | null;
  storyReply?: StoryReplyRef | null;
  reactions?: MessageReaction[];
  reactionsA?: string[];
  reactionsB?: string[];
  reactionsByUser?: Record<string, string[]>;
  createdAt: number;
  pending?: boolean;
  failed?: boolean;
  clientMessageId?: string;
}

export interface UserSettings {
  showActivityStatus: boolean;
  sendReadReceipts: boolean;
  showTypingIndicator: boolean;
  allowFriendRequests: boolean;
  defaultDisappear24h: boolean;
  enterToSend: boolean;
  soundEffects: boolean;
  compactMode: boolean;
  highContrastBubbles: boolean;
  reducedMotion: boolean;
  hideMessagePreview: boolean;
  themeMode: ThemeMode;
  notificationTone: NotificationTone;
  appLockEnabled: boolean;
  appLockPinHash: string | null;
  closeFriendIds: string[];
  lastSeenChangelogMs: number;
}

export interface UserModerationRecord {
  uid: string;
  suspended: boolean;
  verifiedOverride: boolean;
  reason: string;
  updatedAtMs: number;
}

export interface ChangelogItem {
  id: string;
  version: string;
  title: string;
  summary: string;
  authorUsername: string;
  createdAtMs: number;
}

export type FeedbackCategory = 'bug' | 'feature' | 'ui' | 'privacy' | 'general';
export type FeedbackStatus = 'open' | 'reviewed' | 'resolved';

export interface FeedbackItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  category: FeedbackCategory;
  rating: number;
  message: string;
  deviceInfo?: string | null;
  status: FeedbackStatus;
  developerNote?: string | null;
  createdAtMs: number;
}
