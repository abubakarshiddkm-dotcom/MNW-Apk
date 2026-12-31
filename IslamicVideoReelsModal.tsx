import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Volume2,
  VolumeX,
  ThumbsUp,
  MessageCircle,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
  ChevronUp,
  ChevronDown,
  Send,
  Loader2,
  RefreshCw,
  Film,
} from 'lucide-react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { Avatar } from './Avatar';
import {
  VIDEO_COMMENT_MAX_LENGTH,
  resolveInAppVideoSource,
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

export interface ReelCommentsEntry {
  items: IslamicVideoComment[];
  loaded: boolean;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  lastDoc: QueryDocumentSnapshot | null;
  error?: string;
  source?: 'cloud' | 'local';
}

interface IslamicVideoReelsModalProps {
  videos: IslamicVideoLink[];
  initialVideoId?: string | null;
  currentUser: UserProfile | null;
  getLikeInfo: (video: IslamicVideoLink) => { liked: boolean; count: number; isLiking: boolean };
  getCommentCount: (video: IslamicVideoLink) => number;
  commentsMap: Record<string, ReelCommentsEntry>;
  commentDrafts: Record<string, string>;
  commentErrors: Record<string, string>;
  commentSendingIds: Record<string, boolean>;
  onClose: () => void;
  onToggleLike: (video: IslamicVideoLink) => void;
  onLoadComments: (videoId: string, forceRefresh?: boolean) => void;
  onLoadMoreComments: (videoId: string) => void;
  onCommentDraftChange: (videoId: string, value: string) => void;
  onCommentSubmit: (e: React.FormEvent, video: IslamicVideoLink) => void;
  onCopyLink: (videoId: string, url: string) => void;
  copiedId: string | null;
}

function postEmbedAudioCommand(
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

export const IslamicVideoReelsModal: React.FC<IslamicVideoReelsModalProps> = ({
  videos,
  initialVideoId,
  currentUser,
  getLikeInfo,
  getCommentCount,
  commentsMap,
  commentDrafts,
  commentErrors,
  commentSendingIds,
  onClose,
  onToggleLike,
  onLoadComments,
  onLoadMoreComments,
  onCommentDraftChange,
  onCommentSubmit,
  onCopyLink,
  copiedId,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const isMutedRef = useRef<boolean>(true);

  const safeVideos = useMemo(
    () =>
      Array.isArray(videos)
        ? videos.filter((v) => v && v.id && v.videoUrl?.trim())
        : [],
    [videos]
  );

  // Latest video object map so likes/comments stay live across looped slides
  const videoById = useMemo(() => {
    const map: Record<string, IslamicVideoLink> = {};
    safeVideos.forEach((v) => {
      map[v.id] = v;
    });
    return map;
  }, [safeVideos]);

  // Pre-resolve all video sources once per videos update for 60fps scrolling
  const resolvedMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof resolveInAppVideoSource>> = {};
    safeVideos.forEach((v) => {
      map[v.id] = resolveInAppVideoSource(v.videoUrl);
    });
    return map;
  }, [safeVideos]);

  interface LoopSlide {
    key: string;
    videoId: string;
    cycle: number;
  }

  const buildInitialSlides = useCallback(
    (source: IslamicVideoLink[], requestedId?: string | null): LoopSlide[] => {
      if (source.length === 0) return [];
      const seed = getPeriodicSeed(true);
      const ranked = rankAndShuffleVideos(
        source,
        seed,
        (v) => resolvedMap[v.id]?.providerLabel || ''
      );
      let ordered = ranked;
      if (requestedId && source.some((v) => v.id === requestedId)) {
        const picked = source.find((v) => v.id === requestedId)!;
        ordered = [picked, ...ranked.filter((v) => v.id !== requestedId)];
      }
      return ordered.map((v, idx) => ({
        key: `${v.id}__c0__${idx}`,
        videoId: v.id,
        cycle: 0,
      }));
    },
    [resolvedMap]
  );

  const cycleRef = useRef<number>(0);
  const lastExtendedLenRef = useRef<number>(0);
  const [loopSlides, setLoopSlides] = useState<LoopSlide[]>(() =>
    buildInitialSlides(safeVideos, initialVideoId)
  );

  // Initialize queue once videos arrive if modal opened before snapshot
  useEffect(() => {
    if (loopSlides.length === 0 && safeVideos.length > 0) {
      cycleRef.current = 0;
      lastExtendedLenRef.current = 0;
      setLoopSlides(buildInitialSlides(safeVideos, initialVideoId));
    }
  }, [buildInitialSlides, initialVideoId, loopSlides.length, safeVideos]);

  // Renderable slides filtered safely if a video was deleted live
  const visibleSlides = useMemo(
    () => loopSlides.filter((s) => Boolean(videoById[s.videoId])),
    [loopSlides, videoById]
  );

  const [activeKey, setActiveKey] = useState<string>(() => loopSlides[0]?.key || '');

  useEffect(() => {
    if (visibleSlides.length > 0 && !visibleSlides.some((s) => s.key === activeKey)) {
      setActiveKey(visibleSlides[0].key);
    }
  }, [activeKey, visibleSlides]);

  // Start muted so mobile/desktop browsers reliably allow automatic playback
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [iframeReloadKey, setIframeReloadKey] = useState<number>(0);
  const [audioHint, setAudioHint] = useState<string>('');
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [thumbFailedIds, setThumbFailedIds] = useState<Record<string, boolean>>({});
  const [openCommentsId, setOpenCommentsId] = useState<string | null>(null);

  const activeIndex = Math.max(
    0,
    visibleSlides.findIndex((s) => s.key === activeKey)
  );
  const activeSlide = visibleSlides[activeIndex] || null;
  const activeVideo = activeSlide ? videoById[activeSlide.videoId] || null : null;
  const activeId = activeVideo?.id || '';
  const activeMeta = activeVideo ? resolvedMap[activeVideo.id] : null;

  // Endless Shuffled Loop: append a fresh shuffled batch before the user reaches the end
  useEffect(() => {
    if (safeVideos.length === 0 || visibleSlides.length === 0) return;
    if (activeIndex < visibleSlides.length - 2) return;
    if (lastExtendedLenRef.current === visibleSlides.length) return;
    lastExtendedLenRef.current = visibleSlides.length;

    const nextCycle = cycleRef.current + 1;
    cycleRef.current = nextCycle;
    const lastVideoId = visibleSlides[visibleSlides.length - 1]?.videoId;
    const nextBatch = shuffleWithSeed(
      safeVideos,
      getFreshSeed(),
      lastVideoId,
      (v) => v.id
    ).map((v, idx) => ({
      key: `${v.id}__c${nextCycle}__${idx}`,
      videoId: v.id,
      cycle: nextCycle,
    }));

    setLoopSlides((prev) => [...prev, ...nextBatch]);
  }, [activeIndex, safeVideos, visibleSlides]);

  // Lock background page scroll cleanly while Reels overlay is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Track seen video IDs (after 1.8s) and watch-time affinity (after 5s) lightly in localStorage
  useEffect(() => {
    if (!activeId || !activeVideo) return;
    const seenTimer = window.setTimeout(() => {
      markVideoSeen(activeId);
    }, 1800);
    const affinityTimer = window.setTimeout(() => {
      recordVideoAffinity(activeVideo, activeMeta?.providerLabel, 1);
    }, 5000);
    return () => {
      window.clearTimeout(seenTimer);
      window.clearTimeout(affinityTimer);
    };
  }, [activeId, activeKey, activeMeta?.providerLabel, activeVideo]);

  // Clear temporary audio hint on slide change
  useEffect(() => {
    setAudioHint('');
  }, [activeKey]);

  // Keep latest mute state available inside activeKey effect without reloading src
  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Lightweight Intersection Observer — switches active slide immediately when snapped
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || visibleSlides.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const ratios = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const slideKey = (entry.target as HTMLElement).dataset.slideKey || '';
          if (!slideKey) continue;
          if (entry.isIntersecting) {
            ratios.set(slideKey, entry.intersectionRatio);
          } else {
            ratios.delete(slideKey);
          }
        }

        let bestKey = '';
        let bestRatio = 0;
        ratios.forEach((ratio, key) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestKey = key;
          }
        });

        if (bestKey && bestRatio >= 0.55) {
          setActiveKey((prev) => (prev === bestKey ? prev : bestKey));
        }
      },
      {
        root,
        threshold: [0.55],
      }
    );

    visibleSlides.forEach((slide) => {
      const node = slideRefs.current[slide.key];
      if (node) observer.observe(node);
    });

    return () => {
      observer.disconnect();
    };
  }, [visibleSlides]);

  // Play active direct <video> immediately and fully release hardware decoder on slide change/unmount
  useEffect(() => {
    const el = activeVideoRef.current;
    if (!el) return;
    el.muted = isMutedRef.current;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        el.muted = true;
        setIsMuted(true);
        el.play().catch(() => {
          setAudioHint('ভিডিও চালু করতে প্লেয়ারে একবার ট্যাপ করুন।');
        });
      });
    }
    return () => {
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // ignore
      }
    };
  }, [activeKey]);

  // Update mute state on the active <video> without unloading or restarting playback
  useEffect(() => {
    const el = activeVideoRef.current;
    if (!el) return;
    try {
      el.muted = isMuted;
    } catch {
      // ignore
    }
  }, [isMuted]);

  // Reliable one-tap Mute/Unmute handler executed synchronously inside user tap gesture
  const handleToggleSound = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    setAudioHint('');

    if (activeMeta?.mode === 'video' && activeVideoRef.current) {
      const el = activeVideoRef.current;
      try {
        el.muted = nextMuted;
        if (!nextMuted) {
          el.volume = 1;
          const p = el.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              setAudioHint('এই ডিভাইসে সাউন্ড চালু করতে প্লেয়ারের স্পিকার আইকনে ট্যাপ করুন।');
            });
          }
        }
      } catch {
        setAudioHint('এই ডিভাইসে সাউন্ড চালু করতে প্লেয়ারের স্পিকার আইকনে ট্যাপ করুন।');
      }
      return;
    }

    if (activeMeta?.mode === 'iframe' && activeIframeRef.current) {
      const sent = postEmbedAudioCommand(
        activeIframeRef.current,
        activeMeta.providerLabel,
        nextMuted
      );
      if (!sent) {
        // For Facebook/TikTok/Dailymotion iframes without universal JS unmute API, cleanly reload active iframe with desired sound state
        setIframeReloadKey((k) => k + 1);
        if (!nextMuted) {
          setAudioHint(
            'সাউন্ড না এলে ভিডিওর ভেতরের স্পিকার আইকনে একবার ট্যাপ করুন।'
          );
        }
      } else if (!nextMuted) {
        setAudioHint(
          'সাউন্ড চালু করা হয়েছে — তবু না শোনা গেলে ফোনের ভলিউম বাড়ান।'
        );
      }
    }
  }, [activeMeta, isMuted]);

  const scrollToIndex = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(visibleSlides.length - 1, nextIndex));
      const targetSlide = visibleSlides[clamped];
      if (!targetSlide) return;
      const el = slideRefs.current[targetSlide.key];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveKey(targetSlide.key);
      }
    },
    [visibleSlides]
  );

  // Keyboard navigation (Escape closes, Up/Down snaps one video at a time)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (openCommentsId) {
          setOpenCommentsId(null);
        } else {
          onClose();
        }
        return;
      }
      if (isTyping || openCommentsId) return;

      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, onClose, openCommentsId, scrollToIndex]);

  useEffect(() => {
    if (openCommentsId && openCommentsId !== activeId) {
      setOpenCommentsId(null);
    }
  }, [activeId, openCommentsId]);

  const handleOpenComments = (videoId: string) => {
    if (openCommentsId === videoId) {
      setOpenCommentsId(null);
      return;
    }
    setOpenCommentsId(videoId);
    onLoadComments(videoId, false);
  };

  if (safeVideos.length === 0) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center p-6 text-center space-y-4"
        role="dialog"
        aria-modal="true"
        aria-label="রিলস ভিউ"
      >
        <Film className="w-12 h-12 text-amber-300/80" />
        <p className="text-sm text-rose-100">এখনও কোনো ভিডিও পাওয়া যায়নি।</p>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[42px] px-5 rounded-xl red-glow-btn text-white text-xs font-bold cursor-pointer"
        >
          ফিরে যান
        </button>
      </div>
    );
  }

  const activeCommentsVideo = openCommentsId
    ? safeVideos.find((v) => v.id === openCommentsId) || null
    : null;
  const activeCommentsEntry = openCommentsId ? commentsMap[openCommentsId] : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-black text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="রিলস স্ন্যাপ ফিড ভিউ"
    >
      {/* Top Floating Overlay Header */}
      <div className="fixed top-0 inset-x-0 z-30 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-none flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={onClose}
            aria-label="রিলস ভিউ বন্ধ করুন"
            className="min-h-[40px] min-w-[40px] rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white hover:bg-black/90 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div>
            <h3 className="text-sm sm:text-base font-bold leading-tight">
              ইসলামিক রিলস
            </h3>
            <p className="text-[11px] text-rose-200/85 tabular-nums leading-tight">
              {toBnNumber(activeIndex + 1)} · {toBnNumber(safeVideos.length)} ভিডিও · অবিরাম রিলস
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={isMuted ? 'সাউন্ড চালু করুন' : 'মিউট করুন'}
          className={`pointer-events-auto min-h-[40px] px-3.5 rounded-full border inline-flex items-center gap-1.5 text-xs font-bold text-white cursor-pointer transition-colors ${
            isMuted
              ? 'bg-amber-600/95 border-amber-300/70 hover:bg-amber-600'
              : 'bg-black/80 border-emerald-400/50 hover:bg-black/95'
          }`}
        >
          {isMuted ? (
            <>
              <VolumeX className="w-4 h-4 text-white" />
              <span>সাউন্ড চালু</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4 text-emerald-300" />
              <span>মিউট</span>
            </>
          )}
        </button>
      </div>

      {/* Desktop / Quick Prev-Next Snap Controls */}
      {visibleSlides.length > 1 && (
        <div className="hidden sm:flex fixed left-4 top-1/2 -translate-y-1/2 z-30 flex-col gap-2">
          <button
            type="button"
            disabled={activeIndex <= 0}
            onClick={() => scrollToIndex(activeIndex - 1)}
            aria-label="আগের ভিডিও"
            className="min-h-[44px] min-w-[44px] rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white hover:bg-black/90 disabled:opacity-30 cursor-pointer"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={activeIndex >= visibleSlides.length - 1}
            onClick={() => scrollToIndex(activeIndex + 1)}
            aria-label="পরের ভিডিও"
            className="min-h-[44px] min-w-[44px] rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-white hover:bg-black/90 disabled:opacity-30 cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Vertical CSS Scroll Snap Container (strict 1-swipe = 1-video stop) */}
      <div
        ref={scrollContainerRef}
        className="h-[100dvh] w-full overflow-y-scroll snap-y snap-mandatory overscroll-y-contain bg-black"
        style={{
          scrollSnapType: 'y mandatory',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {visibleSlides.map((slide) => {
          const video = videoById[slide.videoId];
          if (!video) return null;
          const isActive = slide.key === activeKey;
          const meta = resolvedMap[video.id] || resolveInAppVideoSource(video.videoUrl);
          const isFailed = Boolean(failedIds[video.id]);
          const showThumb = Boolean(meta.thumbnailUrl && !thumbFailedIds[video.id]);
          const safeOriginalUrl = meta.cleanUrl || video.videoUrl.trim();
          const likeInfo = getLikeInfo(video);
          const commentCount = getCommentCount(video);
          const isCopied = copiedId === video.id;

          const activeIframeSrc = isMuted
            ? meta.mutedAutoplaySrc || meta.autoplaySrc || meta.src
            : meta.autoplaySrc || meta.src;

          return (
            <div
              key={slide.key}
              data-slide-key={slide.key}
              data-video-id={video.id}
              ref={(el) => {
                slideRefs.current[slide.key] = el;
              }}
              className="relative h-[100dvh] w-full shrink-0 snap-start snap-always flex items-center justify-center bg-black overflow-hidden"
              style={{
                scrollSnapAlign: 'start',
                scrollSnapStop: 'always',
              }}
            >
              {/* Single-Active Video Stage: ONLY the visible slide mounts a live <video> or <iframe> */}
              <div className="relative w-full h-full flex items-center justify-center bg-black">
                {!meta.playable || isFailed ? (
                  <div className="max-w-sm mx-4 rounded-2xl bg-black/75 border border-amber-400/35 p-6 text-center space-y-3">
                    <AlertCircle className="w-10 h-10 mx-auto text-amber-300" />
                    <p className="text-sm font-semibold text-white leading-relaxed">
                      এই লিংকটি অ্যাপের ভেতরে প্লে করার অনুমতি নেই; অনুগ্রহ করে অন্য একটি পাবলিক লিংক ব্যবহার করুন।
                    </p>
                    {safeOriginalUrl && (
                      <a
                        href={safeOriginalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] px-4 rounded-xl bg-emerald-600/30 border border-emerald-400/40 text-xs font-bold text-emerald-100 items-center gap-1.5"
                      >
                        <span>লিংক দেখুন</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ) : isActive ? (
                  meta.mode === 'video' ? (
                    <video
                      ref={activeVideoRef}
                      key={`reel-vid-${video.id}`}
                      src={meta.src}
                      muted={isMuted}
                      loop
                      playsInline
                      autoPlay
                      preload="auto"
                      controls
                      onError={() =>
                        setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                      }
                      className={
                        meta.isVertical
                          ? 'h-full w-full sm:w-auto sm:max-w-[520px] object-contain bg-black'
                          : 'w-full max-h-[82dvh] sm:max-w-4xl object-contain bg-black'
                      }
                    />
                  ) : (
                    <div
                      className={
                        meta.isVertical
                          ? 'w-full h-full sm:max-w-[460px] flex items-center justify-center bg-black'
                          : 'w-full aspect-video sm:max-w-4xl max-h-[78dvh] bg-black'
                      }
                    >
                      <iframe
                        ref={activeIframeRef}
                        key={`reel-if-${video.id}-${iframeReloadKey}`}
                        src={activeIframeSrc}
                        title={video.title || 'ইসলামিক রিলস প্লেয়ার'}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        onError={() =>
                          setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                        }
                      />
                    </div>
                  )
                ) : showThumb ? (
                  /* Inactive slide stays ultra-lightweight with cached thumbnail (zero audio/RAM waste) */
                  <div className="relative w-full h-full sm:max-w-[460px] flex items-center justify-center bg-black">
                    <img
                      src={meta.thumbnailUrl}
                      alt={video.title || 'ভিডিও থাম্বনেইল'}
                      loading="lazy"
                      decoding="async"
                      onError={() =>
                        setThumbFailedIds((prev) => ({ ...prev, [video.id]: true }))
                      }
                      className={
                        meta.isVertical
                          ? 'w-full h-full object-cover opacity-80'
                          : 'w-full aspect-video object-cover opacity-80'
                      }
                    />
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-[#1a0509] via-black to-[#0b0204]">
                    <Film className="w-10 h-10 text-amber-300/60" />
                    <span className="text-xs text-rose-200/70">
                      {meta.providerLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Bottom Scrim for Readable Metadata */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-black/92 via-black/50 to-transparent" />

              {/* Bottom-Left Video Title, Clear Sound Status & Helper Controls */}
              <div className="absolute left-3.5 right-20 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 space-y-2 pointer-events-auto">
                {/* High-visibility sound prompt when muted so users know audio can be turned on in 1 tap */}
                {isActive && isMuted && meta.playable && !isFailed && (
                  <button
                    type="button"
                    onClick={handleToggleSound}
                    className="min-h-[36px] px-3.5 rounded-xl bg-amber-600/95 hover:bg-amber-500 border border-amber-200/70 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <VolumeX className="w-4 h-4" />
                    <span>সাউন্ড বন্ধ আছে — চালু করতে ট্যাপ করুন</span>
                  </button>
                )}

                {isActive && audioHint && (
                  <p className="text-[11px] text-amber-200 bg-black/80 border border-amber-400/35 rounded-lg px-2.5 py-1 inline-block">
                    {audioHint}
                  </p>
                )}

                <div>
                  <h4 className="text-base sm:text-lg font-bold text-white leading-snug line-clamp-2">
                    {video.title || 'ইসলামিক ভিডিও'}
                  </h4>
                  <p className="text-xs text-rose-100/85 mt-0.5">
                    {video.authorName ? (
                      <>
                        <span className="font-semibold text-amber-200">
                          {video.authorName}
                        </span>
                        {' · '}
                      </>
                    ) : null}
                    {meta.providerLabel}
                    {video.createdAt > 0
                      ? ` · ${formatRelativeTimeBn(video.createdAt)}`
                      : ''}
                  </p>
                </div>

                {meta.embedWarning && (
                  <p className="text-[11px] text-amber-200/95 leading-snug max-w-md">
                    {meta.embedWarning}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFailedIds((prev) => ({ ...prev, [video.id]: true }))
                    }
                    className="min-h-[30px] px-2.5 rounded-lg bg-amber-600/30 border border-amber-400/40 text-[11px] font-semibold text-amber-100 cursor-pointer"
                  >
                    প্লে হচ্ছে না?
                  </button>
                  {isActive && !isMuted && meta.playable && !isFailed && (
                    <button
                      type="button"
                      onClick={handleToggleSound}
                      className="min-h-[30px] px-2.5 rounded-lg bg-emerald-700/45 border border-emerald-400/45 text-[11px] font-semibold text-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>সাউন্ড চালু আছে</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Right-Side Vertical Reels Action Rail */}
              <div className="absolute right-3 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-3.5">
                <button
                  type="button"
                  disabled={likeInfo.isLiking}
                  onClick={() => onToggleLike(video)}
                  aria-label="লাইক"
                  aria-pressed={likeInfo.liked}
                  className="flex flex-col items-center gap-1 cursor-pointer disabled:opacity-70"
                >
                  <span
                    className={`w-12 h-12 rounded-full flex items-center justify-center border transition-colors ${
                      likeInfo.liked
                        ? 'bg-red-600/95 border-red-300/70 text-white'
                        : 'bg-black/75 border-white/25 text-white hover:bg-black/90'
                    }`}
                  >
                    <ThumbsUp
                      className={`w-5 h-5 ${likeInfo.liked ? 'fill-white' : ''}`}
                    />
                  </span>
                  <span className="text-[11px] font-bold text-white tabular-nums">
                    {toBnNumber(likeInfo.count)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenComments(video.id)}
                  aria-label="কমেন্ট"
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-full bg-black/75 border border-white/25 flex items-center justify-center text-white hover:bg-black/90 transition-colors">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-bold text-white tabular-nums">
                    {toBnNumber(commentCount)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label={isMuted ? 'সাউন্ড চালু করুন' : 'মিউট করুন'}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-11 h-11 rounded-full border flex items-center justify-center text-white transition-colors ${
                      isMuted
                        ? 'bg-amber-600/90 border-amber-300/60 hover:bg-amber-600'
                        : 'bg-black/75 border-emerald-400/45 hover:bg-black/90'
                    }`}
                  >
                    {isMuted ? (
                      <VolumeX className="w-5 h-5 text-white" />
                    ) : (
                      <Volume2 className="w-5 h-5 text-emerald-300" />
                    )}
                  </span>
                  <span className="text-[10px] font-semibold text-rose-100">
                    {isMuted ? 'সাউন্ড চালু' : 'মিউট'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onCopyLink(video.id, safeOriginalUrl)}
                  aria-label="লিংক কপি করুন"
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="w-11 h-11 rounded-full bg-black/75 border border-white/25 flex items-center justify-center text-white hover:bg-black/90 transition-colors">
                    {isCopied ? (
                      <Check className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-[10px] font-semibold text-rose-100">
                    {isCopied ? 'কপি' : 'লিংক'}
                  </span>
                </button>

                {safeOriginalUrl && (
                  <a
                    href={safeOriginalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="লিংক দেখুন"
                    className="flex flex-col items-center gap-1"
                  >
                    <span className="w-11 h-11 rounded-full bg-emerald-700/80 border border-emerald-400/45 flex items-center justify-center text-emerald-50 hover:bg-emerald-600/90 transition-colors">
                      <ExternalLink className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-100">
                      খুলুন
                    </span>
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Slide-Up Bottom Comments Sheet (Reuses Quota-Efficient Existing Comments Logic) */}
      {activeCommentsVideo && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/75"
          onClick={() => setOpenCommentsId(null)}
        >
          <div
            className="w-full max-w-lg max-h-[72dvh] rounded-t-3xl bg-[#190509] border-t border-x border-red-400/35 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-red-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-amber-300" />
                <h4 className="text-sm font-bold text-white">
                  কমেন্টসমূহ ({toBnNumber(getCommentCount(activeCommentsVideo))})
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(activeCommentsEntry?.loading)}
                  onClick={() => onLoadComments(activeCommentsVideo.id, true)}
                  aria-label="কমেন্ট রিফ্রেশ করুন"
                  className="min-h-[34px] px-2.5 rounded-lg bg-white/8 text-[11px] text-rose-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${activeCommentsEntry?.loading ? 'animate-spin' : ''}`}
                  />
                  <span>রিফ্রেশ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpenCommentsId(null)}
                  aria-label="কমেন্ট বন্ধ করুন"
                  className="min-h-[34px] min-w-[34px] rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer hover:bg-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
              {activeCommentsEntry?.loading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-rose-200/80">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>কমেন্ট লোড হচ্ছে...</span>
                </div>
              ) : activeCommentsEntry?.error && activeCommentsEntry.items.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-amber-200">
                    এই মুহূর্তে কমেন্ট লোড করা যায়নি।
                  </p>
                  <button
                    type="button"
                    onClick={() => onLoadComments(activeCommentsVideo.id, true)}
                    className="text-xs font-semibold text-white underline cursor-pointer"
                  >
                    আবার চেষ্টা করুন
                  </button>
                </div>
              ) : !activeCommentsEntry || activeCommentsEntry.items.length === 0 ? (
                <p className="py-8 text-center text-xs text-rose-200/70">
                  এখনও কোনো কমেন্ট নেই। প্রথম কমেন্টটি আপনি লিখুন।
                </p>
              ) : (
                <>
                  {activeCommentsEntry.items.map((c) => (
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

                  {activeCommentsEntry.hasMore && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        disabled={activeCommentsEntry.loadingMore}
                        onClick={() => onLoadMoreComments(activeCommentsVideo.id)}
                        className="min-h-[34px] px-3.5 rounded-xl bg-white/10 border border-white/20 text-[11px] font-semibold text-rose-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {activeCommentsEntry.loadingMore && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        <span>আরও কমেন্ট দেখুন</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-red-400/20 bg-black/50">
              {currentUser?.uid ? (
                <form
                  onSubmit={(e) => onCommentSubmit(e, activeCommentsVideo)}
                  className="space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={commentDrafts[activeCommentsVideo.id] || ''}
                      maxLength={VIDEO_COMMENT_MAX_LENGTH}
                      onChange={(e) =>
                        onCommentDraftChange(activeCommentsVideo.id, e.target.value)
                      }
                      placeholder="আপনার কমেন্ট লিখুন..."
                      className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-black/55 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                    <button
                      type="submit"
                      disabled={
                        Boolean(commentSendingIds[activeCommentsVideo.id]) ||
                        !(commentDrafts[activeCommentsVideo.id] || '').trim()
                      }
                      aria-label="কমেন্ট পাঠান"
                      className="min-h-[42px] px-4 rounded-xl red-glow-btn disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {commentSendingIds[activeCommentsVideo.id] ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>পাঠান</span>
                    </button>
                  </div>
                  {commentErrors[activeCommentsVideo.id] && (
                    <p className="text-[11px] text-amber-200 px-1">
                      {commentErrors[activeCommentsVideo.id]}
                    </p>
                  )}
                </form>
              ) : (
                <div className="rounded-xl bg-white/6 border border-amber-300/25 px-3 py-2 text-xs text-amber-100/95 text-center">
                  কমেন্ট লিখতে অনুগ্রহ করে প্রথমে লগইন করুন।
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
