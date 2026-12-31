import React, { useEffect, useState } from 'react';
import {
  Link2,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Video,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  addIslamicVideoLink,
  deleteIslamicVideoLink,
  isValidVideoHttpUrl,
  loadLocalIslamicVideos,
  resolveInAppVideoSource,
  subscribeIslamicVideos,
  toggleIslamicVideoActive,
  type IslamicVideoLink,
} from '../lib/islamicVideosApi';
import { formatRelativeTimeBn, toBnNumber } from '../lib/format';

interface AdminVideoLinkCardProps {
  isAdmin: boolean;
  onToast: (msg: string) => void;
  onOpenVideos?: () => void;
}

export const AdminVideoLinkCard: React.FC<AdminVideoLinkCardProps> = ({
  isAdmin,
  onToast,
  onOpenVideos,
}) => {
  const [videoUrl, setVideoUrl] = useState('');
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [videos, setVideos] = useState<IslamicVideoLink[]>(() =>
    loadLocalIslamicVideos()
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cloudOk, setCloudOk] = useState(true);

  useEffect(() => {
    if (!isAdmin) return;
    const unsub = subscribeIslamicVideos((items, ok) => {
      setVideos(items);
      setCloudOk(ok);
    });
    return () => unsub();
  }, [isAdmin]);

  // Strictly visible only when Admin mode is active ("অ্যাডমিন চালু")
  if (!isAdmin) return null;

  const trimmedUrl = videoUrl.trim();
  const previewMeta = trimmedUrl ? resolveInAppVideoSource(trimmedUrl) : null;

  const handleAddVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');

    if (!isValidVideoHttpUrl(trimmedUrl)) {
      setErrorMsg('অনুগ্রহ করে একটি সঠিক ভিডিও লিংক (https://...) দিন।');
      return;
    }

    setSubmitting(true);
    setSuccessMsg('');
    try {
      const res = await addIslamicVideoLink(trimmedUrl, title);
      const label = res.item.title || 'ইসলামিক ভিডিও';
      if (res.savedTo === 'local') {
        const msg = `"${label}" এই ডিভাইসে যুক্ত হয়েছে এবং "ভিডিও ও রিলস" ও ফিডে এখন দেখা যাবে।`;
        setSuccessMsg(
          `${msg} (সব ডিভাইসে সিঙ্ক করতে Firestore-এ islamicVideos রুল যুক্ত করুন।)`
        );
        onToast(msg);
      } else {
        const msg = `"${label}" সফলভাবে সংরক্ষণ হয়েছে এবং এখন "ভিডিও ও রিলস" ও ফিডে দেখা যাবে!`;
        setSuccessMsg(msg);
        onToast(msg);
      }
      setVideoUrl('');
      setTitle('');
    } catch {
      setErrorMsg('ভিডিও লিংক সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: IslamicVideoLink) => {
    if (busyId) return;
    setBusyId(item.id);
    const nextActive = !item.isActive;
    try {
      const target = await toggleIslamicVideoActive(item, nextActive);
      if (target === 'local') {
        setVideos((prev) =>
          prev.map((v) => (v.id === item.id ? { ...v, isActive: nextActive } : v))
        );
      }
      onToast(nextActive ? 'ভিডিওটি চালু করা হয়েছে।' : 'ভিডিওটি বন্ধ (লুকানো) করা হয়েছে।');
    } catch {
      onToast('স্ট্যাটাস পরিবর্তন করা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: IslamicVideoLink) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const target = await deleteIslamicVideoLink(item);
      if (target === 'local') {
        setVideos((prev) => prev.filter((v) => v.id !== item.id));
      }
      setConfirmDeleteId(null);
      onToast('ভিডিও লিংকটি মুছে ফেলা হয়েছে।');
    } catch {
      onToast('ভিডিও লিংকটি মুছে ফেলা যায়নি।');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      className="red-card rounded-2xl p-4 sm:p-5 space-y-4 border border-amber-300/30"
      aria-label="লিংক দিয়ে ভিডিও যুক্ত করুন"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-emerald-600/25 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
          <Link2 className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
            লিংক দিয়ে ভিডিও যুক্ত করুন (Islamic Video Link)
          </h3>
          <p className="text-xs text-rose-200/75 mt-0.5 leading-relaxed">
            কোনো ভিডিও ফাইল আপলোড হবে না—শুধু হালকা লিংক সেভ হবে এবং ইউজাররা অ্যাপের ভেতরেই ভিডিও দেখতে পারবেন।
          </p>
        </div>
      </div>

      <form onSubmit={handleAddVideo} className="space-y-2.5">
        <div>
          <label className="block text-xs font-semibold text-rose-100/90 mb-1">
            ভিডিও লিংক (YouTube / Facebook / MP4) *
          </label>
          <input
            type="url"
            required
            value={videoUrl}
            onChange={(e) => {
              setVideoUrl(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
            placeholder="https://www.youtube.com/watch?v=... বা Facebook ভিডিও লিংক"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/35 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-rose-100/90 mb-1">
            টাইটেল / ক্যাপশন (ঐচ্ছিক)
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="যেমন: জুমার বয়ান বা কুরআন তেলাওয়াত"
            className="w-full min-h-[40px] px-3.5 rounded-xl bg-black/35 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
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
                ? `শনাক্তকৃত উৎস: ${previewMeta.providerLabel} (অ্যাপের ভেতরেই চলবে)`
                : 'এই লিংকটি সরাসরি এম্বেড সমর্থন নাও করতে পারে — নিরাপদ ফলব্যাকসহ সংরক্ষণ করা যাবে।'}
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

        {successMsg && (
          <div
            role="status"
            className="rounded-xl bg-emerald-950/75 border border-emerald-400/50 px-3 py-2.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-start gap-1.5 leading-relaxed">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </span>
            {onOpenVideos && (
              <button
                type="button"
                onClick={onOpenVideos}
                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600/35 border border-emerald-300/45 text-[11px] font-bold text-white shrink-0 cursor-pointer hover:bg-emerald-600/55"
              >
                ভিডিও দেখুন
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end pt-0.5">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[40px] px-4 rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'সংরক্ষণ হচ্ছে...' : 'লিংক যুক্ত করুন'}</span>
          </button>
        </div>
      </form>

      {/* Manage Added Video Links */}
      <div className="pt-3 border-t border-red-500/20 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-rose-100/90 inline-flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-amber-300" />
            <span>যুক্ত করা ইসলামিক ভিডিও ({toBnNumber(videos.length)})</span>
          </span>
          {!cloudOk && (
            <span className="text-[10px] text-amber-200/85">লোকাল মোড</span>
          )}
        </div>

        {videos.length === 0 ? (
          <p className="text-xs text-rose-200/70">
            এখনো কোনো ইসলামিক ভিডিও লিংক যুক্ত করা হয়নি।
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto no-scrollbar pr-0.5">
            {videos.map((item) => {
              const meta = resolveInAppVideoSource(item.videoUrl);
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    item.isActive
                      ? 'bg-black/30 border-emerald-400/25'
                      : 'bg-black/20 border-red-400/15 opacity-75'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {item.title || 'ইসলামিক ভিডিও'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          item.isActive
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                            : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                        }`}
                      >
                        {item.isActive ? 'চালু' : 'বন্ধ'}
                      </span>
                    </div>
                    <div className="text-[11px] text-rose-200/70 truncate mt-0.5">
                      {meta.providerLabel} · {formatRelativeTimeBn(item.createdAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleActive(item)}
                      className="min-h-[32px] px-2.5 rounded-lg red-icon-btn text-[11px] font-semibold text-white inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      {item.isActive ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-300" />
                          <span>বন্ধ করুন</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-300" />
                          <span>চালু করুন</span>
                        </>
                      )}
                    </button>

                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(item)}
                          className="min-h-[32px] px-2 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          মুছুন
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[32px] px-2 rounded-lg red-icon-btn text-white text-[11px] cursor-pointer"
                        >
                          না
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label="ভিডিও লিংক মুছুন"
                        className="min-h-[32px] min-w-[32px] rounded-lg bg-red-600/20 border border-red-400/35 text-rose-200 hover:bg-red-600 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
