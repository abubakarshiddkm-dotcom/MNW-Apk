import React, { useEffect, useState } from 'react';
import { ShieldCheck, X, Eye, EyeOff, KeyRound, Check } from 'lucide-react';
import { changeAdminPin, verifyAdminPin } from '../lib/adminPin';
import { useBackHandler } from '../hooks/useBackHandler';

interface AdminPinModalProps {
  open: boolean;
  initialMode?: 'login' | 'change';
  onClose: () => void;
  onVerified: () => void;
  onToast: (msg: string) => void;
}

export const AdminPinModal: React.FC<AdminPinModalProps> = ({
  open,
  initialMode = 'login',
  onClose,
  onVerified,
  onToast,
}) => {
  const [mode, setMode] = useState<'login' | 'change'>(initialMode);
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useBackHandler(open, onClose, 'admin-pin-modal');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setPin('');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowPin(false);
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setErrorMsg('');
    setBusy(false);
  }, [open, initialMode]);

  if (!open) return null;

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const ok = await verifyAdminPin(pin);
      if (ok) {
        setPin('');
        setShowPin(false);
        onVerified();
        onClose();
      } else {
        setErrorMsg('ভুল অ্যাডমিন পিন! আবার চেষ্টা করুন।');
      }
    } catch {
      setErrorMsg('পিন যাচাই করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPin.trim() !== confirmPin.trim()) {
      setErrorMsg('নতুন পিন ও নিশ্চিত পিন মিলছে না।');
      return;
    }

    setBusy(true);
    try {
      const res = await changeAdminPin(currentPin, newPin);
      if (!res.ok) {
        setErrorMsg(res.error || 'পিন পরিবর্তন করা যায়নি।');
        return;
      }
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      onToast(
        res.syncedToCloud
          ? 'অ্যাডমিন পিন সফলভাবে পরিবর্তন ও সুরক্ষিতভাবে সংরক্ষণ করা হয়েছে!'
          : 'অ্যাডমিন পিন এই ডিভাইসে সফলভাবে পরিবর্তন করা হয়েছে!'
      );
      onVerified();
      onClose();
    } catch {
      setErrorMsg('পিন পরিবর্তন করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm red-card rounded-2xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            {mode === 'login' ? (
              <ShieldCheck className="w-5 h-5 text-red-400" />
            ) : (
              <KeyRound className="w-5 h-5 text-amber-300" />
            )}
            <h3 className="text-base font-bold text-white">
              {mode === 'login' ? 'অ্যাডমিন লগইন' : 'অ্যাডমিন পিন পরিবর্তন'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center red-icon-btn text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-black/35 border border-red-500/20 rounded-xl mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
            className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'red-glow-btn text-white'
                : 'text-rose-200/75 hover:text-white'
            }`}
          >
            অ্যাডমিন প্রবেশ
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('change');
              setErrorMsg('');
            }}
            className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'change'
                ? 'red-glow-btn text-white'
                : 'text-rose-200/75 hover:text-white'
            }`}
          >
            পিন পরিবর্তন
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-3 rounded-xl bg-red-950/85 border border-red-500/45 px-3 py-2 text-xs text-rose-100"
          >
            {errorMsg}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleVerifySubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-rose-200/80 mb-1.5">
                গোপন অ্যাডমিন পিন দিন
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  autoFocus
                  autoComplete="off"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white tracking-widest placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'পিন লুকান' : 'পিন দেখুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-rose-200/70 hover:text-white cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-rose-200/60 mt-1.5">
                নিরাপত্তার জন্য পিন ডিফল্টভাবে গোপন রাখা হয়েছে।
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 rounded-xl red-icon-btn text-sm font-medium text-white cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-5 rounded-xl red-glow-btn disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {busy ? 'যাচাই হচ্ছে...' : 'প্রবেশ করুন'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleChangeSubmit} className="space-y-3">
            <div>
              <label className="block text-xs text-rose-200/80 mb-1">
                বর্তমান গোপন পিন *
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  required
                  autoComplete="off"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  placeholder="••••"
                  className="w-full min-h-[42px] pl-3.5 pr-11 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white tracking-widest placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'বর্তমান পিন লুকান' : 'বর্তমান পিন দেখুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-rose-200/70 hover:text-white cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-rose-200/80 mb-1">
                নতুন গোপন পিন *
              </label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="কমপক্ষে ৪ অক্ষর"
                  className="w-full min-h-[42px] pl-3.5 pr-11 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white tracking-widest placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'নতুন পিন লুকান' : 'নতুন পিন দেখুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-rose-200/70 hover:text-white cursor-pointer"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-rose-200/80 mb-1">
                নতুন পিন নিশ্চিত করুন *
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="পুনরায় নতুন পিন দিন"
                  className="w-full min-h-[42px] pl-3.5 pr-11 rounded-xl bg-black/35 border border-red-500/30 text-sm text-white tracking-widest placeholder:text-rose-200/45 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'নিশ্চিত পিন লুকান' : 'নিশ্চিত পিন দেখুন'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-rose-200/70 hover:text-white cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 rounded-xl red-icon-btn text-sm font-medium text-white cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-4 rounded-xl red-glow-btn disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{busy ? 'সংরক্ষণ হচ্ছে...' : 'পিন সেভ করুন'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
