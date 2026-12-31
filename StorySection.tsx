import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  X,
  Image as ImageIcon,
  Video,
  Type,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Play,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTimeBn, toBnNumber } from '../lib/format';
import {
  formatFileSizeMb,
  prepareImageFile,
  prepareVideoFile,
  uploadPreparedImage,
  uploadVideoFile,
  type PreparedImage,
  type PreparedVideo,
} from '../lib/media';
import { deleteStoryById, publishStoryToCloud, STORY_TTL_MS } from '../lib/socialApi';
import { useBackHandler } from '../hooks/useBackHandler';
import type { StoryItem, UserProfile } from '../types';

interface StorySectionProps {
  stories: StoryItem[];
  currentUser: UserProfile | null;
  allUsers: Record<string, UserProfile>;
  isAdmin: boolean;
  founderPhoto?: string;
  onLocalStoryFallback: (story: StoryItem) => void;
  onDeleteLocalStory: (storyId: string) => void;
  onToast: (msg: string) => void;
}

const STORY_GRADIENTS = [
  'linear-gradient(155deg, #b91c1c 0%, #580b14 55%, #190609 100%)',
  'linear-gradient(155deg, #991b1b 0%, #7c2d12 55%, #1c0907 100%)',
  'linear-gradient(155deg, #be123c 0%, #4c0519 60%, #140509 100%)',
  'linear-gradient(155deg, #065f46 0%, #134e4a 55%, #0c1718 100%)',
];

export const StorySection: React.FC<StorySectionProps> = ({
  stories,
  currentUser,
  allUsers,
  isAdmin,
  founderPhoto,
  onLocalStoryFallback,
  onDeleteLocalStory,
  onToast,
}) => {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [creatorOpen, setCreatorOpen] = useState(false);

  // Creator form state
  const [storyMode, setStoryMode] = useState<'image' | 'video' | 'text'>('image');
  const [authorName, setAuthorName] = useState('');
  const [caption, setCaption] = useState('');
  const [bgIndex, setBgIndex] = useState(0);
  const [preparedImg, setPreparedImg] = useState<PreparedImage | null>(null);
  const [preparedVideo, setPreparedVideo] = useState<PreparedVideo | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [videoPreviewFailed, setVideoPreviewFailed] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [statusText, setStatusText] = useState('স্টোরি শেয়ার করুন');

  const imgRef = useRef<HTMLInputElement>(null);
  const vidRef = useRef<HTMLInputElement>(null);
  const activeVideoUrlRef = useRef<string>('');

  useBackHandler(viewerIndex !== null, () => setViewerIndex(null), 'story-viewer');
  useBackHandler(
    creatorOpen,
    () => {
      if (!publishing) setCreatorOpen(false);
    },
    'story-creator'
  );

  const replaceVideoPreviewUrl = (nextUrl: string) => {
    if (activeVideoUrlRef.current && activeVideoUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(activeVideoUrlRef.current);
    }
    activeVideoUrlRef.current = nextUrl;
  };

  useEffect(() => {
    return () => {
      if (activeVideoUrlRef.current) {
        URL.revokeObjectURL(activeVideoUrlRef.current);
        activeVideoUrlRef.current = '';
      }
    };
  }, []);

  useEffect(() => {
    if (creatorOpen) {
      setAuthorName(currentUser?.displayName || '');
      setCaption('');
      setPreparedImg(null);
      replaceVideoPreviewUrl('');
      setPreparedVideo(null);
      setVideoLoading(false);
      setVideoError('');
      setVideoPreviewFailed(false);
      setSubmitError('');
      setStoryMode('image');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creatorOpen]);

  // Auto-advance image/text story in full-screen viewer every 6s
  useEffect(() => {
    if (viewerIndex === null) return;
    const current = stories[viewerIndex];
    if (!current || current.mediaType === 'video') return;
    const timer = setTimeout(() => {
      if (viewerIndex + 1 < stories.length) {
        setViewerIndex(viewerIndex + 1);
      } else {
        setViewerIndex(null);
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [viewerIndex, stories]);

  // Close or clamp viewer if stories shrink (e.g. a story hits 10-hour expiry)
  useEffect(() => {
    if (viewerIndex === null) return;
    if (stories.length === 0) {
      setViewerIndex(null);
    } else if (viewerIndex >= stories.length) {
      setViewerIndex(stories.length - 1);
    }
  }, [stories.length, viewerIndex]);

  const handleSelectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareImageFile(file, 1080, 720);
      setPreparedImg(prepared);
      setStoryMode('image');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ছবি নির্বাচন করা যায়নি।');
    } finally {
      e.target.value = '';
    }
  };

  const handleSelectVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    setVideoError('');
    setVideoPreviewFailed(false);

    if (!file) {
      const msg = 'কোনো ভিডিও ফাইল পাওয়া যায়নি। অনুগ্রহ করে গ্যালারি থেকে একটি ভিডিও নির্বাচন করুন।';
      setVideoError(msg);
      onToast(msg);
      return;
    }

    setVideoLoading(true);
    try {
      const prepared = await prepareVideoFile(file, 60 * 1024 * 1024);
      replaceVideoPreviewUrl(prepared.previewUrl);
      setPreparedVideo(prepared);
      setStoryMode('video');
      onToast(`স্টোরির ভিডিও যুক্ত হয়েছে (${formatFileSizeMb(prepared.size)} MB)`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'ভিডিওটি লোড করা যায়নি। অনুগ্রহ করে অন্য একটি ভিডিও চেষ্টা করুন।';
      setVideoError(msg);
      onToast(msg);
    } finally {
      setVideoLoading(false);
      inputEl.value = '';
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing) return;
    setSubmitError('');

    if (storyMode === 'image' && !preparedImg) {
      const msg = 'অনুগ্রহ করে স্টোরির জন্য একটি ছবি নির্বাচন করুন।';
      setSubmitError(msg);
      onToast(msg);
      return;
    }
    if (storyMode === 'video' && !preparedVideo) {
      const msg = 'অনুগ্রহ করে স্টোরির জন্য একটি ভিডিও নির্বাচন করুন।';
      setSubmitError(msg);
      onToast(msg);
      return;
    }
    if (storyMode === 'text' && !caption.trim()) {
      const msg = 'অনুগ্রহ করে স্টোরির লেখা লিখুন।';
      setSubmitError(msg);
      onToast(msg);
      return;
    }

    setPublishing(true);
    setStatusText('প্রস্তুত হচ্ছে...');

    try {
      let mediaUrl = '';
      if (storyMode === 'image' && preparedImg) {
        setStatusText('ছবি আপলোড হচ্ছে...');
        mediaUrl = await uploadPreparedImage('stories', preparedImg, (pct) => {
          setStatusText(`ছবি আপলোড হচ্ছে (${pct}%)...`);
        });
      } else if (storyMode === 'video' && preparedVideo) {
        setStatusText('ভিডিও আপলোড হচ্ছে...');
        try {
          mediaUrl = await uploadVideoFile(preparedVideo, (pct) => {
            setStatusText(`ভিডিও আপলোড হচ্ছে (${pct}%)...`);
          });
        } catch (vErr) {
          const msg =
            vErr instanceof Error
              ? `ভিডিও আপলোড হয়নি: ${vErr.message}`
              : 'ভিডিও Storage-এ আপলোড হয়নি — ছবি বা টেক্সট স্টোরি চেষ্টা করুন।';
          console.error('Story video upload error:', vErr);
          setVideoError(msg);
          setSubmitError(msg);
          onToast(msg);
          return;
        }
      }

      setStatusText('স্টোরি পাবলিশ হচ্ছে...');
      const payload = {
        author: authorName.trim() || currentUser?.displayName || 'সদস্য',
        authorUid: currentUser?.uid || '',
        authorPhoto: currentUser?.photoURL || '',
        mediaType: storyMode,
        mediaUrl,
        caption: caption.trim(),
        bgGradient: STORY_GRADIENTS[bgIndex],
      };

      try {
        await publishStoryToCloud(payload);
        onToast('আপনার স্টোরি সফলভাবে যুক্ত হয়েছে!');
        setCreatorOpen(false);
      } catch (cloudErr) {
        console.error('Story Firestore save error:', cloudErr);
        const reason =
          cloudErr instanceof Error ? cloudErr.message : 'সার্ভারে স্টোরি সেভ হয়নি।';
        try {
          const fallbackNow = Date.now();
          onLocalStoryFallback({
            id: 'local-story-' + fallbackNow,
            ...payload,
            createdAtMs: fallbackNow,
            expiresAtMs: fallbackNow + STORY_TTL_MS,
          });
          onToast(`স্টোরি লোকালভাবে যুক্ত হয়েছে, তবে সার্ভারে সেভ হয়নি: ${reason}`);
          setCreatorOpen(false);
        } catch {
          setSubmitError(reason);
          onToast(reason);
        }
      }
    } catch (unexpectedErr) {
      console.error('Unexpected story publish error:', unexpectedErr);
      const msg =
        unexpectedErr instanceof Error
          ? `স্টোরি প্রকাশে ত্রুটি হয়েছে: ${unexpectedErr.message}`
          : 'স্টোরি প্রকাশের সময় অপ্রত্যাশিত ত্রুটি হয়েছে। আবার চেষ্টা করুন।';
      setSubmitError(msg);
      onToast(msg);
    } finally {
      setPublishing(false);
      setStatusText('স্টোরি শেয়ার করুন');
    }
  };

  const handleDeleteStory = async (story: StoryItem) => {
    if (story.id.startsWith('sample-')) return;
    if (story.id.startsWith('local-story-')) {
      onDeleteLocalStory(story.id);
      setViewerIndex(null);
      onToast('স্টোরি মুছে ফেলা হয়েছে।');
      return;
    }
    try {
      await deleteStoryById(story.id);
      setViewerIndex(null);
      onToast('স্টোরি মুছে ফেলা হয়েছে।');
    } catch {
      onToast('স্টোরি মুছে ফেলা সম্ভব হয়নি।');
    }
  };

  const activeStory = viewerIndex !== null ? stories[viewerIndex] : null;
  const creatorAvatar = currentUser?.photoURL || founderPhoto || '';
  const creatorDisplay = currentUser?.displayName || 'আবু বকর সিদ্দিক';

  return (
    <>
      {/* Horizontal Facebook Lite-style Story Row */}
      <section className="red-card rounded-2xl p-3">
        <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
          {/* Card 1: Create Story */}
          <button
            type="button"
            onClick={() => setCreatorOpen(true)}
            className="w-[108px] h-[182px] shrink-0 rounded-xl overflow-hidden border border-red-400/25 bg-[#22070b] flex flex-col text-left group cursor-pointer shadow-lg hover:border-red-400/50 transition-colors"
          >
            <div className="relative h-[120px] w-full bg-gradient-to-br from-red-900 to-[#1c070a] overflow-hidden">
              {creatorAvatar ? (
                <img
                  src={creatorAvatar}
                  alt={creatorDisplay}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-red-800/90 to-[#20060a]">
                  <Avatar name={creatorDisplay} size="lg" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            </div>
            <div className="relative flex-1 bg-[#1e080c] flex flex-col items-center justify-end pb-2.5 px-1.5">
              <span className="absolute -top-4 left-1/2 -translate-x-1/2 w-8 h-8 rounded-full red-glow-btn text-white flex items-center justify-center ring-[3px] ring-[#1e080c]">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold text-white text-center leading-tight">
                স্টোরি তৈরি করুন
              </span>
            </div>
          </button>

          {/* Story Cards */}
          {stories.map((story, idx) => {
            const authorAvatar =
              (story.authorUid && allUsers[story.authorUid]?.photoURL) ||
              story.authorPhoto ||
              '';
            const isMine = currentUser && story.authorUid === currentUser.uid;
            const authorCount = stories.filter(
              (s) => s.author === story.author
            ).length;

            return (
              <button
                key={story.id}
                type="button"
                onClick={() => setViewerIndex(idx)}
                className="relative w-[108px] h-[182px] shrink-0 rounded-xl overflow-hidden border border-red-400/25 bg-[#1d070a] text-left group cursor-pointer shadow-lg hover:border-red-400/55 transition-all"
              >
                {story.mediaType === 'image' && story.mediaUrl ? (
                  <img
                    src={story.mediaUrl}
                    alt={story.author}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : story.mediaType === 'video' && story.mediaUrl ? (
                  <div className="relative w-full h-full bg-black">
                    <video
                      src={story.mediaUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <span className="w-9 h-9 rounded-full bg-black/60 border border-white/30 flex items-center justify-center text-white">
                        <Play className="w-4 h-4 fill-white ml-0.5" />
                      </span>
                    </span>
                  </div>
                ) : (
                  <div
                    className="w-full h-full p-2.5 flex items-center justify-center text-center"
                    style={{
                      background:
                        story.bgGradient || STORY_GRADIENTS[0],
                    }}
                  >
                    <p className="text-[11px] font-semibold text-white leading-snug line-clamp-5">
                      {story.caption}
                    </p>
                  </div>
                )}

                {/* Top gradient & count / avatar indicator */}
                <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />
                <div className="absolute top-2 left-2 flex items-center gap-1.5">
                  {authorAvatar ? (
                    <Avatar
                      src={authorAvatar}
                      name={story.author}
                      size="xs"
                      className="ring-2 ring-red-500"
                    />
                  ) : (
                    <span className="min-w-[22px] h-[22px] px-1.5 rounded-md bg-red-600 text-white text-[11px] font-bold flex items-center justify-center shadow">
                      {toBnNumber(authorCount)}
                    </span>
                  )}
                </div>

                {/* Bottom scrim + author name */}
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />
                <span className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-white leading-tight line-clamp-2 drop-shadow">
                  {isMine ? 'আপনার স্টোরি' : story.author}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Full-Screen Story Viewer */}
      {activeStory && viewerIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-0 sm:p-4"
          onClick={() => setViewerIndex(null)}
        >
          <div
            className="relative w-full h-full sm:max-w-[420px] sm:max-h-[86vh] sm:rounded-2xl overflow-hidden bg-[#1a0508] border border-red-500/30 flex flex-col justify-between shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Progress bars */}
            <div className="absolute top-2.5 inset-x-3 z-20 flex gap-1">
              {stories.map((s, i) => (
                <div
                  key={s.id}
                  className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      i < viewerIndex
                        ? 'w-full bg-red-500'
                        : i === viewerIndex
                        ? 'w-full bg-white'
                        : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header overlay */}
            <div className="absolute top-5 inset-x-3 z-20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={
                    (activeStory.authorUid &&
                      allUsers[activeStory.authorUid]?.photoURL) ||
                    activeStory.authorPhoto
                  }
                  name={activeStory.author}
                  size="sm"
                  className="ring-2 ring-red-500"
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate drop-shadow">
                    {activeStory.author}
                  </div>
                  <div className="text-[11px] text-rose-200/90 drop-shadow">
                    {formatRelativeTimeBn(activeStory.createdAtMs)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {!activeStory.id.startsWith('sample-') &&
                  (isAdmin ||
                    (currentUser && activeStory.authorUid === currentUser.uid)) && (
                    <button
                      type="button"
                      onClick={() => handleDeleteStory(activeStory)}
                      aria-label="স্টোরি মুছুন"
                      className="min-h-[38px] min-w-[38px] rounded-full bg-black/50 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setViewerIndex(null)}
                  aria-label="বন্ধ করুন"
                  className="min-h-[38px] min-w-[38px] rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Story Body */}
            <div className="relative flex-1 flex items-center justify-center bg-[#180508]">
              {activeStory.mediaType === 'image' && activeStory.mediaUrl ? (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || activeStory.author}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain bg-black"
                />
              ) : activeStory.mediaType === 'video' && activeStory.mediaUrl ? (
                <video
                  src={activeStory.mediaUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center p-8 text-center"
                  style={{
                    background: activeStory.bgGradient || STORY_GRADIENTS[0],
                  }}
                >
                  <p className="text-xl sm:text-2xl font-display font-bold text-white leading-relaxed">
                    {activeStory.caption}
                  </p>
                </div>
              )}

              {/* Left / Right navigation buttons */}
              {viewerIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setViewerIndex(viewerIndex - 1)}
                  aria-label="আগের স্টোরি"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer z-20"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {viewerIndex < stories.length - 1 && (
                <button
                  type="button"
                  onClick={() => setViewerIndex(viewerIndex + 1)}
                  aria-label="পরবর্তী স্টোরি"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer z-20"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Caption overlay for image/video */}
            {activeStory.mediaType !== 'text' && activeStory.caption && (
              <div className="p-4 bg-gradient-to-t from-black/95 via-black/75 to-transparent text-center">
                <p className="text-sm text-white leading-relaxed">
                  {activeStory.caption}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Story Modal */}
      {creatorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!publishing) setCreatorOpen(false);
          }}
        >
          <div
            className="w-full max-w-md red-card rounded-2xl p-5 shadow-2xl max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-lg font-bold text-white">নতুন স্টোরি তৈরি করুন</h3>
              <button
                type="button"
                onClick={() => setCreatorOpen(false)}
                aria-label="বন্ধ করুন"
                className="min-h-[38px] min-w-[38px] rounded-xl red-icon-btn text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/35 border border-red-500/20 mb-4">
              {(
                [
                  ['image', 'ছবি', ImageIcon],
                  ['video', 'ভিডিও', Video],
                  ['text', 'টেক্সট', Type],
                ] as const
              ).map(([m, label, Icon]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setStoryMode(m)}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    storyMode === m
                      ? 'red-glow-btn text-white'
                      : 'text-rose-100/75 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <form onSubmit={handlePublishStory} className="space-y-3.5">
              {!currentUser && (
                <div>
                  <label className="block text-xs text-rose-100/80 mb-1">আপনার নাম *</label>
                  <input
                    type="text"
                    required
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="যেমন: আবু বকর সিদ্দিক"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              )}

              <input
                ref={imgRef}
                type="file"
                accept="image/*"
                onChange={handleSelectImage}
                className="hidden"
              />
              <input
                ref={vidRef}
                type="file"
                accept="video/*,.mp4,.webm,.mov,.m4v,.3gp,.3gpp,.mkv,.avi,.ogv"
                onChange={handleSelectVideo}
                className="hidden"
              />

              {storyMode === 'image' && (
                <div className="rounded-xl border border-dashed border-red-400/35 bg-black/30 p-3 text-center">
                  {preparedImg ? (
                    <div className="space-y-2">
                      <img
                        src={preparedImg.previewUrl}
                        alt="স্টোরি প্রিভিউ"
                        className="w-full max-h-56 object-cover rounded-xl"
                      />
                      <button
                        type="button"
                        onClick={() => imgRef.current?.click()}
                        className="min-h-[36px] px-3 rounded-lg red-icon-btn text-xs text-white cursor-pointer"
                      >
                        অন্য ছবি নির্বাচন করুন
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => imgRef.current?.click()}
                      className="w-full py-6 flex flex-col items-center justify-center gap-2 text-rose-100/85 hover:text-white cursor-pointer"
                    >
                      <ImageIcon className="w-8 h-8 text-red-400" />
                      <span className="text-xs font-semibold">
                        গ্যালারি থেকে স্টোরির ছবি নির্বাচন করুন
                      </span>
                    </button>
                  )}
                </div>
              )}

              {storyMode === 'video' && (
                <div className="rounded-xl border border-dashed border-red-400/35 bg-black/30 p-3 text-center space-y-2.5">
                  {videoLoading && (
                    <div className="rounded-xl bg-black/40 border border-red-400/25 px-3 py-3 text-xs text-rose-100">
                      গ্যালারি থেকে ভিডিও লোড হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন।
                    </div>
                  )}

                  {videoError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-red-950/85 border border-red-400/50 px-3 py-2.5 text-xs text-rose-100 text-left leading-relaxed"
                    >
                      {videoError}
                    </div>
                  )}

                  {preparedVideo ? (
                    <div className="space-y-2">
                      {!videoPreviewFailed ? (
                        <video
                          key={preparedVideo.previewUrl}
                          src={preparedVideo.previewUrl}
                          controls
                          playsInline
                          preload="metadata"
                          onError={() => {
                            setVideoPreviewFailed(true);
                            setVideoError(
                              'ভিডিওটি সিলেক্ট হয়েছে, তবে এই ব্রাউজারে প্রিভিউ প্লে করা যায়নি (অসমর্থিত কোডেক হতে পারে)। তবুও আপনি স্টোরি শেয়ার করতে পারেন অথবা MP4 ভিডিও নির্বাচন করুন।'
                            );
                          }}
                          className="w-full max-h-56 rounded-xl bg-black"
                        />
                      ) : (
                        <div className="w-full rounded-xl bg-black/60 border border-red-500/30 px-4 py-6 flex flex-col items-center justify-center gap-1.5">
                          <Video className="w-7 h-7 text-rose-300" />
                          <span className="text-xs font-semibold text-white">
                            ভিডিও ফাইল যুক্ত হয়েছে
                          </span>
                          <span className="text-[11px] text-rose-200/75">
                            {preparedVideo.name} ({formatFileSizeMb(preparedVideo.size)} MB)
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => vidRef.current?.click()}
                          className="min-h-[36px] px-3 rounded-lg red-icon-btn text-xs text-white cursor-pointer"
                        >
                          অন্য ভিডিও নির্বাচন করুন
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            replaceVideoPreviewUrl('');
                            setPreparedVideo(null);
                            setVideoError('');
                            setVideoPreviewFailed(false);
                            if (vidRef.current) vidRef.current.value = '';
                          }}
                          className="min-h-[36px] px-3 rounded-lg bg-red-600/25 border border-red-500/40 text-xs text-rose-200 cursor-pointer"
                        >
                          মুছুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    !videoLoading && (
                      <button
                        type="button"
                        onClick={() => vidRef.current?.click()}
                        className="w-full py-6 flex flex-col items-center justify-center gap-2 text-rose-100/85 hover:text-white cursor-pointer"
                      >
                        <Video className="w-8 h-8 text-red-400" />
                        <span className="text-xs font-semibold">
                          গ্যালারি থেকে স্টোরির ভিডিও নির্বাচন করুন
                        </span>
                      </button>
                    )
                  )}
                </div>
              )}

              {storyMode === 'text' && (
                <div className="space-y-2.5">
                  <div
                    className="h-36 rounded-xl p-4 flex items-center justify-center text-center border border-red-400/25"
                    style={{ background: STORY_GRADIENTS[bgIndex] }}
                  >
                    <p className="text-sm font-semibold text-white line-clamp-4">
                      {caption || 'আপনার স্টোরির লেখা এখানে দেখা যাবে...'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {STORY_GRADIENTS.map((grad, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setBgIndex(i)}
                        aria-label={`ব্যাকগ্রাউন্ড ${i + 1}`}
                        className={`w-8 h-8 rounded-full cursor-pointer ${
                          bgIndex === i ? 'ring-2 ring-white scale-110' : 'opacity-75'
                        }`}
                        style={{ background: grad }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-rose-100/80 mb-1">
                  {storyMode === 'text' ? 'স্টোরির লেখা *' : 'ক্যাপশন (ঐচ্ছিক)'}
                </label>
                <textarea
                  rows={2}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="স্টোরির জন্য সংক্ষিপ্ত কিছু লিখুন..."
                  className="w-full p-3 rounded-xl bg-black/35 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-950/90 border border-red-400/60 px-3 py-2.5 text-xs text-rose-100 leading-relaxed"
                >
                  {submitError}
                </div>
              )}

              <p className="text-[11px] text-rose-200/75 text-center">
                স্টোরি ১০ ঘণ্টা পর স্বয়ংক্রিয়ভাবে মুছে যাবে।
              </p>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => setCreatorOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl red-icon-btn disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={publishing}
                  className="min-h-[42px] px-5 rounded-xl red-glow-btn shimmer-surface text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  {statusText}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
