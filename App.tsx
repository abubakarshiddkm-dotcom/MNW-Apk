import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import {
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Home,
  Users,
  MessageSquare,
  Video,
  Bell,
  Menu,
  Search,
  Plus,
  Image as ImageIcon,
  Newspaper,
  Flame,
  ShieldCheck,
  LogOut,
  LogIn,
  WifiOff,
  Phone,
  Mail,
  Send,
  Briefcase,
  Clapperboard,
} from 'lucide-react';
import {
  APP_LOGO_URL,
  auth,
  backupUserSession,
  chatsCol,
  clearUserSessionSlot,
  db,
  DEFAULT_COVER_URL,
  DEFAULT_FOUNDER_ABOUT,
  friendRequestsCol,
  hasActiveSessionSlot,
  notificationsCol,
  postsCol,
  restoreUserSession,
  SAMPLE_STORIES,
  storiesCol,
  usersCol,
} from './lib/firebase';
import {
  deletePostById,
  deleteStoryById,
  ensureUserProfileDoc,
  isStoryActive,
  markNotificationRead,
} from './lib/socialApi';
import {
  getNotificationSoundEnabled,
  playNotificationTone,
  registerAudioUnlockOnFirstInteraction,
  setNotificationSoundEnabled,
} from './lib/notificationSound';
import {
  getSavedAccounts,
  removeSavedAccount,
  upsertSavedAccount,
  type SavedAccountEntry,
} from './lib/savedAccounts';
import {
  clearActiveUserCache,
  loadActiveUserCache,
  saveActiveUserCache,
} from './lib/activeUserCache';
import { getSavedAdminSession, setSavedAdminSession } from './lib/adminPin';
import { toBnNumber } from './lib/format';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  initHistoryRoot,
  loadInitialNavSnapshot,
  pushNavSnapshot,
  replaceNavSnapshot,
  setNavPopStateListener,
  type NavHistorySnapshot,
} from './hooks/useBackHandler';
import { Avatar } from './components/Avatar';
import { PostCard } from './components/PostCard';
import { PostComposerModal } from './components/PostComposerModal';
import { StorySection } from './components/StorySection';
import { VideosView } from './components/VideosView';
import { MenuView } from './components/MenuView';
import { AuthModal } from './components/AuthModal';
import { AdminPinModal } from './components/AdminPinModal';
import { ProfileView } from './components/ProfileView';
import { FriendsView } from './components/FriendsView';
import { MessengerView } from './components/MessengerView';
import { NotificationsView } from './components/NotificationsView';
import { SearchView } from './components/SearchView';
import { AboutView } from './components/AboutView';
import { OpportunityBridgeView } from './components/OpportunityBridgeView';
import { IslamicVideoFeedSection } from './components/IslamicVideoFeedSection';
import { UserVideoLinkModal } from './components/UserVideoLinkModal';
import { getFreshSeed, shuffleWithSeed } from './lib/feedRanking';
import {
  InAppNotificationBanner,
  type InAppBannerPayload,
} from './components/InAppNotificationBanner';
import { PWAInstallButton } from './components/PWAInstallButton';
import type {
  AppView,
  ChatThread,
  FounderAboutData,
  FriendRequestItem,
  NotificationItem,
  PostCategory,
  PostItem,
  StoryItem,
  UserProfile,
} from './types';

const NEWS_CATEGORIES: PostCategory[] = [
  'সব',
  'ব্রেকিং নিউজ',
  'সর্বশেষ সংবাদ',
  'ইসলামিক নিউজ',
  'নিজ এলাকার খবর',
  'জাতীয় সংবাদ',
  'মতামত দিন',
  'সাধারণ পোস্ট',
  'ভিডিও',
];

const VALID_VIEWS: readonly AppView[] = [
  'feed',
  'friends',
  'messenger',
  'videos',
  'notifications',
  'menu',
  'profile',
  'search',
  'about',
  'opportunities',
];

const POSTS_CACHE_KEY = 'mnw_posts_cache_v1';

function isWelcomeSamplePost(p: PostItem | null | undefined): boolean {
  if (!p) return true;
  if (typeof p.id === 'string' && p.id.startsWith('sample-')) return true;
  const title = typeof p.title === 'string' ? p.title : '';
  return title.includes('স্বাগতম! এখন থেকে সবাই নিজের এলাকার সংবাদ');
}

function loadCachedPosts(): PostItem[] {
  try {
    const raw = localStorage.getItem(POSTS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((p) => !isWelcomeSamplePost(p));
        if (clean.length > 0) return clean;
      }
    }
    const fallback = localStorage.getItem('ab_news_fallback');
    if (fallback) {
      const parsed = JSON.parse(fallback);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((p) => !isWelcomeSamplePost(p));
        if (clean.length > 0) return clean;
      }
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveCachedPosts(posts: PostItem[]) {
  try {
    localStorage.setItem(
      POSTS_CACHE_KEY,
      JSON.stringify(posts.filter((p) => !isWelcomeSamplePost(p)))
    );
  } catch {
    // Storage quota full (e.g. large base64 images) — safely skip caching
  }
}

function isSameUserProfile(a: UserProfile | null, b: UserProfile | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.uid === b.uid &&
    a.displayName === b.displayName &&
    a.email === b.email &&
    (a.phoneNumber || '') === (b.phoneNumber || '') &&
    a.photoURL === b.photoURL &&
    a.coverURL === b.coverURL &&
    a.bio === b.bio &&
    a.location === b.location &&
    (a.friends?.length || 0) === (b.friends?.length || 0) &&
    (a.followers?.length || 0) === (b.followers?.length || 0) &&
    (a.following?.length || 0) === (b.following?.length || 0)
  );
}

function getAuthProviderType(user: { providerData?: { providerId?: string }[] } | null): 'google' | 'password' | 'phone' {
  if (user?.providerData?.some((p) => p.providerId === 'google.com')) return 'google';
  if (user?.providerData?.some((p) => p.providerId === 'phone')) return 'phone';
  return 'password';
}

export default function App() {
  const isOnline = useOnlineStatus();

  // Restore exact last route/view/category/profile/chat immediately on refresh
  const [initialNav] = useState<NavHistorySnapshot>(() =>
    loadInitialNavSnapshot(VALID_VIEWS)
  );
  const [initialActiveUser] = useState<UserProfile | null>(() => loadActiveUserCache());

  // Navigation & feed state
  const [view, setView] = useState<AppView>(() =>
    VALID_VIEWS.includes(initialNav.view as AppView)
      ? (initialNav.view as AppView)
      : 'feed'
  );
  const [activeCategory, setActiveCategory] = useState<PostCategory>(() => {
    const raw = initialNav.activeCategory as PostCategory | undefined;
    return raw && NEWS_CATEGORIES.includes(raw) ? raw : 'সব';
  });
  const [sortBy, setSortBy] = useState<'newest' | 'popular'>(() =>
    initialNav.sortBy === 'popular' ? 'popular' : 'newest'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [hiddenPostIds, setHiddenPostIds] = useState<string[]>([]);
  const [highlightPostId, setHighlightPostId] = useState<string | null>(
    () => initialNav.highlightPostId
  );

  // Modals & Admin
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerInitialMode, setComposerInitialMode] = useState<'news' | 'photo' | 'video'>('news');
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminModalMode, setAdminModalMode] = useState<'login' | 'change'>('login');
  const [isAdmin, setIsAdmin] = useState<boolean>(() => getSavedAdminSession());
  const [userVideoLinkModalOpen, setUserVideoLinkModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Cloud & instant active-account state (never flashes an old/default account)
  const [authUid, setAuthUid] = useState<string | null>(() => initialActiveUser?.uid || null);
  const [activeUserProfile, setActiveUserProfile] = useState<UserProfile | null>(
    () => initialActiveUser
  );
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>(() =>
    getSavedAccounts()
  );
  const [preselectedAccount, setPreselectedAccount] =
    useState<SavedAccountEntry | null>(null);
  const [sessionReadyMap, setSessionReadyMap] = useState<Record<string, boolean>>({});
  const [switchingUid, setSwitchingUid] = useState<string | null>(null);
  const [cloudPosts, setCloudPosts] = useState<PostItem[]>(() => loadCachedPosts());
  const [postsLoaded, setPostsLoaded] = useState<boolean>(
    () => loadCachedPosts().length > 0
  );
  const [cloudStories, setCloudStories] = useState<StoryItem[]>([]);
  const [storyNowTick, setStoryNowTick] = useState<number>(() => Date.now());
  const cleanedStoryIdsRef = useRef<Set<string>>(new Set());
  const [allUsers, setAllUsers] = useState<Record<string, UserProfile>>(() =>
    initialActiveUser ? { [initialActiveUser.uid]: initialActiveUser } : {}
  );
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [inAppBanner, setInAppBanner] = useState<InAppBannerPayload | null>(null);
  const [notifSoundEnabled, setNotifSoundEnabled] = useState<boolean>(() =>
    getNotificationSoundEnabled()
  );
  const viewRef = useRef<AppView>(view);
  const activeChatUidRef = useRef<string | null>(null);
  const allUsersRef = useRef<Record<string, UserProfile>>(allUsers);
  const recentAlertKeysRef = useRef<Map<string, number>>(new Map());
  viewRef.current = view;
  allUsersRef.current = allUsers;
  const [founderAbout, setFounderAbout] = useState<FounderAboutData>(() => {
    try {
      const saved = localStorage.getItem('ab_founder_about');
      if (saved) {
        const merged = { ...DEFAULT_FOUNDER_ABOUT, ...JSON.parse(saved) };
        if (!merged.email || merged.email.trim().toLowerCase() === 'abubakarshiddkm@mil.com') {
          merged.email = DEFAULT_FOUNDER_ABOUT.email;
        }
        return merged;
      }
    } catch {
      // ignore
    }
    return DEFAULT_FOUNDER_ABOUT;
  });

  const [selectedProfileUid, setSelectedProfileUid] = useState<string | null>(
    () => initialNav.selectedProfileUid
  );
  const [activeChatRecipientUid, setActiveChatRecipientUid] = useState<string | null>(
    () => initialNav.activeChatRecipientUid
  );
  activeChatUidRef.current = activeChatRecipientUid;

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(''), 3400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Keep dark class enabled for shared sub-views
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  // Initialize root history entry from restored URL hash/session and support mobile Back button
  useEffect(() => {
    initHistoryRoot(initialNav);

    setNavPopStateListener((snap) => {
      const safeView = VALID_VIEWS.includes(snap.view as AppView)
        ? (snap.view as AppView)
        : 'feed';
      setView(safeView);
      setSelectedProfileUid(snap.selectedProfileUid ?? null);
      setActiveChatRecipientUid(snap.activeChatRecipientUid ?? null);
      setHighlightPostId(snap.highlightPostId ?? null);
      if (snap.activeCategory && NEWS_CATEGORIES.includes(snap.activeCategory as PostCategory)) {
        setActiveCategory(snap.activeCategory as PostCategory);
      } else {
        setActiveCategory('সব');
      }
      setSortBy(snap.sortBy === 'popular' ? 'popular' : 'newest');
      window.scrollTo({ top: 0, behavior: 'auto' });
    });

    return () => {
      setNavPopStateListener(null);
    };
  }, [initialNav]);

  const navigateTo = (
    next: Partial<NavHistorySnapshot> & { view: AppView },
    options?: { replace?: boolean; scrollTop?: boolean }
  ) => {
    const nextSnap: NavHistorySnapshot = {
      view: next.view,
      selectedProfileUid:
        'selectedProfileUid' in next ? next.selectedProfileUid ?? null : selectedProfileUid,
      activeChatRecipientUid:
        'activeChatRecipientUid' in next
          ? next.activeChatRecipientUid ?? null
          : activeChatRecipientUid,
      highlightPostId:
        'highlightPostId' in next ? next.highlightPostId ?? null : highlightPostId,
      activeCategory:
        'activeCategory' in next ? next.activeCategory || 'সব' : activeCategory,
      sortBy: 'sortBy' in next ? next.sortBy || 'newest' : sortBy,
    };

    if (options?.replace) {
      replaceNavSnapshot(nextSnap);
    } else {
      pushNavSnapshot(nextSnap);
    }

    setView(next.view);
    setSelectedProfileUid(nextSnap.selectedProfileUid);
    setActiveChatRecipientUid(nextSnap.activeChatRecipientUid);
    setHighlightPostId(nextSnap.highlightPostId);
    if (nextSnap.activeCategory && NEWS_CATEGORIES.includes(nextSnap.activeCategory as PostCategory)) {
      setActiveCategory(nextSnap.activeCategory as PostCategory);
    }
    if (nextSnap.sortBy) {
      setSortBy(nextSnap.sortBy);
    }

    if (options?.scrollTop !== false) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Helper to update feed category/sort and keep URL hash synced for refresh persistence
  const updateFeedFilter = (updates: {
    activeCategory?: PostCategory;
    sortBy?: 'newest' | 'popular';
  }) => {
    const nextCat = updates.activeCategory ?? activeCategory;
    const nextSort = updates.sortBy ?? sortBy;
    if (updates.activeCategory) setActiveCategory(nextCat);
    if (updates.sortBy) setSortBy(nextSort);
    replaceNavSnapshot({
      view,
      selectedProfileUid,
      activeChatRecipientUid,
      highlightPostId,
      activeCategory: nextCat,
      sortBy: nextSort,
    });
  };

  // Firebase Auth state listener — immediately binds to active session with zero flash to old accounts
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setAuthUid(user.uid);
        // Never display cached data from a different user if the active session changed
        setActiveUserProfile((prev) => (prev && prev.uid === user.uid ? prev : null));

        // Back up active user's Auth session into its isolated persistent slot for passwordless switching
        backupUserSession(user).then(() => {
          setSessionReadyMap((prev) =>
            prev[user.uid] ? prev : { ...prev, [user.uid]: true }
          );
        });

        const provider = getAuthProviderType(user);
        const fallbackName =
          user.displayName ||
          user.email?.split('@')[0] ||
          user.phoneNumber ||
          'সদস্য';

        try {
          const safeProfile = await ensureUserProfileDoc({
            uid: user.uid,
            displayName: fallbackName,
            email: user.email || '',
            phoneNumber: user.phoneNumber || '',
            location: 'বাংলাদেশ',
            bio: 'MNW-এর সদস্য',
            // Only applied when creating a brand-new Firestore doc; existing photo/cover stay locked
            photoURL: user.photoURL || '',
            coverURL: DEFAULT_COVER_URL,
            friends: [],
            followers: [],
            following: [],
            createdAtMs: Date.now(),
            lastSeenMs: Date.now(),
          });

          setActiveUserProfile((prev) => {
            if (isSameUserProfile(prev, safeProfile)) return prev;
            saveActiveUserCache(safeProfile);
            return safeProfile;
          });
          setAllUsers((prev) => {
            if (isSameUserProfile(prev[safeProfile.uid] || null, safeProfile)) return prev;
            return { ...prev, [safeProfile.uid]: safeProfile };
          });
          setSavedAccounts((prev) => {
            const existing = prev.find((a) => a.uid === safeProfile.uid);
            if (
              existing &&
              existing.displayName === safeProfile.displayName &&
              existing.email === safeProfile.email &&
              (existing.phoneNumber || '') === (safeProfile.phoneNumber || user.phoneNumber || '') &&
              existing.photoURL === safeProfile.photoURL &&
              existing.provider === provider
            ) {
              return prev;
            }
            return upsertSavedAccount({
              uid: safeProfile.uid,
              displayName: safeProfile.displayName,
              email: safeProfile.email,
              phoneNumber: safeProfile.phoneNumber || user.phoneNumber || '',
              photoURL: safeProfile.photoURL,
              provider,
              lastUsedMs: Date.now(),
            });
          });
        } catch {
          setSavedAccounts((prev) => {
            const existing = prev.find((a) => a.uid === user.uid);
            if (existing) return prev;
            return upsertSavedAccount({
              uid: user.uid,
              displayName: fallbackName,
              email: user.email || '',
              phoneNumber: user.phoneNumber || '',
              photoURL: '',
              provider,
              lastUsedMs: Date.now(),
            });
          });
        }
      } else {
        setAuthUid(null);
        setActiveUserProfile(null);
        clearActiveUserCache();
      }
    });
    return () => unsub();
  }, []);

  // Fast direct single-document listener for the active user so their profile loads immediately
  useEffect(() => {
    if (!authUid) return;
    const unsub = onSnapshot(
      doc(db, 'users', authUid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as UserProfile;
        const profile: UserProfile = {
          ...data,
          uid: snap.id,
          friends: Array.isArray(data.friends) ? data.friends : [],
          followers: Array.isArray(data.followers) ? data.followers : [],
          following: Array.isArray(data.following) ? data.following : [],
        };
        setActiveUserProfile((prev) => {
          if (isSameUserProfile(prev, profile)) return prev;
          saveActiveUserCache(profile);
          return profile;
        });
        setAllUsers((prev) => {
          if (isSameUserProfile(prev[profile.uid] || null, profile)) return prev;
          return { ...prev, [profile.uid]: profile };
        });
      },
      () => {}
    );
    return () => unsub();
  }, [authUid]);

  // Existing Posts collection listener (starts immediately at 0ms for fastest feed loading)
  useEffect(() => {
    const q = query(postsCol, orderBy('createdAtMs', 'desc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as PostItem))
          .filter((p) => !isWelcomeSamplePost(p));
        setCloudPosts(list);
        setPostsLoaded(true);
        saveCachedPosts(list);
      },
      (err) => {
        console.warn('Firestore posts error, using fallback:', err);
        const cached = loadCachedPosts();
        setCloudPosts(cached);
        setPostsLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  // Stories real-time listener (bounded)
  useEffect(() => {
    const q = query(storiesCol, orderBy('createdAtMs', 'desc'), limit(30));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as StoryItem));
        setCloudStories(list);
      },
      () => {
        try {
          const saved = JSON.parse(localStorage.getItem('ab_stories_fallback') || '[]');
          const active = Array.isArray(saved)
            ? saved.filter((s: StoryItem) => isStoryActive(s))
            : [];
          localStorage.setItem('ab_stories_fallback', JSON.stringify(active));
          setCloudStories(active);
        } catch {
          setCloudStories([]);
        }
      }
    );
    return () => unsub();
  }, []);

  // Periodic clock tick so stories reaching 10 hours vanish automatically in real time
  useEffect(() => {
    const interval = setInterval(() => {
      setStoryNowTick(Date.now());
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Auto-cleanup expired stories (localStorage + best-effort Firestore delete)
  useEffect(() => {
    if (cloudStories.length === 0) return;
    const expired = cloudStories.filter((s) => !isStoryActive(s, storyNowTick));
    if (expired.length === 0) return;

    const expiredLocalIds = expired
      .filter((s) => s.id.startsWith('local-story-'))
      .map((s) => s.id);

    if (expiredLocalIds.length > 0) {
      try {
        const saved = JSON.parse(localStorage.getItem('ab_stories_fallback') || '[]');
        if (Array.isArray(saved)) {
          const kept = saved.filter((s: StoryItem) => isStoryActive(s, storyNowTick));
          localStorage.setItem('ab_stories_fallback', JSON.stringify(kept));
        }
      } catch {
        // ignore storage errors
      }
    }

    expired.forEach((story) => {
      if (
        story.id.startsWith('local-story-') ||
        story.id.startsWith('sample-') ||
        cleanedStoryIdsRef.current.has(story.id)
      ) {
        return;
      }
      cleanedStoryIdsRef.current.add(story.id);
      deleteStoryById(story.id).catch(() => {
        // Ignore permission errors silently for non-owner viewers
      });
    });
  }, [cloudStories, storyNowTick]);

  // Users directory listener (bounded & staggered after posts so ~1MB avatar docs don't stall initial boot)
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const q = query(usersCol, limit(60));
      unsub = onSnapshot(
        q,
        (snap) => {
          const map: Record<string, UserProfile> = {};
          snap.docs.forEach((d) => {
            const data = d.data() as UserProfile;
            map[d.id] = {
              ...data,
              uid: d.id,
              friends: Array.isArray(data.friends) ? data.friends : [],
              followers: Array.isArray(data.followers) ? data.followers : [],
              following: Array.isArray(data.following) ? data.following : [],
            };
          });
          setAllUsers(map);
        },
        () => {}
      );
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (unsub) unsub();
    };
  }, []);

  // Founder About settings listener
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'siteSettings', 'about'),
      (snap) => {
        if (snap.exists()) {
          const merged = {
            ...DEFAULT_FOUNDER_ABOUT,
            ...(snap.data() as Partial<FounderAboutData>),
          };
          if (!merged.email || merged.email.trim().toLowerCase() === 'abubakarshiddkm@mil.com') {
            merged.email = DEFAULT_FOUNDER_ABOUT.email;
          }
          setFounderAbout(merged);
          try {
            localStorage.setItem('ab_founder_about', JSON.stringify(merged));
          } catch {}
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  // Friend requests listener
  useEffect(() => {
    if (!authUid) {
      setFriendRequests([]);
      return;
    }
    const unsub = onSnapshot(
      friendRequestsCol,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as FriendRequestItem))
          .filter((r) => r.fromUid === authUid || r.toUid === authUid);
        setFriendRequests(list);
      },
      () => {}
    );
    return () => unsub();
  }, [authUid]);

  // Unlock Web Audio API on first user click/tap so notification tones play reliably
  useEffect(() => {
    return registerAudioUnlockOnFirstInteraction();
  }, []);

  const triggerInAppAlert = (payload: InAppBannerPayload) => {
    // Prevent duplicate banners/tones when both chats and notifications listeners fire together
    const bucket = Math.floor(Date.now() / 5000);
    const dedupKey = `${payload.kind}:${payload.senderUid}:${payload.postId || payload.chatId || ''}:${bucket}`;
    const prevKeyTime = recentAlertKeysRef.current.get(dedupKey);
    if (prevKeyTime && Date.now() - prevKeyTime < 5000) return;
    recentAlertKeysRef.current.set(dedupKey, Date.now());

    // Prune stale keys to keep memory flat
    if (recentAlertKeysRef.current.size > 40) {
      const cutoff = Date.now() - 15000;
      recentAlertKeysRef.current.forEach((ts, k) => {
        if (ts < cutoff) recentAlertKeysRef.current.delete(k);
      });
    }

    setInAppBanner(payload);
    playNotificationTone(payload.kind);
  };

  // Messenger chats listener + real-time incoming message banner/tone trigger
  useEffect(() => {
    if (!authUid) {
      setChats([]);
      return;
    }
    let initialized = false;
    const lastSeenMsgTs = new Map<string, number>();

    const q = query(chatsCol, where('participants', 'array-contains', authUid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as ChatThread))
          .sort((a, b) => (b.lastMessageAtMs || 0) - (a.lastMessageAtMs || 0));
        setChats(list);

        if (!initialized) {
          list.forEach((c) => lastSeenMsgTs.set(c.id, c.lastMessageAtMs || 0));
          initialized = true;
          return;
        }

        snap.docChanges().forEach((change) => {
          if (change.type !== 'added' && change.type !== 'modified') return;
          const chat = { id: change.doc.id, ...change.doc.data() } as ChatThread;
          const msgTs = chat.lastMessageAtMs || 0;
          const prevTs = lastSeenMsgTs.get(chat.id) || 0;
          lastSeenMsgTs.set(chat.id, Math.max(prevTs, msgTs));

          if (msgTs <= prevTs) return;
          // Ignore self-sent messages
          if (!chat.lastSenderUid || chat.lastSenderUid === authUid) return;
          // Ignore if not marked unread for current user
          if (Array.isArray(chat.unreadBy) && !chat.unreadBy.includes(authUid)) return;
          // Skip alert if user is already reading this exact chat thread
          if (
            viewRef.current === 'messenger' &&
            activeChatUidRef.current === chat.lastSenderUid
          ) {
            return;
          }

          const senderProfile = allUsersRef.current[chat.lastSenderUid];
          const senderName =
            senderProfile?.displayName ||
            chat.participantNames?.[chat.lastSenderUid] ||
            'নতুন বার্তা';
          const senderPhoto =
            senderProfile?.photoURL ||
            chat.participantPhotos?.[chat.lastSenderUid] ||
            '';

          triggerInAppAlert({
            id: `chat-${chat.id}-${msgTs}`,
            kind: 'message',
            senderUid: chat.lastSenderUid,
            senderName,
            senderPhoto,
            text: chat.lastMessage || 'একটি নতুন মেসেজ পাঠিয়েছেন',
            chatId: chat.id,
            createdAtMs: msgTs,
          });
        });
      },
      () => {}
    );
    return () => unsub();
  }, [authUid]);

  // Notifications listener + real-time incoming comment/message banner/tone trigger
  useEffect(() => {
    if (!authUid) {
      setNotifications([]);
      return;
    }
    let initialized = false;
    const seenIds = new Set<string>();

    const q = query(notificationsCol, where('toUid', '==', authUid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as NotificationItem))
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        setNotifications(list);

        if (!initialized) {
          list.forEach((n) => seenIds.add(n.id));
          initialized = true;
          return;
        }

        snap.docChanges().forEach((change) => {
          if (change.type !== 'added') return;
          const item = { id: change.doc.id, ...change.doc.data() } as NotificationItem;
          if (seenIds.has(item.id)) return;
          seenIds.add(item.id);

          if (item.read) return;
          // Ignore self-triggered notifications
          if (!item.fromUid || item.fromUid === authUid) return;
          // Focus on comment and chat message alerts
          if (item.type !== 'comment' && item.type !== 'message') return;
          // Skip chat banner if user is already viewing that exact conversation
          if (
            item.type === 'message' &&
            viewRef.current === 'messenger' &&
            activeChatUidRef.current === item.fromUid
          ) {
            return;
          }

          const senderProfile = allUsersRef.current[item.fromUid];
          triggerInAppAlert({
            id: `notif-${item.id}`,
            kind: item.type,
            senderUid: item.fromUid,
            senderName: senderProfile?.displayName || item.fromName || 'সদস্য',
            senderPhoto: senderProfile?.photoURL || item.fromPhoto || '',
            text:
              item.message ||
              (item.type === 'message'
                ? 'আপনাকে নতুন মেসেজ পাঠিয়েছেন'
                : 'আপনার পোস্টে মন্তব্য করেছেন'),
            postId: item.postId,
            chatId: item.chatId,
            notificationId: item.id,
            createdAtMs: item.createdAtMs || Date.now(),
          });
        });
      },
      () => {}
    );
    return () => unsub();
  }, [authUid]);

  const currentUser = authUid
    ? allUsers[authUid] || (activeUserProfile?.uid === authUid ? activeUserProfile : null)
    : null;

  // Keep saved accounts switcher synced with locked Firestore profile photo/name without redundant re-renders
  useEffect(() => {
    if (!currentUser) return;
    const provider = getAuthProviderType(auth.currentUser);
    const resolvedPhone = currentUser.phoneNumber || auth.currentUser?.phoneNumber || '';
    setSavedAccounts((prev) => {
      const existing = prev.find((a) => a.uid === currentUser.uid);
      if (
        existing &&
        existing.displayName === currentUser.displayName &&
        existing.email === currentUser.email &&
        (existing.phoneNumber || '') === resolvedPhone &&
        existing.photoURL === currentUser.photoURL &&
        existing.provider === provider
      ) {
        return prev;
      }
      return upsertSavedAccount({
        uid: currentUser.uid,
        displayName: currentUser.displayName,
        email: currentUser.email,
        phoneNumber: resolvedPhone,
        photoURL: currentUser.photoURL,
        provider,
        lastUsedMs: Date.now(),
      });
    });
  }, [
    currentUser?.uid,
    currentUser?.displayName,
    currentUser?.photoURL,
    currentUser?.email,
    currentUser?.phoneNumber,
  ]);

  // Check session slot availability only when the set of saved UIDs changes (prevents repeated scans)
  const savedAccountUidsKey = useMemo(
    () => savedAccounts.map((a) => a.uid).sort().join('|'),
    [savedAccounts]
  );

  useEffect(() => {
    if (!savedAccountUidsKey) return;
    const uids = savedAccountUidsKey.split('|').filter(Boolean);
    let cancelled = false;
    Promise.all(
      uids.map(async (uid) => [uid, await hasActiveSessionSlot(uid)] as const)
    ).then((entries) => {
      if (cancelled) return;
      setSessionReadyMap((prev) => {
        let changed = false;
        const next: Record<string, boolean> = { ...prev };
        entries.forEach(([uid, ready]) => {
          if (next[uid] !== ready) {
            next[uid] = ready;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [savedAccountUidsKey]);

  const handleOpenAuthModal = (account?: SavedAccountEntry | null) => {
    setPreselectedAccount(account || null);
    setAuthModalOpen(true);
  };

  const handleSwitchSavedAccount = async (account: SavedAccountEntry) => {
    if (switchingUid) return;
    if (currentUser?.uid === account.uid) return;

    setSwitchingUid(account.uid);
    try {
      const restored = await restoreUserSession(account.uid);
      if (restored) {
        // Immediately swap cached active profile to the target account to prevent cross-account flash
        const targetProfile = allUsers[account.uid] || null;
        if (targetProfile) {
          setActiveUserProfile(targetProfile);
          saveActiveUserCache(targetProfile);
        } else {
          setActiveUserProfile(null);
          clearActiveUserCache();
        }
        setAuthUid(account.uid);
        setSessionReadyMap((prev) =>
          prev[account.uid] ? prev : { ...prev, [account.uid]: true }
        );
        setAuthModalOpen(false);
        setPreselectedAccount(null);
        const targetName =
          targetProfile?.displayName || account.displayName || 'সদস্য';
        showToast(`${targetName} আইডিতে সুইচ করা হয়েছে!`);
        return;
      }

      // Session expired, revoked, or account was saved before session slots existed
      setSessionReadyMap((prev) => ({ ...prev, [account.uid]: false }));
      showToast('এই আইডির সেশন মেয়াদোত্তীর্ণ হয়েছে — একবার পুনরায় লগইন করুন।');
      handleOpenAuthModal(account);
    } catch {
      handleOpenAuthModal(account);
    } finally {
      setSwitchingUid(null);
    }
  };

  const handleRemoveSavedAccount = async (uid: string) => {
    await clearUserSessionSlot(uid);
    setSessionReadyMap((prev) => {
      const next = { ...prev };
      delete next[uid];
      return next;
    });
    const next = removeSavedAccount(uid);
    setSavedAccounts(next);
    showToast('অ্যাকাউন্টটি দ্রুত-তালিকা থেকে সরানো হয়েছে (মূল অ্যাকাউন্ট মুছে যায়নি)।');
  };
  const usersList = useMemo(
    () =>
      Object.values(allUsers).sort(
        (a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)
      ),
    [allUsers]
  );

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const unreadChatCount = authUid
    ? chats.filter((c) => c.unreadBy?.includes(authUid)).length
    : 0;
  const pendingReqCount = authUid
    ? friendRequests.filter((r) => r.toUid === authUid && r.status === 'pending').length
    : 0;

  const allPostsSource = cloudPosts;
  const activeCloudStories = useMemo(
    () => cloudStories.filter((s) => isStoryActive(s, storyNowTick)),
    [cloudStories, storyNowTick]
  );
  const allStoriesSource =
    activeCloudStories.length > 0 ? activeCloudStories : SAMPLE_STORIES;
  const videoCount = useMemo(
    () => allPostsSource.filter((p) => p.videoUrl || p.category === 'ভিডিও').length,
    [allPostsSource]
  );

  const latestBreakingNews = useMemo(() => {
    const breaking = allPostsSource.find((p) => p.category === 'ব্রেকিং নিউজ');
    return breaking || allPostsSource[0] || null;
  }, [allPostsSource]);

  const displayedPosts = useMemo(() => {
    let list = allPostsSource.filter((p) => !hiddenPostIds.includes(p.id));

    if (activeCategory !== 'সব') {
      if (activeCategory === 'সর্বশেষ সংবাদ') {
        list = list.filter(
          (p) =>
            p.category === 'সর্বশেষ সংবাদ' ||
            p.category === 'ব্রেকিং নিউজ' ||
            p.category === 'নিজ এলাকার খবর' ||
            p.category === 'জাতীয় সংবাদ'
        );
      } else {
        list = list.filter((p) => p.category === activeCategory);
      }
    }

    if (sortBy === 'popular') {
      list.sort(
        (a, b) => (b.likes || 0) + (b.loves || 0) - ((a.likes || 0) + (a.loves || 0))
      );
    } else {
      list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
    }
    return list;
  }, [allPostsSource, hiddenPostIds, activeCategory, sortBy]);

  const [homeExtraLoops, setHomeExtraLoops] = useState<{ key: string; postId: string }[]>([]);
  const homeLoopCycleRef = useRef(0);
  const homeFeedSentinelRef = useRef<HTMLDivElement | null>(null);

  const displayedPostsById = useMemo(() => {
    const map: Record<string, PostItem> = {};
    displayedPosts.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [displayedPosts]);

  // Reset appended loops when changing category or sort order
  useEffect(() => {
    homeLoopCycleRef.current = 0;
    setHomeExtraLoops([]);
  }, [activeCategory, sortBy]);

  // Endless shuffled loop for Home feed (zero extra Firestore reads)
  useEffect(() => {
    if (view !== 'feed' || displayedPosts.length === 0) return;
    const node = homeFeedSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const nextCycle = homeLoopCycleRef.current + 1;
        homeLoopCycleRef.current = nextCycle;
        setHomeExtraLoops((prev) => {
          const lastId =
            prev.length > 0
              ? prev[prev.length - 1].postId
              : displayedPosts[displayedPosts.length - 1]?.id;
          const batch = shuffleWithSeed(
            displayedPosts,
            getFreshSeed(),
            lastId,
            (p) => p.id
          ).map((p, idx) => ({
            key: `${p.id}__hl${nextCycle}__${idx}`,
            postId: p.id,
          }));
          return [...prev, ...batch];
        });
      },
      { rootMargin: '520px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [displayedPosts, homeExtraLoops.length, view]);

  const loopedHomePosts = useMemo(
    () => [
      ...displayedPosts.map((p, idx) => ({ key: `${p.id}__hl0__${idx}`, post: p })),
      ...homeExtraLoops
        .map((item) => {
          const post = displayedPostsById[item.postId];
          return post ? { key: item.key, post } : null;
        })
        .filter((x): x is { key: string; post: PostItem } => x !== null),
    ],
    [displayedPosts, displayedPostsById, homeExtraLoops]
  );

  const openProfile = (uid: string) => {
    navigateTo({ view: 'profile', selectedProfileUid: uid });
  };

  const openStartChat = (target: UserProfile) => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    navigateTo({ view: 'messenger', activeChatRecipientUid: target.uid });
  };

  const openComposer = (mode: 'news' | 'photo' | 'video' = 'news') => {
    setEditingPost(null);
    setComposerInitialMode(mode);
    setComposerOpen(true);
  };

  const handleEditPost = (post: PostItem) => {
    setEditingPost(post);
    setComposerOpen(true);
  };

  const handleDeletePost = async (post: PostItem) => {
    if (post.id.startsWith('local-')) {
      const next = cloudPosts.filter((p) => p.id !== post.id);
      setCloudPosts(next);
      try {
        localStorage.setItem('ab_news_fallback', JSON.stringify(next));
      } catch {}
      showToast('পোস্টটি মুছে ফেলা হয়েছে।');
      return;
    }
    try {
      await deletePostById(post.id);
      showToast('পোস্টটি মুছে ফেলা হয়েছে।');
    } catch {
      showToast('পোস্টটি মুছে ফেলা সম্ভব হয়নি।');
    }
  };

  const handleHidePost = (postId: string) => {
    setHiddenPostIds((prev) => [...prev, postId]);
    showToast('পোস্টটি ফিড থেকে লুকানো হয়েছে।');
  };

  const handleLocalPostFallback = (post: PostItem) => {
    setCloudPosts((prev) => {
      const next = [post, ...prev];
      try {
        localStorage.setItem('ab_news_fallback', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleLocalStoryFallback = (story: StoryItem) => {
    setCloudStories((prev) => {
      const next = [story, ...prev].filter((s) => isStoryActive(s));
      try {
        localStorage.setItem('ab_stories_fallback', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleDeleteLocalStory = (storyId: string) => {
    setCloudStories((prev) => {
      const next = prev.filter((s) => s.id !== storyId);
      try {
        localStorage.setItem('ab_stories_fallback', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleNavigateFromNotification = (item: NotificationItem) => {
    if (item.type === 'message') {
      navigateTo({ view: 'messenger', activeChatRecipientUid: item.fromUid });
    } else if (item.type === 'friend_request' || item.type === 'friend_accept') {
      navigateTo({ view: 'friends' });
    } else if (item.type === 'follow') {
      openProfile(item.fromUid);
    } else if (item.postId) {
      navigateTo({ view: 'feed', highlightPostId: item.postId }, { scrollTop: false });
      setTimeout(() => {
        document
          .getElementById(`post-${item.postId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    } else {
      navigateTo({ view: 'feed', highlightPostId: null });
    }
  };

  const handleLogout = async () => {
    // Preserve current account's session slot before clearing primary active auth
    if (auth.currentUser) {
      await backupUserSession(auth.currentUser);
      setSessionReadyMap((prev) => ({ ...prev, [auth.currentUser!.uid]: true }));
    }
    clearActiveUserCache();
    setActiveUserProfile(null);
    setAuthUid(null);
    await signOut(auth);
    showToast('আপনি লগআউট হয়েছেন। সংরক্ষিত তালিকা থেকে পাসওয়ার্ড ছাড়াই আবার ঢুকতে পারবেন।');
    if (view === 'profile' || view === 'messenger' || view === 'notifications') {
      navigateTo(
        {
          view: 'feed',
          selectedProfileUid: null,
          activeChatRecipientUid: null,
          highlightPostId: null,
        },
        { replace: true }
      );
    }
  };

  const handleToggleAdmin = () => {
    if (isAdmin) {
      setIsAdmin(false);
      setSavedAdminSession(false);
      showToast('অ্যাডমিন মোড বন্ধ হয়েছে।');
    } else {
      setAdminModalMode('login');
      setAdminModalOpen(true);
    }
  };

  const formatBadgeCount = (count: number) => {
    if (count <= 0) return null;
    if (count > 15) return '১৫+';
    return toBnNumber(count);
  };

  const profileTarget = selectedProfileUid
    ? allUsers[selectedProfileUid] ||
      (currentUser?.uid === selectedProfileUid ? currentUser : null)
    : currentUser;

  return (
    <div className="min-h-screen text-white pb-10">
      {/* ================================================================
          FACEBOOK LITE TOP HEADER + 6-ICON NAVIGATION BAR (STICKY)
         ================================================================ */}
      <div className="sticky top-0 z-40">
        {/* 1. TOP HEADER */}
        <header className="red-header-surface shimmer-surface border-b border-amber-400/20">
          <div className="max-w-7xl mx-auto min-h-[68px] py-2 px-3 sm:px-4 flex items-center justify-between gap-2.5">
            {/* MNW Brand Logo + Stylish Dual Tagline */}
            <button
              type="button"
              onClick={() => {
                navigateTo({
                  view: 'feed',
                  selectedProfileUid: null,
                  highlightPostId: null,
                  activeCategory: 'সব',
                });
              }}
              className="flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer text-left group"
            >
              <img
                src={APP_LOGO_URL}
                alt="MNW লোগো"
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover shrink-0 shadow-[0_0_16px_rgba(245,158,11,0.32),0_4px_12px_rgba(0,0,0,0.5)] ring-1 ring-amber-300/45 group-hover:ring-amber-300/75 transition-all"
              />
              <div className="min-w-0 flex flex-col justify-center">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="font-display font-bold text-xl sm:text-2xl leading-none tracking-[0.14em] bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_1px_8px_rgba(245,158,11,0.35)]">
                    MNW
                  </h1>
                  <span className="hidden sm:inline-flex items-center font-brand-italic text-[11px] leading-none tracking-[0.06em] text-emerald-200 border border-amber-300/35 bg-gradient-to-r from-emerald-950/65 to-black/55 px-2.5 py-1 rounded-md shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                    Muslim social media platform
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] sm:text-[11.5px] font-medium leading-tight tracking-[0.01em] text-amber-100/90 truncate">
                  সারা বিশ্বের মুসলিম উম্মাহ এর সংবাদ
                </p>
                <span className="sm:hidden mt-0.5 inline-flex self-start items-center font-brand-italic text-[9.5px] leading-none tracking-[0.05em] text-emerald-200/95 border border-amber-300/30 bg-black/40 px-1.5 py-0.5 rounded truncate max-w-full">
                  Muslim social media platform
                </span>
              </div>
            </button>

            {/* Right Action Trio: Create Post (+), Search, Menu (matching Facebook Lite screenshot) */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openComposer('news')}
                aria-label="নতুন পোস্ট তৈরি করুন"
                title="পোস্ট তৈরি করুন"
                className="w-10 h-10 rounded-full red-glow-btn text-white flex items-center justify-center cursor-pointer transition-transform active:scale-95"
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </button>

              <button
                type="button"
                onClick={() => navigateTo({ view: 'search' })}
                aria-label="অনুসন্ধান"
                title="সার্চ"
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                  view === 'search'
                    ? 'red-glow-btn text-white'
                    : 'red-icon-btn text-white'
                }`}
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => navigateTo({ view: view === 'menu' ? 'feed' : 'menu' })}
                aria-label="মেনু"
                title="মেনু"
                className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                  view === 'menu'
                    ? 'red-glow-btn text-white'
                    : 'red-icon-btn text-white'
                }`}
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* 2. FACEBOOK LITE 6-ICON NAVIGATION BAR */}
        <nav
          aria-label="প্রধান নেভিগেশন বার"
          className="red-nav-surface border-b border-red-500/25"
        >
          <div className="max-w-3xl lg:max-w-7xl mx-auto grid grid-cols-7 h-12">
            {(
              [
                ['feed', 'হোম', Home, 0],
                ['friends', 'বন্ধু', Users, pendingReqCount],
                ['messenger', 'মেসেজ', MessageSquare, unreadChatCount],
                ['videos', 'ভিডিও', Video, videoCount],
                ['opportunities', 'সুযোগসেতু', Briefcase, 0],
                ['notifications', 'নোটিফিকেশন', Bell, unreadNotifCount],
                ['menu', 'মেনু', Menu, 0],
              ] as const
            ).map(([key, label, Icon, count]) => {
              const active = view === key;
              const badge = formatBadgeCount(count);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateTo({ view: key })}
                  aria-label={label}
                  title={label}
                  className={`relative h-full flex items-center justify-center gap-1 transition-colors cursor-pointer px-0.5 ${
                    active
                      ? 'text-red-400'
                      : 'text-rose-100/70 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className="relative flex items-center justify-center">
                    <Icon
                      className={`w-[20px] h-[20px] sm:w-[22px] sm:h-[22px] ${
                        active
                          ? 'drop-shadow-[0_0_8px_rgba(248,113,113,0.8)]'
                          : ''
                      }`}
                    />
                    {badge && (
                      <span className="absolute -top-2 -right-2.5 sm:-right-3 min-w-[17px] h-[17px] sm:min-w-[18px] sm:h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-[0_0_8px_rgba(239,68,68,0.75)] ring-1 ring-[#2a050b] tabular-nums">
                        {badge}
                      </span>
                    )}
                  </div>
                  <span className="hidden md:inline text-[11px] lg:text-xs font-semibold truncate">
                    {label}
                  </span>
                  {active && (
                    <span className="absolute bottom-0 inset-x-1.5 sm:inset-x-2 h-[3px] rounded-t-full bg-gradient-to-r from-red-500 via-rose-400 to-red-500 shadow-[0_0_10px_rgba(239,68,68,0.85)]" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* ================================================================
          MAIN WORKSPACE (MOBILE-FIRST FACEBOOK LITE + DESKTOP 3-COLUMN)
         ================================================================ */}
      <div className="max-w-7xl mx-auto px-2.5 sm:px-4 pt-3 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Sidebar (Desktop Only) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-[132px] space-y-4">
          {/* Account Shortcut */}
          <div className="red-card rounded-2xl p-3.5">
            {currentUser ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => openProfile(currentUser.uid)}
                  className="w-full flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/8 text-left transition-colors cursor-pointer"
                >
                  <Avatar
                    src={currentUser.photoURL}
                    name={currentUser.displayName}
                    size="md"
                    className="ring-2 ring-red-500/60"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {currentUser.displayName}
                    </div>
                    <div className="text-xs text-rose-200/75 truncate">
                      {toBnNumber(currentUser.friends?.length || 0)} বন্ধু ·{' '}
                      {toBnNumber(currentUser.followers?.length || 0)} ফলোয়ার
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full min-h-[38px] rounded-xl red-icon-btn text-xs font-semibold text-rose-100 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>লগআউট</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={APP_LOGO_URL}
                      alt="MNW লোগো"
                      className="w-10 h-10 rounded-xl object-cover shrink-0 ring-1 ring-amber-300/45 shadow-md"
                    />
                    <div className="min-w-0">
                      <div className="text-lg font-display font-bold leading-none tracking-[0.12em] bg-gradient-to-r from-amber-200 via-yellow-100 to-amber-300 bg-clip-text text-transparent">
                        MNW
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-amber-100/90 leading-snug">
                        সারা বিশ্বের মুসলিম উম্মাহ এর সংবাদ
                      </div>
                    </div>
                  </div>
                  <div className="inline-flex font-brand-italic text-[10.5px] tracking-[0.05em] text-emerald-200 border border-amber-300/30 bg-black/35 px-2 py-0.5 rounded">
                    Muslim social media platform
                  </div>
                </div>
                <p className="text-xs text-rose-200/75 leading-relaxed">
                  নিজস্ব প্রোফাইল, স্টোরি, মেসেঞ্জার ও বন্ধুদের সাথে যুক্ত হতে লগইন করুন।
                </p>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="w-full min-h-[42px] rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>লগইন / সাইন আপ</span>
                </button>
              </div>
            )}
          </div>

          {/* News Categories */}
          <div className="red-card rounded-2xl p-3.5">
            <h2 className="text-xs font-semibold text-rose-200/75 px-2 mb-2">
              নিউজ ও পোস্ট বিভাগ
            </h2>
            <div className="space-y-1">
              {NEWS_CATEGORIES.map((cat) => {
                const active = view === 'feed' && activeCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      navigateTo({ view: 'feed', activeCategory: cat });
                    }}
                    className={`w-full min-h-[38px] px-3 rounded-xl text-sm font-medium text-left transition-all cursor-pointer ${
                      active
                        ? 'red-glow-btn text-white font-bold'
                        : 'text-rose-100/85 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    {cat === 'সব' ? 'সব সংবাদ ও পোস্ট' : cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* PWA Install Card */}
          <div className="red-card rounded-2xl p-4 space-y-2.5">
            <div className="text-sm font-bold text-white">Android মোবাইল অ্যাপ</div>
            <p className="text-xs text-rose-200/75">
              হোম স্ক্রিনে অ্যাপ আইকন যুক্ত করে ফুল-স্ক্রিন অভিজ্ঞতা নিন।
            </p>
            <PWAInstallButton onToast={showToast} />
          </div>
        </aside>

        {/* Center Main Feed / Active Page Column */}
        <main className="lg:col-span-6 space-y-3 min-w-0">
          {view === 'feed' && (
            <>
              {/* 3. FACEBOOK LITE POST CREATION SECTION */}
              <section className="red-card rounded-2xl p-3 space-y-2.5">
                {/* Row 1: Profile Avatar + "কী ভাবছেন?" + Photo Button (exact screenshot structure) */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      currentUser ? openProfile(currentUser.uid) : setAuthModalOpen(true)
                    }
                    className="relative shrink-0 cursor-pointer"
                  >
                    <Avatar
                      src={currentUser ? currentUser.photoURL : founderAbout.photoURL}
                      name={currentUser ? currentUser.displayName : founderAbout.name}
                      size="md"
                      className="ring-2 ring-red-500/70"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => openComposer('news')}
                    className="flex-1 min-h-[42px] px-4 rounded-full bg-black/35 border border-red-400/25 hover:border-red-400/50 text-left text-sm text-rose-100/85 transition-colors truncate cursor-pointer"
                  >
                    কী ভাবছেন?
                  </button>

                  <button
                    type="button"
                    onClick={() => openComposer('photo')}
                    aria-label="ফটো আপলোড"
                    className="min-h-[42px] px-2.5 rounded-xl hover:bg-white/10 flex flex-col items-center justify-center gap-0.5 text-emerald-400 shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-5 h-5" />
                    <span className="text-[10px] font-semibold text-rose-100">ফটো</span>
                  </button>
                </div>

                {/* Row 2: Photo Upload | Video Upload | News Post | Publish CTA */}
                <div className="pt-2 border-t border-red-500/20 grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => openComposer('photo')}
                    className="min-h-[38px] px-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] sm:text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">ছবি</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openComposer('video')}
                    className="min-h-[38px] px-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] sm:text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">ভিডিও</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openComposer('news')}
                    className="min-h-[38px] px-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] sm:text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Newspaper className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    <span className="truncate">নিউজ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openComposer('news')}
                    className="min-h-[38px] px-2 rounded-xl red-glow-btn shimmer-surface text-[11px] sm:text-xs font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">পাবলিশ</span>
                  </button>
                </div>

                {/* New separate option: Public Reels/Video link upload (leaves existing composer options untouched) */}
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser?.uid) {
                      showToast('লিংক দিয়ে রিলস/ভিডিও যোগ করতে অনুগ্রহ করে প্রথমে লগইন করুন।');
                      setAuthModalOpen(true);
                      return;
                    }
                    setUserVideoLinkModalOpen(true);
                  }}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-emerald-700/25 hover:bg-emerald-600/40 border border-emerald-400/35 text-emerald-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clapperboard className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>লিংক দিয়ে রিলস/ভিডিও যোগ করুন</span>
                </button>
              </section>

              {/* 4. HORIZONTAL STORY SECTION */}
              <StorySection
                stories={allStoriesSource}
                currentUser={currentUser}
                allUsers={allUsers}
                isAdmin={isAdmin}
                founderPhoto={founderAbout.photoURL}
                onLocalStoryFallback={handleLocalStoryFallback}
                onDeleteLocalStory={handleDeleteLocalStory}
                onToast={showToast}
              />

              {/* 6. NEWS SYSTEM: BREAKING NEWS + CATEGORY STRIP */}
              <section className="red-card rounded-2xl p-3 space-y-2.5">
                {latestBreakingNews && (
                  <button
                    type="button"
                    onClick={() => {
                      navigateTo({
                        view: 'feed',
                        highlightPostId: latestBreakingNews.id,
                        activeCategory: 'ব্রেকিং নিউজ',
                      });
                    }}
                    className="w-full p-2.5 rounded-xl bg-gradient-to-r from-red-900/75 via-red-800/50 to-black/40 border border-red-400/35 shimmer-surface flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-red-600 px-2 py-1 rounded-lg shrink-0 shadow-[0_0_12px_rgba(239,68,68,0.65)]">
                      <Flame className="w-3.5 h-3.5" />
                      ব্রেকিং নিউজ
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-white truncate">
                      {latestBreakingNews.title || latestBreakingNews.content}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1">
                    {NEWS_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => updateFeedFilter({ activeCategory: cat })}
                        className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                          activeCategory === cat
                            ? 'red-glow-btn text-white'
                            : 'bg-white/7 text-rose-100/80 hover:bg-white/14 hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="পোস্ট সাজানো"
                    value={sortBy}
                    onChange={(e) =>
                      updateFeedFilter({ sortBy: e.target.value as 'newest' | 'popular' })
                    }
                    className="min-h-[34px] px-2 rounded-xl bg-black/40 border border-red-400/25 text-xs font-medium text-white shrink-0 focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <option value="newest" className="bg-[#23060a]">
                      নতুন আগে
                    </option>
                    <option value="popular" className="bg-[#23060a]">
                      জনপ্রিয় আগে
                    </option>
                  </select>
                </div>
              </section>

              {/* Islamic Video Links (shown right at top on সব, ইসলামিক নিউজ, and ভিডিও) */}
              {(activeCategory === 'সব' ||
                activeCategory === 'ইসলামিক নিউজ' ||
                activeCategory === 'ভিডিও') && (
                <IslamicVideoFeedSection
                  maxItems={activeCategory === 'ভিডিও' ? undefined : 2}
                  currentUser={currentUser}
                  isAdmin={isAdmin}
                  onSeeAll={() => navigateTo({ view: 'videos' })}
                  onOpenProfile={openProfile}
                  onToast={showToast}
                />
              )}

              {/* 5. HOME FEED */}
              {!postsLoaded && displayedPosts.length === 0 ? (
                <div className="space-y-3" aria-label="পোস্ট লোড হচ্ছে">
                  {[0, 1].map((idx) => (
                    <div
                      key={idx}
                      className="red-card rounded-2xl p-4 space-y-3 animate-pulse"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 w-36 rounded bg-white/12" />
                          <div className="h-2.5 w-24 rounded bg-white/8" />
                        </div>
                      </div>
                      <div className="h-4 w-5/6 rounded bg-white/10" />
                      <div className="h-3 w-full rounded bg-white/8" />
                      <div className="h-44 w-full rounded-xl bg-black/35" />
                    </div>
                  ))}
                </div>
              ) : displayedPosts.length === 0 ? (
                <div className="red-card rounded-2xl p-10 text-center space-y-3">
                  <p className="text-sm text-rose-100/80">
                    এই বিভাগে এখনও কোনো সংবাদ বা পোস্ট নেই। প্রথম পোস্টটি আপনিই লিখুন!
                  </p>
                  <button
                    type="button"
                    onClick={() => openComposer('news')}
                    className="min-h-[42px] px-5 rounded-xl red-glow-btn text-xs font-bold text-white cursor-pointer"
                  >
                    + নতুন পোস্ট লিখুন
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {loopedHomePosts.map(({ key, post }) => (
                    <PostCard
                      key={key}
                      post={post}
                      currentUser={currentUser}
                      authorProfile={post.authorUid ? allUsers[post.authorUid] : undefined}
                      isAdmin={isAdmin}
                      isHighlighted={!!(highlightPostId && post.id === highlightPostId)}
                      onOpenProfile={openProfile}
                      onEdit={handleEditPost}
                      onDelete={handleDeletePost}
                      onHide={handleHidePost}
                      onToast={showToast}
                    />
                  ))}
                  <div ref={homeFeedSentinelRef} className="h-6 w-full" aria-hidden="true" />
                </div>
              )}
            </>
          )}

          {view === 'videos' && (
            <VideosView
              posts={allPostsSource}
              currentUser={currentUser}
              allUsers={allUsers}
              isAdmin={isAdmin}
              onOpenVideoComposer={() => openComposer('video')}
              onOpenLinkVideoModal={() => {
                if (!currentUser?.uid) {
                  showToast('লিংক দিয়ে রিলস/ভিডিও যোগ করতে অনুগ্রহ করে প্রথমে লগইন করুন।');
                  setAuthModalOpen(true);
                  return;
                }
                setUserVideoLinkModalOpen(true);
              }}
              onOpenProfile={openProfile}
              onEditPost={handleEditPost}
              onDeletePost={handleDeletePost}
              onHidePost={handleHidePost}
              onToast={showToast}
            />
          )}

          {view === 'menu' && (
            <MenuView
              currentUser={currentUser}
              allUsers={allUsers}
              savedAccounts={savedAccounts}
              founderAbout={founderAbout}
              isAdmin={isAdmin}
              onNavigate={(target) => navigateTo({ view: target })}
              onSelectCategory={(cat) => {
                navigateTo({ view: 'feed', activeCategory: cat });
              }}
              onOpenProfile={openProfile}
              onOpenAuth={() => handleOpenAuthModal(null)}
              onSelectSavedAccount={handleSwitchSavedAccount}
              onRemoveSavedAccount={handleRemoveSavedAccount}
              sessionReadyMap={sessionReadyMap}
              switchingUid={switchingUid}
              onLogout={handleLogout}
              onToggleAdmin={handleToggleAdmin}
              notificationSoundEnabled={notifSoundEnabled}
              onToggleNotificationSound={() => {
                setNotifSoundEnabled((prev) => {
                  const next = !prev;
                  setNotificationSoundEnabled(next);
                  if (next) {
                    playNotificationTone('message', true);
                    showToast('নোটিফিকেশন সাউন্ড চালু করা হয়েছে।');
                  } else {
                    showToast('নোটিফিকেশন সাউন্ড বন্ধ করা হয়েছে।');
                  }
                  return next;
                });
              }}
              onToast={showToast}
            />
          )}

          {view === 'friends' && (
            <FriendsView
              currentUser={currentUser}
              usersList={usersList}
              friendRequests={friendRequests}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenProfile={openProfile}
              onStartChat={openStartChat}
              onToast={showToast}
            />
          )}

          {view === 'messenger' && (
            <MessengerView
              currentUser={currentUser}
              usersList={usersList}
              allUsers={allUsers}
              chats={chats}
              activeRecipientUid={activeChatRecipientUid}
              onSelectRecipient={(uid) =>
                navigateTo({ view: 'messenger', activeChatRecipientUid: uid })
              }
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}

          {view === 'notifications' && (
            <NotificationsView
              currentUser={currentUser}
              notifications={notifications}
              onOpenAuth={() => setAuthModalOpen(true)}
              onNavigateFromNotification={handleNavigateFromNotification}
            />
          )}

          {view === 'profile' && (
            <ProfileView
              profile={profileTarget}
              currentUser={currentUser}
              allUsers={allUsers}
              posts={allPostsSource}
              friendRequests={friendRequests}
              isAdmin={isAdmin}
              onOpenAuth={() => handleOpenAuthModal(null)}
              onSwitchAccount={() => handleOpenAuthModal(null)}
              onSavedAccountsChanged={() => setSavedAccounts(getSavedAccounts())}
              onOpenProfile={openProfile}
              onStartChat={openStartChat}
              onOpenComposer={() => openComposer('news')}
              onOpenLinkVideoModal={() => {
                if (!currentUser?.uid) {
                  showToast('লিংক দিয়ে রিলস/ভিডিও যোগ করতে অনুগ্রহ করে প্রথমে লগইন করুন।');
                  setAuthModalOpen(true);
                  return;
                }
                setUserVideoLinkModalOpen(true);
              }}
              onEditPost={handleEditPost}
              onDeletePost={handleDeletePost}
              onToast={showToast}
            />
          )}

          {view === 'search' && (
            <SearchView
              queryText={searchQuery}
              onQueryChange={setSearchQuery}
              posts={allPostsSource}
              usersList={usersList}
              allUsers={allUsers}
              currentUser={currentUser}
              isAdmin={isAdmin}
              onOpenProfile={openProfile}
              onStartChat={openStartChat}
              onEditPost={handleEditPost}
              onDeletePost={handleDeletePost}
              onToast={showToast}
            />
          )}

          {view === 'about' && (
            <AboutView
              about={founderAbout}
              isAdmin={isAdmin}
              onRequestAdmin={() => {
                setAdminModalMode('login');
                setAdminModalOpen(true);
              }}
              onRequestChangePin={() => {
                setAdminModalMode('change');
                setAdminModalOpen(true);
              }}
              onUpdatedLocal={setFounderAbout}
              onToast={showToast}
            />
          )}

          {view === 'opportunities' && (
            <OpportunityBridgeView
              currentUser={currentUser}
              isAdmin={isAdmin}
              onRequestAdmin={() => {
                setAdminModalMode('login');
                setAdminModalOpen(true);
              }}
              onBack={() => {
                const st =
                  typeof window !== 'undefined'
                    ? (window.history.state as { __mnwRoot?: boolean } | null)
                    : null;
                if (st && !st.__mnwRoot) {
                  window.history.back();
                } else {
                  navigateTo({ view: 'feed' });
                }
              }}
              onToast={showToast}
            />
          )}
        </main>

        {/* Right Sidebar (Desktop Only) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-[132px] space-y-4">
          {/* Founder & Editor Card */}
          <div className="red-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-200/75">
                পরিচালনা ও সম্পাদক
              </span>
              <button
                type="button"
                onClick={handleToggleAdmin}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  isAdmin
                    ? 'bg-emerald-600/25 border border-emerald-400/40 text-emerald-300'
                    : 'red-icon-btn text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isAdmin ? 'অ্যাডমিন চালু' : 'অ্যাডমিন'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => navigateTo({ view: 'about' })}
              className="w-full flex items-center gap-3 text-left hover:opacity-90 cursor-pointer"
            >
              <Avatar
                src={founderAbout.photoURL}
                name={founderAbout.name}
                size="md"
                className="ring-2 ring-red-500/60"
              />
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {founderAbout.name}
                </div>
                <div className="text-xs text-rose-200/75 truncate">
                  {founderAbout.role}
                </div>
              </div>
            </button>

            <div className="space-y-1.5 pt-2 border-t border-red-500/20 text-xs text-rose-100/85">
              <a
                href="tel:01326974330"
                className="flex items-center gap-2 hover:text-white"
              >
                <Phone className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>{founderAbout.phone}</span>
              </a>
              <a
                href={`mailto:${founderAbout.email}`}
                className="flex items-center gap-2 hover:text-white truncate"
              >
                <Mail className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span className="truncate">{founderAbout.email}</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => navigateTo({ view: 'about' })}
              className="w-full min-h-[38px] rounded-xl red-icon-btn text-xs font-semibold text-white cursor-pointer"
            >
              আমাদের পরিচয় দেখুন
            </button>
          </div>

          {/* Active Community Members */}
          <div className="red-card rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-rose-200/75">
                কমিউনিটি সদস্য ({toBnNumber(usersList.length)})
              </h2>
              <button
                type="button"
                onClick={() => navigateTo({ view: 'friends' })}
                className="text-xs font-semibold text-red-300 hover:underline cursor-pointer"
              >
                সব দেখুন
              </button>
            </div>

            {usersList.length === 0 ? (
              <p className="text-xs text-rose-200/70">
                নতুন সদস্য সাইন আপ করলে এখানে দেখা যাবে।
              </p>
            ) : (
              <div className="space-y-1">
                {usersList
                  .filter((u) => u.uid !== currentUser?.uid)
                  .slice(0, 6)
                  .map((u) => (
                    <div
                      key={u.uid}
                      className="flex items-center justify-between gap-2 p-1.5 rounded-xl hover:bg-white/8 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openProfile(u.uid)}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                        <span className="text-xs font-semibold text-white truncate">
                          {u.displayName}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openStartChat(u)}
                        aria-label={`${u.displayName}-কে মেসেজ`}
                        className="min-h-[34px] min-w-[34px] rounded-lg text-rose-200 hover:text-white hover:bg-red-600/30 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <footer className="px-2 text-xs text-rose-200/75 leading-relaxed space-y-1.5">
            <div className="flex items-center gap-2">
              <img
                src={APP_LOGO_URL}
                alt="MNW লোগো"
                className="w-8 h-8 rounded-lg object-cover shrink-0 ring-1 ring-amber-300/40"
              />
              <div className="min-w-0">
                <p className="font-display font-bold leading-none tracking-[0.1em] text-amber-200">MNW</p>
                <p className="mt-0.5 text-[11px] text-amber-100/85 truncate">সারা বিশ্বের মুসলিম উম্মাহ এর সংবাদ</p>
              </div>
            </div>
            <p className="font-brand-italic text-[10.5px] tracking-[0.04em] text-emerald-200/90">
              Muslim social media platform
            </p>
            <p className="pt-0.5 text-[11px] text-rose-200/65">পরিচালনা ও সম্পাদক · {founderAbout.name}</p>
          </footer>
        </aside>
      </div>

      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>অফলাইন মোড — সংরক্ষিত তথ্য দেখানো হচ্ছে</span>
        </div>
      )}

      {/* Top In-App Notification Banner (Real-Time Comments & Chat Messages) */}
      <InAppNotificationBanner
        banner={inAppBanner}
        onDismiss={() => setInAppBanner(null)}
        onOpen={(banner) => {
          setInAppBanner(null);
          if (banner.notificationId) {
            markNotificationRead(banner.notificationId).catch(() => {});
          }
          if (banner.kind === 'message') {
            navigateTo({ view: 'messenger', activeChatRecipientUid: banner.senderUid });
          } else if (banner.postId) {
            navigateTo({ view: 'feed', highlightPostId: banner.postId }, { scrollTop: false });
            setTimeout(() => {
              document
                .getElementById(`post-${banner.postId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 120);
          } else {
            navigateTo({ view: 'notifications' });
          }
        }}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] max-w-[92vw] rounded-full bg-[#24060b] text-white border border-red-400/60 px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-[0_8px_28px_rgba(0,0,0,0.65),0_0_16px_rgba(239,68,68,0.4)] text-center"
        >
          {toastMsg}
        </div>
      )}

      {/* Modals */}
      <PostComposerModal
        open={composerOpen}
        onClose={() => {
          setComposerOpen(false);
          setEditingPost(null);
        }}
        currentUser={currentUser}
        editingPost={editingPost}
        initialMode={composerInitialMode}
        onPublishedLocalFallback={handleLocalPostFallback}
        onToast={showToast}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setPreselectedAccount(null);
        }}
        onSuccess={showToast}
        currentUser={currentUser}
        savedAccounts={savedAccounts}
        allUsers={allUsers}
        preselectedAccount={preselectedAccount}
        sessionReadyMap={sessionReadyMap}
        switchingUid={switchingUid}
        onSwitchSavedAccount={handleSwitchSavedAccount}
        onRemoveSavedAccount={handleRemoveSavedAccount}
        onSavedAccountsChanged={() => setSavedAccounts(getSavedAccounts())}
      />

      <UserVideoLinkModal
        isOpen={userVideoLinkModalOpen}
        currentUser={currentUser}
        onClose={() => setUserVideoLinkModalOpen(false)}
        onRequireAuth={() => setAuthModalOpen(true)}
        onToast={showToast}
      />

      <AdminPinModal
        open={adminModalOpen}
        initialMode={adminModalMode}
        onClose={() => setAdminModalOpen(false)}
        onVerified={() => {
          setIsAdmin(true);
          setSavedAdminSession(true);
          showToast('স্বাগতম! অ্যাডমিন মোড চালু হয়েছে।');
        }}
        onToast={showToast}
      />
    </div>
  );
}
