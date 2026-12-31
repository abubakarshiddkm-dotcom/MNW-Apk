import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import type { OpportunityCategory, OpportunityItem } from '../types';

const LOCAL_OPPORTUNITIES_KEY = 'mnw_opportunities_v1';
const SAVED_ITEMS_KEY_PREFIX = 'mnw_saved_opportunities_v1_';

export const opportunitiesCol = collection(db, 'opportunities');

export function isValidOfficialHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractDomainFromUrl(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function loadLocalOpportunities(): OpportunityItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_OPPORTUNITIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalOpportunities(items: OpportunityItem[]) {
  try {
    localStorage.setItem(LOCAL_OPPORTUNITIES_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSavedOpportunityIds(userKey: string): string[] {
  try {
    const raw = localStorage.getItem(`${SAVED_ITEMS_KEY_PREFIX}${userKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function persistSavedOpportunityIds(userKey: string, ids: string[]) {
  try {
    localStorage.setItem(`${SAVED_ITEMS_KEY_PREFIX}${userKey}`, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

/**
 * Subscribes to Firestore `opportunities` collection (if allowed by existing rules),
 * gracefully falling back to localStorage without modifying or weakening security rules.
 */
export function subscribeOpportunities(
  onUpdate: (items: OpportunityItem[], cloudConnected: boolean) => void
): () => void {
  const q = query(opportunitiesCol, orderBy('createdAtMs', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const cloudItems = snap.docs.map((d) => ({
        ...(d.data() as Omit<OpportunityItem, 'id'>),
        id: d.id,
        storageSource: 'cloud' as const,
      }));
      const localOnly = loadLocalOpportunities().filter((item) =>
        item.id.startsWith('local-opp-')
      );
      onUpdate(
        [...cloudItems, ...localOnly].sort((a, b) => b.createdAtMs - a.createdAtMs),
        true
      );
    },
    () => {
      onUpdate(
        loadLocalOpportunities().sort((a, b) => b.createdAtMs - a.createdAtMs),
        false
      );
    }
  );
}

export interface OpportunityInputPayload {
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
  createdByUid?: string;
}

export async function createOpportunity(
  payload: OpportunityInputPayload
): Promise<{ item: OpportunityItem; savedTo: 'cloud' | 'local' }> {
  const now = Date.now();
  const cleanUrl = payload.officialUrl.trim();
  const docData = {
    title: payload.title.trim(),
    organization: payload.organization.trim(),
    category: payload.category,
    district: payload.district.trim() || 'সারা বাংলাদেশ',
    qualification: payload.qualification.trim() || 'যেকোনো যোগ্যতা',
    deadline: payload.deadline?.trim() || '',
    description: payload.description.trim(),
    officialUrl: cleanUrl,
    sourceLabel: payload.sourceLabel?.trim() || extractDomainFromUrl(cleanUrl),
    verifiedSource: payload.verifiedSource,
    createdAtMs: now,
    createdByUid: payload.createdByUid || '',
  };

  try {
    const ref = await addDoc(opportunitiesCol, docData);
    return {
      item: { id: ref.id, ...docData, storageSource: 'cloud' },
      savedTo: 'cloud',
    };
  } catch {
    const localItem: OpportunityItem = {
      id: `local-opp-${now}`,
      ...docData,
      storageSource: 'local',
    };
    const next = [localItem, ...loadLocalOpportunities()];
    saveLocalOpportunities(next);
    return { item: localItem, savedTo: 'local' };
  }
}

export async function updateOpportunityItem(
  item: OpportunityItem,
  payload: OpportunityInputPayload
): Promise<{ savedTo: 'cloud' | 'local' }> {
  const cleanUrl = payload.officialUrl.trim();
  const patch = {
    title: payload.title.trim(),
    organization: payload.organization.trim(),
    category: payload.category,
    district: payload.district.trim() || 'সারা বাংলাদেশ',
    qualification: payload.qualification.trim() || 'যেকোনো যোগ্যতা',
    deadline: payload.deadline?.trim() || '',
    description: payload.description.trim(),
    officialUrl: cleanUrl,
    sourceLabel: payload.sourceLabel?.trim() || extractDomainFromUrl(cleanUrl),
    verifiedSource: payload.verifiedSource,
    updatedAtMs: Date.now(),
  };

  if (item.id.startsWith('local-opp-') || item.storageSource === 'local') {
    const next = loadLocalOpportunities().map((x) =>
      x.id === item.id ? { ...x, ...patch } : x
    );
    saveLocalOpportunities(next);
    return { savedTo: 'local' };
  }

  await updateDoc(doc(db, 'opportunities', item.id), patch);
  return { savedTo: 'cloud' };
}

export async function deleteOpportunityItem(
  item: OpportunityItem
): Promise<'cloud' | 'local'> {
  if (item.id.startsWith('local-opp-') || item.storageSource === 'local') {
    const next = loadLocalOpportunities().filter((x) => x.id !== item.id);
    saveLocalOpportunities(next);
    return 'local';
  }
  await deleteDoc(doc(db, 'opportunities', item.id));
  return 'cloud';
}
