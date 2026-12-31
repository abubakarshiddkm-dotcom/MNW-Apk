import { useEffect, useRef } from 'react';

export interface NavHistorySnapshot {
  view: string;
  selectedProfileUid: string | null;
  activeChatRecipientUid: string | null;
  highlightPostId: string | null;
  activeCategory?: string;
  sortBy?: 'newest' | 'popular';
}

const NAV_STORAGE_KEY = 'mnw_last_nav_v1';

interface OverlayEntry {
  id: string;
  onClose: () => void;
}

type NavListener = (snapshot: NavHistorySnapshot) => void;

const overlayStack: OverlayEntry[] = [];
let navListener: NavListener | null = null;
let listenerAttached = false;
let suppressNextPopCount = 0;
let overlayCounter = 0;

function isNavSnapshot(value: unknown): value is NavHistorySnapshot {
  return (
    !!value &&
    typeof value === 'object' &&
    'view' in value &&
    typeof (value as NavHistorySnapshot).view === 'string'
  );
}

function encodeSnapshotHash(snapshot: NavHistorySnapshot): string {
  const params = new URLSearchParams();
  if (snapshot.view && snapshot.view !== 'feed') {
    params.set('view', snapshot.view);
  }
  if (snapshot.selectedProfileUid) {
    params.set('profile', snapshot.selectedProfileUid);
  }
  if (snapshot.activeChatRecipientUid) {
    params.set('chat', snapshot.activeChatRecipientUid);
  }
  if (snapshot.highlightPostId) {
    params.set('post', snapshot.highlightPostId);
  }
  if (snapshot.activeCategory && snapshot.activeCategory !== 'সব') {
    params.set('cat', snapshot.activeCategory);
  }
  if (snapshot.sortBy && snapshot.sortBy !== 'newest') {
    params.set('sort', snapshot.sortBy);
  }
  const str = params.toString();
  return str ? `#${str}` : '';
}

function saveNavToSession(snapshot: NavHistorySnapshot) {
  try {
    sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore restricted storage
  }
}

function syncUrlForSnapshot(snapshot: NavHistorySnapshot): string {
  saveNavToSession(snapshot);
  if (typeof window === 'undefined') return '';
  const hash = encodeSnapshotHash(snapshot);
  return `${window.location.pathname}${window.location.search}${hash}`;
}

export function loadInitialNavSnapshot(validViews: readonly string[]): NavHistorySnapshot {
  const fallback: NavHistorySnapshot = {
    view: 'feed',
    selectedProfileUid: null,
    activeChatRecipientUid: null,
    highlightPostId: null,
    activeCategory: 'সব',
    sortBy: 'newest',
  };

  if (typeof window === 'undefined') return fallback;

  const searchPost = new URLSearchParams(window.location.search).get('post');
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;

  // 1) Prefer URL hash parameters (exact shareable / refreshable route state)
  if (rawHash) {
    const params = new URLSearchParams(rawHash);
    const hashView = params.get('view') || 'feed';
    const safeView = validViews.includes(hashView) ? hashView : 'feed';
    const sortParam = params.get('sort');
    return {
      view: safeView,
      selectedProfileUid: params.get('profile') || null,
      activeChatRecipientUid: params.get('chat') || null,
      highlightPostId: params.get('post') || searchPost || null,
      activeCategory: params.get('cat') || 'সব',
      sortBy: sortParam === 'popular' ? 'popular' : 'newest',
    };
  }

  // 2) If a direct ?post= query link was opened, honor it on the feed
  if (searchPost) {
    return { ...fallback, highlightPostId: searchPost };
  }

  // 3) Fallback to sessionStorage so soft/hard reload keeps the user on the same screen
  try {
    const saved = sessionStorage.getItem(NAV_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<NavHistorySnapshot>;
      if (parsed && typeof parsed.view === 'string' && validViews.includes(parsed.view)) {
        return {
          view: parsed.view,
          selectedProfileUid:
            typeof parsed.selectedProfileUid === 'string' ? parsed.selectedProfileUid : null,
          activeChatRecipientUid:
            typeof parsed.activeChatRecipientUid === 'string'
              ? parsed.activeChatRecipientUid
              : null,
          highlightPostId:
            typeof parsed.highlightPostId === 'string' ? parsed.highlightPostId : null,
          activeCategory:
            typeof parsed.activeCategory === 'string' ? parsed.activeCategory : 'সব',
          sortBy: parsed.sortBy === 'popular' ? 'popular' : 'newest',
        };
      }
    }
  } catch {
    // ignore
  }

  return fallback;
}

function handleGlobalPopState(event: PopStateEvent) {
  if (suppressNextPopCount > 0) {
    suppressNextPopCount -= 1;
    return;
  }

  // Always close the topmost open modal / overlay first
  if (overlayStack.length > 0) {
    const top = overlayStack.pop();
    if (top) {
      top.onClose();
    }
    return;
  }

  // Otherwise restore the previous in-app screen/profile/chat snapshot
  const state = event.state as { __mnwNav?: unknown } | null;
  if (state && isNavSnapshot(state.__mnwNav) && navListener) {
    saveNavToSession(state.__mnwNav);
    navListener(state.__mnwNav);
  }
}

function ensureListener() {
  if (listenerAttached || typeof window === 'undefined') return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
}

export function setNavPopStateListener(listener: NavListener | null) {
  ensureListener();
  navListener = listener;
}

export function initHistoryRoot(initialSnapshot: NavHistorySnapshot) {
  if (typeof window === 'undefined') return;
  ensureListener();
  const current = window.history.state as Record<string, unknown> | null;
  const nextUrl = syncUrlForSnapshot(initialSnapshot);
  if (!current || !isNavSnapshot(current.__mnwNav)) {
    window.history.replaceState(
      { ...(current || {}), __mnwRoot: true, __mnwNav: initialSnapshot },
      '',
      nextUrl
    );
  } else {
    window.history.replaceState(
      { ...current, __mnwNav: initialSnapshot },
      '',
      nextUrl
    );
  }
}

export function snapshotsEqual(a: NavHistorySnapshot, b: NavHistorySnapshot): boolean {
  return (
    a.view === b.view &&
    a.selectedProfileUid === b.selectedProfileUid &&
    a.activeChatRecipientUid === b.activeChatRecipientUid &&
    a.highlightPostId === b.highlightPostId &&
    (a.activeCategory || 'সব') === (b.activeCategory || 'সব') &&
    (a.sortBy || 'newest') === (b.sortBy || 'newest')
  );
}

export function pushNavSnapshot(snapshot: NavHistorySnapshot) {
  if (typeof window === 'undefined') return;
  ensureListener();
  const current = window.history.state as { __mnwNav?: unknown; __mnwOverlay?: unknown } | null;
  if (current && !current.__mnwOverlay && isNavSnapshot(current.__mnwNav)) {
    if (snapshotsEqual(current.__mnwNav, snapshot)) {
      return;
    }
  }
  const nextUrl = syncUrlForSnapshot(snapshot);
  window.history.pushState({ __mnwNav: snapshot }, '', nextUrl);
}

export function replaceNavSnapshot(snapshot: NavHistorySnapshot) {
  if (typeof window === 'undefined') return;
  ensureListener();
  const current = window.history.state as Record<string, unknown> | null;
  const nextUrl = syncUrlForSnapshot(snapshot);
  window.history.replaceState({ ...(current || {}), __mnwNav: snapshot }, '', nextUrl);
}

/**
 * Registers a modal, full-screen viewer, or inline sub-form with browser history
 * so pressing the mobile Back button closes just that overlay instead of exiting the app.
 */
export function useBackHandler(isOpen: boolean, onClose: () => void, label: string) {
  const onCloseRef = useRef(onClose);
  const entryIdRef = useRef<string | null>(null);
  const closedByPopRef = useRef(false);

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    ensureListener();

    overlayCounter += 1;
    const id = `${label}-${overlayCounter}`;
    entryIdRef.current = id;
    closedByPopRef.current = false;

    const current = window.history.state as Record<string, unknown> | null;
    window.history.pushState(
      { ...(current || {}), __mnwOverlay: id },
      ''
    );

    const entry: OverlayEntry = {
      id,
      onClose: () => {
        closedByPopRef.current = true;
        onCloseRef.current();
      },
    };
    overlayStack.push(entry);

    return () => {
      const idx = overlayStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        overlayStack.splice(idx, 1);
      }

      // If closed by UI button (not physical Back), pop its history entry cleanly
      if (!closedByPopRef.current) {
        const activeState = window.history.state as { __mnwOverlay?: string } | null;
        if (activeState && activeState.__mnwOverlay === id) {
          suppressNextPopCount += 1;
          window.history.back();
        }
      }
      entryIdRef.current = null;
      closedByPopRef.current = false;
    };
  }, [isOpen, label]);
}
