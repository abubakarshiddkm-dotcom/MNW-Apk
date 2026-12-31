import React from 'react';
import { UserPlus, UserCheck, MessageSquare, Check, X, Users } from 'lucide-react';
import { Avatar } from './Avatar';
import { toBnNumber } from '../lib/format';
import {
  acceptFriendRequest,
  declineFriendRequest,
  sendFriendRequest,
  toggleFollowUser,
} from '../lib/socialApi';
import type { FriendRequestItem, UserProfile } from '../types';

interface FriendsViewProps {
  currentUser: UserProfile | null;
  usersList: UserProfile[];
  friendRequests: FriendRequestItem[];
  onOpenAuth: () => void;
  onOpenProfile: (uid: string) => void;
  onStartChat: (user: UserProfile) => void;
  onToast: (msg: string) => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  currentUser,
  usersList,
  friendRequests,
  onOpenAuth,
  onOpenProfile,
  onStartChat,
  onToast,
}) => {
  const incoming = currentUser
    ? friendRequests.filter((r) => r.toUid === currentUser.uid && r.status === 'pending')
    : [];

  const others = usersList.filter((u) => u.uid !== currentUser?.uid);
  const myFriends = currentUser
    ? others.filter((u) => currentUser.friends?.includes(u.uid))
    : [];
  const suggestions = currentUser
    ? others.filter((u) => !currentUser.friends?.includes(u.uid))
    : others;

  const handleAccept = async (req: FriendRequestItem) => {
    if (!currentUser) return;
    try {
      await acceptFriendRequest(req.id, req.fromUid, currentUser);
      onToast(`${req.fromName} এখন আপনার বন্ধু!`);
    } catch {
      onToast('রিকোয়েস্ট গ্রহণ করা যায়নি।');
    }
  };

  const handleDecline = async (req: FriendRequestItem) => {
    try {
      await declineFriendRequest(req.id);
      onToast('রিকোয়েস্ট বাতিল করা হয়েছে।');
    } catch {
      onToast('বাতিল করা যায়নি।');
    }
  };

  const handleAddFriend = async (target: UserProfile) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      await sendFriendRequest(currentUser, target);
      onToast(`${target.displayName}-কে ফ্রেন্ড রিকোয়েস্ট পাঠানো হয়েছে!`);
    } catch {
      onToast('ফ্রেন্ড রিকোয়েস্ট পাঠানো যায়নি।');
    }
  };

  const handleFollow = async (target: UserProfile) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    const following = !!currentUser.following?.includes(target.uid);
    try {
      await toggleFollowUser(currentUser, target, following);
      onToast(following ? 'আনফলো করা হয়েছে।' : `${target.displayName}-কে ফলো করছেন!`);
    } catch {
      onToast('ফলো আপডেট করা যায়নি।');
    }
  };

  return (
    <div className="space-y-4">
      {!currentUser && (
        <div className="red-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white">
              বন্ধু যোগ করতে ও ফলো করতে লগইন করুন
            </h2>
            <p className="text-xs text-rose-200/75 mt-1">
              নিবন্ধিত সদস্যদের সাথে সংযুক্ত হোন এবং মেসেঞ্জারে চ্যাট করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[42px] px-4 rounded-xl red-glow-btn text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            লগইন / সাইন আপ
          </button>
        </div>
      )}

      {/* Incoming friend requests */}
      {incoming.length > 0 && (
        <section className="red-card rounded-2xl p-4">
          <h2 className="text-base font-bold text-white mb-3">
            ফ্রেন্ড রিকোয়েস্ট ({toBnNumber(incoming.length)})
          </h2>
          <div className="space-y-2.5">
            {incoming.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-red-500/20"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(req.fromUid)}
                  className="flex items-center gap-3 text-left cursor-pointer"
                >
                  <Avatar src={req.fromPhoto} name={req.fromName} size="md" />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {req.fromName}
                    </div>
                    <div className="text-xs text-rose-200/70">
                      আপনাকে বন্ধু হতে অনুরোধ করেছেন
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAccept(req)}
                    className="min-h-[40px] px-3.5 rounded-xl red-glow-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> গ্রহণ করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDecline(req)}
                    className="min-h-[40px] px-3 rounded-xl red-icon-btn text-rose-100 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" /> বাতিল
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Existing Friends */}
      {myFriends.length > 0 && (
        <section className="red-card rounded-2xl p-4">
          <h2 className="text-base font-bold text-white mb-3">
            আপনার বন্ধুরা ({toBnNumber(myFriends.length)})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {myFriends.map((user) => (
              <div
                key={user.uid}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-black/25 border border-red-500/20"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(user.uid)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar src={user.photoURL} name={user.displayName} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {user.displayName}
                    </div>
                    <div className="text-xs text-rose-200/70 truncate">
                      {user.location || 'বাংলাদেশ'} · {toBnNumber(user.followers?.length || 0)} ফলোয়ার
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onStartChat(user)}
                  className="min-h-[40px] px-3 rounded-xl red-icon-btn text-rose-100 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" /> মেসেজ
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* People you may know */}
      <section className="red-card rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-white">
            কমিউনিটির সদস্যবৃন্দ ({toBnNumber(suggestions.length)})
          </h2>
        </div>

        {suggestions.length === 0 ? (
          <div className="py-10 text-center text-sm text-rose-200/75">
            <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
            এখনও অন্য কোনো নিবন্ধিত সদস্য নেই। নতুন সদস্য যোগ হলে এখানে দেখা যাবে।
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {suggestions.map((user) => {
              const isSent = !!(
                currentUser &&
                friendRequests.some(
                  (r) =>
                    r.fromUid === currentUser.uid &&
                    r.toUid === user.uid &&
                    r.status === 'pending'
                )
              );
              const isFollowing = !!(
                currentUser && currentUser.following?.includes(user.uid)
              );

              return (
                <div
                  key={user.uid}
                  className="p-3.5 rounded-xl bg-black/25 border border-red-500/20 flex flex-col justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(user.uid)}
                    className="flex items-center gap-3 text-left cursor-pointer"
                  >
                    <Avatar src={user.photoURL} name={user.displayName} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {user.displayName}
                      </div>
                      <div className="text-xs text-rose-200/70 truncate">
                        {user.location || 'বাংলাদেশ'} · {toBnNumber(user.followers?.length || 0)} ফলোয়ার
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSent}
                      onClick={() => handleAddFriend(user)}
                      className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        isSent
                          ? 'bg-black/30 text-rose-200/55 cursor-default border border-red-500/15'
                          : 'red-glow-btn text-white'
                      }`}
                    >
                      {isSent ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" /> পাঠানো হয়েছে
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" /> বন্ধু যোগ
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFollow(user)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                        isFollowing
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'red-icon-btn text-rose-100'
                      }`}
                    >
                      {isFollowing ? 'ফলোয়িং' : 'ফলো'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
