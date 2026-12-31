import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { X, Mail, Lock, User, MapPin, LogIn, UserPlus, CheckCircle2, Trash2 } from 'lucide-react';
import {
  APP_LOGO_URL,
  auth,
  backupUserSession,
  DEFAULT_COVER_URL,
} from '../lib/firebase';
import { ensureUserProfileDoc } from '../lib/socialApi';
import { upsertSavedAccount, type SavedAccountEntry } from '../lib/savedAccounts';
import { useBackHandler } from '../hooks/useBackHandler';
import { Avatar } from './Avatar';
import type { UserProfile } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (msg: string) => void;
  currentUser?: UserProfile | null;
  savedAccounts?: SavedAccountEntry[];
  allUsers?: Record<string, UserProfile>;
  preselectedAccount?: SavedAccountEntry | null;
  sessionReadyMap?: Record<string, boolean>;
  switchingUid?: string | null;
  onSwitchSavedAccount?: (account: SavedAccountEntry) => void;
  onRemoveSavedAccount?: (uid: string) => void;
  onSavedAccountsChanged?: () => void;
}

interface AuthErrorDetail {
  summary: string;
  code?: string;
  message?: string;
}

function extractAuthError(err: unknown): { code?: string; message?: string } {
  if (!err || typeof err !== 'object') {
    return { message: typeof err === 'string' ? err : undefined };
  }
  const obj = err as { code?: unknown; message?: unknown };
  return {
    code: typeof obj.code === 'string' ? obj.code : undefined,
    message: typeof obj.message === 'string' ? obj.message : undefined,
  };
}

function buildAuthErrorDetail(err: unknown): AuthErrorDetail {
  const { code, message } = extractAuthError(err);

  let summary: string;
  switch (code) {
    case 'auth/email-already-in-use':
      summary = 'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে। অনুগ্রহ করে লগইন করুন।';
      break;
    case 'auth/invalid-email':
      summary = 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।';
      break;
    case 'auth/weak-password':
      summary = 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।';
      break;
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      summary = 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।';
      break;
    case 'auth/too-many-requests':
      summary = 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।';
      break;
    case 'auth/operation-not-allowed':
    case 'auth/configuration-not-found':
      summary =
        'Firebase সার্ভার থেকে এই Authentication রিকোয়েস্টটি অনুমোদিত হয়নি। নিচে Firebase-এর আসল এরর কোড ও মেসেজ দেওয়া হলো।';
      break;
    case 'auth/popup-closed-by-user':
      summary = 'সাইন-ইন উইন্ডো বন্ধ করা হয়েছে।';
      break;
    case 'auth/unauthorized-domain':
      summary =
        'বর্তমান ডোমেইনটি Firebase Authorized Domains-এ মেলেনি। বর্তমান হোস্টনেমটি চেক করুন।';
      break;
    case 'auth/network-request-failed':
      summary = 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।';
      break;
    case 'auth/user-disabled':
      summary = 'এই অ্যাকাউন্টটি সাময়িকভাবে বন্ধ করা আছে।';
      break;
    case 'auth/account-exists-with-different-credential':
      summary = 'এই অ্যাকাউন্টটি অন্য একটি লগইন পদ্ধতিতে আগেই নিবন্ধিত আছে।';
      break;
    default:
      summary = 'অ্যাকাউন্ট লগইন বা তৈরি করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।';
      break;
  }

  return { summary, code, message };
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onSuccess,
  currentUser = null,
  savedAccounts = [],
  allUsers = {},
  preselectedAccount = null,
  sessionReadyMap = {},
  switchingUid = null,
  onSwitchSavedAccount,
  onRemoveSavedAccount,
  onSavedAccountsChanged,
}) => {
  useBackHandler(open, onClose, 'auth-modal');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState('');
  const [location, setLocation] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedSaved, setSelectedSaved] = useState<SavedAccountEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorDetail, setErrorDetail] = useState<AuthErrorDetail | null>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setErrorDetail(null);
    setPassword('');
    if (preselectedAccount && preselectedAccount.provider !== 'phone') {
      setMode('login');
      setSelectedSaved(preselectedAccount);
      setEmail(preselectedAccount.email || '');
      setTimeout(() => passwordInputRef.current?.focus(), 60);
    } else {
      setMode('login');
      setSelectedSaved(null);
      setEmail('');
      setDisplayName('');
      setLocation('');
    }
  }, [open, preselectedAccount]);

  if (!open) return null;

  const saveProfileToQuickList = (
    profile: UserProfile,
    provider: 'password' | 'google'
  ) => {
    upsertSavedAccount({
      uid: profile.uid,
      displayName: profile.displayName || 'সদস্য',
      email: profile.email || '',
      photoURL: profile.photoURL || '',
      provider,
      lastUsedMs: Date.now(),
    });
    onSavedAccountsChanged?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorDetail(null);
    setLoading(true);

    try {
      // Preserve the outgoing account's live Firebase session slot before replacing auth.currentUser
      if (auth.currentUser) {
        await backupUserSession(auth.currentUser);
      }

      if (mode === 'signup') {
        if (!displayName.trim()) {
          setErrorDetail({ summary: 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।' });
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: displayName.trim() });
        await backupUserSession(cred.user);
        const savedProfile = await ensureUserProfileDoc({
          uid: cred.user.uid,
          displayName: displayName.trim(),
          email: cred.user.email || email.trim(),
          location: location.trim() || 'বাংলাদেশ',
          bio: 'MNW-এর সদস্য',
          photoURL: cred.user.photoURL || '',
          coverURL: DEFAULT_COVER_URL,
          friends: [],
          followers: [],
          following: [],
          createdAtMs: Date.now(),
          lastSeenMs: Date.now(),
        });
        saveProfileToQuickList(savedProfile, 'password');
        onSuccess(`স্বাগতম ${savedProfile.displayName}! আপনার অ্যাকাউন্ট তৈরি হয়েছে।`);
        onClose();
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await backupUserSession(cred.user);
        const savedProfile = await ensureUserProfileDoc({
          uid: cred.user.uid,
          displayName: cred.user.displayName || email.split('@')[0],
          email: cred.user.email || email.trim(),
          location: 'বাংলাদেশ',
          bio: 'MNW-এর সদস্য',
          photoURL: cred.user.photoURL || '',
          coverURL: DEFAULT_COVER_URL,
          friends: [],
          followers: [],
          following: [],
          createdAtMs: Date.now(),
          lastSeenMs: Date.now(),
        });
        saveProfileToQuickList(savedProfile, 'password');
        onSuccess(`স্বাগতম ${savedProfile.displayName}! সফলভাবে লগইন হয়েছে।`);
        onClose();
      }
    } catch (err: unknown) {
      setErrorDetail(buildAuthErrorDetail(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async (loginHintEmail?: string) => {
    setErrorDetail(null);
    setLoading(true);
    try {
      if (auth.currentUser) {
        await backupUserSession(auth.currentUser);
      }
      const provider = new GoogleAuthProvider();
      // Always prompt account picker so Google never silently auto-logs into a wrong account
      provider.setCustomParameters(
        loginHintEmail
          ? { prompt: 'select_account', login_hint: loginHintEmail }
          : { prompt: 'select_account' }
      );
      const cred = await signInWithPopup(auth, provider);
      await backupUserSession(cred.user);
      const savedProfile = await ensureUserProfileDoc({
        uid: cred.user.uid,
        displayName: cred.user.displayName || 'সদস্য',
        email: cred.user.email || '',
        location: 'বাংলাদেশ',
        bio: 'MNW-এর সদস্য',
        // Only used if the Firestore doc does NOT exist yet; never overwrites a saved photo!
        photoURL: cred.user.photoURL || '',
        coverURL: DEFAULT_COVER_URL,
        friends: [],
        followers: [],
        following: [],
        createdAtMs: Date.now(),
        lastSeenMs: Date.now(),
      });
      saveProfileToQuickList(savedProfile, 'google');
      onSuccess(`স্বাগতম ${savedProfile.displayName}!`);
      onClose();
    } catch (err: unknown) {
      setErrorDetail(buildAuthErrorDetail(err));
    } finally {
      setLoading(false);
    }
  };

  const handlePickSavedAccount = (acc: SavedAccountEntry) => {
    setErrorDetail(null);
    // Switch instantly without password or Google popup whenever the saved session slot is ready
    if (sessionReadyMap[acc.uid] && onSwitchSavedAccount) {
      onSwitchSavedAccount(acc);
      return;
    }
    if (acc.provider === 'google') {
      handleGoogleLogin(acc.email || undefined);
      return;
    }
    setMode('login');
    setSelectedSaved(acc);
    setEmail(acc.email || '');
    setPassword('');
    setTimeout(() => passwordInputRef.current?.focus(), 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md red-card rounded-2xl p-6 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={APP_LOGO_URL}
              alt="MNW লোগো"
              className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-amber-300/45 shadow-[0_0_12px_rgba(245,158,11,0.28)]"
            />
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-white leading-tight truncate">
                {currentUser
                  ? 'অ্যাকাউন্ট সুইচ / নতুন আইডি'
                  : mode === 'login'
                  ? 'অ্যাকাউন্টে লগইন করুন'
                  : 'নতুন অ্যাকাউন্ট তৈরি করুন'}
              </h2>
              <p className="text-xs text-amber-100/75 mt-0.5 truncate">
                MNW · সারা বিশ্বের মুসলিম উম্মাহ এর সংবাদ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center red-icon-btn text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {currentUser && (
          <div className="mb-4 rounded-xl bg-emerald-950/60 border border-emerald-400/35 px-3.5 py-2.5 text-xs text-emerald-100 leading-relaxed">
            বর্তমানে <strong>{currentUser.displayName}</strong> আইডিতে লগইন আছেন। অন্য আইডিতে সুইচ করলে বা নতুন আইডি খুললেও আপনার এই আইডি সংরক্ষিত তালিকায় সুরক্ষিত থাকবে।
          </div>
        )}

        {/* Saved Accounts Quick Switcher */}
        {savedAccounts.length > 0 && (
          <div className="mb-4 rounded-xl bg-black/30 border border-red-500/20 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-rose-100/85">
                সংরক্ষিত অ্যাকাউন্টসমূহ ({savedAccounts.length})
              </span>
              <span className="text-[10px] text-rose-200/60">
                ট্যাপ করে সুইচ করুন
              </span>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
              {savedAccounts.map((acc) => {
                const live = allUsers[acc.uid];
                const avatarSrc = live?.photoURL || acc.photoURL || '';
                const name = live?.displayName || acc.displayName;
                const isActive = currentUser?.uid === acc.uid;
                const isPicked = selectedSaved?.uid === acc.uid;
                const isReady = !!sessionReadyMap[acc.uid];
                const isSwitching = switchingUid === acc.uid;

                return (
                  <div
                    key={acc.uid}
                    className={`flex items-center justify-between gap-2 p-2 rounded-lg border transition-colors ${
                      isActive
                        ? 'bg-emerald-950/50 border-emerald-400/40'
                        : isPicked
                        ? 'bg-red-900/45 border-amber-300/50'
                        : 'bg-white/5 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={loading || !!switchingUid || isActive}
                      onClick={() => handlePickSavedAccount(acc)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                    >
                      <Avatar src={avatarSrc} name={name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                          <span className="truncate">{name}</span>
                          {isActive && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[10.5px] text-rose-200/70 truncate">
                          {isSwitching
                            ? 'সুইচ হচ্ছে...'
                            : isActive
                            ? 'এখন চালু আছে'
                            : isReady
                            ? 'পাসওয়ার্ড ছাড়া এক ট্যাপে ঢুকুন'
                            : acc.email ||
                              (acc.provider === 'google'
                                ? 'Google অ্যাকাউন্ট'
                                : 'ইমেইল অ্যাকাউন্ট')}
                        </div>
                      </div>
                    </button>

                    {!isActive && onRemoveSavedAccount && (
                      <button
                        type="button"
                        onClick={() => onRemoveSavedAccount(acc.uid)}
                        aria-label={`${name} লিস্ট থেকে সরান`}
                        title="দ্রুত-তালিকা থেকে সরান (অ্যাকাউন্ট মুছবে না)"
                        className="p-1.5 rounded-lg text-rose-200/60 hover:text-rose-100 hover:bg-red-600/30 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 p-1 bg-black/35 border border-red-500/20 rounded-xl mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorDetail(null);
            }}
            className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'red-glow-btn text-white'
                : 'text-rose-200/75 hover:text-white'
            }`}
          >
            লগইন
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setSelectedSaved(null);
              setErrorDetail(null);
            }}
            className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              mode === 'signup'
                ? 'red-glow-btn text-white'
                : 'text-rose-200/75 hover:text-white'
            }`}
          >
            সাইন আপ
          </button>
        </div>

        {errorDetail && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-red-950/85 border border-red-500/45 px-3.5 py-2.5 text-xs text-rose-100 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="leading-relaxed">{errorDetail.summary}</p>
              <button
                type="button"
                onClick={() => setErrorDetail(null)}
                aria-label="এরর বার্তা বন্ধ করুন"
                className="p-0.5 rounded text-rose-200/70 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {(errorDetail.code || errorDetail.message) && (
              <div className="rounded-lg bg-black/45 border border-red-400/25 px-2.5 py-1.5 text-[11px] font-mono text-amber-200/95 break-words space-y-0.5">
                {errorDetail.code && <div>code: {errorDetail.code}</div>}
                {errorDetail.message && (
                  <div className="text-rose-200/85">message: {errorDetail.message}</div>
                )}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-medium text-rose-200/80 mb-1.5">
                  আপনার পূর্ণ নাম *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-rose-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="যেমন: আবু বকর সিদ্দিক"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-rose-200/80 mb-1.5">
                  এলাকা / জেলা
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-rose-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="যেমন: কমলগঞ্জ, মৌলভীবাজার"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-rose-200/80 mb-1.5">
              ইমেইল ঠিকানা *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-rose-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (selectedSaved && e.target.value !== selectedSaved.email) {
                    setSelectedSaved(null);
                  }
                }}
                placeholder="example@gmail.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-rose-200/80 mb-1.5">
              {selectedSaved ? `${selectedSaved.displayName}-এর পাসওয়ার্ড *` : 'পাসওয়ার্ড *'}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-rose-300/70 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={passwordInputRef}
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] mt-1 rounded-xl red-glow-btn shimmer-surface disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            <span>
              {loading
                ? 'অপেক্ষা করুন...'
                : mode === 'login'
                ? selectedSaved
                  ? `${selectedSaved.displayName}-এ ঢুকুন`
                  : 'লগইন করুন'
                : 'অ্যাকাউন্ট তৈরি করুন'}
            </span>
          </button>
        </form>

        <div className="my-4 flex items-center gap-3 text-xs text-rose-200/60">
          <div className="h-px flex-1 bg-red-500/25" />
          <span>অথবা</span>
          <div className="h-px flex-1 bg-red-500/25" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => handleGoogleLogin()}
          className="w-full min-h-[44px] rounded-xl red-icon-btn text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>Google দিয়ে অ্যাকাউন্ট বেছে নিন</span>
        </button>
      </div>
    </div>
  );
};
