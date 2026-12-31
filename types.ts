export type AppView =
  | 'feed'
  | 'friends'
  | 'messenger'
  | 'videos'
  | 'notifications'
  | 'menu'
  | 'profile'
  | 'search'
  | 'about'
  | 'opportunities';

export type PostCategory =
  | 'সব'
  | 'ব্রেকিং নিউজ'
  | 'সর্বশেষ সংবাদ'
  | 'ইসলামিক নিউজ'
  | 'নিজ এলাকার খবর'
  | 'জাতীয় সংবাদ'
  | 'মতামত দিন'
  | 'সাধারণ পোস্ট'
  | 'ভিডিও';

export interface PostComment {
  author: string;
  authorUid?: string;
  authorPhoto?: string;
  text: string;
  time: string;
}

export interface PostItem {
  id: string;
  author: string;
  authorUid?: string;
  authorPhoto?: string;
  location: string;
  category: string;
  postType?: 'news' | 'social';
  title: string;
  content: string;
  imageUrl?: string;
  videoUrl?: string;
  likes: number;
  loves?: number;
  likedBy?: string[];
  lovedBy?: string[];
  comments: PostComment[];
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface StoryItem {
  id: string;
  author: string;
  authorUid?: string;
  authorPhoto?: string;
  mediaType: 'image' | 'video' | 'text';
  mediaUrl?: string;
  caption: string;
  bgGradient?: string;
  createdAtMs: number;
  expiresAtMs?: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  location: string;
  bio: string;
  photoURL: string;
  coverURL: string;
  photoLocked?: boolean;
  coverLocked?: boolean;
  friends: string[];
  followers: string[];
  following: string[];
  createdAtMs: number;
  lastSeenMs?: number;
  updatedAtMs?: number;
}

export interface FriendRequestItem {
  id: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  toUid: string;
  toName: string;
  toPhoto?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAtMs: number;
}

export interface ChatThread {
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
  lastMessage: string;
  lastSenderUid: string;
  lastMessageAtMs: number;
  unreadBy: string[];
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  text: string;
  imageUrl?: string;
  createdAtMs: number;
}

export type NotificationType =
  | 'like'
  | 'love'
  | 'comment'
  | 'friend_request'
  | 'friend_accept'
  | 'follow'
  | 'message';

export interface NotificationItem {
  id: string;
  toUid: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  type: NotificationType;
  message: string;
  postId?: string;
  chatId?: string;
  read: boolean;
  createdAtMs: number;
}

export interface FounderAboutData {
  title: string;
  name: string;
  role: string;
  photoURL: string;
  intro: string;
  shortBio: string;
  purpose: string;
  credits: string;
  phone: string;
  email: string;
  location: string;
}

export type OpportunityCategory =
  | 'govt_job'
  | 'private_job'
  | 'scholarship'
  | 'free_training'
  | 'govt_grant'
  | 'notice';

export interface OpportunityItem {
  id: string;
  title: string;
  organization: string;
  category: OpportunityCategory;
  district: string;
  qualification: string;
  deadline?: string;
  description: string;
  officialUrl: string;
  sourceLabel?: string;
  verifiedSource: boolean;
  createdAtMs: number;
  updatedAtMs?: number;
  createdByUid?: string;
  storageSource?: 'cloud' | 'local';
}

export interface OfficialSourcePortal {
  id: string;
  name: string;
  organization: string;
  category: OpportunityCategory;
  url: string;
  domain: string;
  description: string;
  verifiedBadge: string;
}

