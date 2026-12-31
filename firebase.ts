import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  signOut,
  updateCurrentUser,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  enableNetwork,
  getFirestore,
  initializeFirestore,
  collection,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import type { FounderAboutData, PostItem, StoryItem } from '../types';

// Preserves the existing Firebase project configuration (siddik-social-news)
const firebaseConfig = {
  apiKey: 'AIzaSyCGSkCmeNHIo_fbLN3JAYOuar2G3v2v2Wo',
  authDomain: 'siddik-social-news.firebaseapp.com',
  projectId: 'siddik-social-news',
  storageBucket: 'siddik-social-news.firebasestorage.app',
  messagingSenderId: '503964514190',
  appId: '1:503964514190:web:c13cf6dc67b99f9e4ed6df',
  measurementId: 'G-9T2594P6GF',
};

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    });
  } catch {
    return getFirestore(firebaseApp);
  }
}

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});
export const db = createFirestoreInstance(app);
export const storage = getStorage(app);
storage.maxUploadRetryTime = 15000;

// Proactively reconnect Firestore when the device regains internet connectivity
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    enableNetwork(db).catch(() => {});
  });
}

// ---- Multi-account isolated Firebase Auth session slots (no plaintext passwords!) ----
const sessionAuthCache = new Map<string, Auth>();

function getSessionAppName(uid: string): string {
  return `mnw_slot_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

async function getOrCreateSessionAuth(uid: string): Promise<Auth> {
  const cached = sessionAuthCache.get(uid);
  if (cached) {
    await cached.authStateReady();
    return cached;
  }

  const appName = getSessionAppName(uid);
  const existing = getApps().find((a) => a.name === appName);
  const slotApp = existing || initializeApp(firebaseConfig, appName);
  const slotAuth = getAuth(slotApp);
  await setPersistence(slotAuth, browserLocalPersistence).catch(() => {});
  await slotAuth.authStateReady();
  sessionAuthCache.set(uid, slotAuth);
  return slotAuth;
}

/**
 * Clones an authenticated Firebase User (with its real refresh token) into its own
 * persistent named Auth instance so switching away never destroys its session.
 */
export async function backupUserSession(user: User | null): Promise<void> {
  if (!user) return;
  try {
    const slotAuth = await getOrCreateSessionAuth(user.uid);
    await updateCurrentUser(slotAuth, user);
  } catch (err) {
    console.warn('Session backup skipped:', err);
  }
}

/**
 * Checks if a saved account currently has a live Firebase Auth session cached locally.
 */
export async function hasActiveSessionSlot(uid: string): Promise<boolean> {
  try {
    const slotAuth = await getOrCreateSessionAuth(uid);
    return !!(slotAuth.currentUser && slotAuth.currentUser.uid === uid);
  } catch {
    return false;
  }
}

/**
 * Switches primary `auth` directly to a saved account's persisted Firebase Auth session
 * WITHOUT prompting for a password or Google popup. Returns false only if the session
 * is missing, expired, or revoked so the UI can fall back to normal login.
 */
export async function restoreUserSession(uid: string): Promise<boolean> {
  try {
    // Keep the currently active account backed up before switching away
    if (auth.currentUser && auth.currentUser.uid !== uid) {
      await backupUserSession(auth.currentUser);
    }

    const slotAuth = await getOrCreateSessionAuth(uid);
    const savedUser = slotAuth.currentUser;
    if (!savedUser || savedUser.uid !== uid) {
      return false;
    }

    // Verify the cached session token is still valid (will throw if revoked/expired)
    await savedUser.getIdToken(false);

    // Promote the saved User into primary `auth` so Firestore/Storage immediately use its token
    await updateCurrentUser(auth, savedUser);
    return true;
  } catch (err) {
    console.warn('Saved session restore unavailable:', err);
    return false;
  }
}

/**
 * Removes a saved account's cached Auth session slot from this browser (does NOT delete
 * the user's Firebase account or Firestore data).
 */
export async function clearUserSessionSlot(uid: string): Promise<void> {
  try {
    const slotAuth = await getOrCreateSessionAuth(uid);
    await signOut(slotAuth);
  } catch {
    // ignore cleanup errors
  }
}

export const postsCol = collection(db, 'posts');
export const storiesCol = collection(db, 'stories');
export const usersCol = collection(db, 'users');
export const friendRequestsCol = collection(db, 'friendRequests');
export const chatsCol = collection(db, 'chats');
export const notificationsCol = collection(db, 'notifications');

export const DEFAULT_COVER_URL = '/src/assets/images/default_profile_cover_1797576516020.jpg';
export const APP_LOGO_URL = '/assets/aistudio/1797783702223_57c5f023.jpg';

export const DEFAULT_SVG_BANNER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="360" viewBox="0 0 800 360">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#991b1b"/><stop offset="100%" stop-color="#1f090d"/>
      </linearGradient></defs>
      <rect width="800" height="360" fill="url(#g)"/>
      <text x="50%" y="48%" fill="#ffffff" font-size="30" font-family="sans-serif" font-weight="bold" text-anchor="middle">আবু বকর নিউজ ও সোশ্যাল হাব</text>
      <text x="50%" y="60%" fill="#fecdd3" font-size="18" font-family="sans-serif" text-anchor="middle">জনতার সংবাদ • সবার কথা সবার খবর</text>
    </svg>`
  );

export const SAMPLE_STORIES: StoryItem[] = [
  {
    id: 'sample-story-1',
    author: 'আবু বকর সিদ্দিক',
    mediaType: 'image',
    mediaUrl: DEFAULT_COVER_URL,
    caption: 'আবু বকর নিউজ ও সোশ্যাল হাবে স্বাগতম! আপনার এলাকার খবর, ছবি ও ভিডিও স্টোরি শেয়ার করুন।',
    createdAtMs: Date.now() - 1000 * 60 * 30,
  },
  {
    id: 'sample-story-2',
    author: 'ইসলামিক ডেস্ক',
    mediaType: 'text',
    caption: 'আল্লাহ আমাদের সবাইকে সত্য ও ন্যায়ের পথে চলার এবং নিয়মিত নামাজ আদায়ের তাওফিক দান করুন। আমিন।',
    bgGradient: 'linear-gradient(155deg, #991b1b 0%, #450a0a 60%, #1c070a 100%)',
    createdAtMs: Date.now() - 1000 * 60 * 90,
  },
];

export const SAMPLE_POSTS: PostItem[] = [
  {
    id: 'sample-1',
    author: 'আবু বকর সিদ্দিক',
    location: 'কমলগঞ্জ, মৌলভীবাজার',
    category: 'ব্রেকিং নিউজ',
    postType: 'news',
    title: 'স্বাগতম! এখন থেকে সবাই নিজের এলাকার সংবাদ, স্টোরি ও ভিডিও প্রকাশ করতে পারবেন',
    content:
      'আবু বকর নিউজ ও সোশ্যাল হাবে আপনাকে স্বাগতম। উপরে "কী ভাবছেন?" বক্সে বা "+ " বাটনে ক্লিক করে আপনার এলাকার ব্রেকিং নিউজ, ইসলামিক নিউজ, ছবি ও ভিডিও প্রকাশ করুন।',
    imageUrl: DEFAULT_SVG_BANNER,
    likes: 12,
    loves: 5,
    likedBy: [],
    lovedBy: [],
    comments: [{ author: 'পাঠক', text: 'খুবই সুন্দর উদ্যোগ!', time: 'এইমাত্র' }],
    createdAtMs: Date.now(),
  },
];

export const DEFAULT_FOUNDER_ABOUT: FounderAboutData = {
  title: 'ওয়েবসাইটের নির্মাতা',
  name: 'আবু বকর সিদ্দিক',
  role: 'প্রতিষ্ঠাতা, সম্পাদক ও অ্যাডমিন',
  photoURL: '',
  intro: 'আমি এই আবু বকর নিউজ ও সোশ্যাল হাব প্ল্যাটফর্মের প্রতিষ্ঠাতা ও নির্মাতা।',
  shortBio:
    'সাধারণ মানুষের কণ্ঠস্বর, নিজ এলাকার সঠিক খবর ও সুস্থ সামাজিক যোগাযোগের জন্য এই বাংলা নিউজ ও সোশ্যাল প্ল্যাটফর্মটি গড়ে তুলেছি।',
  purpose:
    'আমাদের লক্ষ্য হলো তৃণমূল থেকে জাতীয় পর্যায়ের নির্ভরযোগ্য সংবাদ সবার কাছে দ্রুত পৌঁছে দেওয়া এবং একই সাথে একটি নিরাপদ, পরিচ্ছন্ন বাংলা সোশ্যাল কমিউনিটি গড়ে তোলা — যেখানে সবাই স্বাধীনভাবে তথ্য, ছবি, ভিডিও ও মতামত বিনিময় করতে পারবেন।',
  credits:
    'আবু বকর নিউজ ও সোশ্যাল হাবের পরিকল্পনা, পরিচালনা, সম্পাদনা ও সার্বিক তত্ত্বাবধান: আবু বকর সিদ্দিক।',
  phone: '০১৩২৬৯৭৪৩৩০',
  email: 'abubakarshiddkm@gmail.com',
  location: 'কমলগঞ্জ, মৌলভীবাজার, বাংলাদেশ',
};
