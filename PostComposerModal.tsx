import React, { useEffect, useRef, useState } from 'react';
import { X, Image as ImageIcon, Video, RefreshCw, Trash2, Link2 } from 'lucide-react';
import {
  formatFileSizeMb,
  prepareImageFile,
  prepareVideoFile,
  uploadPreparedImage,
  uploadVideoFile,
  type PreparedImage,
  type PreparedVideo,
} from '../lib/media';
import { publishPostToCloud, updatePostDetails } from '../lib/socialApi';
import { useBackHandler } from '../hooks/useBackHandler';
import type { PostItem, UserProfile } from '../types';

interface PostComposerModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  editingPost?: PostItem | null;
  initialMode?: 'news' | 'photo' | 'video';
  onPublishedLocalFallback: (post: PostItem) => void;
  onToast: (msg: string) => void;
}

const CATEGORIES = [
  'ব্রেকিং নিউজ',
  'সর্বশেষ সংবাদ',
  'ইসলামিক নিউজ',
  'নিজ এলাকার খবর',
  'জাতীয় সংবাদ',
  'মতামত দিন',
  'সাধারণ পোস্ট',
  'ভিডিও',
];

export const PostComposerModal: React.FC<PostComposerModalProps> = ({
  open,
  onClose,
  currentUser,
  editingPost = null,
  initialMode = 'news',
  onPublishedLocalFallback,
  onToast,
}) => {
  const [author, setAuthor] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('নিজ এলাকার খবর');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [showUrlFields, setShowUrlFields] = useState(false);

  const [preparedImg, setPreparedImg] = useState<PreparedImage | null>(null);
  const [preparedVideo, setPreparedVideo] = useState<PreparedVideo | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [videoPreviewFailed, setVideoPreviewFailed] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusLabel, setStatusLabel] = useState('পাবলিশ করুন');

  const imgInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const activeVideoUrlRef = useRef<string>('');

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
    if (!open) return;
    replaceVideoPreviewUrl('');
    setPreparedVideo(null);
    setVideoLoading(false);
    setVideoError('');
    setVideoPreviewFailed(false);
    setSubmitError('');

    if (editingPost) {
      setAuthor(editingPost.author || '');
      setLocation(editingPost.location || '');
      setCategory(editingPost.category || 'নিজ এলাকার খবর');
      setTitle(editingPost.title || '');
      setContent(editingPost.content || '');
      setImageUrlInput(editingPost.imageUrl || '');
      setVideoUrlInput(editingPost.videoUrl || '');
      setPreparedImg(null);
    } else {
      setAuthor(currentUser?.displayName || '');
      setLocation(currentUser?.location || '');
      setCategory(
        initialMode === 'video'
          ? 'ভিডিও'
          : initialMode === 'photo'
          ? 'সাধারণ পোস্ট'
          : 'ব্রেকিং নিউজ'
      );
      setTitle('');
      setContent('');
      setImageUrlInput('');
      setVideoUrlInput('');
      setPreparedImg(null);
      setShowUrlFields(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingPost, initialMode]);

  useBackHandler(
    open,
    () => {
      if (!submitting) onClose();
    },
    'post-composer'
  );

  if (!open) return null;

  const handleSelectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareImageFile(file);
      setPreparedImg(prepared);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ছবিটি পড়া যায়নি।');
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
      const prepared = await prepareVideoFile(file, 100 * 1024 * 1024);
      replaceVideoPreviewUrl(prepared.previewUrl);
      setPreparedVideo(prepared);
      if (category === 'নিজ এলাকার খবর' || category === 'ব্রেকিং নিউজ') {
        setCategory('ভিডিও');
      }
      onToast(`ভিডিও যুক্ত হয়েছে (${formatFileSizeMb(prepared.size)} MB)`);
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

  const clearImage = () => {
    setPreparedImg(null);
    if (imgInputRef.current) imgInputRef.current.value = '';
  };

  const clearVideo = () => {
    replaceVideoPreviewUrl('');
    setPreparedVideo(null);
    setVideoError('');
    setVideoPreviewFailed(false);
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const formatFirestoreError = (err: unknown): string => {
    const code =
      err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
        ? err.code
        : '';
    const msg = err instanceof Error ? err.message : String(err || '');
    if (code === 'permission-denied') {
      return 'Firestore-এ পোস্ট সেভ করার অনুমতি নেই (permission-denied)। Firebase Console-এ Firestore Rules পরীক্ষা করুন।';
    }
    if (code === 'unavailable') {
      return 'Firestore সার্ভারে সংযোগ করা যায়নি (unavailable)। ইন্টারনেট সংযোগ পরীক্ষা করুন।';
    }
    if (code === 'resource-exhausted') {
      return 'Firestore কোটা শেষ হয়ে গেছে (resource-exhausted)।';
    }
    if (code) {
      return `ডেটাবেস ত্রুটি (${code}): ${msg}`;
    }
    return msg || 'পোস্ট সেভ করতে সমস্যা হয়েছে।';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');

    if (!content.trim()) {
      setSubmitError('অনুগ্রহ করে পোস্টের বিস্তারিত বিবরণ লিখুন।');
      return;
    }

    setSubmitting(true);
    setStatusLabel(editingPost ? 'সংরক্ষণ হচ্ছে...' : 'পাবলিশ হচ্ছে...');

    try {
      if (editingPost) {
        try {
          await updatePostDetails(editingPost.id, {
            title: title.trim() || editingPost.title,
            content: content.trim(),
            category,
            location: location.trim() || 'বাংলাদেশ',
          });
          onToast('পোস্টটি সফলভাবে সম্পাদনা করা হয়েছে!');
          onClose();
        } catch (editErr) {
          const msg = formatFirestoreError(editErr);
          console.error('Post update error:', editErr);
          setSubmitError(msg);
          onToast(msg);
        }
        return;
      }

      let finalImageUrl = imageUrlInput.trim();
      let finalVideoUrl = videoUrlInput.trim();

      if (preparedImg) {
        setStatusLabel('ছবি আপলোড হচ্ছে...');
        try {
          finalImageUrl = await uploadPreparedImage('posts', preparedImg, (pct) => {
            setStatusLabel(`ছবি আপলোড হচ্ছে (${pct}%)...`);
          });
        } catch (imgErr) {
          const msg = imgErr instanceof Error ? imgErr.message : 'ছবি আপলোড করা যায়নি।';
          console.error('Image upload error:', imgErr);
          setSubmitError(msg);
          onToast(msg);
          return;
        }
      }

      if (preparedVideo) {
        setStatusLabel('ভিডিও আপলোড হচ্ছে...');
        try {
          finalVideoUrl = await uploadVideoFile(preparedVideo, (pct) => {
            setStatusLabel(`ভিডিও আপলোড হচ্ছে (${pct}%)...`);
          });
        } catch (vErr) {
          const reason =
            vErr instanceof Error
              ? vErr.message
              : 'অজানা কারণে ভিডিও আপলোড করা যায়নি।';
          const fullMsg = `ভিডিও আপলোড হয়নি: ${reason} — চাইলে ভিডিওটি মুছে ছবি/লিংক দিয়ে পোস্ট করতে পারেন।`;
          console.error('Video upload error:', vErr);
          setVideoError(fullMsg);
          setSubmitError(fullMsg);
          onToast(fullMsg);
          // Stay inside the modal so user's draft and selected video are never lost
          return;
        }
      }

      setStatusLabel('পাবলিশ হচ্ছে...');
      const payload = {
        author: author.trim() || currentUser?.displayName || 'পাঠক',
        authorUid: currentUser?.uid || '',
        authorPhoto: currentUser?.photoURL || '',
        location: location.trim() || currentUser?.location || 'বাংলাদেশ',
        category,
        title: title.trim() || (category === 'সাধারণ পোস্ট' ? '' : 'নতুন সংবাদ'),
        content: content.trim(),
        imageUrl: finalImageUrl,
        videoUrl: finalVideoUrl,
      };

      try {
        const created = await publishPostToCloud(payload);
        try {
          const shareUrl = `${window.location.origin}${window.location.pathname}?post=${created.id}`;
          if (navigator.clipboard) {
            navigator.clipboard.writeText(shareUrl).catch(() => {});
          }
        } catch {
          // ignore clipboard errors on restricted mobile WebViews
        }
        onToast('পোস্টটি লাইভ পাবলিশ হয়েছে ও পাবলিক লিংক কপি হয়েছে!');
        onClose();
      } catch (cloudErr) {
        console.error('Firestore post save error:', cloudErr);
        const reason = formatFirestoreError(cloudErr);
        try {
          const localPost: PostItem = {
            id: 'local-' + Date.now(),
            ...payload,
            postType:
              category === 'সাধারণ পোস্ট' || category === 'ভিডিও' ? 'social' : 'news',
            likes: 0,
            loves: 0,
            likedBy: [],
            lovedBy: [],
            comments: [],
            createdAtMs: Date.now(),
          };
          onPublishedLocalFallback(localPost);
          onToast(`লোকালভাবে সেভ হয়েছে, তবে সার্ভারে সেভ হয়নি: ${reason}`);
          onClose();
        } catch (fallbackErr) {
          console.error('Local fallback error:', fallbackErr);
          setSubmitError(reason);
          onToast(reason);
        }
      }
    } catch (unexpectedErr) {
      console.error('Unexpected post submit error:', unexpectedErr);
      const msg =
        unexpectedErr instanceof Error
          ? `পোস্ট করার সময় অপ্রত্যাশিত ত্রুটি হয়েছে: ${unexpectedErr.message}`
          : 'পোস্ট করার সময় অপ্রত্যাশিত ত্রুটি হয়েছে। আবার চেষ্টা করুন।';
      setSubmitError(msg);
      onToast(msg);
    } finally {
      setSubmitting(false);
      setStatusLabel(editingPost ? 'আপডেট করুন' : 'পাবলিশ করুন');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-xl red-card rounded-2xl shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-5 py-4 border-b border-red-500/25 red-header-surface">
          <h2 className="text-lg font-bold text-white">
            {editingPost ? 'পোস্ট সম্পাদনা করুন' : 'নতুন সংবাদ বা পোস্ট লিখুন'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center red-icon-btn text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {!editingPost && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-rose-200/80 mb-1">
                  আপনার নাম *
                </label>
                <input
                  type="text"
                  required
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="যেমন: আবু বকর সিদ্দিক"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-rose-200/80 mb-1">
                  এলাকা / স্থান *
                </label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="যেমন: কমলগঞ্জ, মৌলভীবাজার"
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-rose-200/80 mb-1">
                বিভাগ / ক্যাটাগরি *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#2a070b] border border-red-500/30 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} className="bg-[#2a070b] text-white">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            {editingPost && (
              <div>
                <label className="block text-xs font-medium text-rose-200/80 mb-1">
                  এলাকা / স্থান
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-rose-200/80 mb-1">
              শিরোনাম {category === 'সাধারণ পোস্ট' ? '(ঐচ্ছিক)' : '*'}
            </label>
            <input
              type="text"
              required={category !== 'সাধারণ পোস্ট'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="সংক্ষিপ্ত ও স্পষ্ট শিরোনাম লিখুন"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-rose-200/80 mb-1">
              বিস্তারিত বিবরণ *
            </label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="আপনার এলাকার খবর, মনের কথা বা মতামত লিখুন..."
              className="w-full p-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500 resize-y"
            />
          </div>

          {!editingPost && (
            <div className="space-y-3">
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*"
                onChange={handleSelectImage}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*,.mp4,.webm,.mov,.m4v,.3gp,.3gpp,.mkv,.avi,.ogv"
                onChange={handleSelectVideo}
                className="hidden"
              />

              <div className="rounded-xl border border-dashed border-red-400/35 bg-black/30 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-rose-200/85">
                    মিডিয়া যুক্ত করুন (ঐচ্ছিক)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => imgInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl red-icon-btn text-xs font-semibold text-emerald-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>ছবি যুক্ত করুন</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl red-icon-btn text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                      <span>ভিডিও যুক্ত করুন</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUrlFields((v) => !v)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl red-icon-btn text-xs font-medium text-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Link2 className="w-4 h-4" />
                      <span>লিংক</span>
                    </button>
                  </div>
                </div>

                {preparedImg && (
                  <div className="mt-3">
                    <img
                      src={preparedImg.previewUrl}
                      alt="নির্বাচিত ছবির প্রিভিউ"
                      className="w-full max-h-60 object-cover rounded-xl border border-red-500/30"
                    />
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className="text-xs text-rose-200/75 truncate max-w-[200px]">
                        {preparedImg.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => imgInputRef.current?.click()}
                          className="min-h-[36px] px-2.5 rounded-lg red-icon-btn text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>পরিবর্তন</span>
                        </button>
                        <button
                          type="button"
                          onClick={clearImage}
                          className="min-h-[36px] px-2.5 rounded-lg bg-red-600/25 border border-red-500/40 text-xs font-medium text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>মুছুন</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {videoLoading && (
                  <div className="mt-3 rounded-xl bg-black/40 border border-red-400/25 px-3.5 py-3 text-xs text-rose-100 text-center">
                    গ্যালারি থেকে ভিডিও লোড হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন।
                  </div>
                )}

                {videoError && (
                  <div
                    role="alert"
                    className="mt-3 rounded-xl bg-red-950/85 border border-red-400/50 px-3.5 py-2.5 text-xs text-rose-100 leading-relaxed"
                  >
                    {videoError}
                  </div>
                )}

                {preparedVideo && (
                  <div className="mt-3">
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
                            'ভিডিওটি সিলেক্ট হয়েছে, তবে এই ব্রাউজারে প্রিভিউ প্লে করা যায়নি (অসমর্থিত কোডেক হতে পারে)। তবুও আপনি পোস্ট পাবলিশ করতে পারেন অথবা MP4 ভিডিও নির্বাচন করুন।'
                          );
                        }}
                        className="w-full max-h-60 rounded-xl bg-black border border-red-500/30"
                      />
                    ) : (
                      <div className="w-full rounded-xl bg-black/60 border border-red-500/30 px-4 py-6 flex flex-col items-center justify-center gap-1.5 text-center">
                        <Video className="w-7 h-7 text-rose-300" />
                        <span className="text-xs font-semibold text-white">
                          ভিডিও ফাইল যুক্ত হয়েছে
                        </span>
                        <span className="text-[11px] text-rose-200/75">
                          {preparedVideo.name} ({formatFileSizeMb(preparedVideo.size)} MB)
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                      <span className="text-xs text-rose-200/75 truncate max-w-[210px]">
                        {preparedVideo.name} · {formatFileSizeMb(preparedVideo.size)} MB
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => videoInputRef.current?.click()}
                          className="min-h-[36px] px-2.5 rounded-lg red-icon-btn text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>পরিবর্তন</span>
                        </button>
                        <button
                          type="button"
                          onClick={clearVideo}
                          className="min-h-[36px] px-2.5 rounded-lg bg-red-600/25 border border-red-500/40 text-xs font-medium text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>মুছুন</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {showUrlFields && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-rose-200/80 mb-1">
                      ছবির লিংক (ঐচ্ছিক)
                    </label>
                    <input
                      type="url"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      placeholder="https://example.com/photo.jpg"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-black/35 border border-red-500/30 text-xs text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-rose-200/80 mb-1">
                      ভিডিও / YouTube লিংক (ঐচ্ছিক)
                    </label>
                    <input
                      type="url"
                      value={videoUrlInput}
                      onChange={(e) => setVideoUrlInput(e.target.value)}
                      placeholder="https://youtube.com/watch?v=..."
                      className="w-full min-h-[40px] px-3 rounded-xl bg-black/35 border border-red-500/30 text-xs text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl bg-red-950/90 border border-red-400/60 px-3.5 py-2.5 text-xs text-rose-100 leading-relaxed"
            >
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-red-500/20">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl red-icon-btn disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-xl red-glow-btn shimmer-surface disabled:opacity-60 text-white text-sm font-bold transition-all cursor-pointer"
            >
              {statusLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
