import React, { useEffect, useState } from 'react';
import {
  X,
  Link2,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clapperboard,
} from 'lucide-react';
import {
  addIslamicVideoLink,
  isValidVideoHttpUrl,
  resolveInAppVideoSource,
  type IslamicVideoLink,
} from '../lib/islamicVideosApi';
import type { UserProfile } from '../types';

interface UserVideoLinkModalProps {
  isOpen: boolean;
  currentUser: UserProfile | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onAdded?: (item: IslamicVideoLink) => void;
  onToast: (msg: string) => void;
}

export const UserVideoLinkModal: React.FC<UserVideoLinkModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onRequireAuth,
  onAdded,
  onToast,
}) => {
  const [videoUrl, setVideoUrl] = useState('');
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, submitting]);

  if (!isOpen) return null;

  const trimmedUrl = videoUrl.trim();
  const previewMeta = trimmedUrl ? resolveInAppVideoSource(trimmedUrl) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!currentUser?.uid) {
      onToast('লিংক দিয়ে রিলস/ভিডিও যোগ করতে অনুগ্রহ করে প্রথমে লগইন করুন।');
      onClose();
      onRequireAuth();
      return;
    }

    if (!isValidVideoHttpUrl(trimmedUrl)) {
      setErrorMsg('অনুগ্রহ করে একটি সঠিক পাবলিক ভিডিও লিংক (https://...) দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await addIslamicVideoLink(trimmedUrl, title, {
        uid: currentUser.uid,
        displayName: currentUser.displayName || 'পাঠক',
      });
      const label = res.item.title || 'ইসলামিক ভিডিও';
      if (res.savedTo === 'local') {
        onToast(
          `"${label}" এই ডিভাইসে বড় রিলস কার্ড হিসেবে যুক্ত হয়েছে (সব ডিভাইসে সিঙ্ক করতে Firestore-এ রুল অনুমতি প্রয়োজন)।`
        );
      } else {
        onToast(`"${label}" সফলভাবে রিলস ও ভিডিও ফিডে বড় কার্ড হিসেবে যুক্ত হয়েছে!`);
      }
      setVideoUrl('');
      setTitle('');
      onAdded?.(res.item);
      onClose();
    } catch {
      setErrorMsg('ভিডিও লিংক সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="লিংক দিয়ে রিলস/ভিডিও যোগ করুন"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-lg rounded-2xl red-card border border-amber-300/35 p-4 sm:p-5 space-y-4 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/25 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
              <Clapperboard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                লিংক দিয়ে রিলস/ভিডিও যোগ করুন
              </h3>
              <p className="text-xs text-rose-200/75 mt-0.5 leading-relaxed">
                YouTube, YouTube Shorts বা TikTok-এর পাবলিক লিংক দিন—কোনো ফাইল আপলোড ছাড়াই বড় ও পূর্ণ-আকারের রিলস কার্ড হিসেবে ফিডে যুক্ত হবে।
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[34px] min-w-[34px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!currentUser?.uid ? (
          <div className="rounded-xl bg-amber-950/55 border border-amber-400/35 p-4 text-center space-y-3">
            <p className="text-xs sm:text-sm text-amber-100 leading-relaxed">
              লিংক দিয়ে রিলস/ভিডিও যোগ করতে অনুগ্রহ করে প্রথমে আপনার অ্যাকাউন্টে লগইন করুন।
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
              className="min-h-[40px] px-5 rounded-xl red-glow-btn text-white text-xs font-bold cursor-pointer"
            >
              লগইন করুন
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="rounded-xl bg-black/30 border border-red-400/20 px-3 py-2 text-[11px] text-rose-100/85 inline-flex items-center gap-1.5 w-full">
              <Link2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="truncate">
                পোস্টকারী: <strong className="text-white">{currentUser.displayName || 'পাঠক'}</strong>
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                ভিডিও লিংক (YouTube / YouTube Shorts / TikTok) *
              </label>
              <input
                type="url"
                required
                autoFocus
                value={videoUrl}
                onChange={(e) => {
                  setVideoUrl(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="https://youtube.com/shorts/... বা https://www.tiktok.com/..."
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/40 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                টাইটেল / ক্যাপশন
              </label>
              <input
                type="text"
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="যেমন: সুন্দর কুরআন তেলাওয়াত বা ইসলামিক রিলস"
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-black/40 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
              />
            </div>

            {previewMeta && (
              <div
                className={`rounded-xl px-3 py-2 text-[11px] flex items-center gap-2 border ${
                  previewMeta.playable && !previewMeta.embedWarning
                    ? 'bg-emerald-950/50 border-emerald-400/35 text-emerald-200'
                    : 'bg-amber-950/55 border-amber-400/35 text-amber-200'
                }`}
              >
                {previewMeta.playable && !previewMeta.embedWarning ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="leading-snug">
                  {previewMeta.embedWarning
                    ? previewMeta.embedWarning
                    : previewMeta.playable
                    ? `শনাক্তকৃত উৎস: ${previewMeta.providerLabel} (বড় ${
                        previewMeta.isVertical ? 'রিলস' : 'ভিডিও'
                      } কার্ডে দেখাবে)`
                    : 'এই লিংকটি সরাসরি এম্বেড সমর্থন নাও করতে পারে — অনুগ্রহ করে পাবলিক YouTube, Shorts বা TikTok লিংক দিন।'}
                </span>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-red-950/90 border border-red-400/60 px-3 py-2 text-xs text-rose-100"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-rose-100 cursor-pointer disabled:opacity-50"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{submitting ? 'যুক্ত হচ্ছে...' : 'রিলস/ভিডিও যুক্ত করুন'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
