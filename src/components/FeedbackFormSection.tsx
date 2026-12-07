import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, CheckCircle2, EyeOff, Lock, Send } from 'lucide-react';
import { submitEventFeedback } from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  FEEDBACK_LIMITS,
  validateFeedbackInput,
  type FeedbackFormInput,
} from '../utils/feedback';
import type { ValidationErrors } from '../utils/validation';
import { evaluateSuggestionSpamGuard } from '../utils/spamGuard';
import { useToast } from '../context/ToastContext';
import { StarRatingInput } from './StarRatingInput';

interface FeedbackFormSectionProps {
  id?: string;
  headingAs?: 'h1' | 'h2';
  standalone?: boolean;
}

interface SubmittedReceipt {
  id: string;
  overallRating: number;
  organizationRating: number;
  learningRating: number;
  isAnonymous: boolean;
}

const INITIAL_FORM: FeedbackFormInput = {
  overallRating: 0,
  organizationRating: 0,
  learningRating: 0,
  likedMost: '',
  shouldImprove: '',
  additionalSuggestions: '',
  isAnonymous: false,
  name: '',
  teamName: '',
};

export function FeedbackFormSection({
  id = 'event-feedback',
  headingAs = 'h2',
  standalone = false,
}: FeedbackFormSectionProps) {
  const { showToast } = useToast();

  const [form, setForm] = useState<FeedbackFormInput>(INITIAL_FORM);
  const [honeypot, setHoneypot] = useState('');
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmittedAt, setLastSubmittedAt] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);

  const VALIDATION_BANNER = 'Please complete the highlighted required fields before submitting.';

  const clearFieldError = (field: keyof FeedbackFormInput) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        if (Object.keys(next).length === 0 && submitError === VALIDATION_BANNER) {
          setSubmitError(null);
        }
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validation = validateFeedbackInput(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      setSubmitError(VALIDATION_BANNER);
      return;
    }

    const spam = evaluateSuggestionSpamGuard({
      honeypot,
      lastSubmittedAtMs: lastSubmittedAt,
    });

    if (!spam.allowed) {
      if (spam.reason === 'honeypot') {
        setReceipt({
          id: 'received',
          overallRating: form.overallRating,
          organizationRating: form.organizationRating,
          learningRating: form.learningRating,
          isAnonymous: form.isAnonymous,
        });
        return;
      }
      setSubmitError(
        `Please wait ${spam.retryAfterSeconds} seconds before submitting another feedback response.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload: FeedbackFormInput = {
        ...form,
        name: form.isAnonymous ? '' : form.name,
        teamName: form.isAnonymous ? '' : form.teamName,
      };
      const result = await submitEventFeedback(payload);
      setLastSubmittedAt(Date.now());
      setReceipt({
        id: result.id,
        overallRating: payload.overallRating,
        organizationRating: payload.organizationRating,
        learningRating: payload.learningRating,
        isAnonymous: payload.isAnonymous || (!payload.name.trim() && !payload.teamName.trim()),
      });
      setForm(INITIAL_FORM);
      setErrors({});
      showToast('Thank you — your event feedback has been submitted privately.', 'success');
    } catch (err) {
      const friendly = extractFriendlyErrorMessage(
        err,
        'Unable to save your feedback right now. Please try again shortly.'
      );
      setSubmitError(friendly);
      showToast(friendly, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetReceipt = () => {
    setReceipt(null);
    setSubmitError(null);
    setErrors({});
  };

  const HeadingTag = headingAs;

  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={
        standalone
          ? 'mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16'
          : 'relative overflow-hidden py-16 lg:py-20 border-b border-white/[0.08] bg-[#040406] scroll-mt-32'
      }
    >
      {!standalone && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 right-0 h-[360px] w-[520px] rounded-full bg-[#A855F7]/[0.06] blur-[130px]"
        />
      )}

      <div className={standalone ? '' : 'relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8'}>
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Guidance Column */}
          <div className="lg:col-span-4 min-w-0 space-y-6">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#A855F7]">
                Participant Survey · Private
              </p>
              <HeadingTag
                id={`${id}-heading`}
                className={
                  standalone
                    ? 'text-3xl sm:text-4xl font-bold tracking-tight text-white'
                    : 'text-2xl sm:text-3xl font-bold tracking-tight text-white'
                }
              >
                Share your event feedback
              </HeadingTag>
              <p className="text-sm sm:text-[15px] leading-relaxed text-zinc-400">
                Rate your overall experience, organization, and hands-on learning from PromptPixel
                2.0. Honest responses directly shape our upcoming AWS Student Builder Group
                sessions.
              </p>
            </div>

            <div className="border-t border-white/[0.08] pt-5 space-y-3 text-xs text-zinc-400">
              <div className="flex items-center gap-2 font-medium text-zinc-200">
                <Lock className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                <span>Restricted to event administrators</span>
              </div>
              <p className="leading-relaxed">
                Feedback entries are write-only for attendees. Other participants cannot read or
                browse responses — only verified organizers can review them inside the protected
                Admin Dashboard.
              </p>
              <dl className="space-y-2 pt-2 text-xs">
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                  <dt className="text-zinc-500">Time to complete</dt>
                  <dd className="text-zinc-200">About 1 minute</dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                  <dt className="text-zinc-500">Privacy</dt>
                  <dd className="text-zinc-200">Optional anonymity</dd>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                  <dt className="text-zinc-500">Rating scale</dt>
                  <dd className="font-mono tabular-nums text-zinc-200">1–5 stars</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-8 min-w-0">
            {receipt ? (
              <div
                role="status"
                aria-live="polite"
                className="glass-panel rounded-xl !border-emerald-500/35 p-6 sm:p-10 space-y-6"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                  <h3 className="text-2xl font-bold tracking-tight text-white">
                    Thank you for your feedback
                  </h3>
                  <p className="text-sm leading-relaxed text-zinc-300 max-w-lg">
                    Your response has been saved securely and privately for the AWS Student Builder
                    Group organizing team to review.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-y border-white/[0.08] py-4 text-xs text-zinc-300 tabular-nums">
                  <span>
                    Overall: <strong className="text-white">{receipt.overallRating}/5</strong>
                  </span>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span>
                    Organization:{' '}
                    <strong className="text-white">{receipt.organizationRating}/5</strong>
                  </span>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span>
                    Learning: <strong className="text-white">{receipt.learningRating}/5</strong>
                  </span>
                  <span className="text-zinc-600" aria-hidden="true">·</span>
                  <span className="text-purple-300">
                    {receipt.isAnonymous ? 'Submitted anonymously' : 'Identity attached'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="font-mono text-xs text-zinc-500 break-all">
                    Reference ID: {receipt.id}
                  </p>
                  <button
                    type="button"
                    onClick={handleResetReceipt}
                    className="glass-nav-item inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0"
                  >
                    Submit another response
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSubmit(e)}
                noValidate
                aria-label="Event feedback form"
                className="glass-panel rounded-xl p-5 sm:p-8 space-y-7"
              >
                {/* Hidden honeypot for automated spam protection */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor={`${id}-website`}>Leave this field empty</label>
                  <input
                    id={`${id}-website`}
                    type="text"
                    name="website"
                    autoComplete="off"
                    tabIndex={-1}
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
                  >
                    <AlertCircle
                      className="h-4 w-4 shrink-0 mt-0.5 text-rose-400"
                      aria-hidden="true"
                    />
                    <span>{submitError}</span>
                  </div>
                )}

                {/* Part 1: Star Ratings */}
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-white">Event ratings</h3>
                    <span className="text-xs text-zinc-500">Required</span>
                  </div>

                  <div className="divide-y divide-white/[0.06]">
                    <div className="pb-4">
                      <StarRatingInput
                        id={`${id}-overall`}
                        label="Overall experience"
                        hint="How was the event as a whole?"
                        value={form.overallRating}
                        onChange={(rating) => {
                          setForm((prev) => ({ ...prev, overallRating: rating }));
                          clearFieldError('overallRating');
                        }}
                        error={errors.overallRating}
                        disabled={submitting}
                      />
                    </div>

                    <div className="py-4">
                      <StarRatingInput
                        id={`${id}-organization`}
                        label="Event organization"
                        hint="Scheduling, venue, rounds pacing, and communication."
                        value={form.organizationRating}
                        onChange={(rating) => {
                          setForm((prev) => ({ ...prev, organizationRating: rating }));
                          clearFieldError('organizationRating');
                        }}
                        error={errors.organizationRating}
                        disabled={submitting}
                      />
                    </div>

                    <div className="pt-4">
                      <StarRatingInput
                        id={`${id}-learning`}
                        label="Learning experience"
                        hint="Depth of prompt engineering, mentoring, and takeaways."
                        value={form.learningRating}
                        onChange={(rating) => {
                          setForm((prev) => ({ ...prev, learningRating: rating }));
                          clearFieldError('learningRating');
                        }}
                        error={errors.learningRating}
                        disabled={submitting}
                      />
                    </div>
                  </div>
                </div>

                {/* Part 2: Written Reflections */}
                <div className="border-t border-white/[0.08] pt-6 space-y-5">
                  <div className="grid gap-5 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`${id}-liked`}
                          className="block text-sm font-medium text-zinc-100"
                        >
                          What did you like most? <span className="text-[#A855F7]">*</span>
                        </label>
                        <span className="font-mono tabular-nums text-xs text-zinc-500">
                          {form.likedMost.length}/{FEEDBACK_LIMITS.likedMostMax}
                        </span>
                      </div>
                      <textarea
                        id={`${id}-liked`}
                        rows={4}
                        required
                        maxLength={FEEDBACK_LIMITS.likedMostMax}
                        value={form.likedMost}
                        disabled={submitting}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, likedMost: e.target.value }));
                          clearFieldError('likedMost');
                        }}
                        aria-invalid={Boolean(errors.likedMost)}
                        aria-describedby={errors.likedMost ? `${id}-liked-error` : undefined}
                        placeholder="Highlight rounds, mentoring, challenge statements, or standout moments…"
                        className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none resize-y disabled:opacity-60"
                      />
                      {errors.likedMost && (
                        <p id={`${id}-liked-error`} role="alert" className="text-xs text-rose-400">
                          {errors.likedMost}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`${id}-improve`}
                          className="block text-sm font-medium text-zinc-100"
                        >
                          What should we improve? <span className="text-[#A855F7]">*</span>
                        </label>
                        <span className="font-mono tabular-nums text-xs text-zinc-500">
                          {form.shouldImprove.length}/{FEEDBACK_LIMITS.shouldImproveMax}
                        </span>
                      </div>
                      <textarea
                        id={`${id}-improve`}
                        rows={4}
                        required
                        maxLength={FEEDBACK_LIMITS.shouldImproveMax}
                        value={form.shouldImprove}
                        disabled={submitting}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, shouldImprove: e.target.value }));
                          clearFieldError('shouldImprove');
                        }}
                        aria-invalid={Boolean(errors.shouldImprove)}
                        aria-describedby={errors.shouldImprove ? `${id}-improve-error` : undefined}
                        placeholder="Share constructive notes on timing, logistics, judging clarity, or setup…"
                        className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none resize-y disabled:opacity-60"
                      />
                      {errors.shouldImprove && (
                        <p id={`${id}-improve-error`} role="alert" className="text-xs text-rose-400">
                          {errors.shouldImprove}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`${id}-additional`}
                        className="block text-sm font-medium text-zinc-100"
                      >
                        Additional suggestions{' '}
                        <span className="text-xs font-normal text-zinc-500">(optional)</span>
                      </label>
                      <span className="font-mono tabular-nums text-xs text-zinc-500">
                        {form.additionalSuggestions.length}/
                        {FEEDBACK_LIMITS.additionalSuggestionsMax}
                      </span>
                    </div>
                    <textarea
                      id={`${id}-additional`}
                      rows={3}
                      maxLength={FEEDBACK_LIMITS.additionalSuggestionsMax}
                      value={form.additionalSuggestions}
                      disabled={submitting}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, additionalSuggestions: e.target.value }));
                        clearFieldError('additionalSuggestions');
                      }}
                      aria-invalid={Boolean(errors.additionalSuggestions)}
                      placeholder="Topics, AWS workshops, or competition formats you want to see next…"
                      className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none resize-y disabled:opacity-60"
                    />
                    {errors.additionalSuggestions && (
                      <p role="alert" className="text-xs text-rose-400">
                        {errors.additionalSuggestions}
                      </p>
                    )}
                  </div>
                </div>

                {/* Part 3: Anonymous Toggle & Optional Identity */}
                <div className="border-t border-white/[0.08] pt-6 space-y-4">
                  <label
                    htmlFor={`${id}-anonymous`}
                    className="flex cursor-pointer items-start gap-3 select-none"
                  >
                    <span className="relative mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center">
                      <input
                        id={`${id}-anonymous`}
                        type="checkbox"
                        checked={form.isAnonymous}
                        disabled={submitting}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setForm((prev) => ({
                            ...prev,
                            isAnonymous: checked,
                            ...(checked ? { name: '', teamName: '' } : {}),
                          }));
                          if (checked) {
                            clearFieldError('name');
                            clearFieldError('teamName');
                          }
                        }}
                        className="peer h-5 w-5 cursor-pointer appearance-none rounded border border-white/25 bg-[#040406] transition-colors checked:border-[#A855F7] checked:bg-[#9333EA] hover:border-white/40 focus-visible:outline-2 focus-visible:outline-[#A855F7] disabled:opacity-50"
                      />
                      <Check
                        className="pointer-events-none absolute h-3.5 w-3.5 text-white opacity-0 transition-opacity peer-checked:opacity-100"
                        strokeWidth={3}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="text-sm leading-snug">
                      <span className="font-medium text-white">Submit feedback anonymously</span>
                      <span className="block mt-0.5 text-xs text-zinc-400">
                        When enabled, no name or team identifier is transmitted or stored.
                      </span>
                    </span>
                  </label>

                  {form.isAnonymous ? (
                    <div className="flex items-center gap-2 text-xs text-purple-300/90 pl-8">
                      <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Anonymous mode active — only your ratings and written comments will be saved.
                      </span>
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 pt-1">
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`${id}-name`}
                          className="block text-sm font-medium text-zinc-200"
                        >
                          Your name{' '}
                          <span className="text-xs font-normal text-zinc-500">(optional)</span>
                        </label>
                        <input
                          id={`${id}-name`}
                          type="text"
                          maxLength={FEEDBACK_LIMITS.nameMax}
                          value={form.name}
                          disabled={submitting}
                          onChange={(e) => {
                            setForm((prev) => ({ ...prev, name: e.target.value }));
                            clearFieldError('name');
                          }}
                          placeholder="e.g., Aarav Verma"
                          className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none disabled:opacity-60"
                        />
                        {errors.name && (
                          <p role="alert" className="text-xs text-rose-400">
                            {errors.name}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor={`${id}-team`}
                          className="block text-sm font-medium text-zinc-200"
                        >
                          Team name{' '}
                          <span className="text-xs font-normal text-zinc-500">(optional)</span>
                        </label>
                        <input
                          id={`${id}-team`}
                          type="text"
                          maxLength={FEEDBACK_LIMITS.teamNameMax}
                          value={form.teamName}
                          disabled={submitting}
                          onChange={(e) => {
                            setForm((prev) => ({ ...prev, teamName: e.target.value }));
                            clearFieldError('teamName');
                          }}
                          placeholder="e.g., Nimbus Pulse"
                          className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#A855F7] focus:outline-none disabled:opacity-60"
                        />
                        {errors.teamName && (
                          <p role="alert" className="text-xs text-rose-400">
                            {errors.teamName}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
                  <p className="text-xs text-zinc-500">
                    Protected by private write-only submission · 1 response per 30s
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9333EA] px-6 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {submitting ? 'Submitting…' : 'Submit Feedback'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
