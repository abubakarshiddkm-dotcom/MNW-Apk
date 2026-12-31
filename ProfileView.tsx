import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  MapPin,
  MessageSquare,
  UserPlus,
  UserCheck,
  UserMinus,
  Pencil,
  Check,
  X,
  Users,
  Clapperboard,
} from 'lucide-react';
import { updateProfile } from 'firebase/auth';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { IslamicVideoFeedSection } from './IslamicVideoFeedSection';
import { auth, DEFAULT_COVER_URL } from '../lib/firebase';
import { toBnNumber } from '../lib/format';
import { prepareImageFile, uploadPreparedImage } from '../lib/media';
import {
  acceptFriendRequest,
  removeFriend,
  sendFriendRequest,
  toggleFollowUser,
  updateUserProfileFields,
} from '../lib/socialApi';
import {
  updateSavedAccountName,
  updateSavedAccountPhoto,
} from '../lib/savedAccounts';
import { useBackHandler } from '../hooks/useBackHandler';
import type { FriendRequestItem, PostItem, UserProfile } from '../types';

interface ProfileViewProps {
  profile: UserProfile | null;
  currentUser: UserProfile | null;
  allUsers: Record<string, UserProfile>;
  posts: PostItem[];
  friendRequests: FriendRequestItem[];
  isAdmin: boolean;
  onOpenAuth: () => void;
  onSwitchAccount?: () => void;
  onSavedAccountsChanged?: () => void;
  onOpenProfile: (uid: string) => void;
  onStartChat: (user: UserProfile) => void;
  onOpenComposer: () => void;
  onOpenLinkVideoModal?: () => void;
  onEditPost: (post: PostItem) => void;
  onDeletePost: (post: PostItem) => void;
  onToast: (msg: string) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  currentUser,
  allUsers,
  posts,
  friendRequests,
  isAdmin,
  onOpenAuth,
  onSwitchAccount,
  onSavedAccountsChanged,
  onOpenProfile,
  onStartChat,
  onOpenComposer,
  onOpenLinkVideoModal,
  onEditPost,
  onDeletePost,
  onToast,
}) => {
  const [editingBio, setEditingBio] = useState(false);
  const [userVideoCount, setUserVideoCount] = useState(0);
  const [nameInput, setNameInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [locationInput, setLocationInput] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [coverBroken, setCoverBroken] = useState(false);
  const [localCoverPreview, setLocalCoverPreview] = useState('');

  const photoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useBackHandler(editingBio, () => setEditingBio(false), 'profile-edit-bio');

  useEffect(() => {
    setCoverBroken(false);
    setMediaError('');
    setLocalCoverPreview('');
    setUserVideoCount(0);
  }, [profile?.uid, profile?.coverURL]);

  if (!profile) {
    return (
      <div className="red-card rounded-2xl p-8 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-red-600/20 border border-red-400/30 text-rose-300 flex items-center justify-center mb-4">
          <Users className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">
          আপনার নিজস্ব প্রোফাইল তৈরি করুন
        </h2>
        <p className="text-sm text-rose-200/75 mt-2 max-w-md mx-auto">
          প্রোফাইল ছবি, কভার ফটো, নিজের পোস্ট সম্পাদনা, বন্ধু যোগ করা এবং মেসেঞ্জারে চ্যাট করতে লগইন বা সাইন আপ করুন।
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-5 min-h-[44px] px-6 rounded-xl red-glow-btn text-white text-sm font-semibold cursor-pointer"
        >
          লগইন / সাইন আপ করুন
        </button>
      </div>
    );
  }

  const isOwnProfile = currentUser?.uid === profile.uid;
  const userPosts = posts.filter((p) => p.authorUid === profile.uid);
  const friendsCount = profile.friends?.length || 0;
  const followersCount = profile.followers?.length || 0;
  const followingCount = profile.following?.length || 0;

  const isFriend = !!(currentUser && profile.friends?.includes(currentUser.uid));
  const isFollowing = !!(currentUser && profile.followers?.includes(currentUser.uid));
  const incomingRequest = currentUser
    ? friendRequests.find(
        (r) => r.fromUid === profile.uid && r.toUid === currentUser.uid && r.status === 'pending'
      )
    : undefined;
  const outgoingRequest = currentUser
    ? friendRequests.find(
        (r) => r.fromUid === currentUser.uid && r.toUid === profile.uid && r.status === 'pending'
      )
    : undefined;

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwnProfile) return;
    setMediaError('');

    if (!file.type || !file.type.startsWith('image/')) {
      const msg = 'প্রোফাইল ছবির জন্য শুধু ছবি (JPG, PNG, WebP) নির্বাচন করুন। ভিডিও আপাতত বন্ধ আছে।';
      setMediaError(msg);
      onToast(msg);
      e.target.value = '';
      return;
    }

    setUploadingPhoto(true);
    try {
      // Compact budget ~140KB ensures avatar + cover both fit cleanly inside a single
      // Firestore user document if Storage isn't enabled yet.
      const prepared = await prepareImageFile(file, 600, 360, 140000);
      const url = await uploadPreparedImage('avatars', prepared);
      await updateUserProfileFields(profile.uid, {
        photoURL: url,
        photoLocked: true,
        updatedAtMs: Date.now(),
      });
      updateSavedAccountPhoto(profile.uid, url);
      onSavedAccountsChanged?.();
      if (auth.currentUser && !url.startsWith('data:')) {
        await updateProfile(auth.currentUser, { photoURL: url }).catch(() => {});
      }
      onToast('প্রোফাইল ছবি স্থায়ীভাবে সেট ও লক হয়েছে!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'প্রোফাইল ছবি আপলোড করা যায়নি।';
      setMediaError(msg);
      onToast(msg);
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!isOwnProfile) {
      inputEl.value = '';
      return;
    }
    if (!file) {
      const msg = 'কোনো ছবি নির্বাচন করা হয়নি। অনুগ্রহ করে গ্যালারি থেকে একটি ছবি বেছে নিন।';
      setMediaError(msg);
      onToast(msg);
      return;
    }

    setMediaError('');
    const mime = (file.type || '').toLowerCase();
    const looksLikeImage =
      mime.startsWith('image/') ||
      (!mime.startsWith('video/') &&
        !mime.startsWith('audio/') &&
        /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || ''));

    if (!looksLikeImage) {
      const msg = 'কভার ফটোর জন্য শুধু ছবি (JPG, PNG, WebP) নির্বাচন করুন। ভিডিও আপাতত বন্ধ আছে।';
      setMediaError(msg);
      onToast(msg);
      inputEl.value = '';
      return;
    }

    setUploadingCover(true);
    try {
      // Compress immediately (compact budget ~420KB leaves plenty of room alongside avatar in Firestore < 1MB)
      const prepared = await prepareImageFile(file, 1400, 900, 420000);
      const instantPreview = prepared.compactDataUrl || prepared.previewUrl;
      if (instantPreview) {
        setLocalCoverPreview(instantPreview);
        setCoverBroken(false);
      }

      const url = await uploadPreparedImage('covers', prepared);
      if (!url) {
        throw new Error('ছবিটি কম্প্রেস/আপলোড করে সেভ করার মতো লিংক পাওয়া যায়নি।');
      }

      await updateUserProfileFields(profile.uid, {
        coverURL: url,
        coverLocked: true,
        updatedAtMs: Date.now(),
      });
      setLocalCoverPreview(url);
      setCoverBroken(false);
      onToast('কভার ফটো স্থায়ীভাবে সংরক্ষিত হয়েছে!');
    } catch (err) {
      setLocalCoverPreview('');
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      const raw = err instanceof Error ? err.message : 'কভার ফটো আপলোড বা সেভ করা যায়নি।';
      const msg =
        code === 'permission-denied'
          ? 'Firestore-এ কভার ফটো সেভ করার অনুমতি নেই (permission-denied)। Rules পরীক্ষা করুন।'
          : code
          ? `কভার ফটো সেভ হয়নি (${code}): ${raw}`
          : raw;
      console.error('Cover upload error:', err);
      setMediaError(msg);
      onToast(msg);
    } finally {
      setUploadingCover(false);
      inputEl.value = '';
    }
  };

  const startEditBio = () => {
    setNameInput(profile.displayName || '');
    setBioInput(profile.bio || '');
    setLocationInput(profile.location || '');
    setEditingBio(true);
  };

  const saveBio = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const newName = nameInput.trim() || profile.displayName;
      await updateUserProfileFields(profile.uid, {
        displayName: newName,
        bio: bioInput.trim(),
        location: locationInput.trim() || 'বাংলাদেশ',
        updatedAtMs: Date.now(),
      });
      updateSavedAccountName(profile.uid, newName);
      onSavedAccountsChanged?.();
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: newName }).catch(() => {});
      }
      setEditingBio(false);
      onToast('প্রোফাইল তথ্য সংরক্ষণ করা হয়েছে!');
    } catch {
      onToast('তথ্য আপডেট করা যায়নি।');
    }
  };

  const handleFriendAction = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      if (isFriend) {
        await removeFriend(currentUser.uid, profile.uid);
        onToast('বন্ধু তালিকা থেকে সরানো হয়েছে।');
      } else if (incomingRequest) {
        await acceptFriendRequest(incomingRequest.id, profile.uid, currentUser);
        onToast(`${profile.displayName}-এর সাথে এখন আপনি বন্ধু!`);
      } else if (!outgoingRequest) {
        await sendFriendRequest(currentUser, profile);
        onToast('ফ্রেন্ড রিকোয়েস্ট পাঠানো হয়েছে!');
      }
    } catch {
      onToast('অনুরোধটি সম্পন্ন করা যায়নি।');
    }
  };

  const handleFollowAction = async () => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      await toggleFollowUser(currentUser, profile, isFollowing);
      onToast(isFollowing ? 'আনফলো করা হয়েছে।' : `${profile.displayName}-কে ফলো করছেন!`);
    } catch {
      onToast('ফলো আপডেট করা যায়নি।');
    }
  };

  return (
    <div className="space-y-4">
      {/* Cover & Profile Hero */}
      <div className="red-card rounded-2xl overflow-hidden">
        <div className="relative h-48 sm:h-60 bg-[#2a070b]">
          <img
            src={
              localCoverPreview ||
              (coverBroken || !profile.coverURL ? DEFAULT_COVER_URL : profile.coverURL)
            }
            alt="কভার ফটো"
            referrerPolicy="no-referrer"
            onError={() => {
              if (!localCoverPreview) setCoverBroken(true);
            }}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent pointer-events-none" />
          {isOwnProfile && (
            <>
              <input
                ref={coverInputRef}
                id={`cover-upload-${profile.uid}`}
                type="file"
                accept="image/*"
                onChange={handleUploadCover}
                disabled={uploadingCover}
                className="sr-only"
              />
              <label
                htmlFor={`cover-upload-${profile.uid}`}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (!uploadingCover) coverInputRef.current?.click();
                  }
                }}
                aria-disabled={uploadingCover}
                className={`absolute right-3 bottom-3 z-30 min-h-[40px] px-3.5 rounded-xl bg-black/70 hover:bg-black/85 border border-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 backdrop-blur-xs select-none transition-colors ${
                  uploadingCover ? 'opacity-70 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>
                  {uploadingCover
                    ? 'সেভ হচ্ছে...'
                    : profile.coverLocked || localCoverPreview
                    ? 'কভার ফটো পরিবর্তন'
                    : 'কভার ফটো যুক্ত করুন'}
                </span>
              </label>
            </>
          )}
        </div>

        <div className="px-5 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10 pointer-events-none">
            <div className="flex items-end gap-4 pointer-events-auto">
              <div className="relative">
                <Avatar
                  src={profile.photoURL}
                  name={profile.displayName}
                  size="xl"
                  className="ring-4 ring-[#2c060b]"
                />
                {isOwnProfile && (
                  <>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadAvatar}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => photoInputRef.current?.click()}
                      aria-label="প্রোফাইল ছবি পরিবর্তন"
                      className="absolute bottom-1 right-1 w-9 h-9 rounded-full red-glow-btn text-white flex items-center justify-center ring-2 ring-[#2c060b] cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
              <div className="pb-1">
                <h1 className="text-xl sm:text-2xl font-bold text-white">
                  {profile.displayName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-rose-200/75 mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {profile.location || 'বাংলাদেশ'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenComposer}
                    className="min-h-[42px] px-4 rounded-xl red-glow-btn text-white text-sm font-semibold cursor-pointer"
                  >
                    + নতুন পোস্ট
                  </button>
                  {onOpenLinkVideoModal && (
                    <button
                      type="button"
                      onClick={onOpenLinkVideoModal}
                      className="min-h-[42px] px-3.5 rounded-xl bg-emerald-700/35 hover:bg-emerald-600/50 border border-emerald-400/45 text-emerald-100 text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Clapperboard className="w-4 h-4 shrink-0" />
                      <span>লিংক দিয়ে রিলস/ভিডিও</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startEditBio}
                    className="min-h-[42px] px-3.5 rounded-xl red-icon-btn text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>প্রোফাইল এডিট</span>
                  </button>
                  {onSwitchAccount && (
                    <button
                      type="button"
                      onClick={onSwitchAccount}
                      className="min-h-[42px] px-3.5 rounded-xl red-icon-btn text-amber-200 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-4 h-4" />
                      <span>আইডি সুইচ</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!!outgoingRequest}
                    onClick={handleFriendAction}
                    className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      isFriend
                        ? 'red-icon-btn text-white'
                        : outgoingRequest
                        ? 'bg-black/30 text-rose-200/55 cursor-default border border-red-500/20'
                        : 'red-glow-btn text-white'
                    }`}
                  >
                    {isFriend ? (
                      <>
                        <UserMinus className="w-4 h-4" />
                        <span>বন্ধু (সরান)</span>
                      </>
                    ) : incomingRequest ? (
                      <>
                        <UserCheck className="w-4 h-4" />
                        <span>রিকোয়েস্ট গ্রহণ</span>
                      </>
                    ) : outgoingRequest ? (
                      <>
                        <UserCheck className="w-4 h-4" />
                        <span>রিকোয়েস্ট পাঠানো হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>বন্ধু যোগ করুন</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleFollowAction}
                    className={`min-h-[42px] px-4 rounded-xl text-sm font-semibold cursor-pointer ${
                      isFollowing
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : 'red-icon-btn text-white'
                    }`}
                  >
                    {isFollowing ? 'ফলোয়িং' : 'ফলো করুন'}
                  </button>

                  <button
                    type="button"
                    onClick={() => (currentUser ? onStartChat(profile) : onOpenAuth())}
                    className="min-h-[42px] px-4 rounded-xl red-icon-btn text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>মেসেজ</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {mediaError && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-red-950/90 border border-red-400/60 px-3.5 py-2.5 text-xs text-rose-100 leading-relaxed"
            >
              {mediaError}
            </div>
          )}

          {editingBio ? (
            <form onSubmit={saveBio} className="mt-4 p-4 rounded-xl bg-black/30 border border-red-500/25 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">নাম</label>
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">এলাকা</label>
                  <input
                    type="text"
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-rose-200/80 mb-1">পরিচিতি (Bio)</label>
                <textarea
                  rows={2}
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  className="w-full p-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBio(false)}
                  className="min-h-[38px] px-3 rounded-lg red-icon-btn text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> বাতিল
                </button>
                <button
                  type="submit"
                  className="min-h-[38px] px-4 rounded-lg red-glow-btn text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> সংরক্ষণ
                </button>
              </div>
            </form>
          ) : (
            profile.bio && (
              <p className="mt-4 text-sm text-rose-100/90 leading-relaxed">
                {profile.bio}
              </p>
            )
          )}

          {/* Stats bar */}
          <div className="mt-4 pt-4 border-t border-red-500/20 flex flex-wrap items-center gap-6 text-sm tabular-nums">
            <div>
              <span className="font-bold text-white">
                {toBnNumber(friendsCount)}
              </span>{' '}
              <span className="text-rose-200/70">বন্ধু</span>
            </div>
            <div>
              <span className="font-bold text-white">
                {toBnNumber(followersCount)}
              </span>{' '}
              <span className="text-rose-200/70">ফলোয়ার</span>
            </div>
            <div>
              <span className="font-bold text-white">
                {toBnNumber(followingCount)}
              </span>{' '}
              <span className="text-rose-200/70">ফলোয়িং</span>
            </div>
            <div>
              <span className="font-bold text-white">
                {toBnNumber(userPosts.length)}
              </span>{' '}
              <span className="text-rose-200/70">পোস্ট</span>
            </div>
            <div>
              <span className="font-bold text-white">
                {toBnNumber(userVideoCount)}
              </span>{' '}
              <span className="text-rose-200/70">ভিডিও/রিলস</span>
            </div>
          </div>
        </div>
      </div>

      {/* Friends preview strip if user has friends */}
      {friendsCount > 0 && (
        <div className="red-card rounded-2xl p-4">
          <h2 className="text-base font-bold text-white mb-3">
            বন্ধু তালিকা ({toBnNumber(friendsCount)})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {profile.friends.slice(0, 6).map((fUid) => {
              const friend = allUsers[fUid];
              if (!friend) return null;
              return (
                <button
                  key={fUid}
                  type="button"
                  onClick={() => onOpenProfile(fUid)}
                  className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/10 text-left transition-colors cursor-pointer"
                >
                  <Avatar src={friend.photoURL} name={friend.displayName} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {friend.displayName}
                    </div>
                    <div className="text-xs text-rose-200/65 truncate">
                      {friend.location || 'বাংলাদেশ'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* User's public Reels & Video links (visible to self, friends, followers, and non-friends) */}
      <IslamicVideoFeedSection
        filterAuthorId={profile.uid}
        currentUser={currentUser}
        isAdmin={isAdmin}
        disableEndlessLoop
        heading={
          isOwnProfile
            ? 'আপনার ভিডিও ও রিলস'
            : `${profile.displayName}-এর ভিডিও ও রিলস`
        }
        onCountChange={setUserVideoCount}
        onOpenProfile={onOpenProfile}
        onToast={onToast}
      />

      {isOwnProfile && userVideoCount === 0 && onOpenLinkVideoModal && (
        <div className="red-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-sm font-bold text-white inline-flex items-center gap-1.5">
              <Clapperboard className="w-4 h-4 text-emerald-300" />
              <span>আপনার ভিডিও ও রিলস</span>
            </h2>
            <p className="text-xs text-rose-200/75">
              লিংক দিয়ে যোগ করা সব ভিডিও এখানে এবং সবার পাবলিক রিলস/ভিডিও ফিডে দেখা যাবে।
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLinkVideoModal}
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-700/35 hover:bg-emerald-600/50 border border-emerald-400/45 text-emerald-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Clapperboard className="w-3.5 h-3.5" />
            <span>লিংক দিয়ে যোগ করুন</span>
          </button>
        </div>
      )}

      {/* User's posts */}
      <div className="space-y-3.5">
        <h2 className="text-base font-bold text-white px-1">
          {isOwnProfile ? 'আপনার পোস্টসমূহ' : `${profile.displayName}-এর পোস্টসমূহ`}
        </h2>
        {userPosts.length === 0 ? (
          <div className="red-card rounded-2xl p-8 text-center text-sm text-rose-200/75">
            এখনও কোনো পোস্ট প্রকাশ করা হয়নি।
          </div>
        ) : (
          userPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              authorProfile={profile}
              isAdmin={isAdmin}
              isHighlighted={false}
              onOpenProfile={onOpenProfile}
              onEdit={onEditPost}
              onDelete={onDeletePost}
              onToast={onToast}
            />
          ))
        )}
      </div>
    </div>
  );
};
