import React, { useRef, useState } from 'react';
import {
  Camera,
  Phone,
  Mail,
  MapPin,
  Pencil,
  Check,
  X,
  ShieldCheck,
  Award,
  Target,
  UserCheck,
  KeyRound,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { AdminVideoLinkCard } from './AdminVideoLinkCard';
import { PWAInstallButton } from './PWAInstallButton';
import { DEFAULT_COVER_URL } from '../lib/firebase';
import { prepareImageFile, uploadPreparedImage } from '../lib/media';
import { saveFounderAbout } from '../lib/socialApi';
import { useBackHandler } from '../hooks/useBackHandler';
import type { FounderAboutData } from '../types';

interface AboutViewProps {
  about: FounderAboutData;
  isAdmin: boolean;
  onRequestAdmin: () => void;
  onRequestChangePin?: () => void;
  onUpdatedLocal: (next: FounderAboutData) => void;
  onToast: (msg: string) => void;
}

export const AboutView: React.FC<AboutViewProps> = ({
  about,
  isAdmin,
  onRequestAdmin,
  onRequestChangePin,
  onUpdatedLocal,
  onToast,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<FounderAboutData>(about);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useBackHandler(editing, () => setEditing(false), 'about-edit');

  const openEdit = () => {
    setDraft(about);
    setEditing(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const prepared = await prepareImageFile(file, 800, 500);
      const url = await uploadPreparedImage('founder', prepared);
      const updated = { ...about, photoURL: url };
      setDraft((prev) => ({ ...prev, photoURL: url }));
      onUpdatedLocal(updated);
      try {
        await saveFounderAbout(updated);
      } catch {
        // already persisted to localStorage inside saveFounderAbout
      }
      onToast('নির্মাতার প্রোফাইল ছবি সফলভাবে আপলোড হয়েছে!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ছবি আপলোড করা যায়নি।');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      onUpdatedLocal(draft);
      await saveFounderAbout(draft);
      setEditing(false);
      onToast('পরিচিতি তথ্য সফলভাবে সংরক্ষণ করা হয়েছে!');
    } catch {
      setEditing(false);
      onToast('তথ্য লোকালভাবে সংরক্ষিত হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Founder Hero Card */}
      <section className="red-card rounded-2xl overflow-hidden">
        <div className="relative h-44 sm:h-52 bg-[#2a070b]">
          <img
            src={DEFAULT_COVER_URL}
            alt="আবু বকর নিউজ ও সোশ্যাল হাব কভার"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#2a0408]/95 via-[#2a0408]/45 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-rose-300 tracking-wide">
                আমাদের পরিচয়
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-white mt-0.5">
                {about.title || 'ওয়েবসাইটের নির্মাতা'}
              </h1>
            </div>
            {isAdmin ? (
              <button
                type="button"
                onClick={openEdit}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>তথ্য সম্পাদনা</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestAdmin}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>নির্মাতা এডিট</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="relative shrink-0">
              <Avatar
                src={about.photoURL}
                name={about.name}
                size="xl"
                className="ring-4 ring-red-500/35"
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => (isAdmin ? fileRef.current?.click() : onRequestAdmin())}
                title="নিজের ছবি আপলোড করুন"
                className="absolute bottom-1 right-1 w-9 h-9 rounded-full red-glow-btn text-white flex items-center justify-center ring-2 ring-[#2a070b] cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-w-0">
              <h2 className="text-2xl font-bold text-white">
                {about.name}
              </h2>
              <p className="text-sm font-medium text-rose-300 mt-0.5">
                {about.role}
              </p>
              <p className="text-[15px] text-rose-50/90 mt-3 leading-relaxed">
                {about.intro}
              </p>
              {isAdmin && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileRef.current?.click()}
                    className="min-h-[38px] px-3.5 rounded-xl red-icon-btn text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {uploadingPhoto ? 'ছবি আপলোড হচ্ছে...' : 'নিজের ছবি আপলোড / পরিবর্তন করুন'}
                    </span>
                  </button>
                  {onRequestChangePin && (
                    <button
                      type="button"
                      onClick={onRequestChangePin}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-300/35 text-xs font-semibold text-amber-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>অ্যাডমিন পিন পরিবর্তন</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {editing && (
            <form
              onSubmit={handleSave}
              className="mt-6 p-4 rounded-xl bg-black/30 border border-red-500/25 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">
                    আপনার নাম
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">
                    পদবি
                  </label>
                  <input
                    type="text"
                    value={draft.role}
                    onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-rose-200/80 mb-1">
                  মূল পরিচয়
                </label>
                <textarea
                  rows={2}
                  value={draft.intro}
                  onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                  className="w-full p-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-rose-200/80 mb-1">
                  সংক্ষিপ্ত পরিচিতি
                </label>
                <textarea
                  rows={2}
                  value={draft.shortBio}
                  onChange={(e) => setDraft({ ...draft, shortBio: e.target.value })}
                  className="w-full p-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-rose-200/80 mb-1">
                  প্ল্যাটফর্ম তৈরির উদ্দেশ্য
                </label>
                <textarea
                  rows={3}
                  value={draft.purpose}
                  onChange={(e) => setDraft({ ...draft, purpose: e.target.value })}
                  className="w-full p-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">
                    মোবাইল
                  </label>
                  <input
                    type="text"
                    value={draft.phone}
                    onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">
                    ইমেইল
                  </label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-rose-200/80 mb-1">
                    ঠিকানা
                  </label>
                  <input
                    type="text"
                    value={draft.location}
                    onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                    className="w-full min-h-[40px] px-3 rounded-lg bg-black/40 border border-red-500/30 text-sm text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-[40px] px-4 rounded-xl red-icon-btn text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-4 h-4" /> বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 rounded-xl red-glow-btn text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-4 h-4" /> {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {isAdmin && <AdminVideoLinkCard isAdmin={isAdmin} onToast={onToast} />}

      {/* Structured Bio, Purpose, Credits */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="red-card rounded-2xl p-5">
          <div className="flex items-center gap-2.5 mb-2.5">
            <UserCheck className="w-5 h-5 text-red-400" />
            <h3 className="text-base font-bold text-white">
              সংক্ষিপ্ত পরিচিতি
            </h3>
          </div>
          <p className="text-sm text-rose-100/85 leading-relaxed">
            {about.shortBio}
          </p>
        </section>

        <section className="red-card rounded-2xl p-5">
          <div className="flex items-center gap-2.5 mb-2.5">
            <Award className="w-5 h-5 text-amber-300" />
            <h3 className="text-base font-bold text-white">
              ওয়েবসাইট তৈরির কৃতিত্ব
            </h3>
          </div>
          <p className="text-sm text-rose-100/85 leading-relaxed">
            {about.credits}
          </p>
        </section>
      </div>

      <section className="red-card rounded-2xl p-5">
        <div className="flex items-center gap-2.5 mb-2.5">
          <Target className="w-5 h-5 text-red-400" />
          <h3 className="text-base font-bold text-white">
            এই প্ল্যাটফর্ম তৈরির উদ্দেশ্য
          </h3>
        </div>
        <p className="text-sm text-rose-100/85 leading-relaxed">
          {about.purpose}
        </p>
      </section>

      {/* Contact & Mobile App Install */}
      <section className="red-card rounded-2xl p-5">
        <h3 className="text-base font-bold text-white mb-4">
          যোগাযোগের মাধ্যম
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          <a
            href={`tel:${about.phone.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))}`}
            className="flex items-center gap-3 p-3.5 rounded-xl bg-black/25 border border-red-500/20 hover:border-red-400/60 transition-colors"
          >
            <Phone className="w-4 h-4 text-red-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs text-rose-200/70">মোবাইল</div>
              <div className="font-semibold text-white truncate">
                {about.phone}
              </div>
            </div>
          </a>

          <a
            href={`mailto:${about.email}`}
            className="flex items-center gap-3 p-3.5 rounded-xl bg-black/25 border border-red-500/20 hover:border-red-400/60 transition-colors"
          >
            <Mail className="w-4 h-4 text-emerald-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs text-rose-200/70">ইমেইল</div>
              <div className="font-semibold text-white truncate">
                {about.email}
              </div>
            </div>
          </a>

          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-black/25 border border-red-500/20">
            <MapPin className="w-4 h-4 text-rose-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs text-rose-200/70">ঠিকানা</div>
              <div className="font-semibold text-white truncate">
                {about.location}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-red-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-white">
              Android ও মোবাইল অ্যাপ (PWA)
            </div>
            <p className="text-xs text-rose-200/70">
              হোম স্ক্রিনে ইনস্টল করে ফুল-স্ক্রিন মোবাইল অ্যাপের মতো ব্যবহার করুন।
            </p>
          </div>
          <div className="sm:w-56">
            <PWAInstallButton onToast={onToast} />
          </div>
        </div>
      </section>
    </div>
  );
};
