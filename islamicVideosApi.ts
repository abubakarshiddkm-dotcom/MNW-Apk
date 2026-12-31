import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  updateDoc,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import type { UserProfile } from '../types';

export interface IslamicVideoLink {
  id: string;
  videoUrl: string;
  title: string;
  category: string;
  createdAt: number;
  isActive: boolean;
  likesCount?: number;
  likedBy?: string[];
  commentsCount?: number;
  authorId?: string;
  userId?: string;
  authorName?: string;
  visibility?: 'public';
  storageSource?: 'cloud' | 'local';
}

export interface IslamicVideoComment {
  id: string;
  videoId: string;
  text: string;
  authorName: string;
  authorId: string;
  userId: string;
  authorPhoto?: string;
  createdAt: number;
  storageSource?: 'cloud' | 'local';
}

export const VIDEO_COMMENTS_PAGE_SIZE = 15;
export const VIDEO_COMMENT_MAX_LENGTH = 500;

export interface ResolvedVideoSource {
  playable: boolean;
  mode: 'iframe' | 'video' | 'unsupported';
  src: string;
  previewSrc: string;
  autoplaySrc: string;
  mutedAutoplaySrc: string;
  thumbnailUrl?: string;
  isVertical: boolean;
  cleanUrl: string;
  providerLabel: string;
  domain: string;
  embedWarning?: string;
}

const LOCAL_KEY = 'mnw_islamic_videos_v1';
const LOCAL_OVERRIDES_KEY = 'mnw_islamic_video_overrides_v1';
const LOCAL_LIKES_KEY = 'mnw_islamic_video_likes_v1';
const LOCAL_COMMENTS_KEY = 'mnw_islamic_video_comments_v1';
const SYNC_EVENT = 'mnw-islamic-videos-changed';
export const VIDEO_ADDED_EVENT = 'mnw-islamic-video-added';
const islamicVideosCol = collection(db, 'islamicVideos');

interface LocalOverrideEntry {
  isActive?: boolean;
  deleted?: boolean;
  updatedAt: number;
}

interface LocalLikeEntry {
  likedBy: string[];
  delta: number;
}

function notifyLocalChange() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // ignore
  }
}

function loadOverrides(): Record<string, LocalOverrideEntry> {
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveOverride(id: string, entry: LocalOverrideEntry) {
  try {
    const map = loadOverrides();
    map[id] = entry;
    localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function clearOverride(id: string) {
  try {
    const map = loadOverrides();
    if (id in map) {
      delete map[id];
      localStorage.setItem(LOCAL_OVERRIDES_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function parseTimestampMs(raw: unknown, fallbackMs = Date.now()): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw;
  }
  if (typeof raw === 'string') {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) return asNum;
    const parsedDate = Date.parse(raw);
    if (Number.isFinite(parsedDate) && parsedDate > 0) return parsedDate;
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        if (Number.isFinite(ms) && ms > 0) return ms;
      } catch {
        // ignore
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return fallbackMs;
}

function parseIsActive(raw: unknown): boolean {
  if (raw === false || raw === 'false' || raw === 0) return false;
  return true;
}

const TRACKING_PARAMS = [
  'si',
  'pp',
  'feature',
  'mibextid',
  'rdid',
  'ref',
  'refsrc',
  'fs',
  's',
  'fbclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
];

/**
 * Safely cleans pasted video URLs: trims spaces & invisible characters,
 * extracts the first http(s) URL if wrapped in text, and strips tracking params.
 */
export function cleanVideoUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const stripped = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (!stripped) return '';

  const match = stripped.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = match ? match[0] : stripped;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    TRACKING_PARAMS.forEach((p) => parsed.searchParams.delete(p));

    const host = parsed.hostname.toLowerCase();
    // Canonicalize mobile/web Facebook hosts for better embed plugin compatibility
    if (host === 'm.facebook.com' || host === 'web.facebook.com' || host === 'touch.facebook.com') {
      parsed.hostname = 'www.facebook.com';
    }
    if (host === 'facebook.com') {
      parsed.hostname = 'www.facebook.com';
    }
    // Canonicalize YouTube mobile host
    if (host === 'm.youtube.com') {
      parsed.hostname = 'www.youtube.com';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function isValidVideoHttpUrl(raw?: string | null): boolean {
  return Boolean(cleanVideoUrl(raw));
}

export function extractVideoDomain(raw?: string | null): string {
  const clean = cleanVideoUrl(raw);
  if (!clean) return '';
  try {
    return new URL(clean).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function parseYouTubeId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const pickValidId = (candidate?: string | null) => {
    if (!candidate) return null;
    const clean = candidate.replace(/[^a-zA-Z0-9_-]/g, '');
    return clean.length === 11 ? clean : clean.length >= 6 ? clean : null;
  };

  if (host === 'youtu.be') {
    return pickValidId(url.pathname.split('/').filter(Boolean)[0]);
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const v = pickValidId(url.searchParams.get('v'));
    if (v) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') {
      return pickValidId(parts[1]);
    }
  }
  return null;
}

function parseVimeoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    const id = [...parts].reverse().find((p) => /^\d+$/.test(p));
    return id || null;
  }
  return null;
}

function parseTikTokId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host.includes('tiktok.com')) {
    const match = url.pathname.match(/\/video\/(\d+)/);
    return match ? match[1] : null;
  }
  return null;
}

function parseDailymotionId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'dai.ly') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    return id || null;
  }
  if (host.includes('dailymotion.com')) {
    const match = url.pathname.match(/\/video\/([a-zA-Z0-9]+)/);
    return match ? match[1] : null;
  }
  return null;
}

function isFacebookVideoUrl(url: URL): boolean {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  return (
    host === 'facebook.com' ||
    host === 'm.facebook.com' ||
    host === 'web.facebook.com' ||
    host === 'fb.watch' ||
    host === 'l.facebook.com'
  );
}

function isFacebookShareOrShortUrl(url: URL): boolean {
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const path = url.pathname.toLowerCase();
  return (
    host === 'fb.watch' ||
    path.startsWith('/share/') ||
    path.startsWith('/l.php')
  );
}

function isDirectVideoFile(url: URL): boolean {
  const path = url.pathname.toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(path);
}

function isYouTubeShortOrVertical(url: URL): boolean {
  const path = url.pathname.toLowerCase();
  return path.startsWith('/shorts/');
}

function isFacebookReelOrVertical(url: URL): boolean {
  const path = url.pathname.toLowerCase();
  return path.includes('/reel/') || path.includes('/reels/') || path.startsWith('/share/r/');
}

export function resolveInAppVideoSource(raw?: string | null): ResolvedVideoSource {
  const clean = cleanVideoUrl(raw);
  if (!clean) {
    return {
      playable: false,
      mode: 'unsupported',
      src: '',
      previewSrc: '',
      autoplaySrc: '',
      mutedAutoplaySrc: '',
      isVertical: false,
      cleanUrl: '',
      providerLabel: 'অবৈধ লিংক',
      domain: '',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return {
      playable: false,
      mode: 'unsupported',
      src: '',
      previewSrc: '',
      autoplaySrc: '',
      mutedAutoplaySrc: '',
      isVertical: false,
      cleanUrl: '',
      providerLabel: 'অবৈধ লিংক',
      domain: '',
    };
  }

  const domain = parsed.hostname.replace(/^www\./, '');

  const ytId = parseYouTubeId(parsed);
  if (ytId) {
    const isShort = isYouTubeShortOrVertical(parsed);
    const base = `https://www.youtube.com/embed/${encodeURIComponent(ytId)}`;
    const originParam =
      typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    const common = `rel=0&playsinline=1&modestbranding=1&enablejsapi=1${originParam}`;
    return {
      playable: true,
      mode: 'iframe',
      src: `${base}?${common}`,
      previewSrc: `${base}?${common}`,
      autoplaySrc: `${base}?autoplay=1&${common}`,
      mutedAutoplaySrc: `${base}?autoplay=1&mute=1&${common}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg`,
      isVertical: isShort,
      cleanUrl: isShort
        ? `https://www.youtube.com/shorts/${ytId}`
        : `https://www.youtube.com/watch?v=${ytId}`,
      providerLabel: isShort ? 'YouTube Shorts' : 'YouTube',
      domain,
    };
  }

  if (isFacebookVideoUrl(parsed)) {
    const isShortShare = isFacebookShareOrShortUrl(parsed);
    const isReel = isFacebookReelOrVertical(parsed);
    const encoded = encodeURIComponent(clean);
    const base = `https://www.facebook.com/plugins/video.php?href=${encoded}&show_text=false`;
    return {
      playable: true,
      mode: 'iframe',
      src: base,
      previewSrc: base,
      autoplaySrc: `${base}&autoplay=true`,
      mutedAutoplaySrc: `${base}&autoplay=true&muted=true`,
      isVertical: isReel,
      cleanUrl: clean,
      providerLabel: isReel ? 'Facebook Reel' : 'Facebook ভিডিও',
      domain,
      embedWarning: isShortShare
        ? 'Facebook শেয়ার/শর্ট লিংক (fb.watch বা /share/) অনেক সময় এম্বেডে বাধা দেয় — মূল পাবলিক ভিডিও বা রিল লিংক ব্যবহার করলে ভালো চলবে।'
        : undefined,
    };
  }

  if (isDirectVideoFile(parsed)) {
    return {
      playable: true,
      mode: 'video',
      src: clean,
      previewSrc: clean,
      autoplaySrc: clean,
      mutedAutoplaySrc: clean,
      isVertical: false,
      cleanUrl: clean,
      providerLabel: 'সরাসরি ভিডিও',
      domain,
    };
  }

  const vimeoId = parseVimeoId(parsed);
  if (vimeoId) {
    const base = `https://player.vimeo.com/video/${encodeURIComponent(vimeoId)}`;
    return {
      playable: true,
      mode: 'iframe',
      src: `${base}?api=1&playsinline=1`,
      previewSrc: `${base}?api=1&playsinline=1`,
      autoplaySrc: `${base}?autoplay=1&api=1&playsinline=1`,
      mutedAutoplaySrc: `${base}?autoplay=1&muted=1&api=1&playsinline=1`,
      isVertical: false,
      cleanUrl: clean,
      providerLabel: 'Vimeo',
      domain,
    };
  }

  const tiktokId = parseTikTokId(parsed);
  if (tiktokId) {
    const base = `https://www.tiktok.com/embed/v2/${encodeURIComponent(tiktokId)}`;
    return {
      playable: true,
      mode: 'iframe',
      src: base,
      previewSrc: base,
      autoplaySrc: `${base}?autoplay=1`,
      mutedAutoplaySrc: `${base}?autoplay=1&muted=1`,
      isVertical: true,
      cleanUrl: clean,
      providerLabel: 'TikTok ভিডিও',
      domain,
    };
  }

  const dmId = parseDailymotionId(parsed);
  if (dmId) {
    const base = `https://www.dailymotion.com/embed/video/${encodeURIComponent(dmId)}`;
    return {
      playable: true,
      mode: 'iframe',
      src: base,
      previewSrc: base,
      autoplaySrc: `${base}?autoplay=1`,
      mutedAutoplaySrc: `${base}?autoplay=1&mute=1`,
      isVertical: false,
      cleanUrl: clean,
      providerLabel: 'Dailymotion',
      domain,
    };
  }

  return {
    playable: false,
    mode: 'unsupported',
    src: clean,
    previewSrc: '',
    autoplaySrc: '',
    mutedAutoplaySrc: '',
    isVertical: false,
    cleanUrl: clean,
    providerLabel: domain || 'ভিডিও লিংক',
    domain,
  };
}

export function loadLocalIslamicVideos(): IslamicVideoLink[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x): IslamicVideoLink | null => {
        if (!x || typeof x !== 'object') return null;
        const url =
          typeof x.videoUrl === 'string' && x.videoUrl.trim()
            ? x.videoUrl.trim()
            : typeof x.url === 'string'
            ? x.url.trim()
            : '';
        if (!url) return null;
        return {
          id: String(x.id || `local-iv-${Date.now()}`),
          videoUrl: url,
          title: typeof x.title === 'string' ? x.title.trim() : '',
          category: typeof x.category === 'string' && x.category ? x.category : 'islamic_video',
          createdAt: parseTimestampMs(x.createdAt ?? x.createdAtMs, 0),
          isActive: parseIsActive(x.isActive),
          likesCount:
            typeof x.likesCount === 'number' && Number.isFinite(x.likesCount)
              ? Math.max(0, Math.floor(x.likesCount))
              : 0,
          likedBy: Array.isArray(x.likedBy)
            ? x.likedBy.filter((u: unknown): u is string => typeof u === 'string' && Boolean(u))
            : [],
          commentsCount:
            typeof x.commentsCount === 'number' && Number.isFinite(x.commentsCount)
              ? Math.max(0, Math.floor(x.commentsCount))
              : 0,
          authorId:
            typeof x.authorId === 'string' && x.authorId.trim()
              ? x.authorId.trim()
              : typeof x.userId === 'string' && x.userId.trim()
              ? x.userId.trim()
              : undefined,
          userId:
            typeof x.userId === 'string' && x.userId.trim()
              ? x.userId.trim()
              : typeof x.authorId === 'string' && x.authorId.trim()
              ? x.authorId.trim()
              : undefined,
          authorName:
            typeof x.authorName === 'string' && x.authorName.trim()
              ? x.authorName.trim()
              : undefined,
          visibility: 'public',
          storageSource: 'local',
        };
      })
      .filter((x): x is IslamicVideoLink => x !== null)
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

function saveLocalIslamicVideos(items: IslamicVideoLink[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
  notifyLocalChange();
}

function normalizeDoc(id: string, data: Record<string, unknown> | undefined): IslamicVideoLink | null {
  if (!data || typeof data !== 'object') return null;
  const rawUrl =
    typeof data.videoUrl === 'string' && data.videoUrl.trim()
      ? data.videoUrl
      : typeof data.url === 'string'
      ? data.url
      : '';
  const url = rawUrl.trim();
  if (!url) return null;

  const createdAt = parseTimestampMs(data.createdAt ?? data.createdAtMs, 0);
  const rawLikesCount = data.likesCount ?? data.likes;
  const rawCommentsCount = data.commentsCount ?? data.commentCount;
  const rawLikedBy = Array.isArray(data.likedBy)
    ? data.likedBy.filter((u): u is string => typeof u === 'string' && Boolean(u))
    : [];

  return {
    id,
    videoUrl: url,
    title: typeof data.title === 'string' ? data.title.trim() : '',
    category:
      typeof data.category === 'string' && data.category.trim()
        ? data.category.trim()
        : 'islamic_video',
    createdAt,
    isActive: parseIsActive(data.isActive),
    likesCount:
      typeof rawLikesCount === 'number' && Number.isFinite(rawLikesCount)
        ? Math.max(0, Math.floor(rawLikesCount))
        : rawLikedBy.length,
    likedBy: rawLikedBy,
    commentsCount:
      typeof rawCommentsCount === 'number' && Number.isFinite(rawCommentsCount)
        ? Math.max(0, Math.floor(rawCommentsCount))
        : 0,
    authorId:
      typeof data.authorId === 'string' && data.authorId.trim()
        ? data.authorId.trim()
        : typeof data.userId === 'string' && data.userId.trim()
        ? data.userId.trim()
        : undefined,
    userId:
      typeof data.userId === 'string' && data.userId.trim()
        ? data.userId.trim()
        : typeof data.authorId === 'string' && data.authorId.trim()
        ? data.authorId.trim()
        : undefined,
    authorName:
      typeof data.authorName === 'string' && data.authorName.trim()
        ? data.authorName.trim()
        : undefined,
    visibility: 'public',
    storageSource: 'cloud',
  };
}

function mergeVideos(cloudItems: IslamicVideoLink[]): IslamicVideoLink[] {
  const localItems = loadLocalIslamicVideos();
  const overrides = loadOverrides();
  const byId = new Map<string, IslamicVideoLink>();

  cloudItems.forEach((item) => {
    const ov = overrides[item.id];
    if (ov?.deleted) return;
    byId.set(item.id, {
      ...item,
      isActive: ov && typeof ov.isActive === 'boolean' ? ov.isActive : item.isActive,
    });
  });

  localItems.forEach((item) => {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  });

  return Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

/**
 * Real-time subscription to `islamicVideos` WITHOUT Firestore `orderBy`
 * (prevents dropping docs missing `createdAt` or failing due to index/type mismatches).
 * Also syncs instantly with localStorage changes across components and tabs.
 */
export function subscribeIslamicVideos(
  onUpdate: (items: IslamicVideoLink[], cloudOk: boolean, cloudError?: string) => void
): () => void {
  let latestCloudItems: IslamicVideoLink[] = [];
  let cloudConnected = true;
  let lastError = '';

  const emit = () => {
    onUpdate(mergeVideos(latestCloudItems), cloudConnected, lastError);
  };

  // Emit immediately from localStorage so UI never flashes empty
  emit();

  const handleLocalSync = () => emit();
  const handleStorageSync = (e: StorageEvent) => {
    if (e.key === LOCAL_KEY || e.key === LOCAL_OVERRIDES_KEY) {
      emit();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(SYNC_EVENT, handleLocalSync);
    window.addEventListener('storage', handleStorageSync);
  }

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      islamicVideosCol,
      (snap) => {
        latestCloudItems = snap.docs
          .map((d) => normalizeDoc(d.id, d.data() as Record<string, unknown>))
          .filter((x): x is IslamicVideoLink => Boolean(x));
        cloudConnected = true;
        lastError = '';
        emit();
      },
      (err) => {
        cloudConnected = false;
        lastError = err instanceof Error ? err.message : 'Firestore read unavailable';
        console.warn('islamicVideos snapshot fallback to local:', err);
        emit();
      }
    );
  } catch (err) {
    cloudConnected = false;
    lastError = err instanceof Error ? err.message : 'Firestore init failed';
    emit();
  }

  return () => {
    unsubFirestore();
    if (typeof window !== 'undefined') {
      window.removeEventListener(SYNC_EVENT, handleLocalSync);
      window.removeEventListener('storage', handleStorageSync);
    }
  };
}

export interface VideoLinkAuthor {
  uid?: string;
  displayName?: string;
}

export async function addIslamicVideoLink(
  videoUrl: string,
  title: string,
  author?: VideoLinkAuthor | null
): Promise<{ item: IslamicVideoLink; savedTo: 'cloud' | 'local'; errorReason?: string }> {
  const cleanUrl = cleanVideoUrl(videoUrl) || videoUrl.trim();
  const cleanTitle = title.trim().slice(0, 200);
  const now = Date.now();
  const authorId = author?.uid?.trim() || '';
  const authorName = (author?.displayName || '').trim().slice(0, 80);

  const docData: Record<string, unknown> = {
    videoUrl: cleanUrl,
    title: cleanTitle,
    category: 'islamic_video',
    visibility: 'public',
    createdAt: now,
    isActive: true,
  };
  if (authorId) {
    docData.authorId = authorId;
    docData.userId = authorId;
  }
  if (authorName) {
    docData.authorName = authorName;
  }

  const notifyAdded = (id: string) => {
    if (typeof window === 'undefined') return;
    try {
      window.dispatchEvent(new CustomEvent(VIDEO_ADDED_EVENT, { detail: { id } }));
    } catch {
      // ignore
    }
  };

  try {
    const ref = await addDoc(islamicVideosCol, docData);
    notifyAdded(ref.id);
    return {
      item: {
        id: ref.id,
        videoUrl: cleanUrl,
        title: cleanTitle,
        category: 'islamic_video',
        visibility: 'public',
        createdAt: now,
        isActive: true,
        ...(authorId ? { authorId, userId: authorId } : {}),
        ...(authorName ? { authorName } : {}),
        storageSource: 'cloud',
      },
      savedTo: 'cloud',
    };
  } catch (err) {
    const errorReason = err instanceof Error ? err.message : 'permission-denied';
    console.warn('islamicVideos cloud write failed, saving locally:', err);
    const localItem: IslamicVideoLink = {
      id: `local-iv-${now}`,
      videoUrl: cleanUrl,
      title: cleanTitle,
      category: 'islamic_video',
      visibility: 'public',
      createdAt: now,
      isActive: true,
      ...(authorId ? { authorId, userId: authorId } : {}),
      ...(authorName ? { authorName } : {}),
      storageSource: 'local',
    };
    const next = [localItem, ...loadLocalIslamicVideos()];
    saveLocalIslamicVideos(next);
    notifyAdded(localItem.id);
    return { item: localItem, savedTo: 'local', errorReason };
  }
}

export async function toggleIslamicVideoActive(
  item: IslamicVideoLink,
  nextActive: boolean
): Promise<'cloud' | 'local'> {
  if (item.id.startsWith('local-iv-') || item.storageSource === 'local') {
    const next = loadLocalIslamicVideos().map((v) =>
      v.id === item.id ? { ...v, isActive: nextActive } : v
    );
    saveLocalIslamicVideos(next);
    return 'local';
  }

  try {
    await updateDoc(doc(db, 'islamicVideos', item.id), { isActive: nextActive });
    clearOverride(item.id);
    return 'cloud';
  } catch (err) {
    console.warn('islamicVideos cloud toggle failed, applying local override:', err);
    saveOverride(item.id, { isActive: nextActive, updatedAt: Date.now() });
    notifyLocalChange();
    return 'local';
  }
}

export interface DeleteVideoPermissionOptions {
  requesterUid?: string;
  isAdmin?: boolean;
}

export async function deleteIslamicVideoLink(
  item: IslamicVideoLink,
  options?: DeleteVideoPermissionOptions
): Promise<'cloud' | 'local'> {
  // Enforce owner-or-admin check whenever caller supplies permission context
  if (options && !options.isAdmin) {
    const uid = options.requesterUid?.trim();
    if (!uid || !item.authorId || item.authorId !== uid) {
      throw new Error('আপনি শুধু নিজের যোগ করা ভিডিও লিংক মুছতে পারবেন।');
    }
  }

  if (item.id.startsWith('local-iv-') || item.storageSource === 'local') {
    const next = loadLocalIslamicVideos().filter((v) => v.id !== item.id);
    saveLocalIslamicVideos(next);
    return 'local';
  }
  try {
    await deleteDoc(doc(db, 'islamicVideos', item.id));
    clearOverride(item.id);
    return 'cloud';
  } catch (err) {
    console.warn('islamicVideos cloud delete failed, hiding locally:', err);
    saveOverride(item.id, { deleted: true, updatedAt: Date.now() });
    notifyLocalChange();
    return 'local';
  }
}

// ---- Lightweight Likes & Paginated Subcollection Comments ----

function loadLocalLikesMap(): Record<string, LocalLikeEntry> {
  try {
    const raw = localStorage.getItem(LOCAL_LIKES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalLikesMap(map: Record<string, LocalLikeEntry>) {
  try {
    localStorage.setItem(LOCAL_LIKES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function loadLocalCommentsMap(): Record<string, IslamicVideoComment[]> {
  try {
    const raw = localStorage.getItem(LOCAL_COMMENTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalCommentsMap(map: Record<string, IslamicVideoComment[]>) {
  try {
    localStorage.setItem(LOCAL_COMMENTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function getLocalVideoComments(videoId: string): IslamicVideoComment[] {
  if (!videoId) return [];
  const list = loadLocalCommentsMap()[videoId];
  return Array.isArray(list) ? list : [];
}

/**
 * Computes effective like state combining Firestore doc values with any
 * local fallback toggles if Firestore rules temporarily block writes.
 */
export function getVideoLikeState(
  video: IslamicVideoLink,
  uid?: string | null
): { liked: boolean; count: number } {
  const baseLikedBy = Array.isArray(video.likedBy) ? video.likedBy : [];
  const baseCount = Math.max(0, video.likesCount ?? baseLikedBy.length ?? 0);
  const localEntry = loadLocalLikesMap()[video.id];

  if (!localEntry) {
    return {
      liked: Boolean(uid && baseLikedBy.includes(uid)),
      count: baseCount,
    };
  }

  const localLikedBy = Array.isArray(localEntry.likedBy) ? localEntry.likedBy : [];
  const mergedSet = new Set([...baseLikedBy, ...localLikedBy]);
  return {
    liked: Boolean(uid && mergedSet.has(uid)),
    count: Math.max(0, baseCount + (Number.isFinite(localEntry.delta) ? localEntry.delta : 0)),
  };
}

/**
 * Toggles a lightweight like for the authenticated user on `islamicVideos/{videoId}`.
 * Stores only uid in `likedBy` and increments/decrements `likesCount` (zero media/blob data).
 */
export async function toggleIslamicVideoLike(
  video: IslamicVideoLink,
  currentUser: UserProfile | null | undefined
): Promise<{
  ok: boolean;
  liked?: boolean;
  count?: number;
  savedTo?: 'cloud' | 'local';
  reason?: string;
}> {
  if (!video?.id) {
    return { ok: false, reason: 'ভিডিও তথ্য পাওয়া যায়নি।' };
  }
  const uid = currentUser?.uid?.trim();
  if (!uid) {
    return { ok: false, reason: 'লাইক দিতে অনুগ্রহ করে প্রথমে লগইন করুন।' };
  }

  const currentState = getVideoLikeState(video, uid);
  const nextLiked = !currentState.liked;
  const nextCount = Math.max(0, currentState.count + (nextLiked ? 1 : -1));

  // Local-only video items stay in localStorage
  if (video.id.startsWith('local-iv-') || video.storageSource === 'local') {
    const nextList = loadLocalIslamicVideos().map((v) => {
      if (v.id !== video.id) return v;
      const existing = Array.isArray(v.likedBy) ? v.likedBy : [];
      const updatedLikedBy = nextLiked
        ? Array.from(new Set([...existing, uid]))
        : existing.filter((x) => x !== uid);
      return {
        ...v,
        likedBy: updatedLikedBy,
        likesCount: Math.max(0, (v.likesCount ?? existing.length) + (nextLiked ? 1 : -1)),
      };
    });
    saveLocalIslamicVideos(nextList);
    return { ok: true, liked: nextLiked, count: nextCount, savedTo: 'local' };
  }

  try {
    await updateDoc(doc(db, 'islamicVideos', video.id), {
      likesCount: increment(nextLiked ? 1 : -1),
      likedBy: nextLiked ? arrayUnion(uid) : arrayRemove(uid),
    });

    // Clear any stale local fallback entry for this video once cloud write succeeds
    const localMap = loadLocalLikesMap();
    if (localMap[video.id]) {
      delete localMap[video.id];
      saveLocalLikesMap(localMap);
    }
    return { ok: true, liked: nextLiked, count: nextCount, savedTo: 'cloud' };
  } catch (err) {
    console.warn('islamicVideos like cloud write failed, saving locally:', err);
    const localMap = loadLocalLikesMap();
    const existing = localMap[video.id] || { likedBy: [], delta: 0 };
    const updatedLikedBy = nextLiked
      ? Array.from(new Set([...existing.likedBy, uid]))
      : existing.likedBy.filter((x) => x !== uid);
    localMap[video.id] = {
      likedBy: updatedLikedBy,
      delta: existing.delta + (nextLiked ? 1 : -1),
    };
    saveLocalLikesMap(localMap);
    return {
      ok: true,
      liked: nextLiked,
      count: nextCount,
      savedTo: 'local',
      reason: 'সার্ভারে অনুমতি না থাকায় লাইকটি আপাতত এই ডিভাইসে সংরক্ষিত হয়েছে।',
    };
  }
}

function normalizeCommentDoc(
  id: string,
  videoId: string,
  data: Record<string, unknown> | undefined
): IslamicVideoComment | null {
  if (!data || typeof data !== 'object') return null;
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) return null;

  const authorId =
    typeof data.authorId === 'string' && data.authorId.trim()
      ? data.authorId.trim()
      : typeof data.userId === 'string'
      ? data.userId.trim()
      : '';

  const authorPhoto =
    typeof data.authorPhoto === 'string' &&
    data.authorPhoto.length > 0 &&
    data.authorPhoto.length <= 500 &&
    !data.authorPhoto.startsWith('data:')
      ? data.authorPhoto
      : undefined;

  return {
    id,
    videoId,
    text,
    authorName:
      typeof data.authorName === 'string' && data.authorName.trim()
        ? data.authorName.trim()
        : 'পাঠক',
    authorId,
    userId: authorId,
    authorPhoto,
    createdAt: parseTimestampMs(data.createdAt, 0),
    storageSource: 'cloud',
  };
}

/**
 * Quota-efficient paginated fetch for `islamicVideos/{videoId}/comments`.
 * Uses one-time `getDocs` with `limit(pageSize)` (no background listeners!).
 */
export async function fetchIslamicVideoComments(
  videoId: string,
  pageSize = VIDEO_COMMENTS_PAGE_SIZE,
  cursor?: QueryDocumentSnapshot | null
): Promise<{
  comments: IslamicVideoComment[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  source: 'cloud' | 'local';
  errorReason?: string;
}> {
  if (!videoId) {
    return { comments: [], lastDoc: null, hasMore: false, source: 'local' };
  }

  const localComments = getLocalVideoComments(videoId);
  if (videoId.startsWith('local-iv-')) {
    return {
      comments: localComments.slice(0, pageSize),
      lastDoc: null,
      hasMore: false,
      source: 'local',
    };
  }

  const commentsCol = collection(db, 'islamicVideos', videoId, 'comments');
  const safeLimit = Math.max(1, Math.min(pageSize, 30));

  try {
    const q = cursor
      ? query(commentsCol, orderBy('createdAt', 'desc'), startAfter(cursor), limit(safeLimit))
      : query(commentsCol, orderBy('createdAt', 'desc'), limit(safeLimit));
    const snap = await getDocs(q);
    const cloudItems = snap.docs
      .map((d) => normalizeCommentDoc(d.id, videoId, d.data() as Record<string, unknown>))
      .filter((x): x is IslamicVideoComment => x !== null);

    // Merge any unsynced local fallback comments on first page only
    const merged = cursor
      ? cloudItems
      : mergeUniqueComments(cloudItems, localComments).sort(
          (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
        );

    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      comments: merged,
      lastDoc,
      hasMore: snap.docs.length === safeLimit,
      source: 'cloud',
    };
  } catch (err) {
    // Fallback if orderBy fails (e.g., mixed timestamp types or missing index) while keeping strict limit()
    try {
      const fallbackSnap = await getDocs(query(commentsCol, limit(safeLimit)));
      const cloudItems = fallbackSnap.docs
        .map((d) => normalizeCommentDoc(d.id, videoId, d.data() as Record<string, unknown>))
        .filter((x): x is IslamicVideoComment => x !== null);
      const merged = mergeUniqueComments(cloudItems, localComments).sort(
        (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
      );
      return {
        comments: merged,
        lastDoc: null,
        hasMore: false,
        source: 'cloud',
      };
    } catch (innerErr) {
      const errorReason =
        innerErr instanceof Error
          ? innerErr.message
          : err instanceof Error
          ? err.message
          : 'কমেন্ট লোড করা যায়নি';
      console.warn('islamicVideos comments read failed, showing local:', innerErr);
      return {
        comments: localComments.slice(0, safeLimit),
        lastDoc: null,
        hasMore: false,
        source: 'local',
        errorReason,
      };
    }
  }
}

function mergeUniqueComments(
  primary: IslamicVideoComment[],
  secondary: IslamicVideoComment[]
): IslamicVideoComment[] {
  const seen = new Set<string>();
  const out: IslamicVideoComment[] = [];
  for (const c of [...primary, ...secondary]) {
    if (!c?.id || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

/**
 * Adds a lightweight text comment under `islamicVideos/{videoId}/comments`
 * with `text`, `authorName`, `authorId`, `userId`, and `createdAt`.
 * Performs strict validation for logged-out users, empty text, and max length.
 */
export async function addIslamicVideoComment(
  video: IslamicVideoLink,
  rawText: string,
  currentUser: UserProfile | null | undefined
): Promise<{
  ok: boolean;
  comment?: IslamicVideoComment;
  savedTo?: 'cloud' | 'local';
  reason?: string;
}> {
  if (!video?.id) {
    return { ok: false, reason: 'ভিডিও তথ্য পাওয়া যায়নি।' };
  }
  const uid = currentUser?.uid?.trim();
  if (!uid) {
    return { ok: false, reason: 'কমেন্ট করতে অনুগ্রহ করে প্রথমে লগইন করুন।' };
  }

  const text = (rawText || '').trim().slice(0, VIDEO_COMMENT_MAX_LENGTH);
  if (!text) {
    return { ok: false, reason: 'অনুগ্রহ করে কিছু লিখে কমেন্ট করুন।' };
  }

  const authorName = (currentUser?.displayName || 'পাঠক').trim().slice(0, 80) || 'পাঠক';
  const rawPhoto = typeof currentUser?.photoURL === 'string' ? currentUser.photoURL.trim() : '';
  // Skip large/data URLs so comment documents stay ultra-lightweight
  const safePhoto =
    rawPhoto && rawPhoto.length <= 500 && !rawPhoto.startsWith('data:') ? rawPhoto : undefined;

  const now = Date.now();
  const payload: Record<string, unknown> = {
    text,
    authorName,
    authorId: uid,
    userId: uid,
    createdAt: now,
  };
  if (safePhoto) {
    payload.authorPhoto = safePhoto;
  }

  // Local-only videos stay in localStorage
  if (video.id.startsWith('local-iv-') || video.storageSource === 'local') {
    const localComment: IslamicVideoComment = {
      id: `local-vc-${now}`,
      videoId: video.id,
      text,
      authorName,
      authorId: uid,
      userId: uid,
      authorPhoto: safePhoto,
      createdAt: now,
      storageSource: 'local',
    };
    const map = loadLocalCommentsMap();
    map[video.id] = [localComment, ...(Array.isArray(map[video.id]) ? map[video.id] : [])];
    saveLocalCommentsMap(map);

    const nextVideos = loadLocalIslamicVideos().map((v) =>
      v.id === video.id ? { ...v, commentsCount: (v.commentsCount ?? 0) + 1 } : v
    );
    saveLocalIslamicVideos(nextVideos);
    return { ok: true, comment: localComment, savedTo: 'local' };
  }

  try {
    const commentsCol = collection(db, 'islamicVideos', video.id, 'comments');
    const ref = await addDoc(commentsCol, payload);

    // Best-effort lightweight count increment on parent doc (never fails comment submission)
    updateDoc(doc(db, 'islamicVideos', video.id), {
      commentsCount: increment(1),
    }).catch((countErr) => {
      console.warn('islamicVideos commentsCount increment skipped:', countErr);
    });

    const saved: IslamicVideoComment = {
      id: ref.id,
      videoId: video.id,
      text,
      authorName,
      authorId: uid,
      userId: uid,
      authorPhoto: safePhoto,
      createdAt: now,
      storageSource: 'cloud',
    };
    return { ok: true, comment: saved, savedTo: 'cloud' };
  } catch (err) {
    console.warn('islamicVideos comment cloud write failed, saving locally:', err);
    const localComment: IslamicVideoComment = {
      id: `local-vc-${now}`,
      videoId: video.id,
      text,
      authorName,
      authorId: uid,
      userId: uid,
      authorPhoto: safePhoto,
      createdAt: now,
      storageSource: 'local',
    };
    const map = loadLocalCommentsMap();
    map[video.id] = [localComment, ...(Array.isArray(map[video.id]) ? map[video.id] : [])];
    saveLocalCommentsMap(map);
    return {
      ok: true,
      comment: localComment,
      savedTo: 'local',
      reason: 'সার্ভারে অনুমতি না থাকায় কমেন্টটি আপাতত এই ডিভাইসে সংরক্ষিত হয়েছে।',
    };
  }
}
