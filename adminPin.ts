import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const PIN_STORAGE_KEY = 'mnw_admin_pin_hash_v1';
const ADMIN_SESSION_KEY = 'mnw_admin_session_v1';
const PIN_SALT = 'mnw-admin-v1:';
// Default admin PIN stored strictly as a salted SHA-256 hash (never plaintext in UI or code)
const DEFAULT_ADMIN_PIN_HASH =
  '2dcb2798367010a1952a3116cc09e2be5841533fa4680bd08429624e0ae6f114';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

function normalizePin(raw: string): string {
  return raw
    .trim()
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

async function sha256Hex(input: string): Promise<string> {
  const salted = `${PIN_SALT}${input}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(salted);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal deterministic fallback if Web Crypto is unavailable
  let h1 = 0xdeadbeef ^ salted.length;
  let h2 = 0x41c6ce57 ^ salted.length;
  for (let i = 0; i < salted.length; i += 1) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function getLocalPinHash(): string {
  try {
    const saved = localStorage.getItem(PIN_STORAGE_KEY);
    if (saved && saved.length >= 16) return saved;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_ADMIN_PIN_HASH;
}

function setLocalPinHash(hash: string): void {
  try {
    localStorage.setItem(PIN_STORAGE_KEY, hash);
  } catch {
    // ignore storage errors
  }
}

export function getSavedAdminSession(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSavedAdminSession(active: boolean): void {
  try {
    if (active) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    } else {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function syncAdminPinHashFromCloud(): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'siteSettings', 'security'));
    if (snap.exists()) {
      const data = snap.data() as { pinHash?: unknown };
      if (typeof data.pinHash === 'string' && data.pinHash.length >= 16) {
        setLocalPinHash(data.pinHash);
        return data.pinHash;
      }
    }
  } catch {
    // fallback to local hash silently
  }
  return getLocalPinHash();
}

export async function verifyAdminPin(rawPin: string): Promise<boolean> {
  const clean = normalizePin(rawPin);
  if (!clean) return false;
  const candidateHash = await sha256Hex(clean);
  const activeHash = await syncAdminPinHashFromCloud();
  if (candidateHash === activeHash) return true;
  // Also accept local hash if cloud sync wasn't updated yet
  return candidateHash === getLocalPinHash();
}

export async function changeAdminPin(
  currentPin: string,
  newPin: string
): Promise<{ ok: boolean; error?: string; syncedToCloud?: boolean }> {
  const cleanCurrent = normalizePin(currentPin);
  const cleanNew = normalizePin(newPin);

  if (!cleanCurrent) {
    return { ok: false, error: 'বর্তমান অ্যাডমিন পিন দিন।' };
  }
  if (cleanNew.length < 4) {
    return { ok: false, error: 'নতুন পিন কমপক্ষে ৪ অক্ষরের হতে হবে।' };
  }
  if (cleanNew.length > 24) {
    return { ok: false, error: 'পিন সর্বোচ্চ ২৪ অক্ষরের হতে পারবে।' };
  }

  const validCurrent = await verifyAdminPin(cleanCurrent);
  if (!validCurrent) {
    return { ok: false, error: 'বর্তমান অ্যাডমিন পিনটি সঠিক নয়।' };
  }

  const newHash = await sha256Hex(cleanNew);
  setLocalPinHash(newHash);

  let syncedToCloud = false;
  try {
    await setDoc(
      doc(db, 'siteSettings', 'security'),
      { pinHash: newHash, updatedAtMs: Date.now() },
      { merge: true }
    );
    syncedToCloud = true;
  } catch {
    // local update already succeeded
  }

  return { ok: true, syncedToCloud };
}
