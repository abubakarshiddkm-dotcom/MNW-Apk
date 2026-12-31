export type SavedAccountProvider = 'password' | 'google' | 'phone';

export interface SavedAccountEntry {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  photoURL: string;
  provider: SavedAccountProvider;
  lastUsedMs: number;
}

const STORAGE_KEY = 'mnw_saved_accounts_v1';
export const MAX_SAVED_ACCOUNTS = 15;

export function getSavedAccounts(): SavedAccountEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedAccountEntry =>
          !!item &&
          typeof item.uid === 'string' &&
          item.uid.length > 0 &&
          typeof item.displayName === 'string'
      )
      .sort((a, b) => (b.lastUsedMs || 0) - (a.lastUsedMs || 0));
  } catch {
    return [];
  }
}

function persistAccounts(list: SavedAccountEntry[]) {
  const trimmed = list
    .sort((a, b) => (b.lastUsedMs || 0) - (a.lastUsedMs || 0))
    .slice(0, MAX_SAVED_ACCOUNTS);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If large base64 avatars exceed localStorage quota, keep all account entries intact
    // by stripping oversized data URLs from the cached copy (Firestore holds the real photo).
    const compact = trimmed.map((entry) => ({
      ...entry,
      photoURL:
        entry.photoURL && entry.photoURL.startsWith('data:') && entry.photoURL.length > 12000
          ? ''
          : entry.photoURL,
    }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage errors in restricted environments
    }
  }
}

export function upsertSavedAccount(
  entry: Omit<SavedAccountEntry, 'lastUsedMs'> & { lastUsedMs?: number }
): SavedAccountEntry[] {
  const current = getSavedAccounts();
  const existing = current.find((item) => item.uid === entry.uid);

  const nextEntry: SavedAccountEntry = {
    uid: entry.uid,
    displayName: entry.displayName || existing?.displayName || 'সদস্য',
    email: entry.email || existing?.email || '',
    phoneNumber: entry.phoneNumber || existing?.phoneNumber || '',
    // Keep existing custom photo if incoming value is empty
    photoURL: entry.photoURL || existing?.photoURL || '',
    provider: entry.provider || existing?.provider || 'password',
    lastUsedMs: entry.lastUsedMs || Date.now(),
  };

  const merged = [nextEntry, ...current.filter((item) => item.uid !== entry.uid)];
  persistAccounts(merged);
  return getSavedAccounts();
}

export function updateSavedAccountPhoto(uid: string, photoURL: string): SavedAccountEntry[] {
  const current = getSavedAccounts();
  const updated = current.map((item) =>
    item.uid === uid ? { ...item, photoURL } : item
  );
  persistAccounts(updated);
  return getSavedAccounts();
}

export function updateSavedAccountName(uid: string, displayName: string): SavedAccountEntry[] {
  const current = getSavedAccounts();
  const updated = current.map((item) =>
    item.uid === uid ? { ...item, displayName } : item
  );
  persistAccounts(updated);
  return getSavedAccounts();
}

export function removeSavedAccount(uid: string): SavedAccountEntry[] {
  const next = getSavedAccounts().filter((item) => item.uid !== uid);
  persistAccounts(next);
  return next;
}
