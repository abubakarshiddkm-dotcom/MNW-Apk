import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Image as ImageIcon,
  Send,
  MessageSquare,
  X,
  Search,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { db } from '../lib/firebase';
import { formatRelativeTimeBn, getChatId } from '../lib/format';
import {
  prepareImageFile,
  uploadPreparedImage,
  type PreparedImage,
} from '../lib/media';
import { markChatRead, sendPrivateMessage } from '../lib/socialApi';
import type { ChatMessage, ChatThread, UserProfile } from '../types';

interface MessengerViewProps {
  currentUser: UserProfile | null;
  usersList: UserProfile[];
  allUsers: Record<string, UserProfile>;
  chats: ChatThread[];
  activeRecipientUid: string | null;
  onSelectRecipient: (uid: string | null) => void;
  onOpenAuth: () => void;
  onOpenProfile: (uid: string) => void;
  onToast: (msg: string) => void;
}

export const MessengerView: React.FC<MessengerViewProps> = ({
  currentUser,
  usersList,
  allUsers,
  chats,
  activeRecipientUid,
  onSelectRecipient,
  onOpenAuth,
  onOpenProfile,
  onToast,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [preparedImg, setPreparedImg] = useState<PreparedImage | null>(null);
  const [sending, setSending] = useState(false);
  const [contactFilter, setContactFilter] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeRecipient = activeRecipientUid ? allUsers[activeRecipientUid] : null;
  const activeChatId =
    currentUser && activeRecipientUid
      ? getChatId(currentUser.uid, activeRecipientUid)
      : null;

  useEffect(() => {
    if (!activeChatId || !currentUser) {
      setMessages([]);
      return;
    }

    markChatRead(activeChatId, currentUser.uid);

    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAtMs', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as ChatMessage)
        );
        setMessages(list);
        markChatRead(activeChatId, currentUser.uid);
      },
      (err) => {
        console.warn('Chat messages listener error:', err);
      }
    );

    return () => unsub();
  }, [activeChatId, currentUser]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!currentUser) {
    return (
      <div className="red-card rounded-2xl p-8 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-red-600/20 border border-red-400/30 text-rose-300 flex items-center justify-center mb-4">
          <MessageSquare className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white">
          ব্যক্তিগত মেসেঞ্জার
        </h2>
        <p className="text-sm text-rose-200/75 mt-2 max-w-md mx-auto">
          অন্যান্য সদস্যদের সাথে নিরাপদ ব্যক্তিগত চ্যাট ও ছবি বিনিময় করতে অনুগ্রহ করে লগইন করুন।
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

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const prepared = await prepareImageFile(file, 1000, 720);
      setPreparedImg(prepared);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ছবি নির্বাচন করা যায়নি।');
    } finally {
      e.target.value = '';
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecipient || (!text.trim() && !preparedImg) || sending) return;
    setSending(true);
    try {
      let imgUrl = '';
      if (preparedImg) {
        imgUrl = await uploadPreparedImage('chat_images', preparedImg);
      }
      await sendPrivateMessage({
        sender: currentUser,
        recipient: activeRecipient,
        text,
        imageUrl: imgUrl,
      });
      setText('');
      setPreparedImg(null);
    } catch {
      onToast('মেসেজ পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setSending(false);
    }
  };

  // Build ordered conversation contacts (existing chats first, then remaining users)
  const chatOtherUids = chats
    .map((c) => c.participants.find((id) => id !== currentUser.uid))
    .filter((id): id is string => !!id);

  const remainingUsers = usersList.filter(
    (u) => u.uid !== currentUser.uid && !chatOtherUids.includes(u.uid)
  );

  const normalizedFilter = contactFilter.trim().toLowerCase();

  return (
    <div className="red-card rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[560px] max-h-[75vh]">
      {/* Left Conversation List */}
      <aside
        className={`md:col-span-5 border-r border-red-500/20 flex flex-col ${
          activeRecipient ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-3.5 border-b border-red-500/20">
          <h2 className="text-base font-bold text-white mb-2.5">
            মেসেঞ্জার
          </h2>
          <div className="relative">
            <Search className="w-4 h-4 text-rose-300/70 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={contactFilter}
              onChange={(e) => setContactFilter(e.target.value)}
              placeholder="সদস্য খুঁজুন..."
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-black/35 border border-red-500/25 text-xs text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-red-500/15">
          {chats
            .filter((chat) => {
              const otherUid = chat.participants.find((id) => id !== currentUser.uid);
              const name =
                (otherUid && allUsers[otherUid]?.displayName) ||
                (otherUid && chat.participantNames?.[otherUid]) ||
                '';
              return !normalizedFilter || name.toLowerCase().includes(normalizedFilter);
            })
            .map((chat) => {
              const otherUid = chat.participants.find((id) => id !== currentUser.uid);
              if (!otherUid) return null;
              const other = allUsers[otherUid];
              const name = other?.displayName || chat.participantNames?.[otherUid] || 'সদস্য';
              const photo = other?.photoURL || chat.participantPhotos?.[otherUid] || '';
              const isUnread = chat.unreadBy?.includes(currentUser.uid);
              const isSelected = activeRecipientUid === otherUid;

              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectRecipient(otherUid)}
                  className={`w-full p-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-red-600/25'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <Avatar src={photo} name={name} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm truncate ${
                          isUnread
                            ? 'font-bold text-white'
                            : 'font-semibold text-rose-50'
                        }`}
                      >
                        {name}
                      </span>
                      <span className="text-[11px] text-rose-200/60 shrink-0">
                        {formatRelativeTimeBn(chat.lastMessageAtMs)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-xs truncate ${
                          isUnread
                            ? 'font-semibold text-rose-200'
                            : 'text-rose-200/65'
                        }`}
                      >
                        {chat.lastSenderUid === currentUser.uid ? 'আপনি: ' : ''}
                        {chat.lastMessage}
                      </p>
                      {isUnread && (
                        <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.85)] shrink-0" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}

          {remainingUsers.length > 0 && (
            <div className="p-2.5">
              <div className="text-[11px] font-semibold text-rose-200/65 px-2 py-1">
                নতুন কথোপকথন শুরু করুন
              </div>
              {remainingUsers
                .filter(
                  (u) =>
                    !normalizedFilter ||
                    u.displayName.toLowerCase().includes(normalizedFilter)
                )
                .map((u) => (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => onSelectRecipient(u.uid)}
                    className={`w-full p-2.5 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      activeRecipientUid === u.uid
                        ? 'bg-red-600/25'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    <Avatar src={u.photoURL} name={u.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">
                        {u.displayName}
                      </div>
                      <div className="text-xs text-rose-200/65 truncate">
                        {u.location || 'বাংলাদেশ'}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </aside>

      {/* Right Active Thread */}
      <section
        className={`md:col-span-7 flex flex-col min-h-[480px] ${
          activeRecipient ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activeRecipient ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-rose-200/70">
            <MessageSquare className="w-10 h-10 mb-3 opacity-50" />
            <p className="text-sm font-medium">
              কথোপকথন শুরু করতে বাম পাশ থেকে একজন সদস্য নির্বাচন করুন
            </p>
          </div>
        ) : (
          <>
            {/* Thread header */}
            <div className="px-4 py-3 border-b border-red-500/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectRecipient(null)}
                  aria-label="তালিকায় ফিরুন"
                  className="md:hidden min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center red-icon-btn text-white cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenProfile(activeRecipient.uid)}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                  <Avatar
                    src={activeRecipient.photoURL}
                    name={activeRecipient.displayName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">
                      {activeRecipient.displayName}
                    </div>
                    <div className="text-xs text-rose-200/65 truncate">
                      {activeRecipient.location || 'বাংলাদেশ'}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Messages list */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-black/30">
              {messages.length === 0 ? (
                <div className="text-center py-10 text-xs text-rose-200/70">
                  নিরাপদ ব্যক্তিগত কথোপকথন শুরু করুন। হ্যালো বলুন!
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.senderUid === currentUser.uid;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm ${
                          mine
                            ? 'red-glow-btn text-white rounded-br-sm'
                            : 'bg-white/10 text-white border border-red-500/25 rounded-bl-sm'
                        }`}
                      >
                        {m.imageUrl && (
                          <img
                            src={m.imageUrl}
                            alt="মেসেজের ছবি"
                            referrerPolicy="no-referrer"
                            className="w-full max-w-[260px] max-h-60 object-cover rounded-xl mb-1.5"
                          />
                        )}
                        {m.text && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {m.text}
                          </p>
                        )}
                        <div
                          className={`text-[10px] mt-1 text-right ${
                            mine ? 'text-rose-100/80' : 'text-rose-200/60'
                          }`}
                        >
                          {formatRelativeTimeBn(m.createdAtMs)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {/* Attachment preview */}
            {preparedImg && (
              <div className="px-4 pt-2.5 bg-black/25 border-t border-red-500/20 flex items-center gap-3">
                <img
                  src={preparedImg.previewUrl}
                  alt="পাঠানোর ছবি"
                  className="w-14 h-14 rounded-lg object-cover border border-red-500/30"
                />
                <span className="text-xs text-rose-200/80 truncate flex-1">
                  {preparedImg.name}
                </span>
                <button
                  type="button"
                  onClick={() => setPreparedImg(null)}
                  aria-label="ছবি বাতিল"
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-rose-300 hover:bg-red-500/20 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="p-3 bg-black/25 border-t border-red-500/20 flex items-center gap-2"
            >
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="ছবি পাঠান"
                className="min-h-[42px] min-w-[42px] rounded-xl red-icon-btn text-emerald-300 flex items-center justify-center cursor-pointer"
              >
                <ImageIcon className="w-5 h-5" />
              </button>
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="মেসেজ লিখুন..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-black/40 border border-red-500/25 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
              <button
                type="submit"
                disabled={sending || (!text.trim() && !preparedImg)}
                aria-label="মেসেজ পাঠান"
                className="min-h-[42px] px-4 rounded-xl red-glow-btn disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">পাঠান</span>
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
};
