import React from 'react';
import {
  Users,
  MessageSquare,
  Video,
  Bell,
  Search,
  Info,
  ShieldCheck,
  LogIn,
  LogOut,
  Flame,
  Newspaper,
  BookOpen,
  MapPin,
  Globe,
  MessageCircle,
  Phone,
  Mail,
  UserPlus,
  CheckCircle2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { AdminVideoLinkCard } from './AdminVideoLinkCard';
import { PWAInstallButton } from './PWAInstallButton';
import { toBnNumber } from '../lib/format';
import type { SavedAccountEntry } from '../lib/savedAccounts';
import type { AppView, FounderAboutData, PostCategory, UserProfile } from '../types';

interface MenuViewProps {
  currentUser: UserProfile | null;
  allUsers: Record<string, UserProfile>;
  savedAccounts: SavedAccountEntry[];
  founderAbout: FounderAboutData;
  isAdmin: boolean;
  onNavigate: (view: AppView) => void;
  onSelectCategory: (cat: PostCategory) => void;
  onOpenProfile: (uid: string) => void;
  onOpenAuth: () => void;
  onSelectSavedAccount: (account: SavedAccountEntry) => void;
  onRemoveSavedAccount: (uid: string) => void;
  sessionReadyMap?: Record<string, boolean>;
  switchingUid?: string | null;
  onLogout: () => void;
  onToggleAdmin: () => void;
  notificationSoundEnabled: boolean;
  onToggleNotificationSound: () => void;
  onToast: (msg: string) => void;
}

export const MenuView: React.FC<MenuViewProps> = ({
  currentUser,
  allUsers,
  savedAccounts,
  founderAbout,
  isAdmin,
  onNavigate,
  onSelectCategory,
  onOpenProfile,
  onOpenAuth,
  onSelectSavedAccount,
  onRemoveSavedAccount,
  sessionReadyMap = {},
  switchingUid = null,
  onLogout,
  onToggleAdmin,
  notificationSoundEnabled,
  onToggleNotificationSound,
  onToast,
}) => {
  return (
    <div className="space-y-4">
      {/* User Account Shortcut */}
      <section className="red-card rounded-2xl p-4">
        {currentUser ? (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onOpenProfile(currentUser.uid)}
              className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
            >
              <Avatar
                src={currentUser.photoURL}
                name={currentUser.displayName}
                size="md"
                className="ring-2 ring-red-500/60"
              />
              <div className="min-w-0">
                <div className="text-base font-bold text-white truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-rose-200/80">
                  আপনার প্রোফাইল দেখুন · {toBnNumber(currentUser.friends?.length || 0)} বন্ধু ·{' '}
                  {toBnNumber(currentUser.followers?.length || 0)} ফলোয়ার
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3 rounded-xl red-icon-btn text-xs font-semibold text-rose-100 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>লগআউট</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-base font-bold text-white">
                আপনার অ্যাকাউন্টে লগইন করুন
              </div>
              <p className="text-xs text-rose-200/75 mt-0.5">
                প্রোফাইল, বন্ধু, মেসেঞ্জার ও নোটিফিকেশন ব্যবহার করুন
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[42px] px-4 rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>লগইন</span>
            </button>
          </div>
        )}
      </section>

      {/* Saved Accounts & Switcher (Facebook-style) */}
      <section className="red-card rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-rose-200/80">
            সংরক্ষিত অ্যাকাউন্ট ও সুইচ ({toBnNumber(savedAccounts.length)})
          </h2>
          <button
            type="button"
            onClick={onOpenAuth}
            className="text-xs font-semibold text-amber-200 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>নতুন আইডি যুক্ত</span>
          </button>
        </div>

        {savedAccounts.length === 0 ? (
          <p className="text-xs text-rose-200/70">
            লগইন করলে আপনার আইডিগুলো এখানে স্বয়ংক্রিয়ভাবে সংরক্ষিত থাকবে এবং লগআউট করলেও হারাবে না।
          </p>
        ) : (
          <div className="space-y-1.5">
            {savedAccounts.map((acc) => {
              const live = allUsers[acc.uid];
              const photo = live?.photoURL || acc.photoURL || '';
              const name = live?.displayName || acc.displayName;
              const isActive = currentUser?.uid === acc.uid;
              const isReady = !!sessionReadyMap[acc.uid];
              const isSwitching = switchingUid === acc.uid;

              return (
                <div
                  key={acc.uid}
                  className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                    isActive
                      ? 'bg-emerald-950/45 border-emerald-400/35'
                      : 'bg-black/25 border-red-500/20'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Avatar src={photo} name={name} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white truncate flex items-center gap-1">
                        <span className="truncate">{name}</span>
                        {isActive && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-rose-200/70 truncate">
                        {isActive
                          ? 'এখন চালু আছে'
                          : isReady
                          ? 'পাসওয়ার্ড ছাড়া এক ট্যাপে ঢুকুন'
                          : acc.provider === 'phone'
                          ? acc.phoneNumber || 'ফোন নম্বর অ্যাকাউন্ট'
                          : acc.email || (acc.provider === 'google' ? 'Google অ্যাকাউন্ট' : 'ইমেইল অ্যাকাউন্ট')}
                      </div>
                    </div>
                  </div>

                  {!isActive && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!!switchingUid}
                        onClick={() => onSelectSavedAccount(acc)}
                        className="min-h-[34px] px-3 rounded-lg red-glow-btn disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
                      >
                        {isSwitching ? 'সুইচ হচ্ছে...' : 'সুইচ'}
                      </button>
                      <button
                        type="button"
                        disabled={!!switchingUid}
                        onClick={() => onRemoveSavedAccount(acc.uid)}
                        aria-label={`${name} লিস্ট থেকে সরান`}
                        title="দ্রুত-তালিকা থেকে সরান (অ্যাকাউন্ট মুছবে না)"
                        className="min-h-[34px] min-w-[34px] rounded-lg red-icon-btn text-rose-200/75 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Navigation Grid */}
      <section className="red-card rounded-2xl p-4">
        <h2 className="text-xs font-semibold text-rose-200/75 mb-3">সব মেনু ও সেবা</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              ['friends', 'বন্ধু ও ফলোয়ার', Users, 'text-red-400'],
              ['messenger', 'মেসেঞ্জার চ্যাট', MessageSquare, 'text-rose-300'],
              ['videos', 'ভিডিও ও রিলস', Video, 'text-amber-400'],
              ['notifications', 'নোটিফিকেশন', Bell, 'text-red-300'],
              ['search', 'সার্চ করুন', Search, 'text-emerald-400'],
              ['about', 'আমাদের পরিচয়', Info, 'text-sky-300'],
            ] as const
          ).map(([target, label, Icon, color]) => (
            <button
              key={target}
              type="button"
              onClick={() => onNavigate(target)}
              className="min-h-[54px] p-3 rounded-xl red-card-soft hover:border-red-400/50 flex items-center gap-2.5 text-left transition-all cursor-pointer"
            >
              <Icon className={`w-5 h-5 shrink-0 ${color}`} />
              <span className="text-sm font-semibold text-white truncate">{label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* News Categories Hub */}
      <section className="red-card rounded-2xl p-4">
        <h2 className="text-xs font-semibold text-rose-200/75 mb-3">নিউজ ক্যাটাগরি</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {(
            [
              ['ব্রেকিং নিউজ', Flame],
              ['সর্বশেষ সংবাদ', Newspaper],
              ['ইসলামিক নিউজ', BookOpen],
              ['নিজ এলাকার খবর', MapPin],
              ['জাতীয় সংবাদ', Globe],
              ['মতামত দিন', MessageCircle],
            ] as const
          ).map(([cat, Icon]) => (
            <button
              key={cat}
              type="button"
              onClick={() => onSelectCategory(cat)}
              className="min-h-[44px] px-3 rounded-xl red-card-soft hover:border-red-400/50 flex items-center gap-2 text-left text-xs font-semibold text-white cursor-pointer"
            >
              <Icon className="w-4 h-4 text-red-400 shrink-0" />
              <span className="truncate">{cat}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Admin & Founder Controls + PWA Install */}
      <section className="red-card rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Avatar src={founderAbout.photoURL} name={founderAbout.name} size="sm" />
            <div>
              <div className="text-sm font-bold text-white">{founderAbout.name}</div>
              <div className="text-xs text-rose-200/75">{founderAbout.role}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleAdmin}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              isAdmin
                ? 'bg-emerald-600/25 border border-emerald-400/40 text-emerald-300'
                : 'red-icon-btn text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isAdmin ? 'অ্যাডমিন চালু' : 'অ্যাডমিন লগইন'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-3 text-xs text-rose-100/85 pt-2 border-t border-red-500/20">
          <a href="tel:01326974330" className="inline-flex items-center gap-1.5 hover:text-white">
            <Phone className="w-3.5 h-3.5 text-red-400" />
            <span>{founderAbout.phone}</span>
          </a>
          <a href={`mailto:${founderAbout.email}`} className="inline-flex items-center gap-1.5 hover:text-white">
            <Mail className="w-3.5 h-3.5 text-red-400" />
            <span>{founderAbout.email}</span>
          </a>
        </div>

        <div className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl red-card-soft border border-red-400/20">
          <div className="flex items-center gap-2.5 min-w-0">
            {notificationSoundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <VolumeX className="w-4 h-4 text-rose-300/75 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-white">
                নোটিফিকেশন সাউন্ড
              </div>
              <div className="text-[11px] text-rose-200/75 truncate">
                {notificationSoundEnabled
                  ? 'নতুন কমেন্ট ও মেসেজে টোন বাজবে'
                  : 'নোটিফিকেশন টোন বন্ধ আছে'}
              </div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={notificationSoundEnabled}
            onClick={onToggleNotificationSound}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              notificationSoundEnabled
                ? 'bg-emerald-600/30 border border-emerald-400/50 text-emerald-200'
                : 'red-icon-btn text-rose-200'
            }`}
          >
            {notificationSoundEnabled ? 'চালু' : 'বন্ধ'}
          </button>
        </div>

        <PWAInstallButton onToast={onToast} />
      </section>

      {isAdmin && (
        <AdminVideoLinkCard
          isAdmin={isAdmin}
          onToast={onToast}
          onOpenVideos={() => onNavigate('videos')}
        />
      )}
    </div>
  );
};
