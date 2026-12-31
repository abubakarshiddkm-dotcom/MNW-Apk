import type { UserProfile } from '../types';

const ACTIVE_USER_KEY = 'mnw_active_user_cache_v1';

/**
 * Reads the last active authenticated user profile metadata (no passwords or tokens)
 * so the UI renders the exact signed-in account on frame 1 without flashing a default
 * or old account while Firebase Auth/Firestore reconnects.
 */
export function loadActiveUserCache(): UserProfile | null {
  try {
    const raw = localStorage.getItem(ACTIVE_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile> | null;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'সদস্য',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : '',
      location: typeof parsed.location === 'string' ? parsed.location : 'বাংলাদেশ',
      bio: typeof parsed.bio === 'string' ? parsed.bio : '',
      photoURL: typeof parsed.photoURL === 'string' ? parsed.photoURL : '',
      coverURL: typeof parsed.coverURL === 'string' ? parsed.coverURL : '',
      photoLocked: Boolean(parsed.photoLocked),
      coverLocked: Boolean(parsed.coverLocked),
      friends: Array.isArray(parsed.friends) ? parsed.friends : [],
      followers: Array.isArray(parsed.followers) ? parsed.followers : [],
      following: Array.isArray(parsed.following) ? parsed.following : [],
      createdAtMs: typeof parsed.createdAtMs === 'number' ? parsed.createdAtMs : Date.now(),
      lastSeenMs: typeof parsed.lastSeenMs === 'number' ? parsed.lastSeenMs : undefined,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : undefined,
    };
  } catch {
    return null;
  }
}

export function saveActiveUserCache(profile: UserProfile | null): void {
  try {
    if (!profile) {
      localStorage.removeItem(ACTIVE_USER_KEY);
      return;
    }
    const serialized = JSON.stringify(profile);
    try {
      localStorage.setItem(ACTIVE_USER_KEY, serialized);
    } catch {
      // If oversized base64 coverURL/photoURL hits quota, keep compact metadata intact
      const compact: UserProfile = {
        ...profile,
        coverURL:
          profile.coverURL &&
          profile.coverURL.startsWith('data:') &&
          profile.coverURL.length > 24000
            ? ''
            : profile.coverURL,
        photoURL:
          profile.photoURL &&
          profile.photoURL.startsWith('data:') &&
          profile.photoURL.length > 24000
            ? ''
            : profile.photoURL,
      };
      try {
        localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(compact));
      } catch {
        // ignore restricted storage
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function clearActiveUserCache(): void {
  try {
    localStorage.removeItem(ACTIVE_USER_KEY);
  } catch {
    // ignore
  }
}
