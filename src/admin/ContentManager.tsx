import { useEffect, useState, type FormEvent } from 'react';
import { Megaphone, Pencil, Pin, Plus, Save, Trash2 } from 'lucide-react';
import {
  ANNOUNCEMENT_CATEGORIES,
  type Announcement,
  type AnnouncementCategory,
  type EventConfig,
  type EventHighlight,
} from '../types';
import {
  createAnnouncement,
  deleteAnnouncement,
  saveEventConfig,
  updateAnnouncement,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  parseHighlight,
  SCHEMA_LIMITS,
  serializeHighlight,
  validateAnnouncementInput,
  type ValidationErrors,
} from '../utils/validation';
import { isSafeAssetOrExternalUrl } from '../utils/url';
import { formatRelativeTime } from '../utils/countdown';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { useToast } from '../context/ToastContext';

interface ContentManagerProps {
  eventConfig: EventConfig;
  announcements: Announcement[];
  onChanged: () => Promise<void>;
}

const EMPTY_ANN = {
  title: '',
  body: '',
  category: 'General' as AnnouncementCategory,
  pinned: false,
  published: true,
  authorName: 'Event Organizers',
};

export function ContentManager({ eventConfig, announcements, onChanged }: ContentManagerProps) {
  const { showToast } = useToast();
  const [savingContent, setSavingContent] = useState(false);

  const [headline, setHeadline] = useState(eventConfig.headline);
  const [description, setDescription] = useState(eventConfig.description);
  const [winnerIntro, setWinnerIntro] = useState(eventConfig.winnerIntro);
  const [highlights, setHighlights] = useState<EventHighlight[]>(() =>
    eventConfig.highlights.length > 0
      ? eventConfig.highlights.map(parseHighlight)
      : [{ metric: '', label: '', detail: '' }]
  );

  const [contactEmail, setContactEmail] = useState(eventConfig.contactEmail);
  const [contactPhone, setContactPhone] = useState(eventConfig.contactPhone);
  const [socialGithub, setSocialGithub] = useState(eventConfig.socialGithub);
  const [socialLinkedin, setSocialLinkedin] = useState(eventConfig.socialLinkedin);
  const [socialDiscord, setSocialDiscord] = useState(eventConfig.socialDiscord);
  const [socialInstagram, setSocialInstagram] = useState(eventConfig.socialInstagram);
  const [socialYoutube, setSocialYoutube] = useState(eventConfig.socialYoutube);
  const [socialBuilderCenter, setSocialBuilderCenter] = useState(eventConfig.socialBuilderCenter);

  // Announcements modal state
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annForm, setAnnForm] = useState(EMPTY_ANN);
  const [annErrors, setAnnErrors] = useState<ValidationErrors>({});
  const [savingAnn, setSavingAnn] = useState(false);
  const [deletingAnn, setDeletingAnn] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setHeadline(eventConfig.headline);
    setDescription(eventConfig.description);
    setWinnerIntro(eventConfig.winnerIntro);
    setHighlights(
      eventConfig.highlights.length > 0
        ? eventConfig.highlights.map(parseHighlight)
        : [{ metric: '', label: '', detail: '' }]
    );
    setContactEmail(eventConfig.contactEmail);
    setContactPhone(eventConfig.contactPhone);
    setSocialGithub(eventConfig.socialGithub);
    setSocialLinkedin(eventConfig.socialLinkedin);
    setSocialDiscord(eventConfig.socialDiscord);
    setSocialInstagram(eventConfig.socialInstagram);
    setSocialYoutube(eventConfig.socialYoutube);
    setSocialBuilderCenter(eventConfig.socialBuilderCenter);
  }, [eventConfig]);

  const updateHighlight = (idx: number, field: keyof EventHighlight, val: string) => {
    setHighlights((prev) => prev.map((h, i) => (i === idx ? { ...h, [field]: val } : h)));
  };

  const handleSaveSiteContent = async (e: FormEvent) => {
    e.preventDefault();
    if (headline.trim().length < 2) {
      showToast('Homepage headline must be at least 2 characters.', 'error');
      return;
    }
    const socials = [
      socialGithub,
      socialLinkedin,
      socialDiscord,
      socialInstagram,
      socialYoutube,
      socialBuilderCenter,
    ];
    if (socials.some((u) => u.trim() && !isSafeAssetOrExternalUrl(u))) {
      showToast('Social links must start with https://', 'error');
      return;
    }

    setSavingContent(true);
    try {
      const serialized = highlights
        .filter((h) => h.metric.trim() || h.label.trim())
        .slice(0, 6)
        .map(serializeHighlight);

      await saveEventConfig({
        ...eventConfig,
        headline: headline.trim(),
        description: description.trim(),
        winnerIntro: winnerIntro.trim(),
        highlights: serialized,
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim(),
        socialGithub: socialGithub.trim(),
        socialLinkedin: socialLinkedin.trim(),
        socialDiscord: socialDiscord.trim(),
        socialInstagram: socialInstagram.trim(),
        socialYoutube: socialYoutube.trim(),
        socialBuilderCenter: socialBuilderCenter.trim(),
      });
      showToast('Website content & social links saved live.', 'success');
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save website content.'), 'error');
    } finally {
      setSavingContent(false);
    }
  };

  const openCreateAnn = () => {
    setEditingAnn(null);
    setAnnForm(EMPTY_ANN);
    setAnnErrors({});
    setAnnModalOpen(true);
  };

  const openEditAnn = (ann: Announcement) => {
    setEditingAnn(ann);
    setAnnForm({
      title: ann.title,
      body: ann.body,
      category: ann.category,
      pinned: ann.pinned,
      published: ann.published,
      authorName: ann.authorName,
    });
    setAnnErrors({});
    setAnnModalOpen(true);
  };

  const handleSaveAnn = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateAnnouncementInput(annForm);
    setAnnErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSavingAnn(true);
    try {
      if (editingAnn) {
        await updateAnnouncement(editingAnn.id, annForm);
        showToast('Announcement updated.', 'success');
      } else {
        await createAnnouncement(annForm);
        showToast('Announcement published to live feed.', 'success');
      }
      setAnnModalOpen(false);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save announcement.'), 'error');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnn = async () => {
    if (!deletingAnn) return;
    setDeleting(true);
    try {
      await deleteAnnouncement(deletingAnn.id, deletingAnn.title);
      showToast('Announcement deleted.', 'success');
      setDeletingAnn(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete announcement.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-10">
      {/* Live Announcements Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Live Announcements</h2>
            <p className="mt-1 text-sm text-slate-400">
              Broadcast real-time schedule reminders, judging checkpoints, and urgent notices.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateAnn}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Announcement
          </button>
        </div>

        {announcements.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-8 text-center text-sm text-slate-400">
            <Megaphone className="mx-auto mb-2 h-6 w-6 text-slate-500" aria-hidden="true" />
            No announcements posted yet.
          </div>
        ) : (
          <div className="divide-y divide-white/8 rounded-xl border border-white/8 bg-[#0a0a0e]">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 p-5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    {ann.pinned && (
                      <span className="inline-flex items-center gap-1 text-[#A855F7] font-medium">
                        <Pin className="h-3 w-3" aria-hidden="true" />
                        Pinned
                      </span>
                    )}
                    <span className="text-slate-200">{ann.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={ann.published ? 'text-emerald-400' : 'text-purple-300'}>
                      {ann.published ? 'Published' : 'Draft'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatRelativeTime(ann.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{ann.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-300">{ann.body}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAnn(ann)}
                    aria-label={`Edit announcement ${ann.title}`}
                    className="rounded-lg p-2 text-slate-300 hover:bg-white/8 hover:text-white"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingAnn(ann)}
                    aria-label={`Delete announcement ${ann.title}`}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Homepage Copy, Highlights, Contact & Social Links */}
      <form onSubmit={(e) => void handleSaveSiteContent(e)} className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-white">Homepage Copy, Contact & Socials</h2>
          <p className="mt-1 text-sm text-slate-400">
            Update public text blocks, highlight metrics, and footer links without touching code.
          </p>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="cm-headline" className="block text-xs font-medium text-slate-300">
              Homepage Hero Headline *
            </label>
            <input
              id="cm-headline"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.eventHeadlineMax}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cm-desc" className="block text-xs font-medium text-slate-300">
              Event Description
            </label>
            <textarea
              id="cm-desc"
              rows={3}
              maxLength={SCHEMA_LIMITS.eventDescriptionMax}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cm-win-intro" className="block text-xs font-medium text-slate-300">
              Winners Page Intro Copy
            </label>
            <textarea
              id="cm-win-intro"
              rows={2}
              maxLength={SCHEMA_LIMITS.winnerIntroMax}
              value={winnerIntro}
              onChange={(e) => setWinnerIntro(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        {/* Event Highlights Strip Editor */}
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Event Highlights Strip (up to 4 shown)</h3>
            {highlights.length < 4 && (
              <button
                type="button"
                onClick={() =>
                  setHighlights((prev) => [...prev, { metric: '', label: '', detail: '' }])
                }
                className="text-xs font-semibold text-[#A855F7] hover:text-[#C084FC]"
              >
                + Add highlight
              </button>
            )}
          </div>
          <div className="space-y-3">
            {highlights.map((h, idx) => (
              <div key={idx} className="grid gap-3 sm:grid-cols-12">
                <input
                  type="text"
                  value={h.metric}
                  onChange={(e) => updateHighlight(idx, 'metric', e.target.value)}
                  placeholder="36 hrs"
                  aria-label={`Highlight ${idx + 1} metric`}
                  className="sm:col-span-2 rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
                />
                <input
                  type="text"
                  value={h.label}
                  onChange={(e) => updateHighlight(idx, 'label', e.target.value)}
                  placeholder="Build Sprint"
                  aria-label={`Highlight ${idx + 1} label`}
                  className="sm:col-span-4 rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
                <input
                  type="text"
                  value={h.detail}
                  onChange={(e) => updateHighlight(idx, 'detail', e.target.value)}
                  placeholder="Short description…"
                  aria-label={`Highlight ${idx + 1} detail`}
                  className="sm:col-span-6 rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Contact & Social Links */}
        <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5">
          <h3 className="text-sm font-semibold text-white">Contact & Social Links</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="cm-email" className="block text-xs font-medium text-slate-300">
                Contact Email
              </label>
              <input
                id="cm-email"
                type="email"
                maxLength={120}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cm-phone" className="block text-xs font-medium text-slate-300">
                Contact Phone
              </label>
              <input
                id="cm-phone"
                type="text"
                maxLength={40}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cm-ig" className="block text-xs font-medium text-slate-300">
                Instagram URL (https://)
              </label>
              <input
                id="cm-ig"
                type="url"
                maxLength={300}
                value={socialInstagram}
                onChange={(e) => setSocialInstagram(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cm-li" className="block text-xs font-medium text-slate-300">
                LinkedIn URL (https://)
              </label>
              <input
                id="cm-li"
                type="url"
                maxLength={300}
                value={socialLinkedin}
                onChange={(e) => setSocialLinkedin(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cm-yt" className="block text-xs font-medium text-slate-300">
                YouTube URL (https://)
              </label>
              <input
                id="cm-yt"
                type="url"
                maxLength={300}
                value={socialYoutube}
                onChange={(e) => setSocialYoutube(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="cm-awsbc" className="block text-xs font-medium text-slate-300">
                AWS Builder Centre URL (https://)
              </label>
              <input
                id="cm-awsbc"
                type="url"
                maxLength={300}
                value={socialBuilderCenter}
                onChange={(e) => setSocialBuilderCenter(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingContent}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {savingContent ? 'Saving…' : 'Save Website Content'}
          </button>
        </div>
      </form>

      {/* Announcement Modal */}
      <Modal
        open={annModalOpen}
        onClose={() => !savingAnn && setAnnModalOpen(false)}
        title={editingAnn ? 'Edit Announcement' : 'Post Announcement'}
      >
        <form onSubmit={(e) => void handleSaveAnn(e)} noValidate className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="ann-title" className="block text-xs font-medium text-slate-300">
              Headline *
            </label>
            <input
              id="ann-title"
              type="text"
              maxLength={SCHEMA_LIMITS.announcementTitleMax}
              value={annForm.title}
              onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
            {annErrors.title && <p className="text-xs text-rose-400">{annErrors.title}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="ann-cat" className="block text-xs font-medium text-slate-300">
                Category *
              </label>
              <select
                id="ann-cat"
                value={annForm.category}
                onChange={(e) =>
                  setAnnForm({ ...annForm, category: e.target.value as AnnouncementCategory })
                }
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                {ANNOUNCEMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="ann-author" className="block text-xs font-medium text-slate-300">
                Posted By
              </label>
              <input
                id="ann-author"
                type="text"
                maxLength={80}
                value={annForm.authorName}
                onChange={(e) => setAnnForm({ ...annForm, authorName: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="ann-body" className="block text-xs font-medium text-slate-300">
              Message *
            </label>
            <textarea
              id="ann-body"
              rows={4}
              maxLength={SCHEMA_LIMITS.announcementBodyMax}
              value={annForm.body}
              onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
            {annErrors.body && <p className="text-xs text-rose-400">{annErrors.body}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={annForm.published}
                onChange={(e) => setAnnForm({ ...annForm, published: e.target.checked })}
                className="h-4 w-4 accent-[#A855F7]"
              />
              Publish immediately
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={annForm.pinned}
                onChange={(e) => setAnnForm({ ...annForm, pinned: e.target.checked })}
                className="h-4 w-4 accent-[#A855F7]"
              />
              Pin to top
            </label>
          </div>

          <div className="flex justify-end gap-3 border-t border-white/8 pt-4">
            <button
              type="button"
              onClick={() => setAnnModalOpen(false)}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm text-slate-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAnn}
              className="rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7]"
            >
              {savingAnn ? 'Saving…' : editingAnn ? 'Update Announcement' : 'Post Announcement'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingAnn)}
        title="Delete announcement"
        message={
          deletingAnn
            ? `Remove announcement "${deletingAnn.title}" from the live feed?`
            : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={() => void handleDeleteAnn()}
        onCancel={() => setDeletingAnn(null)}
      />
    </div>
  );
}
