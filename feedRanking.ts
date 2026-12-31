/**
 * Lightweight client-side ranking, seen-tracking, and shuffled endless loop helpers.
 * Uses localStorage only — zero extra Firestore reads or writes.
 */

const SEEN_VIDEOS_KEY = 'mnw_seen_videos_v1';
const VIDEO_AFFINITY_KEY = 'mnw_video_affinity_v1';
const SHUFFLE_SEED_KEY = 'mnw_feed_shuffle_seed_v1';

const MAX_SEEN_ENTRIES = 300;
const SEED_TTL_MS = 2.5 * 60 * 60 * 1000; // Rotate automatically every 2.5 hours

interface AffinityState {
  providers: Record<string, number>;
  categories: Record<string, number>;
  topics: Record<string, number>;
}

interface StoredSeed {
  seed: number;
  expiresAt: number;
}

const TOPIC_KEYWORDS = [
  'ওয়াজ',
  'ওয়াজ',
  'কোরআন',
  'কুরআন',
  'তিলাওয়াত',
  'তিলাওয়াত',
  'কিরাত',
  'হাদিস',
  'দোয়া',
  'দোয়া',
  'নামাজ',
  'রোজা',
  'রমজান',
  'নাত',
  'গজল',
  'হামদ',
  'তাফসির',
  'তাফসীর',
  'সিরাত',
  'সীরাত',
  'ইসলাম',
  'সূরা',
  'মসজিদ',
  'হজ',
  'যাকাত',
  'জুম্মা',
  'জুমুআ',
  'nasheed',
  'quran',
  'surah',
  'dua',
  'hadith',
  'waz',
  'islamic',
  'tilawat',
  'bayan',
];

function safeParseJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeSaveJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

/** Fast deterministic PRNG (Mulberry32) */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generates or reuses a periodic shuffle seed (rotates every ~2.5 hours). */
export function getPeriodicSeed(forceRotate = false): number {
  const now = Date.now();
  if (!forceRotate) {
    const stored = safeParseJson<StoredSeed | null>(SHUFFLE_SEED_KEY, null);
    if (
      stored &&
      typeof stored.seed === 'number' &&
      Number.isFinite(stored.seed) &&
      typeof stored.expiresAt === 'number' &&
      stored.expiresAt > now
    ) {
      return stored.seed;
    }
  }
  const freshSeed = Math.floor(Math.random() * 0xffffffff) ^ (now & 0xffffffff);
  safeSaveJson(SHUFFLE_SEED_KEY, {
    seed: freshSeed >>> 0,
    expiresAt: now + SEED_TTL_MS,
  });
  return freshSeed >>> 0;
}

export function getFreshSeed(): number {
  return (Math.floor(Math.random() * 0xffffffff) ^ (Date.now() & 0xffffffff)) >>> 0;
}

/** Fisher-Yates shuffle without mutating input. Optionally avoids putting avoidFirstId at index 0. */
export function shuffleWithSeed<T>(
  items: readonly T[],
  seed: number,
  avoidFirstId?: string,
  getId?: (item: T) => string
): T[] {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }
  const copy = [...items];
  const rng = createSeededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  if (avoidFirstId && getId && getId(copy[0]) === avoidFirstId) {
    const swapIdx = 1 + Math.floor(rng() * (copy.length - 1));
    const tmp = copy[0];
    copy[0] = copy[swapIdx];
    copy[swapIdx] = tmp;
  }
  return copy;
}

export function getSeenVideosMap(): Record<string, number> {
  const raw = safeParseJson<Record<string, unknown>>(SEEN_VIDEOS_KEY, {});
  const clean: Record<string, number> = {};
  for (const [id, val] of Object.entries(raw)) {
    if (id && typeof val === 'number' && Number.isFinite(val) && val > 0) {
      clean[id] = val;
    }
  }
  return clean;
}

/** Lightweightly records a video ID as seen in localStorage (capped to last 300 entries). */
export function markVideoSeen(videoId?: string | null): void {
  const id = typeof videoId === 'string' ? videoId.trim() : '';
  if (!id) return;
  const map = getSeenVideosMap();
  map[id] = Date.now();
  const entries = Object.entries(map);
  if (entries.length > MAX_SEEN_ENTRIES) {
    entries.sort((a, b) => b[1] - a[1]);
    const trimmed: Record<string, number> = {};
    for (let i = 0; i < MAX_SEEN_ENTRIES; i++) {
      trimmed[entries[i][0]] = entries[i][1];
    }
    safeSaveJson(SEEN_VIDEOS_KEY, trimmed);
    return;
  }
  safeSaveJson(SEEN_VIDEOS_KEY, map);
}

function getAffinityState(): AffinityState {
  const raw = safeParseJson<Partial<AffinityState>>(VIDEO_AFFINITY_KEY, {});
  return {
    providers: raw.providers && typeof raw.providers === 'object' ? raw.providers : {},
    categories: raw.categories && typeof raw.categories === 'object' ? raw.categories : {},
    topics: raw.topics && typeof raw.topics === 'object' ? raw.topics : {},
  };
}

function normalizeProviderKey(providerLabel?: string, videoUrl?: string): string {
  const label = (providerLabel || '').toLowerCase();
  if (label.includes('youtube')) return 'youtube';
  if (label.includes('facebook')) return 'facebook';
  if (label.includes('tiktok')) return 'tiktok';
  if (label.includes('vimeo')) return 'vimeo';
  if (label.includes('dailymotion')) return 'dailymotion';
  if (label.includes('সরাসরি')) return 'direct';
  const url = (videoUrl || '').toLowerCase();
  if (url.includes('youtu')) return 'youtube';
  if (url.includes('facebook') || url.includes('fb.watch')) return 'facebook';
  if (url.includes('tiktok')) return 'tiktok';
  if (url.includes('vimeo')) return 'vimeo';
  return 'other';
}

function extractTopics(title?: string): string[] {
  if (!title || typeof title !== 'string') return [];
  const lower = title.toLowerCase();
  const matched: string[] = [];
  for (const kw of TOPIC_KEYWORDS) {
    if (lower.includes(kw)) {
      matched.push(kw);
      if (matched.length >= 4) break;
    }
  }
  return matched;
}

function bumpMapScore(map: Record<string, number>, key: string, weight: number): void {
  if (!key) return;
  const prev = typeof map[key] === 'number' && Number.isFinite(map[key]) ? map[key] : 0;
  // Cap at 50 so one category never permanently monopolizes the entire feed
  map[key] = Math.min(50, Math.max(0, prev + weight));
}

/**
 * Lightly records user interest (provider/category/title keywords) on Like, Comment, or Watch.
 * Never touches Firestore.
 */
export function recordVideoAffinity(
  video: { category?: string; title?: string; videoUrl?: string } | null | undefined,
  providerLabel: string | undefined,
  weight = 1
): void {
  if (!video || !Number.isFinite(weight) || weight <= 0) return;
  const state = getAffinityState();
  const providerKey = normalizeProviderKey(providerLabel, video.videoUrl);
  const categoryKey = (video.category || 'islamic_video').trim().toLowerCase();

  bumpMapScore(state.providers, providerKey, weight);
  bumpMapScore(state.categories, categoryKey, weight);

  const topics = extractTopics(video.title);
  for (const topic of topics) {
    bumpMapScore(state.topics, topic, weight);
  }

  safeSaveJson(VIDEO_AFFINITY_KEY, state);
}

function computeAffinityBoost(
  video: { category?: string; title?: string; videoUrl?: string },
  providerLabel: string | undefined,
  state: AffinityState
): number {
  const providerKey = normalizeProviderKey(providerLabel, video.videoUrl);
  const categoryKey = (video.category || 'islamic_video').trim().toLowerCase();
  let score = 0;
  score += Math.min(1, (state.providers[providerKey] || 0) / 25) * 0.3;
  score += Math.min(1, (state.categories[categoryKey] || 0) / 25) * 0.2;
  const topics = extractTopics(video.title);
  if (topics.length > 0) {
    let topicSum = 0;
    for (const t of topics) {
      topicSum += state.topics[t] || 0;
    }
    score += Math.min(1, topicSum / 20) * 0.5;
  }
  return score;
}

/**
 * Ranks videos so:
 * 1. Unseen videos always appear before seen videos.
 * 2. Videos in categories/topics/providers the user likes or watches float slightly higher.
 * 3. Order is genuinely shuffled using `seed` so it never repeats the exact same first-post sequence.
 */
export function rankAndShuffleVideos<
  T extends { id: string; title?: string; category?: string; videoUrl?: string }
>(
  videos: readonly T[],
  seed: number,
  getProviderLabel?: (video: T) => string,
  avoidFirstId?: string
): T[] {
  if (!Array.isArray(videos) || videos.length === 0) return [];
  const valid = videos.filter((v): v is T => Boolean(v && v.id));
  if (valid.length <= 1) return valid;

  const seenMap = getSeenVideosMap();
  const affinity = getAffinityState();
  const rng = createSeededRng(seed);

  const unseen: { item: T; score: number }[] = [];
  const seen: { item: T; score: number }[] = [];

  let minSeenAt = Infinity;
  let maxSeenAt = 0;
  for (const v of valid) {
    const ts = seenMap[v.id];
    if (ts) {
      if (ts < minSeenAt) minSeenAt = ts;
      if (ts > maxSeenAt) maxSeenAt = ts;
    }
  }
  const seenSpan = Math.max(1, maxSeenAt - minSeenAt);

  for (const v of valid) {
    const providerLabel = getProviderLabel ? getProviderLabel(v) : undefined;
    const affinityBoost = computeAffinityBoost(v, providerLabel, affinity);
    const seenAt = seenMap[v.id];
    const jitter = rng();

    if (!seenAt) {
      // Unseen: shuffled first, gently boosted by affinity
      unseen.push({
        item: v,
        score: jitter * 1.0 + affinityBoost * 0.55,
      });
    } else {
      // Seen: older-seen slightly preferred over just-seen, shuffled with affinity nudge
      const freshnessPenalty = (seenAt - minSeenAt) / seenSpan; // 0 = oldest, 1 = most recent
      seen.push({
        item: v,
        score: jitter * 1.0 + affinityBoost * 0.4 + (1 - freshnessPenalty) * 0.45,
      });
    }
  }

  unseen.sort((a, b) => b.score - a.score);
  seen.sort((a, b) => b.score - a.score);

  const combined = [...unseen.map((x) => x.item), ...seen.map((x) => x.item)];

  if (avoidFirstId && combined.length > 1 && combined[0].id === avoidFirstId) {
    const tmp = combined[0];
    combined[0] = combined[1];
    combined[1] = tmp;
  }

  return combined;
}
