import React, { useState } from 'react';
import {
  ThumbsUp,
  Heart,
  MessageCircle,
  Share2,
  Pencil,
  Trash2,
  Send,
  MoreHorizontal,
  X,
  Link2,
  User,
  Globe,
} from 'lucide-react';
import { Avatar } from './Avatar';
import {
  formatRelativeTimeBn,
  getYoutubeEmbedUrl,
  toBnNumber,
} from '../lib/format';
import { addPostComment, togglePostReaction } from '../lib/socialApi';
import type { PostItem, UserProfile } from '../types';

interface PostCardProps {
  post: PostItem;
  currentUser: UserProfile | null;
  authorProfile?: UserProfile;
  isAdmin: boolean;
  isHighlighted: boolean;
  onOpenProfile: (uid: string) => void;
  onEdit: (post: PostItem) => void;
  onDelete: (post: PostItem) => void;
  onHide?: (postId: string) => void;
  onToast: (msg: string) => void;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  currentUser,
  authorProfile,
  isAdmin,
  isHighlighted,
  onOpenProfile,
  onEdit,
  onDelete,
  onHide,
  onToast,
}) => {
  const [commentsOpen, setCommentsOpen] = useState(isHighlighted);
  const [menuOpen, setMenuOpen] = useState(false);
  const [commentAuthor, setCommentAuthor] = useState('');
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const comments = Array.isArray(post.comments) ? post.comments : [];
  const likesCount = post.likes || 0;
  const lovesCount = post.loves || 0;
  const isLiked = !!(currentUser && post.likedBy?.includes(currentUser.uid));
  const isLoved = !!(currentUser && post.lovedBy?.includes(currentUser.uid));
  const canEdit =
    !post.id.startsWith('sample-') &&
    !post.id.startsWith('local-') &&
    ((currentUser && post.authorUid === currentUser.uid) || isAdmin);
  const canDelete =
    !post.id.startsWith('sample-') &&
    ((currentUser && post.authorUid === currentUser.uid) || isAdmin);

  const displayPhoto = authorProfile?.photoURL || post.authorPhoto || '';
  const youtubeEmbed = getYoutubeEmbedUrl(post.videoUrl);

  const handleReaction = async (type: 'like' | 'love') => {
    const res = await togglePostReaction(post, type, currentUser);
    if (!res.ok && res.reason) {
      onToast(res.reason);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    const name = currentUser?.displayName || commentAuthor.trim() || 'পাঠক';
    const res = await addPostComment(post, name, commentText.trim(), currentUser);
    setSendingComment(false);
    if (res.ok) {
      setCommentText('');
      onToast('মন্তব্য যুক্ত হয়েছে!');
    } else if (res.reason) {
      onToast(res.reason);
    }
  };

  const handleShare = () => {
    const url = `${window.location.origin}${window.location.pathname}?post=${post.id}`;
    if (navigator.share) {
      navigator
        .share({
          title: post.title || 'আবু বকর নিউজ ও সোশ্যাল হাব',
          text: post.content.slice(0, 120),
          url,
        })
        .catch(() => {
          navigator.clipboard?.writeText(url).then(() => {
            onToast('পোস্টের পাবলিক লিংক কপি হয়েছে!');
          });
        });
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        onToast('পোস্টের পাবলিক লিংক কপি হয়েছে!');
      });
    } else {
      onToast(`পাবলিক লিংক: ${url}`);
    }
  };

  return (
    <article
      id={`post-${post.id}`}
      className={`red-card rounded-2xl transition-all ${
        isHighlighted ? 'ring-2 ring-red-400 border-red-400' : ''
      }`}
    >
      {/* Facebook Lite style Author Row + Options Menu & Dismiss */}
      <div className="p-3.5 pb-2.5 flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            disabled={!post.authorUid}
            onClick={() => post.authorUid && onOpenProfile(post.authorUid)}
            className={post.authorUid ? 'cursor-pointer shrink-0' : 'cursor-default shrink-0'}
          >
            <Avatar
              src={displayPhoto}
              name={post.author}
              size="md"
              className="ring-2 ring-red-500/70"
            />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {post.authorUid ? (
                <button
                  type="button"
                  onClick={() => onOpenProfile(post.authorUid!)}
                  className="font-bold text-[15px] text-white hover:underline truncate cursor-pointer text-left"
                >
                  {post.author || 'পাঠক'}
                </button>
              ) : (
                <span className="font-bold text-[15px] text-white truncate">
                  {post.author || 'পাঠক'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-rose-200/75 mt-0.5">
              <span>{formatRelativeTimeBn(post.createdAtMs)}</span>
              <span aria-hidden="true">·</span>
              <Globe className="w-3 h-3 inline text-rose-200/70" />
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-red-300">
                {post.category || 'সংবাদ'}
              </span>
              {post.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{post.location}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Options Menu (⋯) + Hide (×) matching Facebook Lite */}
        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="পোস্ট অপশন মেনু"
            className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-rose-100/80 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {onHide && (
            <button
              type="button"
              onClick={() => onHide(post.id)}
              aria-label="পোস্ট লুকান"
              className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-rose-100/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}

          {menuOpen && (
            <div className="absolute right-0 top-10 z-30 w-52 rounded-xl bg-[#25070c] border border-red-400/30 shadow-2xl py-1.5 text-xs text-white">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleShare();
                }}
                className="w-full min-h-[40px] px-3.5 flex items-center gap-2.5 hover:bg-red-600/25 text-left cursor-pointer"
              >
                <Link2 className="w-4 h-4 text-red-300" />
                <span>পাবলিক লিংক কপি করুন</span>
              </button>

              {post.authorUid && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenProfile(post.authorUid!);
                  }}
                  className="w-full min-h-[40px] px-3.5 flex items-center gap-2.5 hover:bg-red-600/25 text-left cursor-pointer"
                >
                  <User className="w-4 h-4 text-rose-300" />
                  <span>লেখকের প্রোফাইল দেখুন</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit(post);
                  }}
                  className="w-full min-h-[40px] px-3.5 flex items-center gap-2.5 hover:bg-red-600/25 text-left cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-amber-300" />
                  <span>পোস্ট সম্পাদনা করুন</span>
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDelete(true);
                  }}
                  className="w-full min-h-[40px] px-3.5 flex items-center gap-2.5 hover:bg-red-600/35 text-red-300 text-left cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>পোস্ট মুছুন</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline delete confirmation */}
      {confirmDelete && (
        <div className="mx-3.5 mb-2.5 p-3 rounded-xl bg-red-950/85 border border-red-500/40 flex items-center justify-between gap-2 text-xs">
          <span className="text-rose-100">আপনি কি এই পোস্টটি মুছে ফেলতে চান?</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                onDelete(post);
              }}
              className="min-h-[34px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer"
            >
              মুছুন
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-[34px] px-3 rounded-lg bg-white/10 text-white cursor-pointer"
            >
              না
            </button>
          </div>
        </div>
      )}

      {/* Post Title & Text */}
      <div className="px-3.5 pb-3">
        {post.title && (
          <h3 className="text-[17px] font-bold text-white leading-snug mb-1.5">
            {post.title}
          </h3>
        )}
        <p className="text-[15px] text-rose-50/95 whitespace-pre-line leading-relaxed">
          {post.content}
        </p>
      </div>

      {/* Photo Media */}
      {post.imageUrl && !imgBroken && (
        <div className="pb-2">
          <img
            src={post.imageUrl}
            alt={post.title || 'সংবাদের ছবি'}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="w-full max-h-[480px] object-cover bg-black/40 border-y border-red-500/20"
          />
        </div>
      )}

      {/* Video Media */}
      {post.videoUrl && (
        <div className="pb-2">
          {youtubeEmbed ? (
            <div className="aspect-video w-full bg-black border-y border-red-500/20">
              <iframe
                src={youtubeEmbed}
                title={post.title || 'ভিডিও'}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          ) : (
            <video
              src={post.videoUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[480px] bg-black border-y border-red-500/20"
            />
          )}
        </div>
      )}

      {/* Counts row */}
      <div className="px-3.5 py-2 flex items-center justify-between text-xs text-rose-200/80 border-t border-red-500/15 tabular-nums">
        <div className="flex items-center gap-3">
          <span>লাইক {toBnNumber(likesCount)}</span>
          <span aria-hidden="true">·</span>
          <span>ভালোবাসা {toBnNumber(lovesCount)}</span>
        </div>
        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          className="hover:underline cursor-pointer"
        >
          মন্তব্য {toBnNumber(comments.length)}টি
        </button>
      </div>

      {/* Action Buttons: Like, Love, Comment, Share */}
      <div className="px-2 py-1.5 grid grid-cols-4 gap-1 border-t border-red-500/15">
        <button
          type="button"
          onClick={() => handleReaction('like')}
          className={`min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            isLiked
              ? 'bg-red-600/30 text-white shadow-[0_0_12px_rgba(239,68,68,0.35)]'
              : 'text-rose-100/85 hover:bg-white/8 hover:text-white'
          }`}
        >
          <ThumbsUp className={`w-4 h-4 ${isLiked ? 'fill-red-400 text-red-300' : ''}`} />
          <span>লাইক</span>
        </button>

        <button
          type="button"
          onClick={() => handleReaction('love')}
          className={`min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            isLoved
              ? 'bg-rose-600/35 text-white shadow-[0_0_12px_rgba(244,63,94,0.38)]'
              : 'text-rose-100/85 hover:bg-white/8 hover:text-white'
          }`}
        >
          <Heart className={`w-4 h-4 ${isLoved ? 'fill-rose-400 text-rose-300' : ''}`} />
          <span>ভালোবাসা</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          className="min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-rose-100/85 hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
        >
          <MessageCircle className="w-4 h-4" />
          <span>মতামত</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold text-rose-100/85 hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
        >
          <Share2 className="w-4 h-4" />
          <span>শেয়ার</span>
        </button>
      </div>

      {/* Collapsible Comments Drawer */}
      {commentsOpen && (
        <div className="px-3.5 py-3 border-t border-red-500/20 bg-black/30 rounded-b-2xl space-y-2.5">
          {comments.length === 0 ? (
            <p className="text-xs text-rose-200/70">
              এখনও কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনি লিখুন।
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {comments.map((c, idx) => (
                <div key={`${c.author}-${idx}`} className="flex items-start gap-2.5">
                  <Avatar src={c.authorPhoto} name={c.author} size="xs" />
                  <div className="flex-1 rounded-xl bg-white/8 border border-red-400/20 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {c.author || 'পাঠক'}
                      </span>
                      {c.time && (
                        <span className="text-[11px] text-rose-200/60">{c.time}</span>
                      )}
                    </div>
                    <p className="text-sm text-rose-50/95 mt-0.5 break-words">{c.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleCommentSubmit} className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
            {!currentUser && (
              <input
                type="text"
                value={commentAuthor}
                onChange={(e) => setCommentAuthor(e.target.value)}
                placeholder="আপনার নাম"
                className="w-full sm:w-36 min-h-[40px] px-3 rounded-xl bg-black/40 border border-red-400/25 text-xs text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            )}
            <div className="flex flex-1 gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="আপনার মন্তব্য লিখুন..."
                className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-black/40 border border-red-400/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="submit"
                disabled={sendingComment || !commentText.trim()}
                aria-label="মন্তব্য পাঠান"
                className="min-h-[40px] px-3.5 rounded-xl red-glow-btn disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>পাঠান</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
};
