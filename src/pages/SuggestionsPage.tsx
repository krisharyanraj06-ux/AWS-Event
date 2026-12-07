import { useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, Send, AlertCircle } from 'lucide-react';
import { SUGGESTION_CATEGORIES, type SuggestionCategory } from '../types';
import { submitSuggestion } from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import { SCHEMA_LIMITS, validateSuggestionInput, type ValidationErrors } from '../utils/validation';
import { evaluateSuggestionSpamGuard } from '../utils/spamGuard';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function SuggestionsPage() {
  useDocumentTitle('Suggestion Box');
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [category, setCategory] = useState<SuggestionCategory>('Event Experience');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [errors, setErrors] = useState<ValidationErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastSubmittedAt, setLastSubmittedAt] = useState<number | null>(null);
  const [confirmationId, setConfirmationId] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validation = validateSuggestionInput({ name, teamName, category, message });
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }

    const spam = evaluateSuggestionSpamGuard({
      honeypot,
      lastSubmittedAtMs: lastSubmittedAt,
    });

    if (!spam.allowed) {
      if (spam.reason === 'honeypot') {
        // Silently pretend success for automated bots
        setConfirmationId('received');
        return;
      }
      setSubmitError(
        `Please wait ${spam.retryAfterSeconds} seconds before sending another suggestion.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const refId = await submitSuggestion({
        name,
        teamName,
        category,
        message,
      });
      setLastSubmittedAt(Date.now());
      setConfirmationId(refId);
      setName('');
      setTeamName('');
      setMessage('');
      setErrors({});
      showToast('Thank you — your suggestion has been saved privately.', 'success');
    } catch (err) {
      const friendly = extractFriendlyErrorMessage(
        err,
        'Unable to submit your suggestion right now. Please try again shortly.'
      );
      setSubmitError(friendly);
      showToast(friendly, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
      <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
        {/* Left Guidance Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#A855F7]">Participant Feedback</p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Suggestion box
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-300">
              Help us make this event stronger. Share ideas for future cloud labs, request mentor
              support, or report venue logistics issues directly to the organizers.
            </p>
          </div>

          <div className="glass-panel rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
              <Lock className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <span>Private by default</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Submissions are write-only for attendees. Other participants cannot browse, search,
              or view your feedback. Only verified event administrators can review entries inside
              the protected Admin Dashboard.
            </p>
            <dl className="space-y-2 border-t border-white/8 pt-4 text-xs text-slate-300">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Identity</dt>
                <dd>Anonymous friendly</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Rate limit</dt>
                <dd className="tabular-nums">1 submission per 30s</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Character limit</dt>
                <dd className="tabular-nums">
                  {SCHEMA_LIMITS.suggestionMessageMin}–{SCHEMA_LIMITS.suggestionMessageMax} chars
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right Form Column */}
        <div className="lg:col-span-7">
          {confirmationId ? (
            <div
              role="status"
              className="glass-panel rounded-xl !border-emerald-500/35 p-8 sm:p-10 space-y-5"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-white">Suggestion received</h2>
                <p className="text-sm leading-relaxed text-slate-300">
                  Your message has been delivered privately to the AWS Student Builder Group
                  organizing team. Thank you for helping improve the event.
                </p>
                <p className="font-mono text-xs text-slate-400 pt-1">
                  Reference ID: {confirmationId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmationId(null);
                  setSubmitError(null);
                }}
                className="rounded-lg border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
              >
                Send another suggestion
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="glass-panel rounded-xl p-6 sm:p-8 space-y-6"
            >
              {/* Hidden honeypot field for spam protection */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="sug-website">Leave this field empty</label>
                <input
                  id="sug-website"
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
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="sug-name" className="block text-sm font-medium text-slate-200">
                    Your name <span className="text-xs font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="sug-name"
                    type="text"
                    maxLength={SCHEMA_LIMITS.suggestionNameMax}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errors.name) setErrors((prev) => ({ ...prev, name: '' }));
                    }}
                    placeholder="e.g., Priya Nair"
                    className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
                  />
                  {errors.name && (
                    <p className="text-xs text-rose-400" role="alert">
                      {errors.name}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sug-team" className="block text-sm font-medium text-slate-200">
                    Team name <span className="text-xs font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="sug-team"
                    type="text"
                    maxLength={SCHEMA_LIMITS.suggestionTeamMax}
                    value={teamName}
                    onChange={(e) => {
                      setTeamName(e.target.value);
                      if (errors.teamName) setErrors((prev) => ({ ...prev, teamName: '' }));
                    }}
                    placeholder="e.g., Nimbus Pulse"
                    className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
                  />
                  {errors.teamName && (
                    <p className="text-xs text-rose-400" role="alert">
                      {errors.teamName}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="sug-category" className="block text-sm font-medium text-slate-200">
                  Suggestion category <span className="text-[#A855F7]">*</span>
                </label>
                <select
                  id="sug-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SuggestionCategory)}
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                >
                  {SUGGESTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                {errors.category && (
                  <p className="text-xs text-rose-400" role="alert">
                    {errors.category}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="sug-message" className="block text-sm font-medium text-slate-200">
                    Suggestion message <span className="text-[#A855F7]">*</span>
                  </label>
                  <span className="font-mono tabular-nums text-xs text-slate-500">
                    {message.length} / {SCHEMA_LIMITS.suggestionMessageMax}
                  </span>
                </div>
                <textarea
                  id="sug-message"
                  rows={5}
                  required
                  maxLength={SCHEMA_LIMITS.suggestionMessageMax}
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (errors.message) setErrors((prev) => ({ ...prev, message: '' }));
                  }}
                  aria-invalid={Boolean(errors.message)}
                  placeholder="Share specific, constructive feedback or requests for the organizing team…"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3.5 py-2.5 text-sm leading-relaxed text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none resize-y"
                />
                {errors.message && (
                  <p className="text-xs text-rose-400" role="alert">
                    {errors.message}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <p className="text-xs text-slate-400">
                  Leave name blank to stay completely anonymous.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9333EA] px-6 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Submitting…' : 'Submit Suggestion'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
