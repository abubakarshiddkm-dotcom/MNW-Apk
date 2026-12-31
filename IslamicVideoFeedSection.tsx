import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  X,
  AlertCircle,
  Film,
  Copy,
  Check,
  ExternalLink,
  Volume2,
  VolumeX,
  ThumbsUp,
  MessageCircle,
  Send,
  Loader2,
  RefreshCw,
  LayoutList,
  Clapperboard,
  Trash2,
} from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { Avatar } from './Avatar';
import { IslamicVideoReelsModal } from './IslamicVideoReelsModal';
import {
  VIDEO_ADDED_EVENT,
  VIDEO_COMMENT_MAX_LENGTH,
  VIDEO_COMMENTS_PAGE_SIZE,
  addIslamicVideoComment,
  deleteIslamicVideoLink,
  fetchIslamicVideoComments,
  getLocalVideoComments,
  getVideoLikeState,
  loadLocalIslamicVideos,
  resolveInAppVideoSource,
  subscribeIslamicVideos,
  toggleIslamicVideoLike,
  type IslamicVideoComment,
  type IslamicVideoLink,
} from '../lib/islamicVideosApi';
import {
  getFreshSeed,
  getPeriodicSeed,
  markVideoSeen,
  rankAndShuffleVideos,
  recordVideoAffinity,
  shuffleWithSeed,
} from '../lib/feedRanking';
import { formatRelativeTimeBn, toBnNumber } from '../lib/format';
import type { UserProfile } from '../types';

interface IslamicVideoFeedSectionProps {
  maxItems?: number;
  heading?: string;
  currentUser?: UserProfile | null;
  isAdmin?: boolean;
  filterAuthorId?: string;
  disableEndlessLoop?: boolean;
  onCountChange?: (count: number) => void;
  onSeeAll?: () => void;
  onOpenProfile?: (uid: string) => void;
  onToast?: (msg: string) => void;
}

interface VideoCommentsCacheEntry {
  items: IslamicVideoComment[];
  loaded: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  lastDoc: QueryDocumentSnapshot | null;
  error?: string;
  source?: 'cloud' | 'local';
}

function sendIframeSoundCommand(
  iframe: HTMLIFrameElement | null,
  providerLabel: string,
  shouldMute: boolean
): boolean {
  const win = iframe?.contentWindow;
  if (!win) return false;
  try {
    if (providerLabel.includes('YouTube')) {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: shouldMute ? 'mute' : 'unMute',
          args: [],
        }),
        '*'
      );
      if (!shouldMute) {
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
          '*'
        );
        win.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*'
        );
      }
      return true;
    }
    if (providerLabel.includes('Vimeo')) {
      win.postMessage(
        JSON.stringify({ method: 'setMuted', value: shouldMute }),
        '*'
      );
      if (!shouldMute) {
        win.postMessage(JSON.stringify({ method: 'setVolume', value: 1 }), '*');
        win.postMessage(JSON.stringify({ method: 'play' }), '*');
      }
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export const IslamicVideoFeedSection: React.FC<IslamicVideoFeedSectionProps> = ({
  maxItems,
  heading,
  currentUser = null,
  isAdmin = false,
  filterAuthorId,
  disableEndlessLoop = false,
  onCountChange,
  onSeeAll,
  onOpenProfile,
  onToast,
}) => {
  const [rawVideos, setRawVideos] = useState<IslamicVideoLink[]>(() =>
    loadLocalIslamicVideos().filter((v) => v && v.isActive !== false && v.videoUrl)
  );
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [mutedFallbackIds, setMutedFallbackIds] = useState<Record<string, boolean>>({});
  const [audioBlockedIds, setAudioBlockedIds] = useState<Record<string, boolean>>({});
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [thumbFailedIds, setThumbFailedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const activeVideoElRef = useRef<HTMLVideoElement | null>(null);
  const activeIframeElRef = useRef<HTMLIFrameElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [feedSeed] = useState<number>(() => getPeriodicSeed(false));
  const [extraLoopItems, setExtraLoopItems] = useState<
    { key: string; videoId: string; cycle: number }[]
  >([]);
  const loopCycleRef = useRef<number>(0);

  // Like UI state (optimistic override + double-tap guard)
  const [optimisticLikes, setOptimisticLikes] = useState<
    Record<string, { liked: boolean; count: number }>
  >({});
  const [likingIds, setLikingIds] = useState<Record<string, boolean>>({});

  // Comment UI state (on-demand load per videoId to save Firestore read quota)
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, VideoCommentsCacheEntry>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>({});
  const [commentSendingIds, setCommentSendingIds] = useState<Record<string, boolean>>({});
  const [commentMinCount, setCommentMinCount] = useState<Record<string, number>>({});
  const [inlineNotice, setInlineNotice] = useState<Record<string, string>>({});
  const noticeTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [reelsOpen, setReelsOpen] = useState(false);
  const [reelsInitialId, setReelsInitialId] = useState<string | null>(null);
  const [sessionAddedIds, setSessionAddedIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeIslamicVideos((items) => {
      const active = items.filter(
        (v) => v && v.isActive !== false && Boolean(v.videoUrl?.trim())
      );
      setRawVideos(active);
    });
    return () => unsub();
  }, []);

  // All active videos are public by default (visible to friends, followers, and non-friends).
  // When filterAuthorId is supplied (ProfileView), show that user's public videos cleanly.
  const videos = useMemo(() => {
    if (!filterAuthorId) return rawVideos;
    return rawVideos.filter(
      (v) => v.authorId === filterAuthorId || v.userId === filterAuthorId
    );
  }, [filterAuthorId, rawVideos]);

  // Immediately pin any video link added during this session right at the top of the feed
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAdded = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string }>).detail;
      const newId = detail?.id;
      if (!newId) return;
      setSessionAddedIds((prev) => [newId, ...prev.filter((id) => id !== newId)]);
    };
    window.addEventListener(VIDEO_ADDED_EVENT, handleAdded);
    return () => window.removeEventListener(VIDEO_ADDED_EVENT, handleAdded);
  }, []);

  useEffect(() => {
    onCountChange?.(videos.length);
  }, [videos.length, onCountChange]);

  useEffect(() => {
    setOptimisticLikes({});
  }, [currentUser?.uid]);

  useEffect(() => {
    const timers = noticeTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

  // Automatically stop & release the active video as soon as its card scrolls off-screen
  useEffect(() => {
    if (!playingId || typeof IntersectionObserver === 'undefined') return;
    const node = cardRefs.current[playingId];
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && !entry.isIntersecting) {
          setPlayingId((prev) => (prev === playingId ? null : prev));
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [playingId]);

  // Release hardware decoder memory whenever the active direct <video> stops or changes
  useEffect(() => {
    if (!playingId) return;
    const el = activeVideoElRef.current;
    return () => {
      const target = el || activeVideoElRef.current;
      if (!target) return;
      try {
        target.pause();
        target.removeAttribute('src');
        target.load();
      } catch {
        // ignore
      }
    };
  }, [playingId]);

  const notify = useCallback(
    (videoId: string, msg: string) => {
      if (onToast) {
        onToast(msg);
      }
      setInlineNotice((prev) => ({ ...prev, [videoId]: msg }));
      if (noticeTimersRef.current[videoId]) {
        clearTimeout(noticeTimersRef.current[videoId]);
      }
      noticeTimersRef.current[videoId] = setTimeout(() => {
        setInlineNotice((prev) => {
          if (prev[videoId] !== msg) return prev;
          const copy = { ...prev };
          delete copy[videoId];
          return copy;
        });
      }, 3500);
    },
    [onToast]
  );

  const handleCopyLink = useCallback(async (id: string, url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } catch {
      try {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopiedId(id);
        setTimeout(() => {
          setCopiedId((prev) => (prev === id ? null : prev));
        }, 2200);
      } catch {
        // ignore
      }
    }
  }, []);

  const handleStartPlay = useCallback(
    (id: string, muted = false, cardKey?: string, video?: IslamicVideoLink, providerLabel?: string) => {
      markVideoSeen(id);
      if (video) {
        recordVideoAffinity(video, providerLabel, 1);
      }
      setFailedIds((prev) => {
        if (!prev[id]) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      setAudioBlockedIds((prev) => {
        if (!prev[id]) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
      setMutedFallbackIds((prev) => ({ ...prev, [id]: muted }));
      setPlayingId(cardKey || id);
    },
    []
  );

  const handleToggleCardSound = useCallback(
    (video: IslamicVideoLink, mode: 'iframe' | 'video' | 'unsupported', providerLabel: string) => {
      const currentlyMuted = Boolean(mutedFallbackIds[video.id]);
      const nextMuted = !currentlyMuted;

      if (mode === 'video' && activeVideoElRef.current) {
        const el = activeVideoElRef.current;
        try {
          el.muted = nextMuted;
          if (!nextMuted) {
            el.volume = 1;
            const p = el.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {
                setAudioBlockedIds((prev) => ({ ...prev, [video.id]: true }));
                notify(
                  video.id,
                  'এই ডিভাইসে সাউন্ড চালু করতে ভিডিও প্লেয়ারের স্পিকার আইকনে ট্যাপ করুন।'
                );
              });
            }
          }
          setMutedFallbackIds((prev) => ({ ...prev, [video.id]: nextMuted }));
          return;
        } catch {
          // fallback below
        }
      }

      if (mode === 'iframe' && activeIframeElRef.current) {
        const handled = sendIframeSoundCommand(
          activeIframeElRef.current,
          providerLabel,
          nextMuted
        );
        if (handled) {
          setMutedFallbackIds((prev) => ({ ...prev, [video.id]: nextMuted }));
          return;
        }
      }

      // Clean fallback for Facebook/TikTok/Dailymotion iframes: remount with unmuted/muted autoplay src
      handleStartPlay(video.id, nextMuted, playingId || video.id, video, providerLabel);
      if (!nextMuted) {
        notify(
          video.id,
          'সাউন্ড না শোনা গেলে ভিডিওর ভেতরের স্পিকার আইকনে একবার ট্যাপ করুন।'
        );
      }
    },
    [handleStartPlay, mutedFallbackIds, notify, playingId]
  );

  const handleDirectVideoPlay = useCallback(
    (videoId: string, e: React.SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget;
      if (!el) return;
      const p = el.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          el.muted = true;
          setMutedFallbackIds((prev) => ({ ...prev, [videoId]: true }));
          el.play().catch(() => {
            setAudioBlockedIds((prev) => ({ ...prev, [videoId]: true }));
          });
        });
      }
    },
    []
  );

  const handleToggleLike = useCallback(
    async (video: IslamicVideoLink) => {
      if (!video?.id || likingIds[video.id]) return;

      if (!currentUser?.uid) {
        notify(video.id, 'লাইক দিতে অনুগ্রহ করে প্রথমে লগইন করুন।');
        return;
      }

      const prevState =
        optimisticLikes[video.id] || getVideoLikeState(video, currentUser.uid);
      const nextOptimistic = {
        liked: !prevState.liked,
        count: Math.max(0, prevState.count + (!prevState.liked ? 1 : -1)),
      };

      setLikingIds((prev) => ({ ...prev, [video.id]: true }));
      setOptimisticLikes((prev) => ({ ...prev, [video.id]: nextOptimistic }));

      const res = await toggleIslamicVideoLike(video, currentUser);

      setLikingIds((prev) => ({ ...prev, [video.id]: false }));
      if (res.ok) {
        if (nextOptimistic.liked) {
          recordVideoAffinity(video, undefined, 3);
        }
        setOptimisticLikes((prev) => ({
          ...prev,
          [video.id]: {
            liked: typeof res.liked === 'boolean' ? res.liked : nextOptimistic.liked,
            count: typeof res.count === 'number' ? res.count : nextOptimistic.count,
          },
        }));
        if (res.savedTo === 'local' && res.reason) {
          notify(video.id, res.reason);
        }
      } else {
        setOptimisticLikes((prev) => ({ ...prev, [video.id]: prevState }));
        if (res.reason) {
          notify(video.id, res.reason);
        }
      }
    },
    [currentUser, likingIds, notify, optimisticLikes]
  );

  const loadComments = useCallback(
    async (videoId: string, forceRefresh = false) => {
      if (!videoId) return;
      const existing = commentsMap[videoId];
      if (existing?.loading) return;
      if (existing?.loaded && !forceRefresh) return;

      setCommentsMap((prev) => ({
        ...prev,
        [videoId]: {
          items: existing?.items || [],
          loaded: Boolean(existing?.loaded),
          loading: true,
          loadingMore: false,
          hasMore: Boolean(existing?.hasMore),
          lastDoc: existing?.lastDoc || null,
          error: undefined,
          source: existing?.source,
        },
      }));

      const res = await fetchIslamicVideoComments(videoId, VIDEO_COMMENTS_PAGE_SIZE, null);
      setCommentsMap((prev) => ({
        ...prev,
        [videoId]: {
          items: res.comments,
          loaded: true,
          loading: false,
          loadingMore: false,
          hasMore: res.hasMore,
          lastDoc: res.lastDoc,
          error: res.source === 'local' && res.comments.length === 0 ? res.errorReason : undefined,
          source: res.source,
        },
      }));
    },
    [commentsMap]
  );

  const loadMoreComments = useCallback(
    async (videoId: string) => {
      const existing = commentsMap[videoId];
      if (!existing || existing.loadingMore || !existing.hasMore || !existing.lastDoc) return;

      setCommentsMap((prev) => ({
        ...prev,
        [videoId]: { ...existing, loadingMore: true },
      }));

      const res = await fetchIslamicVideoComments(
        videoId,
        VIDEO_COMMENTS_PAGE_SIZE,
        existing.lastDoc
      );
      setCommentsMap((prev) => {
        const current = prev[videoId] || existing;
        const seen = new Set(current.items.map((c) => c.id));
        const appended = res.comments.filter((c) => !seen.has(c.id));
        return {
          ...prev,
          [videoId]: {
            items: [...current.items, ...appended],
            loaded: true,
            loading: false,
            loadingMore: false,
            hasMore: res.hasMore,
            lastDoc: res.lastDoc,
            source: res.source,
          },
        };
      });
    },
    [commentsMap]
  );

  const handleToggleComments = (videoId: string, cardKey?: string) => {
    const key = cardKey || videoId;
    if (openCommentsId === key) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(key);
    setCommentErrors((prev) => {
      if (!prev[videoId]) return prev;
      const copy = { ...prev };
      delete copy[videoId];
      return copy;
    });
    void loadComments(videoId, false);
  };

  const handleCommentSubmit = async (e: React.FormEvent, video: IslamicVideoLink) => {
    e.preventDefault();
    if (!video?.id || commentSendingIds[video.id]) return;

    if (!currentUser?.uid) {
      const msg = 'কমেন্ট করতে অনুগ্রহ করে প্রথমে লগইন করুন।';
      setCommentErrors((prev) => ({ ...prev, [video.id]: msg }));
      notify(video.id, msg);
      return;
    }

    const draft = (commentDrafts[video.id] || '').trim();
    if (!draft) {
      setCommentErrors((prev) => ({
        ...prev,
        [video.id]: 'অনুগ্রহ করে কিছু লিখে কমেন্ট করুন।',
      }));
      return;
    }

    setCommentErrors((prev) => {
      const copy = { ...prev };
      delete copy[video.id];
      return copy;
    });
    setCommentSendingIds((prev) => ({ ...prev, [video.id]: true }));

    const res = await addIslamicVideoComment(video, draft, currentUser);

    setCommentSendingIds((prev) => ({ ...prev, [video.id]: false }));
    if (res.ok && res.comment) {
      recordVideoAffinity(video, undefined, 2);
      setCommentDrafts((prev) => ({ ...prev, [video.id]: '' }));
      const prevBaseCount = Math.max(
        video.commentsCount ?? 0,
        getLocalVideoComments(video.id).length,
        commentsMap[video.id]?.items.length || 0,
        commentMinCount[video.id] || 0
      );
      setCommentMinCount((prev) => ({
        ...prev,
        [video.id]: prevBaseCount + 1,
      }));
      setCommentsMap((prev) => {
        const existing = prev[video.id];
        const prevItems = existing?.items || [];
        return {
          ...prev,
          [video.id]: {
            items: [res.comment!, ...prevItems],
            loaded: true,
            loading: false,
            loadingMore: false,
            hasMore: Boolean(existing?.hasMore),
            lastDoc: existing?.lastDoc || null,
            source: res.savedTo === 'cloud' ? 'cloud' : existing?.source || 'local',
          },
        };
      });
      notify(
        video.id,
        res.savedTo === 'local' && res.reason
          ? res.reason
          : 'আপনার কমেন্ট যুক্ত হয়েছে!'
      );
    } else {
      const msg = res.reason || 'কমেন্ট পাঠানো যায়নি। আবার চেষ্টা করুন।';
      setCommentErrors((prev) => ({ ...prev, [video.id]: msg }));
      notify(video.id, msg);
    }
  };

  // Memoize resolved video sources so URL parsing doesn't run on every state tick
  const resolvedMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof resolveInAppVideoSource>> = {};
    videos.forEach((v) => {
      map[v.id] = resolveInAppVideoSource(v.videoUrl);
    });
    return map;
  }, [videos]);

  const videoById = useMemo(() => {
    const map: Record<string, IslamicVideoLink> = {};
    videos.forEach((v) => {
      map[v.id] = v;
    });
    return map;
  }, [videos]);

  // Rank & shuffle unseen/preferred videos first on public feeds.
  // On a user's profile (filterAuthorId), list their videos newest-first without random shuffle.
  const rankedVideos = useMemo(() => {
    if (filterAuthorId) {
      return [...videos].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    const base = rankAndShuffleVideos(
      videos,
      feedSeed,
      (v) => resolvedMap[v.id]?.providerLabel || ''
    );
    if (sessionAddedIds.length === 0) return base;
    const pinnedSet = new Set(sessionAddedIds);
    const pinned = sessionAddedIds
      .map((id) => videoById[id])
      .filter((v): v is IslamicVideoLink => Boolean(v));
    const rest = base.filter((v) => !pinnedSet.has(v.id));
    return [...pinned, ...rest];
  }, [feedSeed, filterAuthorId, resolvedMap, sessionAddedIds, videoById, videos]);

  const handleDeleteOwnOrAdminVideo = useCallback(
    async (video: IslamicVideoLink) => {
      if (deletingId) return;
      const canDelete =
        isAdmin ||
        Boolean(currentUser?.uid && video.authorId && currentUser.uid === video.authorId);
      if (!canDelete) {
        notify(video.id, 'আপনি শুধু নিজের যোগ করা ভিডিও লিংক মুছতে পারবেন।');
        return;
      }
      setDeletingId(video.id);
      try {
        await deleteIslamicVideoLink(video, {
          requesterUid: currentUser?.uid,
          isAdmin,
        });
        setConfirmDeleteId(null);
        setRawVideos((prev) => prev.filter((v) => v.id !== video.id));
        if (onToast) onToast('ভিডিও লিংকটি মুছে ফেলা হয়েছে।');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'ভিডিও লিংকটি মুছে ফেলা যায়নি।';
        notify(video.id, msg);
      } finally {
        setDeletingId(null);
      }
    },
    [currentUser?.uid, deletingId, isAdmin, notify, onToast]
  );

  const isPreviewLimited = typeof maxItems === 'number' && maxItems > 0;
  const allowEndlessLoop = !isPreviewLimited && !disableEndlessLoop;

  // Endless shuffled loop sentinel for full video feeds (zero extra Firestore reads)
  useEffect(() => {
    if (!allowEndlessLoop || rankedVideos.length === 0) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const nextCycle = loopCycleRef.current + 1;
        loopCycleRef.current = nextCycle;
        setExtraLoopItems((prev) => {
          const lastId =
            prev.length > 0
              ? prev[prev.length - 1].videoId
              : rankedVideos[rankedVideos.length - 1]?.id;
          const batch = shuffleWithSeed(
            rankedVideos,
            getFreshSeed(),
            lastId,
            (v) => v.id
          ).map((v, idx) => ({
            key: `${v.id}__fc${nextCycle}__${idx}`,
            videoId: v.id,
            cycle: nextCycle,
          }));
          return [...prev, ...batch];
        });
      },
      { rootMargin: '420px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [allowEndlessLoop, extraLoopItems.length, rankedVideos]);

  if (videos.length === 0) return null;

  const baseDisplayList = (isPreviewLimited ? rankedVideos.slice(0, maxItems) : rankedVideos).map(
    (v, idx) => ({
      key: `${v.id}__fc0__${idx}`,
      videoId: v.id,
      cycle: 0,
    })
  );
  const displayItems = !allowEndlessLoop
    ? baseDisplayList
    : [...baseDisplayList, ...extraLoopItems.filter((item) => Boolean(videoById[item.videoId]))];
  const hasMoreForHome = typeof maxItems === 'number' && videos.length > maxItems;

  return (
    <section className="space-y-3.5" aria-label="ইসলামিক ভিডিও লিংকসমূহ">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h3 className="text-sm sm:text-base font-bold text-amber-200 inline-flex items-center gap-2">
          <Film className="w-4 h-4 text-emerald-300" />
          <span>
            {heading || 'ইসলামিক ভিডিও'} ({toBnNumber(videos.length)})
          </span>
        </h3>

        <div className="flex items-center gap-2">
          {/* Feed / Reels Snap Feed View Mode Switch */}
          <div className="inline-flex items-center rounded-xl bg-black/45 border border-red-400/25 p-0.5">
            <button
              type="button"
              onClick={() => setReelsOpen(false)}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                !reelsOpen
                  ? 'bg-red-600/80 text-white'
                  : 'text-rose-200/80 hover:text-white'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>ফিড</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayingId(null);
                setReelsInitialId(null);
                setReelsOpen(true);
              }}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                reelsOpen
                  ? 'bg-red-600/80 text-white'
                  : 'text-amber-200 hover:text-white'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>রিলস ভিউ</span>
            </button>
          </div>

          {hasMoreForHome && onSeeAll && (
            <button
              type="button"
              onClick={onSeeAll}
              className="text-[11px] font-semibold text-amber-200 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              সব দেখুন
            </button>
          )}
        </div>
      </div>

      <div className="space-y-4">
        {displayItems.map((item) => {
          const video = videoById[item.videoId];
          if (!video) return null;
          const cardKey = item.key;
          const meta = resolvedMap[video.id] || resolveInAppVideoSource(video.videoUrl);
          const isPlaying = playingId === cardKey;
          const isFailed = Boolean(failedIds[video.id]);
          const useMutedAutoplay = Boolean(mutedFallbackIds[video.id]);
          const isAudioBlocked = Boolean(audioBlockedIds[video.id]);
          const isCopied = copiedId === video.id;
          const safeOriginalUrl = meta.cleanUrl || video.videoUrl.trim();
          const showThumb = Boolean(meta.thumbnailUrl && !thumbFailedIds[video.id]);

          const likeState =
            optimisticLikes[video.id] || getVideoLikeState(video, currentUser?.uid);
          const isLiking = Boolean(likingIds[video.id]);

          const localFallbackCommentCount = getLocalVideoComments(video.id).length;
          const baseCommentCount = Math.max(
            video.commentsCount ?? 0,
            localFallbackCommentCount
          );
          const commentsEntry = commentsMap[video.id];
          const displayCommentCount = Math.max(
            baseCommentCount,
            commentMinCount[video.id] || 0,
            commentsEntry?.items.length || 0
          );
          const isCommentsOpen = openCommentsId === cardKey;
          const draftText = commentDrafts[video.id] || '';
          const commentError = commentErrors[video.id];
          const isSendingComment = Boolean(commentSendingIds[video.id]);
          const noticeText = inlineNotice[video.id];

          const frameClass = meta.isVertical
            ? 'relative w-full aspect-[9/14] sm:aspect-[9/16] max-h-[78vh] sm:max-w-[440px] mx-auto bg-black overflow-hidden'
            : 'relative w-full aspect-video min-h-[225px] sm:min-h-[340px] bg-black overflow-hidden';

          const iframePlaySrc = useMutedAutoplay
            ? meta.mutedAutoplaySrc || meta.autoplaySrc || meta.src
            : meta.autoplaySrc || meta.src;

          return (
            <article
              key={cardKey}
              ref={(el) => {
                cardRefs.current[cardKey] = el;
              }}
              className="red-card rounded-2xl overflow-hidden w-full"
            >
              {/* Compact Header */}
              <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm sm:text-base font-bold text-white leading-snug">
                    {video.title || 'ইসলামিক ভিডিও'}
                  </h4>
                  <p className="text-[11px] text-rose-200/75 mt-0.5 truncate">
                    {video.authorName ? (
                      <>
                        {onOpenProfile && (video.authorId || video.userId) ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfile((video.authorId || video.userId)!)
                            }
                            className="font-semibold text-amber-200/95 hover:underline cursor-pointer"
                          >
                            {video.authorName}
                          </button>
                        ) : (
                          <span className="font-semibold text-amber-200/95">
                            {video.authorName}
                          </span>
                        )}
                        {' · '}
                      </>
                    ) : null}
                    {meta.providerLabel}
                    {video.createdAt > 0
                      ? ` · ${formatRelativeTimeBn(video.createdAt)}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(isAdmin ||
                    Boolean(
                      currentUser?.uid &&
                        video.authorId &&
                        currentUser.uid === video.authorId
                    )) &&
                    (confirmDeleteId === video.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === video.id}
                          onClick={() => void handleDeleteOwnOrAdminVideo(video)}
                          className="min-h-[30px] px-2 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          মুছুন
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[30px] px-2 rounded-lg red-icon-btn text-white text-[11px] cursor-pointer"
                        >
                          না
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={deletingId === video.id}
                        onClick={() => setConfirmDeleteId(video.id)}
                        aria-label="নিজের ভিডিও লিংক মুছুন"
                        className="min-h-[32px] min-w-[32px] rounded-xl bg-red-600/20 border border-red-400/30 text-rose-200 hover:bg-red-600 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => {
                      setPlayingId(null);
                      setReelsInitialId(video.id);
                      setReelsOpen(true);
                    }}
                    aria-label="রিলস ভিউতে দেখুন"
                    className="min-h-[32px] px-2.5 rounded-xl bg-red-600/25 border border-red-400/35 text-amber-100 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-red-600/45 cursor-pointer"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    <span>রিলস</span>
                  </button>
                  {isPlaying && (
                    <button
                      type="button"
                      onClick={() => setPlayingId(null)}
                      aria-label="প্লেয়ার বন্ধ করুন"
                      className="min-h-[34px] min-w-[34px] rounded-xl red-icon-btn text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Media Viewport: Lightweight Poster/Thumbnail First (ZERO idle iframes draining CPU/RAM) */}
              {!meta.playable || isFailed ? (
                <div className="mx-3 mb-3 rounded-xl bg-black/55 border border-amber-400/35 p-5 text-center space-y-3">
                  <AlertCircle className="w-8 h-8 mx-auto text-amber-300" />
                  <p className="text-sm font-semibold text-white leading-relaxed">
                    এই লিংকটি অ্যাপের ভেতরে প্লে করার অনুমতি নেই; অনুগ্রহ করে অন্য একটি পাবলিক লিংক ব্যবহার করুন।
                  </p>
                </div>
              ) : isPlaying ? (
                meta.mode === 'video' ? (
                  <div className={meta.isVertical ? frameClass : 'relative w-full bg-black'}>
                    <video
                      ref={activeVideoElRef}
                      key={`play-vid-${video.id}`}
                      src={meta.src}
                      controls
                      autoPlay
                      muted={useMutedAutoplay}
                      playsInline
                      preload="auto"
                      onCanPlay={(e) => handleDirectVideoPlay(video.id, e)}
                      onError={() =>
                        setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                      }
                      className={
                        meta.isVertical
                          ? 'w-full h-full object-contain bg-black'
                          : 'w-full min-h-[225px] max-h-[75vh] bg-black'
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleCardSound(video, meta.mode, meta.providerLabel)
                      }
                      aria-label={useMutedAutoplay ? 'সাউন্ড চালু করুন' : 'মিউট করুন'}
                      className={`absolute top-3 right-3 min-h-[34px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        useMutedAutoplay
                          ? 'bg-amber-600/95 border-amber-300/70 text-white'
                          : 'bg-black/80 border-white/25 text-white hover:bg-black/95'
                      }`}
                    >
                      {useMutedAutoplay ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5" />
                          <span>সাউন্ড চালু করুন</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                          <span>মিউট</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className={frameClass}>
                    <iframe
                      ref={activeIframeElRef}
                      key={`play-if-${video.id}-${useMutedAutoplay ? 'm' : 'u'}`}
                      src={iframePlaySrc}
                      title={video.title || 'ইসলামিক ভিডিও প্লেয়ার'}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      onError={() =>
                        setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleCardSound(video, meta.mode, meta.providerLabel)
                      }
                      aria-label={useMutedAutoplay ? 'সাউন্ড চালু করুন' : 'মিউট করুন'}
                      className={`absolute top-3 right-3 min-h-[34px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        useMutedAutoplay
                          ? 'bg-amber-600/95 border-amber-300/70 text-white'
                          : 'bg-black/80 border-white/25 text-white hover:bg-black/95'
                      }`}
                    >
                      {useMutedAutoplay ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5" />
                          <span>সাউন্ড চালু করুন</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
                          <span>মিউট</span>
                        </>
                      )}
                    </button>
                  </div>
                )
              ) : (
                /* Fast Lightweight Preview State (no eager iframes or video streams on initial feed load) */
                <div className={frameClass}>
                  {meta.mode === 'video' ? (
                    <>
                      <video
                        src={meta.previewSrc}
                        preload="none"
                        muted
                        playsInline
                        onClick={() =>
                          handleStartPlay(video.id, false, cardKey, video, meta.providerLabel)
                        }
                        onError={() =>
                          setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                        }
                        className="w-full h-full object-cover cursor-pointer bg-gradient-to-b from-[#1a060a] to-black"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleStartPlay(video.id, false, cardKey, video, meta.providerLabel)
                        }
                        aria-label="ভিডিও চালু করুন"
                        className="absolute inset-0 cursor-pointer bg-gradient-to-b from-[#21070c]/70 via-black/40 to-black/75 flex flex-col items-center justify-center gap-2 px-4 text-center"
                      >
                        <Film className="w-9 h-9 text-amber-300/85" />
                        <span className="text-xs font-semibold text-rose-100/90">
                          {meta.providerLabel} — ট্যাপ করে চালু করুন
                        </span>
                        <span className="absolute bottom-3 right-3 min-h-[36px] px-3 rounded-xl bg-black/85 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5">
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>চালু করুন</span>
                        </span>
                      </button>
                    </>
                  ) : showThumb ? (
                    <button
                      type="button"
                      onClick={() =>
                        handleStartPlay(video.id, false, cardKey, video, meta.providerLabel)
                      }
                      aria-label="ভিডিও চালু করুন"
                      className="relative w-full h-full block cursor-pointer group"
                    >
                      <img
                        src={meta.thumbnailUrl}
                        alt={video.title || 'ইসলামিক ভিডিও থাম্বনেইল'}
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setThumbFailedIds((prev) => ({ ...prev, [video.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 to-transparent pointer-events-none" />
                      <span className="absolute bottom-3 right-3 min-h-[36px] px-3 rounded-xl bg-black/85 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 group-hover:bg-red-600/95 transition-colors">
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>চালু করুন</span>
                      </span>
                    </button>
                  ) : (
                    /* Lightweight Poster Card for Facebook / Vimeo / TikTok / Dailymotion (instant load, zero idle iframes) */
                    <button
                      type="button"
                      onClick={() =>
                        handleStartPlay(video.id, false, cardKey, video, meta.providerLabel)
                      }
                      aria-label="ভিডিও চালু করুন"
                      className="relative w-full h-full flex flex-col items-center justify-center gap-2.5 px-6 text-center bg-gradient-to-br from-[#2a070e] via-[#130407] to-[#06091f] hover:from-[#340912] transition-colors cursor-pointer"
                    >
                      <Film className="w-10 h-10 text-amber-300/90" />
                      <span className="text-sm font-bold text-white line-clamp-2 max-w-sm">
                        {video.title || meta.providerLabel}
                      </span>
                      <span className="text-[11px] text-rose-200/80">
                        {meta.providerLabel} · ট্যাপ করলে প্লে হবে
                      </span>
                      <span className="absolute bottom-3 right-3 min-h-[36px] px-3.5 rounded-xl bg-red-600/95 border border-red-300/40 text-white text-xs font-bold inline-flex items-center gap-1.5">
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>চালু করুন</span>
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Like & Comment Action Bar */}
              <div className="px-2.5 py-1.5 bg-black/35 border-t border-red-400/15 grid grid-cols-2 gap-1.5 tabular-nums">
                <button
                  type="button"
                  disabled={isLiking}
                  onClick={() => void handleToggleLike(video)}
                  aria-pressed={likeState.liked}
                  className={`min-h-[40px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-70 ${
                    likeState.liked
                      ? 'bg-red-600/40 text-white border border-red-400/45'
                      : 'text-rose-100/90 border border-transparent hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <ThumbsUp
                    className={`w-4 h-4 ${likeState.liked ? 'fill-red-400 text-red-200' : ''}`}
                  />
                  <span>লাইক</span>
                  <span className="text-[11px] sm:text-xs text-rose-200/90">
                    ({toBnNumber(likeState.count)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleComments(video.id, cardKey)}
                  aria-expanded={isCommentsOpen}
                  className={`min-h-[40px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    isCommentsOpen
                      ? 'bg-white/12 text-white border border-amber-300/35'
                      : 'text-rose-100/90 border border-transparent hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>কমেন্ট</span>
                  <span className="text-[11px] sm:text-xs text-rose-200/90">
                    ({toBnNumber(displayCommentCount)})
                  </span>
                </button>
              </div>

              {/* Inline notice when feedback is triggered without parent toast */}
              {noticeText && !onToast && (
                <div className="px-3.5 py-1.5 bg-amber-950/55 border-t border-amber-400/25 text-[11px] text-amber-100">
                  {noticeText}
                </div>
              )}

              {/* Preserved Bottom Action & Helper Strip: কপি, লিংক দেখুন, প্লে হচ্ছে না? + sound toggle */}
              <div className="px-3.5 py-2.5 bg-black/45 border-t border-red-400/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-100/85">
                <span className="leading-snug truncate max-w-full sm:max-w-[50%]">
                  {meta.embedWarning ||
                    (isPlaying && isAudioBlocked
                      ? 'অটো-প্লে বা সাউন্ড আটকে গেছে — প্লেয়ারের ভেতর ট্যাপ করুন।'
                      : isPlaying && useMutedAutoplay
                      ? 'সাউন্ড বন্ধ (মিউটেড) — চালু করতে "সাউন্ড চালু" বাটনে ট্যাপ করুন।'
                      : 'ভিডিওতে ট্যাপ করলে অ্যাপের ভেতরেই চালু হবে।')}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {isPlaying && meta.playable && !isFailed && (
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleCardSound(video, meta.mode, meta.providerLabel)
                      }
                      className={`min-h-[30px] px-2.5 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        useMutedAutoplay
                          ? 'bg-amber-600/35 border-amber-300/50 text-amber-100'
                          : 'bg-white/10 border-white/25 text-emerald-100'
                      }`}
                    >
                      {useMutedAutoplay ? (
                        <>
                          <VolumeX className="w-3 h-3" />
                          <span>সাউন্ড চালু</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" />
                          <span>মিউট</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyLink(video.id, safeOriginalUrl)}
                    className="min-h-[30px] px-2.5 rounded-lg red-icon-btn text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-300" />
                        <span>কপি হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>কপি</span>
                      </>
                    )}
                  </button>
                  {safeOriginalUrl && (
                    <a
                      href={safeOriginalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600/25 border border-emerald-400/35 text-[11px] font-semibold text-emerald-100 inline-flex items-center gap-1 hover:bg-emerald-600/40"
                    >
                      <span>লিংক দেখুন</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                    }
                    className="min-h-[30px] px-2 rounded-lg bg-amber-600/20 border border-amber-400/35 text-[10.5px] font-semibold text-amber-100 cursor-pointer"
                  >
                    প্লে হচ্ছে না?
                  </button>
                </div>
              </div>

              {/* Collapsible Lightweight Comments Section (Quota-Efficient On-Demand Load) */}
              {isCommentsOpen && (
                <div className="px-3.5 py-3 border-t border-red-400/20 bg-black/55 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-200 inline-flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>কমেন্টসমূহ ({toBnNumber(displayCommentCount)})</span>
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(commentsEntry?.loading)}
                      onClick={() => void loadComments(video.id, true)}
                      aria-label="কমেন্ট রিফ্রেশ করুন"
                      className="text-[11px] text-rose-200/80 hover:text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${commentsEntry?.loading ? 'animate-spin' : ''}`}
                      />
                      <span>রিফ্রেশ</span>
                    </button>
                  </div>

                  {currentUser?.uid ? (
                    <form
                      onSubmit={(e) => void handleCommentSubmit(e, video)}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draftText}
                          maxLength={VIDEO_COMMENT_MAX_LENGTH}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCommentDrafts((prev) => ({ ...prev, [video.id]: val }));
                            if (commentError) {
                              setCommentErrors((prev) => {
                                const copy = { ...prev };
                                delete copy[video.id];
                                return copy;
                              });
                            }
                          }}
                          placeholder="আপনার কমেন্ট লিখুন..."
                          className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-xl bg-black/45 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                        <button
                          type="submit"
                          disabled={isSendingComment || !draftText.trim()}
                          aria-label="কমেন্ট পাঠান"
                          className="min-h-[40px] px-3.5 rounded-xl red-glow-btn disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          {isSendingComment ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>পাঠান</span>
                        </button>
                      </div>
                      {commentError && (
                        <p className="text-[11px] text-amber-200 px-1">{commentError}</p>
                      )}
                    </form>
                  ) : (
                    <div className="rounded-xl bg-white/6 border border-amber-300/25 px-3 py-2 text-xs text-amber-100/95">
                      কমেন্ট লিখতে অনুগ্রহ করে প্রথমে লগইন করুন।
                    </div>
                  )}

                  {commentsEntry?.loading ? (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-rose-200/80">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>কমেন্ট লোড হচ্ছে...</span>
                    </div>
                  ) : commentsEntry?.error && commentsEntry.items.length === 0 ? (
                    <div className="py-3 text-center space-y-1">
                      <p className="text-xs text-amber-200">
                        এই মুহূর্তে কমেন্ট লোড করা যায়নি।
                      </p>
                      <button
                        type="button"
                        onClick={() => void loadComments(video.id, true)}
                        className="text-[11px] font-semibold text-white underline cursor-pointer"
                      >
                        আবার চেষ্টা করুন
                      </button>
                    </div>
                  ) : !commentsEntry || commentsEntry.items.length === 0 ? (
                    <p className="text-xs text-rose-200/70 py-1.5">
                      এখনও কোনো কমেন্ট নেই। প্রথম কমেন্টটি আপনি লিখুন।
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {commentsEntry.items.map((c) => (
                        <div key={c.id} className="flex items-start gap-2.5">
                          <Avatar src={c.authorPhoto} name={c.authorName} size="xs" />
                          <div className="flex-1 min-w-0 rounded-xl bg-white/8 border border-red-400/20 px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {c.authorName || 'পাঠক'}
                              </span>
                              {c.createdAt > 0 && (
                                <span className="text-[10.5px] text-rose-200/65 shrink-0">
                                  {formatRelativeTimeBn(c.createdAt)}
                                </span>
                              )}
                            </div>
                            <p className="text-sm text-rose-50/95 mt-0.5 break-words whitespace-pre-line">
                              {c.text}
                            </p>
                          </div>
                        </div>
                      ))}

                      {commentsEntry.hasMore && (
                        <div className="pt-1 text-center">
                          <button
                            type="button"
                            disabled={commentsEntry.loadingMore}
                            onClick={() => void loadMoreComments(video.id)}
                            className="min-h-[34px] px-3.5 rounded-xl bg-white/8 border border-white/20 text-[11px] font-semibold text-rose-100 hover:bg-white/15 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {commentsEntry.loadingMore && (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            )}
                            <span>আরও কমেন্ট দেখুন</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {commentsEntry?.source === 'local' && commentsEntry.items.length > 0 && (
                    <p className="text-[10.5px] text-amber-200/80">
                      কিছু কমেন্ট আপাতত এই ডিভাইসে সংরক্ষিত রয়েছে।
                    </p>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {allowEndlessLoop && rankedVideos.length > 0 && (
          <div ref={sentinelRef} className="h-6 w-full" aria-hidden="true" />
        )}
      </div>

      {/* Full-Screen Facebook Reels Style Snap Feed Modal (CSS Scroll Snap + Throttled Intersection Observer Auto-Play) */}
      {reelsOpen && (
        <IslamicVideoReelsModal
          videos={videos}
          initialVideoId={reelsInitialId}
          currentUser={currentUser}
          copiedId={copiedId}
          commentsMap={commentsMap}
          commentDrafts={commentDrafts}
          commentErrors={commentErrors}
          commentSendingIds={commentSendingIds}
          getLikeInfo={(video) => {
            const st =
              optimisticLikes[video.id] || getVideoLikeState(video, currentUser?.uid);
            return {
              liked: st.liked,
              count: st.count,
              isLiking: Boolean(likingIds[video.id]),
            };
          }}
          getCommentCount={(video) => {
            const localCount = getLocalVideoComments(video.id).length;
            const baseCount = Math.max(video.commentsCount ?? 0, localCount);
            return Math.max(
              baseCount,
              commentMinCount[video.id] || 0,
              commentsMap[video.id]?.items.length || 0
            );
          }}
          onClose={() => {
            setReelsOpen(false);
            setReelsInitialId(null);
          }}
          onToggleLike={(video) => void handleToggleLike(video)}
          onLoadComments={(videoId, forceRefresh) => void loadComments(videoId, forceRefresh)}
          onLoadMoreComments={(videoId) => void loadMoreComments(videoId)}
          onCommentDraftChange={(videoId, val) => {
            setCommentDrafts((prev) => ({ ...prev, [videoId]: val }));
            if (commentErrors[videoId]) {
              setCommentErrors((prev) => {
                const copy = { ...prev };
                delete copy[videoId];
                return copy;
              });
            }
          }}
          onCommentSubmit={(e, video) => void handleCommentSubmit(e, video)}
          onCopyLink={(id, url) => void handleCopyLink(id, url)}
        />
      )}
    </section>
  );
};
