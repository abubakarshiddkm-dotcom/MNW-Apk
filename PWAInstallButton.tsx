import React, { useState } from 'react';
import { Download, Smartphone, X, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useBackHandler } from '../hooks/useBackHandler';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
  onToast?: (msg: string) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
  onToast,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useBackHandler(showGuide, () => setShowGuide(false), 'pwa-install-guide');

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted && onToast) {
        onToast('আবু বকর হাব অ্যাপটি আপনার ডিভাইসে ইনস্টল হচ্ছে!');
      }
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer red-glow-btn shimmer-surface text-white ${
          compact ? 'min-h-[40px] px-3 py-2 text-xs' : 'min-h-[44px] w-full px-4 py-2.5 text-sm'
        } ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'অ্যাপ ইনস্টল' : 'মোবাইল অ্যাপ ইনস্টল করুন'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md red-card rounded-2xl p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-red-600/25 border border-red-400/35 text-rose-200 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-white">
                  মোবাইলে অ্যাপ ইনস্টল করুন
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="বন্ধ করুন"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center red-icon-btn text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-rose-100/85">
                <p>iPhone বা iPad-এ হোম স্ক্রিনে যুক্ত করতে:</p>
                <ol className="list-decimal list-inside space-y-2">
                  <li>
                    Safari ব্রাউজারের নিচে{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-white">
                      <Share className="w-3.5 h-3.5" /> Share
                    </span>{' '}
                    বাটনে ট্যাপ করুন।
                  </li>
                  <li>
                    নিচে স্ক্রল করে{' '}
                    <strong className="text-white">
                      Add to Home Screen
                    </strong>{' '}
                    নির্বাচন করুন।
                  </li>
                  <li>
                    উপরে ডানে <strong className="text-white">Add</strong>{' '}
                    বাটনে ট্যাপ করুন।
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-rose-100/85">
                <p>Android ফোন বা কম্পিউটারে অ্যাপ হিসেবে ইনস্টল করতে:</p>
                <ol className="list-decimal list-inside space-y-2">
                  <li>
                    Chrome ব্রাউজারের উপরের ডানদিকে{' '}
                    <strong className="text-white">মেনু (⋮)</strong>{' '}
                    আইকনে ট্যাপ করুন।
                  </li>
                  <li>
                    <strong className="text-white">
                      Install app / Add to Home screen
                    </strong>{' '}
                    অপশনটি নির্বাচন করুন।
                  </li>
                  <li>
                    <strong className="text-white">Install</strong>{' '}
                    ট্যাপ করলেই আপনার হোম স্ক্রিনে অ্যাপের আইকন যুক্ত হয়ে যাবে।
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-xl red-glow-btn text-white text-sm font-semibold transition-all cursor-pointer"
            >
              বুঝেছি
            </button>
          </div>
        </div>
      )}
    </>
  );
};
