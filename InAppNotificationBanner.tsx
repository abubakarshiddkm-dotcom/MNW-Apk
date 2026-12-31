import React, { useEffect } from 'react';
import { MessageCircle, MessageSquare, X } from 'lucide-react';
import { Avatar } from './Avatar';

export interface InAppBannerPayload {
  id: string;
  kind: 'comment' | 'message';
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  text: string;
  postId?: string;
  chatId?: string;
  notificationId?: string;
  createdAtMs: number;
}

interface InAppNotificationBannerProps {
  banner: InAppBannerPayload | null;
  onOpen: (banner: InAppBannerPayload) => void;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 5500;

export const InAppNotificationBanner: React.FC<InAppNotificationBannerProps> = ({
  banner,
  onOpen,
  onDismiss,
}) => {
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [banner, onDismiss]);

  if (!banner) return null;

  const isMessage = banner.kind === 'message';

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 z-[80] w-[calc(100%-1rem)] max-w-md pointer-events-none"
      style={{ top: 'max(0.65rem, env(safe-area-inset-top))' }}
    >
      <div
        role="alert"
        aria-live="assertive"
        className="pointer-events-auto rounded-2xl bg-[#1f060b]/95 backdrop-blur-md border border-amber-300/45 shadow-[0_14px_38px_rgba(0,0,0,0.68),0_0_22px_rgba(245,158,11,0.22)] p-3 flex items-start gap-2.5 transition-all"
      >
        <button
          type="button"
          onClick={() => onOpen(banner)}
          className="flex items-start gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="relative shrink-0 mt-0.5">
            <Avatar
              src={banner.senderPhoto}
              name={banner.senderName}
              size="md"
              className={isMessage ? 'ring-2 ring-emerald-400/70' : 'ring-2 ring-amber-300/70'}
            />
            <span
              className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center ring-2 ring-[#1f060b] text-white ${
                isMessage ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
            >
              {isMessage ? (
                <MessageCircle className="w-3 h-3" />
              ) : (
                <MessageSquare className="w-3 h-3" />
              )}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {banner.senderName}
              </span>
              <span
                className={`text-[10px] font-bold shrink-0 px-1.5 py-0.5 rounded ${
                  isMessage
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-300/30'
                }`}
              >
                {isMessage ? 'নতুন মেসেজ' : 'নতুন কমেন্ট'}
              </span>
            </div>
            <p className="text-xs text-rose-100/90 mt-0.5 leading-snug line-clamp-2">
              {banner.text}
            </p>
            <p className="text-[10px] text-amber-200/75 mt-1 font-medium">
              {isMessage ? 'চ্যাট খুলতে ট্যাপ করুন' : 'পোস্ট দেখতে ট্যাপ করুন'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss();
          }}
          aria-label="নোটিফিকেশন বন্ধ করুন"
          className="min-h-[30px] min-w-[30px] rounded-lg bg-white/8 hover:bg-white/15 text-rose-100/80 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
