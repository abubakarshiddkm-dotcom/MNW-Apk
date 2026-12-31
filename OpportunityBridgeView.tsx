import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  GraduationCap,
  HandCoins,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  BD_DISTRICTS,
  OPPORTUNITY_CATEGORY_LABELS,
  OPPORTUNITY_QUALIFICATIONS,
  VERIFIED_OFFICIAL_SOURCES,
} from '../data/officialSources';
import {
  createOpportunity,
  deleteOpportunityItem,
  extractDomainFromUrl,
  isValidOfficialHttpUrl,
  loadLocalOpportunities,
  loadSavedOpportunityIds,
  persistSavedOpportunityIds,
  subscribeOpportunities,
  updateOpportunityItem,
  type OpportunityInputPayload,
} from '../lib/opportunitiesApi';
import { formatRelativeTimeBn, toBnNumber } from '../lib/format';
import { useBackHandler } from '../hooks/useBackHandler';
import type {
  OfficialSourcePortal,
  OpportunityCategory,
  OpportunityItem,
  UserProfile,
} from '../types';
import './OpportunityBridge.css';

interface OpportunityBridgeViewProps {
  currentUser: UserProfile | null;
  isAdmin: boolean;
  onRequestAdmin: () => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

type FilterTab = 'all' | OpportunityCategory | 'saved';

const NEW_NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const CATEGORY_OPTIONS: OpportunityCategory[] = [
  'govt_job',
  'private_job',
  'scholarship',
  'free_training',
  'govt_grant',
  'notice',
];

const FILTER_TABS: Array<{
  key: FilterTab;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'all', label: 'সব সুযোগ', Icon: Briefcase },
  { key: 'govt_job', label: 'সরকারি চাকরি', Icon: Building2 },
  { key: 'private_job', label: 'বেসরকারি চাকরি', Icon: Briefcase },
  { key: 'scholarship', label: 'শিক্ষাবৃত্তি', Icon: GraduationCap },
  { key: 'free_training', label: 'বিনামূল্যের প্রশিক্ষণ', Icon: Wrench },
  { key: 'govt_grant', label: 'ভাতা ও অনুদান', Icon: HandCoins },
  { key: 'notice', label: 'নতুন বিজ্ঞপ্তি', Icon: Megaphone },
  { key: 'saved', label: 'সংরক্ষিত', Icon: Bookmark },
];

const EMPTY_FORM: OpportunityInputPayload = {
  title: '',
  organization: '',
  category: 'govt_job',
  district: 'সারা বাংলাদেশ',
  qualification: 'যেকোনো যোগ্যতা',
  deadline: '',
  description: '',
  officialUrl: '',
  sourceLabel: '',
  verifiedSource: true,
};

function getDeadlineBadge(deadline?: string): { text: string; expired: boolean } | null {
  if (!deadline) return null;
  const end = new Date(`${deadline}T23:59:59`);
  if (Number.isNaN(end.getTime())) return { text: `শেষ তারিখ: ${deadline}`, expired: false };
  const expired = Date.now() > end.getTime();
  return {
    text: expired ? `মেয়াদ শেষ (${deadline})` : `শেষ তারিখ: ${deadline}`,
    expired,
  };
}

export const OpportunityBridgeView: React.FC<OpportunityBridgeViewProps> = ({
  currentUser,
  isAdmin,
  onRequestAdmin,
  onBack,
  onToast,
}) => {
  const userStorageKey = currentUser?.uid || 'guest';

  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchText, setSearchText] = useState('');
  const [districtFilter, setDistrictFilter] = useState('সব জেলা');
  const [qualificationFilter, setQualificationFilter] = useState('সব যোগ্যতা');

  const [opportunities, setOpportunities] = useState<OpportunityItem[]>(() =>
    loadLocalOpportunities()
  );
  const [cloudConnected, setCloudConnected] = useState<boolean>(true);
  const [savedIds, setSavedIds] = useState<string[]>(() =>
    loadSavedOpportunityIds(userStorageKey)
  );

  // Admin modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<OpportunityItem | null>(null);
  const [form, setForm] = useState<OpportunityInputPayload>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useBackHandler(
    modalOpen,
    () => {
      if (!saving) setModalOpen(false);
    },
    'opportunity-modal'
  );

  useEffect(() => {
    setSavedIds(loadSavedOpportunityIds(userStorageKey));
  }, [userStorageKey]);

  useEffect(() => {
    const unsub = subscribeOpportunities((items, connected) => {
      setOpportunities(items);
      setCloudConnected(connected);
    });
    return () => unsub();
  }, []);

  const toggleSaveId = (id: string, label: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [id, ...prev];
      persistSavedOpportunityIds(userStorageKey, next);
      onToast(
        exists
          ? `"${label}" সংরক্ষিত তালিকা থেকে সরানো হয়েছে।`
          : `"${label}" সংরক্ষিত তালিকায় যুক্ত হয়েছে।`
      );
      return next;
    });
  };

  const resetFilters = () => {
    setSearchText('');
    setDistrictFilter('সব জেলা');
    setQualificationFilter('সব যোগ্যতা');
    setActiveTab('all');
  };

  const normalizedQuery = searchText.trim().toLowerCase();

  const filteredNotices = useMemo(() => {
    return opportunities.filter((item) => {
      if (activeTab === 'saved') {
        if (!savedIds.includes(item.id)) return false;
      } else if (activeTab === 'notice') {
        const isRecent = Date.now() - item.createdAtMs <= NEW_NOTICE_WINDOW_MS;
        if (item.category !== 'notice' && !isRecent) return false;
      } else if (activeTab !== 'all' && item.category !== activeTab) {
        return false;
      }

      if (districtFilter !== 'সব জেলা') {
        if (item.district !== districtFilter && item.district !== 'সারা বাংলাদেশ') {
          return false;
        }
      }

      if (qualificationFilter !== 'সব যোগ্যতা') {
        if (
          item.qualification !== qualificationFilter &&
          item.qualification !== 'যেকোনো যোগ্যতা'
        ) {
          return false;
        }
      }

      if (normalizedQuery) {
        const hay = `${item.title} ${item.organization} ${item.district} ${item.qualification} ${item.description} ${item.sourceLabel || ''}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }

      return true;
    });
  }, [opportunities, activeTab, savedIds, districtFilter, qualificationFilter, normalizedQuery]);

  const filteredPortals = useMemo(() => {
    return VERIFIED_OFFICIAL_SOURCES.filter((portal: OfficialSourcePortal) => {
      if (activeTab === 'saved') {
        if (!savedIds.includes(portal.id)) return false;
      } else if (activeTab !== 'all' && portal.category !== activeTab) {
        return false;
      }

      if (normalizedQuery) {
        const hay = `${portal.name} ${portal.organization} ${portal.domain} ${portal.description} ${OPPORTUNITY_CATEGORY_LABELS[portal.category]}`.toLowerCase();
        if (!hay.includes(normalizedQuery)) return false;
      }

      return true;
    });
  }, [activeTab, savedIds, normalizedQuery]);

  const openAddModal = () => {
    setEditingItem(null);
    setForm({
      ...EMPTY_FORM,
      category:
        activeTab !== 'all' && activeTab !== 'saved' ? activeTab : 'govt_job',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: OpportunityItem) => {
    setEditingItem(item);
    setForm({
      title: item.title,
      organization: item.organization,
      category: item.category,
      district: item.district,
      qualification: item.qualification,
      deadline: item.deadline || '',
      description: item.description,
      officialUrl: item.officialUrl,
      sourceLabel: item.sourceLabel || '',
      verifiedSource: item.verifiedSource,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');

    if (!form.title.trim()) {
      setFormError('অনুগ্রহ করে বিজ্ঞপ্তির শিরোনাম লিখুন।');
      return;
    }
    if (!form.organization.trim()) {
      setFormError('অনুগ্রহ করে প্রতিষ্ঠান বা উৎসের নাম লিখুন।');
      return;
    }
    if (!isValidOfficialHttpUrl(form.officialUrl)) {
      setFormError('অনুগ্রহ করে সঠিক অফিসিয়াল লিংক (https://...) প্রদান করুন।');
      return;
    }
    if (!form.verifiedSource) {
      setFormError('প্রকাশের আগে নিশ্চিত করুন যে এটি একটি যাচাইকৃত অফিসিয়াল উৎস।');
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        const res = await updateOpportunityItem(editingItem, form);
        if (res.savedTo === 'local') {
          setOpportunities(
            loadLocalOpportunities().sort((a, b) => b.createdAtMs - a.createdAtMs)
          );
          onToast('বিজ্ঞপ্তিটি লোকালভাবে আপডেট করা হয়েছে।');
        } else {
          onToast('বিজ্ঞপ্তিটি সফলভাবে আপডেট করা হয়েছে!');
        }
      } else {
        const res = await createOpportunity({
          ...form,
          createdByUid: currentUser?.uid || '',
        });
        if (res.savedTo === 'local') {
          setOpportunities((prev) =>
            [res.item, ...prev.filter((x) => x.id !== res.item.id)].sort(
              (a, b) => b.createdAtMs - a.createdAtMs
            )
          );
          onToast(
            'বিজ্ঞপ্তিটি এই ডিভাইসে সংরক্ষিত হয়েছে (সবার জন্য সিঙ্ক করতে Firestore নিয়মে opportunities অনুমতি প্রয়োজন)।'
          );
        } else {
          onToast('নতুন যাচাইকৃত বিজ্ঞপ্তি সফলভাবে প্রকাশিত হয়েছে!');
        }
      }
      setModalOpen(false);
    } catch {
      setFormError('বিজ্ঞপ্তি সংরক্ষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNotice = async (item: OpportunityItem) => {
    try {
      const target = await deleteOpportunityItem(item);
      if (target === 'local') {
        setOpportunities((prev) => prev.filter((x) => x.id !== item.id));
      }
      setConfirmDeleteId(null);
      onToast('বিজ্ঞপ্তিটি মুছে ফেলা হয়েছে।');
    } catch {
      onToast('বিজ্ঞপ্তিটি মুছে ফেলা যায়নি।');
    }
  };

  const hasActiveFilters =
    activeTab !== 'all' ||
    districtFilter !== 'সব জেলা' ||
    qualificationFilter !== 'সব যোগ্যতা' ||
    searchText.trim().length > 0;

  return (
    <div className="ob-root">
      {/* Hero Header */}
      <section className="ob-hero">
        <div className="ob-hero-top">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="ob-back-btn"
                aria-label="আগের পেজে ফিরে যান"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>ফিরে যান</span>
              </button>
              <span className="ob-trust-strip">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>কেবল যাচাইকৃত অফিসিয়াল উৎস</span>
              </span>
            </div>

            <div>
              <h1 className="text-xl sm:text-2xl font-display font-bold text-amber-200 leading-tight">
                সুযোগসেতু (Opportunity Bridge)
              </h1>
              <p className="text-xs sm:text-sm text-rose-100/85 mt-1 leading-relaxed">
                সরকারি ও বেসরকারি চাকরি, শিক্ষাবৃত্তি, বিনামূল্যের প্রশিক্ষণ এবং সরকারি ভাতা ও অনুদানের নির্ভরযোগ্য অফিসিয়াল উৎস এক জায়গায়।
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[40px] px-3.5 rounded-xl red-glow-btn shimmer-surface text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>বিজ্ঞপ্তি যোগ করুন</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRequestAdmin}
                className="min-h-[40px] px-3 rounded-xl red-icon-btn text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>অ্যাডমিন বিজ্ঞপ্তি</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Search & Filter Panel */}
      <section className="ob-search-panel space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-rose-200/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="চাকরি, শিক্ষাবৃত্তি, প্রশিক্ষণ, প্রতিষ্ঠান বা জেলা খুঁজুন..."
            aria-label="সুযোগসেতু সার্চ"
            className="ob-input pl-9 pr-9"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label="সার্চ মুছুন"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-rose-200/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Tabs */}
        <div className="ob-cat-row" role="tablist" aria-label="সুযোগের ধরন">
          {FILTER_TABS.map(({ key, label, Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(key)}
                className={`ob-cat-tab ${active ? 'ob-cat-tab--active' : ''}`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
                {key === 'saved' && savedIds.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-200 text-[10px] font-bold">
                    {toBnNumber(savedIds.length)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* District & Qualification Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="ob-district-filter"
              className="flex items-center gap-1 text-[11px] font-semibold text-rose-100/80 mb-1"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-300" />
              <span>জেলা অনুযায়ী</span>
            </label>
            <select
              id="ob-district-filter"
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="ob-select"
            >
              {BD_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ob-qual-filter"
              className="flex items-center gap-1 text-[11px] font-semibold text-rose-100/80 mb-1"
            >
              <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />
              <span>যোগ্যতা অনুযায়ী</span>
            </label>
            <select
              id="ob-qual-filter"
              value={qualificationFilter}
              onChange={(e) => setQualificationFilter(e.target.value)}
              className="ob-select"
            >
              {OPPORTUNITY_QUALIFICATIONS.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-amber-100/80">
              পাওয়া গেছে: {toBnNumber(filteredNotices.length)}টি বিজ্ঞপ্তি ·{' '}
              {toBnNumber(filteredPortals.length)}টি অফিসিয়াল পোর্টাল
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11px] font-semibold text-rose-200 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              ফিল্টার রিসেট করুন
            </button>
          </div>
        )}
      </section>

      {/* Section 1: Verified Admin-Published Notices */}
      <section className="space-y-3" aria-label="প্রকাশিত বিজ্ঞপ্তি">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              {activeTab === 'saved'
                ? 'সংরক্ষিত বিজ্ঞপ্তিসমূহ'
                : 'যাচাইকৃত বিজ্ঞপ্তিসমূহ'}
            </h2>
          </div>
          <span className="text-[11px] text-rose-200/75">
            {toBnNumber(filteredNotices.length)}টি বিজ্ঞপ্তি
          </span>
        </div>

        {filteredNotices.length === 0 ? (
          <div className="ob-empty-box space-y-2">
            <p className="text-sm font-semibold text-amber-100">
              {activeTab === 'saved'
                ? 'আপনি এখনো কোনো বিজ্ঞপ্তি সংরক্ষণ করেননি।'
                : opportunities.length === 0
                ? 'এখনো কোনো নতুন বিজ্ঞপ্তি যুক্ত করা হয়নি।'
                : 'আপনার নির্বাচিত ফিল্টারে কোনো বিজ্ঞপ্তি পাওয়া যায়নি।'}
            </p>
            <p className="text-xs text-rose-200/75 max-w-lg mx-auto leading-relaxed">
              সুযোগসেতুতে কোনো কাল্পনিক বা যাচাইবিহীন তথ্য দেখানো হয় না। সর্বশেষ সরকারি ও প্রতিষ্ঠানের বিজ্ঞপ্তির জন্য নিচের যাচাইকৃত অফিসিয়াল পোর্টালগুলো সরাসরি ভিজিট করুন।
            </p>
            {isAdmin && activeTab !== 'saved' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openAddModal}
                  className="min-h-[38px] px-4 rounded-xl red-glow-btn text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>প্রথম অফিসিয়াল বিজ্ঞপ্তি যোগ করুন</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredNotices.map((item) => {
              const isSaved = savedIds.includes(item.id);
              const isNew = Date.now() - item.createdAtMs <= NEW_NOTICE_WINDOW_MS;
              const deadlineInfo = getDeadlineBadge(item.deadline);
              const domain = item.sourceLabel || extractDomainFromUrl(item.officialUrl);

              return (
                <article key={item.id} className="ob-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="ob-badge-cat">
                        {OPPORTUNITY_CATEGORY_LABELS[item.category]}
                      </span>
                      {item.verifiedSource && (
                        <span className="ob-badge-verified">
                          <ShieldCheck className="w-3 h-3" />
                          <span>যাচাইকৃত</span>
                        </span>
                      )}
                      {isNew && <span className="ob-badge-new">নতুন</span>}
                    </div>
                    <span className="text-[11px] text-rose-200/70">
                      {formatRelativeTimeBn(item.createdAtMs)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs font-semibold text-amber-200/90 mt-1 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.organization}</span>
                    </p>
                  </div>

                  {item.description && (
                    <p className="text-xs sm:text-sm text-rose-50/90 leading-relaxed whitespace-pre-line">
                      {item.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-rose-100/80 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-amber-300" />
                      <span>{item.district}</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />
                      <span>{item.qualification}</span>
                    </span>
                    {deadlineInfo && (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          deadlineInfo.expired ? 'text-red-300' : 'text-amber-200'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{deadlineInfo.text}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-red-400/15">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={item.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ob-apply-btn"
                      >
                        <span>অফিসিয়াল আবেদন</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => toggleSaveId(item.id, item.title)}
                        className={`ob-save-btn ${isSaved ? 'ob-save-btn--saved' : ''}`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                        <span>{isSaved ? 'সংরক্ষিত' : 'সংরক্ষণ করুন'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {domain && (
                        <span className="text-[10.5px] text-rose-200/70 hidden sm:inline">
                          উৎস: {domain}
                        </span>
                      )}
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            aria-label="বিজ্ঞপ্তি সম্পাদনা"
                            className="min-h-[34px] min-w-[34px] rounded-lg red-icon-btn text-amber-100 flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === item.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteNotice(item)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                              >
                                নিশ্চিত মুছুন
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[34px] px-2 rounded-lg red-icon-btn text-white text-[11px] cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label="বিজ্ঞপ্তি মুছুন"
                              className="min-h-[34px] min-w-[34px] rounded-lg bg-red-600/20 border border-red-400/35 text-rose-200 hover:bg-red-600 hover:text-white flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Verified Official Government & Institutional Portals */}
      <section className="space-y-3" aria-label="যাচাইকৃত অফিসিয়াল পোর্টাল">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-300" />
            <h2 className="text-sm sm:text-base font-bold text-white">
              {activeTab === 'saved'
                ? 'সংরক্ষিত অফিসিয়াল পোর্টাল'
                : 'যাচাইকৃত সরকারি ও প্রতিষ্ঠানের অফিসিয়াল পোর্টাল'}
            </h2>
          </div>
          <span className="text-[11px] text-rose-200/75">
            {toBnNumber(filteredPortals.length)}টি পোর্টাল
          </span>
        </div>

        {filteredPortals.length === 0 ? (
          <div className="ob-empty-box">
            <p className="text-xs text-rose-200/80">
              {activeTab === 'saved'
                ? 'কোনো অফিসিয়াল পোর্টাল এখনো সংরক্ষিত হয়নি।'
                : 'এই ফিল্টারে কোনো অফিসিয়াল পোর্টাল পাওয়া যায়নি।'}
            </p>
          </div>
        ) : (
          <div className="ob-portal-grid">
            {filteredPortals.map((portal) => {
              const isSaved = savedIds.includes(portal.id);
              return (
                <article key={portal.id} className="ob-card justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="ob-badge-cat">
                        {OPPORTUNITY_CATEGORY_LABELS[portal.category]}
                      </span>
                      <span className="ob-badge-verified">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{portal.verifiedBadge}</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-white leading-snug">
                        {portal.name}
                      </h3>
                      <p className="text-[11px] text-amber-200/85 mt-0.5">
                        {portal.organization}
                      </p>
                    </div>

                    <p className="text-xs text-rose-100/85 leading-relaxed">
                      {portal.description}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-red-400/15">
                    <div className="text-[10.5px] text-emerald-200/90 truncate">
                      অফিসিয়াল ডোমেইন: {portal.domain}
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={portal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ob-apply-btn flex-1"
                      >
                        <span>অফিসিয়াল পোর্টাল</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => toggleSaveId(portal.id, portal.name)}
                        aria-label={isSaved ? 'সংরক্ষিত থেকে সরান' : 'সংরক্ষণ করুন'}
                        className={`ob-save-btn ${isSaved ? 'ob-save-btn--saved' : ''}`}
                      >
                        {isSaved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Transparency Note */}
      <section className="red-card-soft rounded-2xl p-3.5 text-[11.5px] text-rose-100/80 leading-relaxed space-y-1">
        <p className="font-semibold text-amber-200">
          সতর্কতা ও তথ্যের স্বচ্ছতা:
        </p>
        <p>
          আবেদন করার আগে সর্বদা সংশ্লিষ্ট সরকারি বা প্রতিষ্ঠানের অফিসিয়াল ডোমেইন (.gov.bd বা প্রতিষ্ঠিত পোর্টাল) যাচাই করুন। কোনো আবেদন ফি কেবল নির্ধারিত অফিসিয়াল মাধ্যম ছাড়া অন্য কাউকে দেবেন না।
        </p>
        {!cloudConnected && isAdmin && (
          <p className="text-amber-200/90 pt-0.5">
            নোট: বর্তমান Firestore নিয়ম অনুযায়ী বিজ্ঞপ্তিগুলো এই ডিভাইসে সংরক্ষিত হচ্ছে (নিরাপত্তা নিয়ম অপরিবর্তিত রাখা হয়েছে)।
          </p>
        )}
      </section>

      {/* Admin Add/Edit Modal */}
      {modalOpen && (
        <div
          className="ob-modal-backdrop"
          onClick={() => {
            if (!saving) setModalOpen(false);
          }}
        >
          <div
            className="ob-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label={editingItem ? 'বিজ্ঞপ্তি সম্পাদনা' : 'নতুন বিজ্ঞপ্তি যোগ করুন'}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {editingItem ? 'বিজ্ঞপ্তি সম্পাদনা করুন' : 'নতুন যাচাইকৃত বিজ্ঞপ্তি যোগ করুন'}
                </h2>
                <p className="text-xs text-rose-200/75 mt-0.5">
                  কেবল অফিসিয়াল সরকারি বা প্রতিষ্ঠানের লিংকসহ বিজ্ঞপ্তি প্রকাশ করুন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="বন্ধ করুন"
                className="min-h-[38px] min-w-[38px] rounded-xl red-icon-btn text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                  বিজ্ঞপ্তির শিরোনাম *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="যেমন: ২০২৬ সালের নতুন সরকারি নিয়োগ বিজ্ঞপ্তি"
                  className="ob-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    প্রতিষ্ঠান / মন্ত্রণালয়ের নাম *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.organization}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, organization: e.target.value }))
                    }
                    placeholder="যেমন: বাংলাদেশ সরকারি কর্ম কমিশন"
                    className="ob-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    সুযোগের ধরন *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        category: e.target.value as OpportunityCategory,
                      }))
                    }
                    className="ob-select"
                  >
                    {CATEGORY_OPTIONS.map((key) => (
                      <option key={key} value={key}>
                        {OPPORTUNITY_CATEGORY_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    জেলা
                  </label>
                  <select
                    value={form.district}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, district: e.target.value }))
                    }
                    className="ob-select"
                  >
                    {BD_DISTRICTS.filter((d) => d !== 'সব জেলা').map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    শিক্ষাগত যোগ্যতা
                  </label>
                  <select
                    value={form.qualification}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, qualification: e.target.value }))
                    }
                    className="ob-select"
                  >
                    {OPPORTUNITY_QUALIFICATIONS.filter((q) => q !== 'সব যোগ্যতা').map(
                      (q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    অফিসিয়াল আবেদন লিংক (URL) *
                  </label>
                  <input
                    type="url"
                    required
                    value={form.officialUrl}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, officialUrl: e.target.value }))
                    }
                    placeholder="https://example.gov.bd/notice"
                    className="ob-input"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                    আবেদনের শেষ তারিখ (ঐচ্ছিক)
                  </label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, deadline: e.target.value }))
                    }
                    className="ob-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-rose-100/90 mb-1">
                  সংক্ষিপ্ত বিবরণ ও নির্দেশনা
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="পদসংখ্যা, আবেদন প্রক্রিয়া বা গুরুত্বপূর্ণ শর্ত সংক্ষেপে লিখুন..."
                  className="ob-input py-2.5"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-emerald-100/95 bg-emerald-950/45 border border-emerald-400/30 rounded-xl p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.verifiedSource}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, verifiedSource: e.target.checked }))
                  }
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  আমি নিশ্চিত করছি যে এই বিজ্ঞপ্তি ও লিংকটি একটি যাচাইকৃত সরকারি বা প্রতিষ্ঠানের অফিসিয়াল উৎস থেকে নেওয়া হয়েছে।
                </span>
              </label>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-950/90 border border-red-400/60 px-3 py-2 text-xs text-rose-100"
                >
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] px-4 rounded-xl red-icon-btn text-xs font-semibold text-white cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-5 rounded-xl red-glow-btn shimmer-surface text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'সংরক্ষণ হচ্ছে...'
                    : editingItem
                    ? 'আপডেট করুন'
                    : 'প্রকাশ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
