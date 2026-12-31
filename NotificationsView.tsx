import React from 'react';
import {
  Bell,
  ThumbsUp,
  Heart,
  MessageCircle,
  UserPlus,
  UserCheck,
  MessageSquare,
  CheckCheck,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { formatRelativeTimeBn } from '../lib/format';
import { markAllNotificationsRead, markNotificationRead } from '../lib/socialApi';
import type { NotificationItem, NotificationType, UserProfile } from '../types';

interface NotificationsViewProps {
  currentUser: UserProfile | null;
  notifications: NotificationItem[];
  onOpenAuth: () => void;
  onNavigateFromNotification: (item: NotificationItem) => void;
}

function renderNotifIcon(type: NotificationType) {
  switch (type) {
    case 'like':
      return <ThumbsUp className="w-3.5 h-3.5 text-red-300" />;
    case 'love':
      return <Heart className="w-3.5 h-3.5 text-rose-400 fill-current" />;
    case 'comment':
      return <MessageCircle className="w-3.5 h-3.5 text-emerald-300" />;
    case 'friend_request':
      return <UserPlus className="w-3.5 h-3.5 text-amber-300" />;
    case 'friend_accept':
    case 'follow':
      return <UserCheck className="w-3.5 h-3.5 text-emerald-300" />;
    case 'message':
      return <MessageSquare className="w-3.5 h-3.5 text-sky-300" />;
  }
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  notifications,
  onOpenAuth,
  onNavigateFromNotification,
}) => {
  if (!currentUser) {
    return (
      <div className="red-card rounded-2xl p-8 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-red-600/20 border border-red-400/30 text-rose-300 flex items-center justify-center mb-4">
          <Bell className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">
          নোটিফিকেশন দেখুন
        </h2>
        <p className="text-sm text-rose-200/75 mt-2 max-w-md mx-auto">
          লাইক, কমেন্ট, ফ্রেন্ড রিকোয়েস্ট এবং নতুন মেসেজের তাৎক্ষণিক নোটিফিকেশন পেতে লগইন করুন।
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-5 min-h-[44px] px-6 rounded-xl red-glow-btn text-white text-sm font-semibold cursor-pointer"
        >
          লগইন করুন
        </button>
      </div>
    );
  }

  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);

  const handleClick = async (item: NotificationItem) => {
    if (!item.read) {
      await markNotificationRead(item.id);
    }
    onNavigateFromNotification(item);
  };

  return (
    <div className="red-card rounded-2xl overflow-hidden">
      <div className="p-4 border-b border-red-500/20 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-white">
          নোটিফিকেশন
        </h2>
        {unreadIds.length > 0 && (
          <button
            type="button"
            onClick={() => markAllNotificationsRead(unreadIds)}
            className="min-h-[38px] px-3 rounded-xl red-icon-btn text-xs font-semibold text-rose-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>সব পঠিত চিহ্নিত করুন</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="p-10 text-center text-sm text-rose-200/75">
          <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
          এখনও কোনো নতুন নোটিফিকেশন নেই।
        </div>
      ) : (
        <div className="divide-y divide-red-500/15">
          {notifications.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleClick(item)}
              className={`w-full p-4 flex items-start gap-3 text-left transition-colors cursor-pointer ${
                item.read
                  ? 'hover:bg-white/5'
                  : 'bg-red-600/20 hover:bg-red-600/25'
              }`}
            >
              <div className="relative shrink-0">
                <Avatar src={item.fromPhoto} name={item.fromName} size="md" />
                <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#2a070b] border border-red-400/40 flex items-center justify-center">
                  {renderNotifIcon(item.type)}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white leading-snug">
                  <strong className="font-semibold">{item.fromName}</strong>{' '}
                  {item.message}
                </p>
                <div className="text-xs text-rose-200/65 mt-1">
                  {formatRelativeTimeBn(item.createdAtMs)}
                </div>
              </div>
              {!item.read && (
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] mt-2 shrink-0" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
