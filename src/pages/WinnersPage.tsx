import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Award, Calendar, Medal, PartyPopper, Trophy, ArrowRight } from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { ConfettiBurst } from '../components/ConfettiBurst';
import { CountdownTimer } from '../components/CountdownTimer';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { formatDisplayDate } from '../utils/countdown';
import { formatQualifierCount } from '../utils/ranking';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const POSITION_META: Record<
  1 | 2 | 3,
  { label: string; accentClass: string; borderClass: string; orderClass: string; icon: typeof Trophy }
> = {
  1: {
    label: 'First Position',
    accentClass: 'text-[#A855F7]',
    borderClass: 'glass-card !border-[#A855F7]/45',
    orderClass: 'lg:order-2 lg:-mt-4',
    icon: Trophy,
  },
  2: {
    label: 'Second Position',
    accentClass: 'text-zinc-100',
    borderClass: 'glass-card !border-white/15',
    orderClass: 'lg:order-1 lg:mt-4',
    icon: Medal,
  },
  3: {
    label: 'Third Position',
    accentClass: 'text-[#38BDF8]',
    borderClass: 'glass-card !border-[#38BDF8]/30',
    orderClass: 'lg:order-3 lg:mt-6',
    icon: Award,
  },
};

export function WinnersPage() {
  useDocumentTitle('Winner Announcements');
  const {
    eventConfig,
    winners,
    loading,
    hasLiveDatabaseData,
    isShowingSampleData,
    setShowSampleWhenEmpty,
  } = useEventData();

  const [burstKey, setBurstKey] = useState(1);

  const publishedWinners = useMemo(
    () =>
      winners
        .filter((w) => w.published)
        .sort((a, b) => a.position - b.position),
    [winners]
  );

  const isAnnounced = eventConfig.winnersPublished && publishedWinners.length > 0;
  const announcementDate =
    publishedWinners[0]?.announcedDate || eventConfig.winnerAnnouncementDate;

  return (
    <div className="relative">
      <ConfettiBurst active={isAnnounced && !loading} burstKey={burstKey} />

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/8 pb-8">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-400">
              <span className="text-[#A855F7]">
                {isAnnounced ? 'Official Results Published' : 'Awaiting Final Results'}
              </span>
              {announcementDate && isAnnounced && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDisplayDate(announcementDate)}
                  </span>
                </>
              )}
              {isShowingSampleData && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Sample preview</span>
                </>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Winner announcements
            </h1>
            <p className="text-sm sm:text-base text-slate-300">
              {isAnnounced
                ? eventConfig.winnerIntro ||
                  'Congratulations to the top student teams recognized for architectural excellence, resilience, and live demo execution.'
                : 'Judges are reviewing final architecture demos and rubric scores. Results will be published here automatically.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {isAnnounced && (
              <button
                type="button"
                onClick={() => setBurstKey((k) => k + 1)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/10 px-4 py-2 text-xs font-semibold text-[#A855F7] hover:bg-[#A855F7]/18 transition-colors whitespace-nowrap"
              >
                <PartyPopper className="h-4 w-4" aria-hidden="true" />
                Replay celebration
              </button>
            )}
            {!hasLiveDatabaseData && (
              <button
                type="button"
                onClick={() => setShowSampleWhenEmpty(!isShowingSampleData)}
                className="rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/6 transition-colors whitespace-nowrap"
              >
                {isShowingSampleData ? 'Preview pending state' : 'Preview sample winners'}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <CardGridSkeleton count={3} />
        ) : !isAnnounced ? (
          <div className="glass-panel rounded-xl px-6 py-16 sm:px-12 text-center space-y-6">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-[#A855F7]/30 bg-[#A855F7]/10 text-[#A855F7]">
              <Trophy className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="space-y-2 max-w-lg mx-auto">
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                Winners will be announced soon.
              </h2>
              <p className="text-sm leading-relaxed text-slate-400">
                Our judging panel is finalizing scores across all tracks. Keep an eye on the live
                leaderboard for real-time checkpoint standings.
              </p>
            </div>

            {eventConfig.countdownEnabled && (
              <div className="max-w-xl mx-auto pt-2 text-left">
                <CountdownTimer
                  targetIso={eventConfig.countdownTarget}
                  enabled={eventConfig.countdownEnabled}
                  label={eventConfig.countdownLabel}
                />
              </div>
            )}

            <div className="pt-2">
              <Link
                to="/leaderboard"
                className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                View Qualifier Standings
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Podium Grid: 1st center elevated on desktop, 1-2-3 sequential on mobile */}
            <div className="grid gap-6 lg:grid-cols-3 lg:items-start pt-2">
              {publishedWinners.map((winner, index) => {
                const meta = POSITION_META[winner.position];
                const Icon = meta.icon;
                return (
                  <motion.article
                    key={winner.id}
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: winner.position === 1 ? 0.05 : 0.14 + index * 0.06,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`rounded-xl p-7 flex flex-col justify-between ${meta.borderClass} ${meta.orderClass}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className={`inline-flex items-center gap-2 text-xs font-semibold ${meta.accentClass}`}>
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {meta.label}
                        </span>
                        {winner.teamCode && (
                          <span className="font-mono text-xs text-slate-400">{winner.teamCode}</span>
                        )}
                      </div>

                      <h2 className="mt-5 text-2xl font-bold tracking-tight text-white">
                        {winner.teamName}
                      </h2>

                      {winner.projectTitle && (
                        <p className="mt-1.5 text-sm font-medium text-slate-200">
                          {winner.projectTitle}
                        </p>
                      )}

                      {winner.track && (
                        <p className="mt-1 text-xs text-slate-400">Track: {winner.track}</p>
                      )}

                      <div className="mt-5 border-y border-white/8 py-4 flex items-baseline justify-between gap-3">
                        <span className="text-xs text-zinc-400">Qualifier Record</span>
                        <span className={`font-mono tabular-nums text-xl font-bold ${meta.accentClass}`}>
                          {formatQualifierCount(winner.score)}
                        </span>
                      </div>

                      <p className="mt-5 text-sm leading-relaxed text-slate-300">
                        {winner.description}
                      </p>

                      {winner.prize && (
                        <p className="mt-4 text-xs font-medium text-slate-200">
                          Award: <span className="text-slate-300 font-normal">{winner.prize}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-6 border-t border-white/8 pt-4">
                      <h3 className="text-xs font-medium text-slate-400 mb-1.5">Team Members</h3>
                      <p className="text-xs leading-relaxed text-slate-200">
                        {winner.members.join(' · ')}
                      </p>
                    </div>
                  </motion.article>
                );
              })}
            </div>

            <div className="glass-card flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl px-6 py-5 text-sm">
              <p className="text-zinc-300">
                Want to review round-by-round qualification progress across Prompt-post, Hack-the-logo, and Web Command?
              </p>
              <Link
                to="/leaderboard"
                className="inline-flex items-center gap-1.5 font-semibold text-[#A855F7] hover:text-[#C084FC] whitespace-nowrap"
              >
                Explore full standings
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
