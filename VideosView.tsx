import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Video, Plus, Clapperboard } from 'lucide-react';
import { PostCard } from './PostCard';
import { IslamicVideoFeedSection } from './IslamicVideoFeedSection';
import { getFreshSeed, shuffleWithSeed } from '../lib/feedRanking';
import { toBnNumber } from '../lib/format';
import type { PostItem, UserProfile } from '../types';

interface VideosViewProps {
  posts: PostItem[];
  currentUser: UserProfile | null;
  allUsers: Record<string, UserProfile>;
  isAdmin: boolean;
  onOpenVideoComposer: () => void;
  onOpenLinkVideoModal?: () => void;
  onOpenProfile: (uid: string) => void;
  onEditPost: (post: PostItem) => void;
  onDeletePost: (post: PostItem) => void;
  onHidePost: (postId: string) => void;
  onToast: (msg: string) => void;
}

export const VideosView: React.FC<VideosViewProps> = ({
  posts,
  currentUser,
  allUsers,
  isAdmin,
  onOpenVideoComposer,
  onOpenLinkVideoModal,
  onOpenProfile,
  onEditPost,
  onDeletePost,
  onHidePost,
  onToast,
}) => {
  const [islamicVideoCount, setIslamicVideoCount] = useState(0);
  const [extraVideoLoops, setExtraVideoLoops] = useState<{ key: string; postId: string }[]>([]);
  const loopCycleRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const videoPosts = useMemo(
    () => posts.filter((p) => p.videoUrl || p.category === 'ভিডিও'),
    [posts]
  );
  const videoPostsById = useMemo(() => {
    const map: Record<string, PostItem> = {};
    videoPosts.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [videoPosts]);

  // Endless shuffled loop for videoPosts so the Videos tab never hits a dead end
  useEffect(() => {
    if (videoPosts.length === 0) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const nextCycle = loopCycleRef.current + 1;
        loopCycleRef.current = nextCycle;
        setExtraVideoLoops((prev) => {
          const lastId =
            prev.length > 0
              ? prev[prev.length - 1].postId
              : videoPosts[videoPosts.length - 1]?.id;
          const batch = shuffleWithSeed(
            videoPosts,
            getFreshSeed(),
            lastId,
            (p) => p.id
          ).map((p, idx) => ({
            key: `${p.id}__vl${nextCycle}__${idx}`,
            postId: p.id,
          }));
          return [...prev, ...batch];
        });
      },
      { rootMargin: '480px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [extraVideoLoops.length, videoPosts]);

  const totalCount = videoPosts.length + islamicVideoCount;

  const loopedVideoItems = useMemo(
    () => [
      ...videoPosts.map((p, idx) => ({ key: `${p.id}__vl0__${idx}`, post: p })),
      ...extraVideoLoops
        .map((item) => {
          const post = videoPostsById[item.postId];
          return post ? { key: item.key, post } : null;
        })
        .filter((x): x is { key: string; post: PostItem } => x !== null),
    ],
    [extraVideoLoops, videoPosts, videoPostsById]
  );

  return (
    <div className="space-y-4">
      <div className="red-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl red-glow-btn flex items-center justify-center text-white">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              ভিডিও ও রিলস ({toBnNumber(totalCount)})
            </h2>
            <p className="text-xs text-rose-200/75">
              সবার শেয়ার করা ভিডিও ও সংবাদ ক্লিপ দেখুন
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenLinkVideoModal && (
            <button
              type="button"
              onClick={onOpenLinkVideoModal}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-700/35 hover:bg-emerald-600/50 border border-emerald-400/45 text-emerald-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Clapperboard className="w-4 h-4 shrink-0" />
              <span>লিংক দিয়ে রিলস/ভিডিও যোগ করুন</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenVideoComposer}
            className="min-h-[42px] px-4 rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ভিডিও আপলোড</span>
          </button>
        </div>
      </div>

      <IslamicVideoFeedSection
        currentUser={currentUser}
        isAdmin={isAdmin}
        disableEndlessLoop={videoPosts.length > 0}
        onCountChange={setIslamicVideoCount}
        onOpenProfile={onOpenProfile}
        onToast={onToast}
      />

      {videoPosts.length === 0 ? (
        islamicVideoCount === 0 && (
          <div className="red-card rounded-2xl p-10 text-center space-y-3">
            <Video className="w-10 h-10 mx-auto text-red-400/70" />
            <p className="text-sm text-rose-100/80">
              এখনও কোনো ভিডিও পোস্ট করা হয়নি। প্রথম ভিডিওটি আপনিই আপলোড করুন!
            </p>
            <button
              type="button"
              onClick={onOpenVideoComposer}
              className="min-h-[42px] px-5 rounded-xl red-glow-btn text-white text-xs font-bold cursor-pointer"
            >
              + ভিডিও পোস্ট করুন
            </button>
          </div>
        )
      ) : (
        <div className="space-y-3.5">
          {loopedVideoItems.map(({ key, post }) => (
            <PostCard
              key={key}
              post={post}
              currentUser={currentUser}
              authorProfile={post.authorUid ? allUsers[post.authorUid] : undefined}
              isAdmin={isAdmin}
              isHighlighted={false}
              onOpenProfile={onOpenProfile}
              onEdit={onEditPost}
              onDelete={onDeletePost}
              onHide={onHidePost}
              onToast={onToast}
            />
          ))}
          <div ref={sentinelRef} className="h-6 w-full" aria-hidden="true" />
        </div>
      )}
    </div>
  );
};
