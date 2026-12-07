import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import type { EventConfig, EventStatus } from '../types';
import { saveEventConfig } from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { toDateTimeLocalValue } from '../utils/countdown';
import { SCHEMA_LIMITS } from '../utils/validation';
import { useToast } from '../context/ToastContext';

interface EventManagerProps {
  eventConfig: EventConfig;
  onSaved: () => void;
}

const STATUS_OPTIONS: Array<{ value: EventStatus; label: string; hint: string }> = [
  { value: 'upcoming', label: 'Upcoming', hint: 'Before check-in and kickoff.' },
  { value: 'live', label: 'Live', hint: 'Active sprint in progress.' },
  { value: 'judging', label: 'Judging', hint: 'Submissions closed; scoring active.' },
  { value: 'completed', label: 'Completed', hint: 'Event concluded and archived.' },
];

export function EventManager({ eventConfig, onSaved }: EventManagerProps) {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState(eventConfig.title);
  const [tagline, setTagline] = useState(eventConfig.tagline);
  const [status, setStatus] = useState<EventStatus>(eventConfig.status);
  const [eventDate, setEventDate] = useState(toDateTimeLocalValue(eventConfig.eventDate));
  const [endDate, setEndDate] = useState(toDateTimeLocalValue(eventConfig.endDate));
  const [venue, setVenue] = useState(eventConfig.venue);
  const [venueDetails, setVenueDetails] = useState(eventConfig.venueDetails);
  const [countdownEnabled, setCountdownEnabled] = useState(eventConfig.countdownEnabled);
  const [countdownTarget, setCountdownTarget] = useState(
    toDateTimeLocalValue(eventConfig.countdownTarget)
  );
  const [countdownLabel, setCountdownLabel] = useState(eventConfig.countdownLabel);

  useEffect(() => {
    setTitle(eventConfig.title);
    setTagline(eventConfig.tagline);
    setStatus(eventConfig.status);
    setEventDate(toDateTimeLocalValue(eventConfig.eventDate));
    setEndDate(toDateTimeLocalValue(eventConfig.endDate));
    setVenue(eventConfig.venue);
    setVenueDetails(eventConfig.venueDetails);
    setCountdownEnabled(eventConfig.countdownEnabled);
    setCountdownTarget(toDateTimeLocalValue(eventConfig.countdownTarget));
    setCountdownLabel(eventConfig.countdownLabel);
  }, [eventConfig]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      showToast('Event title must be at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveEventConfig({
        ...eventConfig,
        title: title.trim(),
        tagline: tagline.trim(),
        status,
        eventDate: eventDate ? new Date(eventDate).toISOString() : '',
        endDate: endDate ? new Date(endDate).toISOString() : '',
        venue: venue.trim(),
        venueDetails: venueDetails.trim(),
        countdownEnabled,
        countdownTarget: countdownTarget ? new Date(countdownTarget).toISOString() : '',
        countdownLabel: countdownLabel.trim(),
      });
      showToast('Event settings updated live.', 'success');
      onSaved();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to save event settings.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-white">Event Management</h2>
        <p className="mt-1 text-sm text-slate-400">
          Update core event metadata, venue details, live status, and the homepage countdown timer.
        </p>
      </div>

      {/* Core Metadata */}
      <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5">
        <h3 className="text-sm font-semibold text-white">General Information</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ev-title" className="block text-xs font-medium text-slate-300">
              Event Brand Name *
            </label>
            <input
              id="ev-title"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.eventTitleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ev-tagline" className="block text-xs font-medium text-slate-300">
              Edition / Tagline
            </label>
            <input
              id="ev-tagline"
              type="text"
              maxLength={SCHEMA_LIMITS.eventTaglineMax}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-300">Event Status</span>
          <div className="grid gap-3 sm:grid-cols-4">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatus(opt.value)}
                aria-pressed={status === opt.value}
                className={`rounded-lg border px-3.5 py-3 text-left transition-colors ${
                  status === opt.value
                    ? 'border-[#A855F7] bg-[#A855F7]/12 text-white'
                    : 'border-white/10 bg-[#040406] text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="text-sm font-semibold">{opt.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-400">{opt.hint}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ev-start" className="block text-xs font-medium text-slate-300">
              Start Date & Time
            </label>
            <input
              id="ev-start"
              type="datetime-local"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white font-mono focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ev-end" className="block text-xs font-medium text-slate-300">
              End Date & Time
            </label>
            <input
              id="ev-end"
              type="datetime-local"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white font-mono focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ev-venue" className="block text-xs font-medium text-slate-300">
              Primary Venue
            </label>
            <input
              id="ev-venue"
              type="text"
              maxLength={SCHEMA_LIMITS.venueMax}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ev-venue-details" className="block text-xs font-medium text-slate-300">
              Check-in / Directions Note
            </label>
            <input
              id="ev-venue-details"
              type="text"
              maxLength={SCHEMA_LIMITS.venueDetailsMax}
              value={venueDetails}
              onChange={(e) => setVenueDetails(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Countdown Settings */}
      <div className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Countdown Timer</h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Shown on the public homepage hero and pending winners state.
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={countdownEnabled}
              onChange={(e) => setCountdownEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#A855F7]"
            />
            <span>Display countdown</span>
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ev-cd-label" className="block text-xs font-medium text-slate-300">
              Countdown Label
            </label>
            <input
              id="ev-cd-label"
              type="text"
              maxLength={80}
              value={countdownLabel}
              onChange={(e) => setCountdownLabel(e.target.value)}
              placeholder="e.g., Submission deadline closes in"
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ev-cd-target" className="block text-xs font-medium text-slate-300">
              Target Date & Time
            </label>
            <input
              id="ev-cd-target"
              type="datetime-local"
              value={countdownTarget}
              onChange={(e) => setCountdownTarget(e.target.value)}
              className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white font-mono focus:border-[#A855F7] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors"
        >
          <Save className="h-4 w-4" aria-hidden="true" />
          {saving ? 'Saving…' : 'Save Event Settings'}
        </button>
      </div>
    </form>
  );
}
