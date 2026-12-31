import React, { useState } from 'react';
import { Search, Users, Newspaper, MessageSquare } from 'lucide-react';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { toBnNumber } from '../lib/format';
import type { PostCategory, PostItem, UserProfile } from '../types';

interface SearchViewProps {
  queryText: string;
  onQueryChange: (val: string) => void;
  posts: PostItem[];
  usersList: UserProfile[];
  allUsers: Record<string, UserProfile>;
  currentUser: UserProfile | null;
  isAdmin: boolean;
  onOpenProfile: (uid: string) => void;
  onStartChat: (user: UserProfile) => void;
  onEditPost: (post: PostItem) => void;
  onDeletePost: (post: PostItem) => void;
  onToast: (msg: string) => void;
}

type SearchScope = 'all' | 'users' | 'news' | 'posts';

const CATEGORIES: PostCategory[] = [
  'সব',
  'ব্রেকিং নিউজ',
  'সর্বশেষ সংবাদ',
  'ইসলামিক নিউজ',
  'নিজ এলাকার খবর',
  'জাতীয় সংবাদ',
  'মতামত দিন',
  'সাধারণ পোস্ট',
  'ভিডিও',
];

export const SearchView: React.FC<SearchViewProps> = ({
  queryText,
  onQueryChange,
  posts,
  usersList,
  allUsers,
  currentUser,
  isAdmin,
  onOpenProfile,
  onStartChat,
  onEditPost,
  onDeletePost,
  onToast,
}) => {
  const [scope, setScope] = useState<SearchScope>('all');
  const [selectedCategory, setSelectedCategory] = useState<PostCategory>('সব');

  const q = queryText.trim().toLowerCase();

  const matchedUsers = usersList.filter((u) => {
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.location || '').toLowerCase().includes(q) ||
      (u.bio || '').toLowerCase().includes(q)
    );
  });

  const matchedPosts = posts.filter((p) => {
    if (selectedCategory !== 'সব' && p.category !== selectedCategory) return false;
    if (scope === 'news') {
      const isSocial = p.postType === 'social' || p.category === 'সাধারণ পোস্ট' || p.category === 'ভিডিও';
      if (isSocial) return false;
    }
    if (scope === 'posts') {
      const isSocial = p.postType === 'social' || p.category === 'সাধারণ পোস্ট' || p.category === 'ভিডিও';
      if (!isSocial) return false;
    }
    if (!q) return true;
    return (
      (p.title || '').toLowerCase().includes(q) ||
      (p.content || '').toLowerCase().includes(q) ||
      (p.author || '').toLowerCase().includes(q) ||
      (p.location || '').toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="red-card rounded-2xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-5 h-5 text-rose-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="ইউজার, সংবাদ, শিরোনাম, এলাকা বা পোস্ট খুঁজুন..."
            className="w-full min-h-[46px] pl-11 pr-4 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-black/35 border border-red-500/20 rounded-xl">
          {(
            [
              ['all', 'সব ফলাফল'],
              ['users', 'ইউজার'],
              ['news', 'সংবাদ'],
              ['posts', 'সোশ্যাল পোস্ট'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                scope === key
                  ? 'red-glow-btn text-white'
                  : 'text-rose-200/75 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {scope !== 'users' && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'red-glow-btn text-white'
                    : 'red-icon-btn text-rose-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Matching Users */}
      {(scope === 'all' || scope === 'users') && (
        <section className="red-card rounded-2xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-red-400" />
            <h2 className="text-sm font-bold text-white">
              ইউজার ({toBnNumber(matchedUsers.length)})
            </h2>
          </div>

          {matchedUsers.length === 0 ? (
            <p className="text-xs text-rose-200/70 py-3">
              কোনো ইউজার পাওয়া যায়নি।
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {matchedUsers.slice(0, scope === 'users' ? 30 : 4).map((u) => (
                <div
                  key={u.uid}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-black/25 border border-red-500/20"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(u.uid)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-rose-200/70 truncate">
                        {u.location || 'বাংলাদেশ'}
                      </div>
                    </div>
                  </button>
                  {currentUser && currentUser.uid !== u.uid && (
                    <button
                      type="button"
                      onClick={() => onStartChat(u)}
                      aria-label="মেসেজ পাঠান"
                      className="min-h-[36px] min-w-[36px] rounded-lg red-icon-btn text-rose-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Matching Posts / News */}
      {scope !== 'users' && (
        <section className="space-y-3.5">
          <div className="flex items-center gap-2 px-1">
            <Newspaper className="w-4 h-4 text-red-400" />
            <h2 className="text-sm font-bold text-white">
              সংবাদ ও পোস্ট ({toBnNumber(matchedPosts.length)})
            </h2>
          </div>

          {matchedPosts.length === 0 ? (
            <div className="red-card rounded-2xl p-8 text-center text-sm text-rose-200/75">
              আপনার অনুসন্ধানের সাথে মিলে এমন কোনো সংবাদ বা পোস্ট পাওয়া যায়নি।
            </div>
          ) : (
            matchedPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                authorProfile={post.authorUid ? allUsers[post.authorUid] : undefined}
                isAdmin={isAdmin}
                isHighlighted={false}
                onOpenProfile={onOpenProfile}
                onEdit={onEditPost}
                onDelete={onDeletePost}
                onToast={onToast}
              />
            ))
          )}
        </section>
      )}
    </div>
  );
};
