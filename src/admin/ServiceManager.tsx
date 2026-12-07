import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  SERVICE_CATEGORIES,
  SERVICE_ICON_OPTIONS,
  type ServiceActivity,
  type ServiceCategory,
} from '../types';
import {
  createServiceActivity,
  deleteServiceActivity,
  updateServiceActivity,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { SCHEMA_LIMITS, validateServiceInput, type ValidationErrors } from '../utils/validation';
import { ServiceIcon } from '../components/ServiceIcon';
import { SafeImage } from '../components/SafeImage';
import { Modal } from '../components/Modal';
import { ConfirmModal } from '../components/ConfirmModal';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface ServiceManagerProps {
  services: ServiceActivity[];
  onChanged: () => Promise<void>;
}

const EMPTY_SERVICE = {
  title: '',
  category: 'Workshop' as ServiceCategory,
  description: '',
  schedule: '',
  location: '',
  speaker: '',
  iconName: 'cloud',
  imageUrl: '',
  capacity: '',
  published: true,
  displayOrder: 1,
};

export function ServiceManager({ services, onChanged }: ServiceManagerProps) {
  const { showToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceActivity | null>(null);
  const [form, setForm] = useState(EMPTY_SERVICE);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);

  const [deletingSvc, setDeletingSvc] = useState<ServiceActivity | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...EMPTY_SERVICE, displayOrder: services.length + 1 });
    setErrors({});
    setModalOpen(true);
  };

  const openEdit = (svc: ServiceActivity) => {
    setEditing(svc);
    setForm({
      title: svc.title,
      category: svc.category,
      description: svc.description,
      schedule: svc.schedule,
      location: svc.location,
      speaker: svc.speaker,
      iconName: svc.iconName || 'cloud',
      imageUrl: svc.imageUrl,
      capacity: svc.capacity,
      published: svc.published,
      displayOrder: svc.displayOrder,
    });
    setErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateServiceInput(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSaving(true);
    try {
      if (editing) {
        await updateServiceActivity(editing.id, form);
        showToast(`Updated "${form.title}".`, 'success');
      } else {
        await createServiceActivity(form);
        showToast(`Added "${form.title}".`, 'success');
      }
      setModalOpen(false);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save activity.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (svc: ServiceActivity) => {
    setTogglingId(svc.id);
    try {
      await updateServiceActivity(svc.id, {
        title: svc.title,
        category: svc.category,
        description: svc.description,
        schedule: svc.schedule,
        location: svc.location,
        speaker: svc.speaker,
        iconName: svc.iconName,
        imageUrl: svc.imageUrl,
        capacity: svc.capacity,
        published: !svc.published,
        displayOrder: svc.displayOrder,
      });
      showToast(
        !svc.published ? `Published "${svc.title}".` : `Unpublished "${svc.title}".`,
        'info'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update status.'), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deletingSvc) return;
    setDeleting(true);
    try {
      await deleteServiceActivity(deletingSvc.id, deletingSvc.title);
      showToast(`Deleted "${deletingSvc.title}".`, 'success');
      setDeletingSvc(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to delete activity.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">Services & Activities</h2>
          <p className="mt-1 text-sm text-slate-400">
            Manage workshops, competitions, learning sessions, and special cloud activities.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Activity
        </button>
      </div>

      {services.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No activities added yet"
          description="Create workshops, technical competitions, or cloud labs to display on the public Activities page."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg bg-[#9333EA] px-4 py-2 text-sm font-semibold text-white"
            >
              Add First Activity
            </button>
          }
        />
      ) : (
        <div className="grid gap-4">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-white/8 bg-[#0a0a0e] p-5"
            >
              <div className="flex items-start gap-4 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#040406] text-[#A855F7]">
                  <ServiceIcon name={svc.iconName} className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                    <span className="font-mono text-slate-500">#{svc.displayOrder}</span>
                    <span className="text-slate-300">{svc.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className={svc.published ? 'text-emerald-400' : 'text-purple-300'}>
                      {svc.published ? 'Published' : 'Draft'}
                    </span>
                    {svc.schedule && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{svc.schedule}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-white truncate">{svc.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-400 line-clamp-1">{svc.description}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  disabled={togglingId === svc.id}
                  onClick={() => void handleTogglePublish(svc)}
                  aria-label={svc.published ? `Unpublish ${svc.title}` : `Publish ${svc.title}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/6 disabled:opacity-50"
                >
                  {svc.published ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Publish
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(svc)}
                  aria-label={`Edit ${svc.title}`}
                  className="rounded-lg p-2 text-slate-300 hover:bg-white/8 hover:text-white"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeletingSvc(svc)}
                  aria-label={`Delete ${svc.title}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/12 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? `Edit ${editing.title}` : 'Add Service / Activity'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={(e) => void handleSave(e)} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="svc-title" className="block text-xs font-medium text-slate-300">
                Title *
              </label>
              <input
                id="svc-title"
                type="text"
                maxLength={SCHEMA_LIMITS.serviceTitleMax}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Event-Driven Serverless Workshop"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
              {errors.title && <p className="text-xs text-rose-400">{errors.title}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="svc-order" className="block text-xs font-medium text-slate-300">
                Display Order
              </label>
              <input
                id="svc-order"
                type="number"
                min={0}
                max={1000}
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="svc-cat" className="block text-xs font-medium text-slate-300">
                Category *
              </label>
              <select
                id="svc-cat"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="svc-icon" className="block text-xs font-medium text-slate-300">
                Icon
              </label>
              <select
                id="svc-icon"
                value={form.iconName}
                onChange={(e) => setForm({ ...form, iconName: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              >
                {SERVICE_ICON_OPTIONS.map((ic) => (
                  <option key={ic} value={ic}>
                    {ic}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="svc-desc" className="block text-xs font-medium text-slate-300">
              Description *
            </label>
            <textarea
              id="svc-desc"
              rows={3}
              maxLength={SCHEMA_LIMITS.serviceDescriptionMax}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
            {errors.description && <p className="text-xs text-rose-400">{errors.description}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="svc-sched" className="block text-xs font-medium text-slate-300">
                Schedule / Time
              </label>
              <input
                id="svc-sched"
                type="text"
                maxLength={100}
                value={form.schedule}
                onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                placeholder="Day 1 · 10:30 AM – 12:00 PM"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="svc-loc" className="block text-xs font-medium text-slate-300">
                Room / Location
              </label>
              <input
                id="svc-loc"
                type="text"
                maxLength={120}
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Lab Room 204"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="svc-speaker" className="block text-xs font-medium text-slate-300">
                Speaker / Host
              </label>
              <input
                id="svc-speaker"
                type="text"
                maxLength={100}
                value={form.speaker}
                onChange={(e) => setForm({ ...form, speaker: e.target.value })}
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="svc-cap" className="block text-xs font-medium text-slate-300">
                Capacity
              </label>
              <input
                id="svc-cap"
                type="text"
                maxLength={40}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                placeholder="60 seats"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="svc-img" className="block text-xs font-medium text-slate-300">
              Cover Image URL (optional, https:// or /assets/)
            </label>
            <input
              id="svc-img"
              type="url"
              maxLength={SCHEMA_LIMITS.urlMax}
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              placeholder="/assets/aistudio/AWS_banner_e2f49472.jpg"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
            {errors.imageUrl && <p className="text-xs text-rose-400">{errors.imageUrl}</p>}
            {form.imageUrl && !errors.imageUrl && (
              <SafeImage
                src={form.imageUrl}
                alt="Preview"
                className="mt-2 h-28 w-full rounded-lg border border-white/10 object-cover"
              />
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={form.published}
              onChange={(e) => setForm({ ...form, published: e.target.checked })}
              className="h-4 w-4 accent-[#A855F7]"
            />
            Published publicly
          </label>

          <div className="flex justify-end gap-3 border-t border-white/8 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm text-slate-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Activity'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingSvc)}
        title="Delete activity"
        message={
          deletingSvc
            ? `Permanently delete "${deletingSvc.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Activity"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeletingSvc(null)}
      />
    </div>
  );
}
