import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  chatsCol,
  db,
  friendRequestsCol,
  notificationsCol,
  postsCol,
  storiesCol,
} from './firebase';
import { getChatId } from './format';
import type {
  FounderAboutData,
  NotificationType,
  PostItem,
  StoryItem,
  UserProfile,
} from '../types';

export async function createNotification(params: {
  toUid?: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  type: NotificationType;
  message: string;
  postId?: string;
  chatId?: string;
}) {
  if (!params.toUid || params.toUid === params.fromUid) return;
  try {
    await addDoc(notificationsCol, {
      toUid: params.toUid,
      fromUid: params.fromUid,
      fromName: params.fromName,
      fromPhoto: params.fromPhoto || '',
      type: params.type,
      message: params.message,
      postId: params.postId || '',
      chatId: params.chatId || '',
      read: false,
      createdAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Notification write skipped:', err);
  }
}

export async function markNotificationRead(id: string) {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch {
    // ignore
  }
}

export async function markAllNotificationsRead(ids: string[]) {
  await Promise.all(
    ids.map((id) =>
      updateDoc(doc(db, 'notifications', id), { read: true }).catch(() => undefined)
    )
  );
}

export async function togglePostReaction(
  post: PostItem,
  reaction: 'like' | 'love',
  currentUser: UserProfile | null
) {
  if (post.id.startsWith('sample-') || post.id.startsWith('local-')) {
    return { ok: false, reason: 'লাইভ ক্লাউড পোস্টে রিঅ্যাকশন কাজ করবে!' };
  }

  const postRef = doc(db, 'posts', post.id);
  const countField = reaction === 'like' ? 'likes' : 'loves';
  const listField = reaction === 'like' ? 'likedBy' : 'lovedBy';

  try {
    if (currentUser) {
      const existingList = reaction === 'like' ? post.likedBy || [] : post.lovedBy || [];
      const alreadyReacted = existingList.includes(currentUser.uid);

      await updateDoc(postRef, {
        [countField]: increment(alreadyReacted ? -1 : 1),
        [listField]: alreadyReacted
          ? arrayRemove(currentUser.uid)
          : arrayUnion(currentUser.uid),
      });

      if (!alreadyReacted && post.authorUid && post.authorUid !== currentUser.uid) {
        await createNotification({
          toUid: post.authorUid,
          fromUid: currentUser.uid,
          fromName: currentUser.displayName,
          fromPhoto: currentUser.photoURL,
          type: reaction,
          message:
            reaction === 'like'
              ? `আপনার "${post.title || 'পোস্ট'}"-এ লাইক দিয়েছেন`
              : `আপনার "${post.title || 'পোস্ট'}"-এ ভালোবাসা জানিয়েছেন`,
          postId: post.id,
        });
      }
      return { ok: true, toggledOn: !alreadyReacted };
    } else {
      await updateDoc(postRef, { [countField]: increment(1) });
      return { ok: true, toggledOn: true };
    }
  } catch {
    return { ok: false, reason: 'রিঅ্যাকশন আপডেট করা যায়নি।' };
  }
}

export async function addPostComment(
  post: PostItem,
  authorName: string,
  text: string,
  currentUser: UserProfile | null
) {
  if (post.id.startsWith('sample-') || post.id.startsWith('local-')) {
    return { ok: false, reason: 'লাইভ ক্লাউড পোস্টে মন্তব্য সেভ হবে!' };
  }
  try {
    await updateDoc(doc(db, 'posts', post.id), {
      comments: arrayUnion({
        author: authorName || 'পাঠক',
        authorUid: currentUser?.uid || '',
        authorPhoto: currentUser?.photoURL || '',
        text,
        time: new Date().toLocaleTimeString('bn-BD', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }),
    });

    if (currentUser && post.authorUid && post.authorUid !== currentUser.uid) {
      await createNotification({
        toUid: post.authorUid,
        fromUid: currentUser.uid,
        fromName: currentUser.displayName,
        fromPhoto: currentUser.photoURL,
        type: 'comment',
        message: `আপনার "${post.title || 'পোস্ট'}"-এ মন্তব্য করেছেন: "${text.slice(0, 45)}"`,
        postId: post.id,
      });
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'মন্তব্য পাঠানো যায়নি।' };
  }
}

export async function updatePostDetails(
  postId: string,
  updates: {
    title: string;
    content: string;
    category: string;
    location: string;
  }
) {
  await updateDoc(doc(db, 'posts', postId), {
    ...updates,
    postType:
      updates.category === 'সাধারণ পোস্ট' || updates.category === 'ভিডিও'
        ? 'social'
        : 'news',
    updatedAtMs: Date.now(),
  });
}

export async function deletePostById(postId: string) {
  await deleteDoc(doc(db, 'posts', postId));
}

export async function publishPostToCloud(payload: {
  author: string;
  authorUid?: string;
  authorPhoto?: string;
  location: string;
  category: string;
  title: string;
  content: string;
  imageUrl?: string;
  videoUrl?: string;
}) {
  const postType: 'news' | 'social' =
    payload.category === 'সাধারণ পোস্ট' || payload.category === 'ভিডিও'
      ? 'social'
      : 'news';

  const docData = {
    author: payload.author,
    authorUid: payload.authorUid || '',
    authorPhoto: payload.authorPhoto || '',
    location: payload.location,
    category: payload.category,
    postType,
    title: payload.title,
    content: payload.content,
    imageUrl: payload.imageUrl || '',
    videoUrl: payload.videoUrl || '',
    likes: 0,
    loves: 0,
    likedBy: [],
    lovedBy: [],
    comments: [],
    createdAtMs: Date.now(),
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(postsCol, docData);
  return { id: docRef.id, ...docData };
}

export async function ensureUserProfileDoc(
  profile: UserProfile
): Promise<UserProfile> {
  const userRef = doc(db, 'users', profile.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    const initialDoc: UserProfile = {
      ...profile,
      photoLocked: Boolean(profile.photoURL),
      coverLocked: false,
      createdAtMs: profile.createdAtMs || Date.now(),
      lastSeenMs: Date.now(),
    };
    await setDoc(userRef, initialDoc);
    return initialDoc;
  }

  const existing = snap.data() as Partial<UserProfile>;
  // Strictly preserve existing user profile data:
  // NEVER overwrite photoURL, coverURL, displayName, bio, location, friends,
  // followers, following, or createdAtMs from Google Auth or subsequent logins.
  const safePatch: Record<string, unknown> = {
    lastSeenMs: Date.now(),
  };

  if (!existing.email && profile.email) {
    safePatch.email = profile.email;
  }
  if (!existing.phoneNumber && profile.phoneNumber) {
    safePatch.phoneNumber = profile.phoneNumber;
  }
  if (!existing.displayName && profile.displayName) {
    safePatch.displayName = profile.displayName;
  }
  if (!existing.coverURL && !existing.coverLocked && profile.coverURL) {
    safePatch.coverURL = profile.coverURL;
  }

  await setDoc(userRef, safePatch, { merge: true });

  return {
    ...profile,
    ...existing,
    uid: profile.uid,
    friends: Array.isArray(existing.friends) ? existing.friends : [],
    followers: Array.isArray(existing.followers) ? existing.followers : [],
    following: Array.isArray(existing.following) ? existing.following : [],
    lastSeenMs: Date.now(),
  };
}

export async function updateUserProfileFields(
  uid: string,
  fields: Partial<UserProfile>
) {
  await setDoc(doc(db, 'users', uid), fields, { merge: true });
}

export async function sendFriendRequest(
  fromUser: UserProfile,
  toUser: UserProfile
) {
  const reqId = `${fromUser.uid}_${toUser.uid}`;
  await setDoc(doc(friendRequestsCol, reqId), {
    fromUid: fromUser.uid,
    fromName: fromUser.displayName,
    fromPhoto: fromUser.photoURL || '',
    toUid: toUser.uid,
    toName: toUser.displayName,
    toPhoto: toUser.photoURL || '',
    status: 'pending',
    createdAtMs: Date.now(),
  });

  await createNotification({
    toUid: toUser.uid,
    fromUid: fromUser.uid,
    fromName: fromUser.displayName,
    fromPhoto: fromUser.photoURL,
    type: 'friend_request',
    message: 'আপনাকে ফ্রেন্ড রিকোয়েস্ট পাঠিয়েছেন',
  });
}

export async function acceptFriendRequest(
  requestId: string,
  fromUid: string,
  currentUser: UserProfile
) {
  await updateDoc(doc(db, 'friendRequests', requestId), { status: 'accepted' });
  await Promise.all([
    updateDoc(doc(db, 'users', currentUser.uid), {
      friends: arrayUnion(fromUid),
    }),
    updateDoc(doc(db, 'users', fromUid), {
      friends: arrayUnion(currentUser.uid),
    }),
  ]);

  await createNotification({
    toUid: fromUid,
    fromUid: currentUser.uid,
    fromName: currentUser.displayName,
    fromPhoto: currentUser.photoURL,
    type: 'friend_accept',
    message: 'আপনার ফ্রেন্ড রিকোয়েস্ট গ্রহণ করেছেন',
  });
}

export async function declineFriendRequest(requestId: string) {
  await deleteDoc(doc(db, 'friendRequests', requestId));
}

export async function removeFriend(uidA: string, uidB: string) {
  await Promise.all([
    updateDoc(doc(db, 'users', uidA), { friends: arrayRemove(uidB) }),
    updateDoc(doc(db, 'users', uidB), { friends: arrayRemove(uidA) }),
  ]);
}

export async function toggleFollowUser(
  currentUser: UserProfile,
  targetUser: UserProfile,
  isFollowing: boolean
) {
  await Promise.all([
    updateDoc(doc(db, 'users', currentUser.uid), {
      following: isFollowing
        ? arrayRemove(targetUser.uid)
        : arrayUnion(targetUser.uid),
    }),
    updateDoc(doc(db, 'users', targetUser.uid), {
      followers: isFollowing
        ? arrayRemove(currentUser.uid)
        : arrayUnion(currentUser.uid),
    }),
  ]);

  if (!isFollowing) {
    await createNotification({
      toUid: targetUser.uid,
      fromUid: currentUser.uid,
      fromName: currentUser.displayName,
      fromPhoto: currentUser.photoURL,
      type: 'follow',
      message: 'আপনাকে ফলো করা শুরু করেছেন',
    });
  }
}

export async function sendPrivateMessage(params: {
  sender: UserProfile;
  recipient: UserProfile;
  text: string;
  imageUrl?: string;
}) {
  const chatId = getChatId(params.sender.uid, params.recipient.uid);
  const now = Date.now();
  const previewText = params.text.trim()
    ? params.text.trim()
    : params.imageUrl
    ? '📷 একটি ছবি পাঠিয়েছেন'
    : '';

  await setDoc(
    doc(chatsCol, chatId),
    {
      participants: [params.sender.uid, params.recipient.uid],
      participantNames: {
        [params.sender.uid]: params.sender.displayName,
        [params.recipient.uid]: params.recipient.displayName,
      },
      participantPhotos: {
        [params.sender.uid]: params.sender.photoURL || '',
        [params.recipient.uid]: params.recipient.photoURL || '',
      },
      lastMessage: previewText,
      lastSenderUid: params.sender.uid,
      lastMessageAtMs: now,
      unreadBy: [params.recipient.uid],
    },
    { merge: true }
  );

  await addDoc(collection(db, 'chats', chatId, 'messages'), {
    senderUid: params.sender.uid,
    senderName: params.sender.displayName,
    senderPhoto: params.sender.photoURL || '',
    text: params.text.trim(),
    imageUrl: params.imageUrl || '',
    createdAtMs: now,
  });

  await createNotification({
    toUid: params.recipient.uid,
    fromUid: params.sender.uid,
    fromName: params.sender.displayName,
    fromPhoto: params.sender.photoURL,
    type: 'message',
    message: `নতুন মেসেজ: "${previewText.slice(0, 50)}"`,
    chatId,
  });

  return chatId;
}

export async function markChatRead(chatId: string, uid: string) {
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      unreadBy: arrayRemove(uid),
    });
  } catch {
    // ignore if chat doesn't exist yet
  }
}

export async function saveFounderAbout(data: FounderAboutData) {
  try {
    localStorage.setItem('ab_founder_about', JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
  await setDoc(doc(db, 'siteSettings', 'about'), data, { merge: true });
}

export const STORY_TTL_MS = 10 * 60 * 60 * 1000; // 10 hours

export function isStoryActive(story: StoryItem, now = Date.now()): boolean {
  const createdAt = typeof story.createdAtMs === 'number' ? story.createdAtMs : 0;
  if (!createdAt) return false;
  const ttlExpiry = createdAt + STORY_TTL_MS;
  const storedExpiry =
    typeof story.expiresAtMs === 'number' && story.expiresAtMs > 0
      ? story.expiresAtMs
      : ttlExpiry;
  const effectiveExpiry = Math.min(storedExpiry, ttlExpiry);
  return now < effectiveExpiry;
}

export async function publishStoryToCloud(payload: {
  author: string;
  authorUid?: string;
  authorPhoto?: string;
  mediaType: 'image' | 'video' | 'text';
  mediaUrl?: string;
  caption: string;
  bgGradient?: string;
}): Promise<StoryItem> {
  const now = Date.now();
  const docData = {
    author: payload.author || 'পাঠক',
    authorUid: payload.authorUid || '',
    authorPhoto: payload.authorPhoto || '',
    mediaType: payload.mediaType,
    mediaUrl: payload.mediaUrl || '',
    caption: payload.caption.trim(),
    bgGradient:
      payload.bgGradient ||
      'linear-gradient(155deg, #b91c1c 0%, #450a0a 60%, #170609 100%)',
    createdAtMs: now,
    expiresAtMs: now + STORY_TTL_MS,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(storiesCol, docData);
  return { id: docRef.id, ...docData };
}

export async function deleteStoryById(storyId: string) {
  await deleteDoc(doc(db, 'stories', storyId));
}
