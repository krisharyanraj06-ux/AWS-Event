import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  Compass,
  Layers,
  MapPin,
  MessageSquarePlus,
  Pin,
  Sparkles,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { CountdownTimer } from '../components/CountdownTimer';
import { ServiceIcon } from '../components/ServiceIcon';
import { FeedbackFormSection } from '../components/FeedbackFormSection';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { BRAND_ASSETS } from '../types';
import { formatDisplayDate, formatRelativeTime } from '../utils/countdown';
import { formatCompetitionStatus, formatScore } from '../utils/ranking';
import { parseHighlight } from '../utils/validation';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const STATUS_LABELS: Record<string, { label: string; colorClass: string }> = {
  upcoming: { label: 'Upcoming Event', colorClass: 'text-sky-400' },
  live: { label: 'Event In Progress', colorClass: 'text-[#A855F7]' },
  judging: { label: 'Judging Active', colorClass: 'text-purple-300' },
  completed: { label: 'Event Concluded', colorClass: 'text-emerald-400' },
};

const PROMPTPIXEL_ROUNDS = [
  {
    number: '01.',
    day: 'Day 1',
    round: 'Round 1',
    name: 'Prompt-post',
    summary:
      'Creative prompt engineering and rapid visual-narrative ideation under strict evaluation criteria.',
    isFinale: false,
  },
  {
    number: '02.',
    day: 'Day 1',
    round: 'Round 2',
    name: 'Hack-the-logo',
    summary:
      'Precision design logic, brand deconstruction, and iterative prompt refinement under time pressure.',
    isFinale: false,
  },
  {
    number: '03.',
    day: 'Day 2',
    round: 'Round 3',
    name: 'Web Command',
    subtitle: 'Grand Finale',
    summary:
      'A rigorous, full-fledged hackathon-style finale where 14 qualifying teams solve real-world problem statements.',
    isFinale: true,
  },
] as const;

export function HomePage() {
  useDocumentTitle('PromptPixel 2.0 · Live Event');
  const {
    eventConfig,
    teams,
    competitionRounds,
    leaderboard,
    services,
    announcements,
    winners,
    loading,
  } = useEventData();

  const statusMeta = STATUS_LABELS[eventConfig.status] ?? STATUS_LABELS.live;
  const highlights = eventConfig.highlights.map(parseHighlight).filter((h) => h.metric || h.label);

  const rankByTeamId = new Map(leaderboard.map((entry) => [entry.teamId, entry]));
  const featuredTeams = (
    teams.filter((t) => t.featured).length > 0 ? teams.filter((t) => t.featured) : teams
  ).slice(0, 3);
  const topAnnouncements = announcements.slice(0, 3);
  const previewServices = services.slice(0, 4);

  const showWinnersCta = eventConfig.winnersPublished && winners.length > 0;

  const heroNavItems = [
    { label: 'Overview', href: '#event-overview', isAnchor: true, icon: Layers },
    { label: 'Event Details', href: '#event-details', isAnchor: true, icon: BookOpen },
    { label: 'Qualifiers', href: '/leaderboard', isAnchor: false, icon: Trophy },
    { label: 'Teams', href: '/teams', isAnchor: false, icon: Users },
    { label: 'Winners', href: '/winners', isAnchor: false, icon: Award },
    { label: 'Activities', href: '/services', isAnchor: false, icon: Sparkles },
    { label: 'Suggestions', href: '/suggestions', isAnchor: false, icon: MessageSquarePlus },
    { label: 'Feedback', href: '#event-feedback', isAnchor: true, icon: Star },
  ] as const;

  const heroNavRef = useRef<HTMLElement | null>(null);
  const [showPinnedNav, setShowPinnedNav] = useState(false);

  useEffect(() => {
    const updatePinned = () => {
      const el = heroNavRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setShowPinnedNav(rect.bottom <= 64);
    };
    updatePinned();
    window.addEventListener('scroll', updatePinned, { passive: true });
    window.addEventListener('resize', updatePinned, { passive: true });
    return () => {
      window.removeEventListener('scroll', updatePinned);
      window.removeEventListener('resize', updatePinned);
    };
  }, []);

  return (
    <div className="bg-[#040406] text-zinc-100">
      {/* Persistent compact Event Navigation bar pinned below top Navbar when scrolled past banner */}
      <nav
        aria-label="Pinned event navigation"
        aria-hidden={!showPinnedNav}
        className={`fixed top-16 inset-x-0 z-30 border-b border-white/[0.1] bg-[#040406]/90 backdrop-blur-xl shadow-[0_14px_32px_-18px_rgba(0,0,0,0.95)] transition-all duration-200 ${
          showPinnedNav
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : '-translate-y-2 opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-1.5 lg:py-2">
          <div className="flex lg:grid lg:grid-cols-8 items-center gap-1.5 overflow-x-auto no-scrollbar">
            {heroNavItems.map(({ label, href, isAnchor, icon: Icon }) => {
              const itemClasses =
                'glass-nav-item group inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 lg:px-2 text-xs font-medium text-zinc-200 hover:text-white whitespace-nowrap shrink-0';
              const inner = (
                <>
                  <Icon
                    className="h-3.5 w-3.5 text-zinc-400 group-hover:text-[#A855F7] transition-colors shrink-0"
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </>
              );

              return isAnchor ? (
                <a
                  key={`pinned-${label}`}
                  href={href}
                  tabIndex={showPinnedNav ? 0 : -1}
                  className={itemClasses}
                >
                  {inner}
                </a>
              ) : (
                <Link
                  key={`pinned-${label}`}
                  to={href}
                  tabIndex={showPinnedNav ? 0 : -1}
                  className={itemClasses}
                >
                  {inner}
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
      {/* Hero Section with Full Navigation Dock */}
      <section className="relative overflow-hidden border-b border-white/[0.08] hero-grid-bg">
        {/* Soft atmospheric light pools for genuine dark glass refraction */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-44 right-0 h-[480px] w-[620px] rounded-full bg-[#A855F7]/[0.09] blur-[130px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-36 -left-24 h-[400px] w-[500px] rounded-full bg-[#38BDF8]/[0.07] blur-[120px]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 pb-10 lg:pt-8 lg:pb-12">
          {/* Uploaded Banner in dark glass bezel (preserves #161E27 behind uploaded asset) */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="mb-5 overflow-hidden rounded-xl border border-white/[0.1] bg-[#161E27] shadow-[0_18px_45px_-28px_rgba(0,0,0,0.95)] transition-colors duration-200 hover:border-[#A855F7]/30"
          >
            <img
              src={BRAND_ASSETS.banner}
              alt="AWS Student Builder Group event banner"
              className="w-full h-auto max-h-24 sm:max-h-28 lg:max-h-32 object-contain object-center mx-auto block"
              referrerPolicy="no-referrer"
            />
          </motion.div>

          {/* Embedded Hero Navigation Dock — Direct Glassmorphism Access right after Banner */}
          <motion.nav
            ref={heroNavRef}
            aria-label="Hero quick navigation"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
            className="mb-8 pb-6 border-b border-white/[0.08]"
          >
            <div className="mb-3 flex items-center justify-between gap-3 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
                <Compass className="h-3.5 w-3.5 text-[#A855F7]" aria-hidden="true" />
                Event Navigation
              </span>
              <span className="hidden sm:inline text-zinc-500">
                Jump directly to any section or live portal page
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {heroNavItems.map(({ label, href, isAnchor, icon: Icon }) => {
                const tileClasses =
                  'glass-nav-item group flex flex-col items-center justify-center gap-2 rounded-xl px-2.5 py-3 text-center text-zinc-200 hover:text-white';
                const inner = (
                  <>
                    <Icon
                      className="h-4 w-4 text-zinc-400 group-hover:text-[#A855F7] transition-colors shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium whitespace-nowrap leading-none">
                      {label}
                    </span>
                  </>
                );

                return isAnchor ? (
                  <a key={label} href={href} className={tileClasses}>
                    {inner}
                  </a>
                ) : (
                  <Link key={label} to={href} className={tileClasses}>
                    {inner}
                  </Link>
                );
              })}
            </div>
          </motion.nav>

          <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
            {/* Primary proposition */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 space-y-5"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-zinc-300">
                <span className={statusMeta.colorClass}>{statusMeta.label}</span>
                {eventConfig.tagline && (
                  <>
                    <span className="text-zinc-600" aria-hidden="true">·</span>
                    <span>{eventConfig.tagline}</span>
                  </>
                )}
              </div>

              <h1
                className="font-bold tracking-tight text-white leading-[1.06] max-w-2xl"
                style={{ fontSize: 'clamp(2.2rem, 4.1vw, 3.55rem)' }}
              >
                {eventConfig.headline || 'PromptPixel 2.0'}
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-zinc-300">
                {eventConfig.description}
              </p>

              {/* Event Date & Venue inline metadata */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 pt-0.5 text-sm text-zinc-200">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-[#A855F7] shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {formatDisplayDate(eventConfig.eventDate)}
                    {eventConfig.endDate ? ` – ${formatDisplayDate(eventConfig.endDate)}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span>{eventConfig.venue || 'Amity University Patna'}</span>
                </div>
              </div>

              {/* Action buttons: 1 clear primary CTA + 1 glass secondary CTA */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/leaderboard"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9333EA] px-6 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap shrink-0"
                >
                  View Qualifiers
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <a
                  href="#event-overview"
                  className="glass-nav-item inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-medium text-white whitespace-nowrap shrink-0"
                >
                  Explore Overview
                </a>
                {showWinnersCta && (
                  <Link
                    to="/winners"
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-sm font-medium text-[#38BDF8] hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Award className="h-4 w-4" aria-hidden="true" />
                    Winner Results
                  </Link>
                )}
              </div>
            </motion.div>

            {/* Countdown Panel */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.44, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 space-y-3"
            >
              <CountdownTimer
                targetIso={eventConfig.countdownTarget}
                enabled={eventConfig.countdownEnabled}
                label={eventConfig.countdownLabel}
              />

              {eventConfig.venueDetails && (
                <p className="text-xs leading-relaxed text-zinc-400">
                  {eventConfig.venueDetails}
                </p>
              )}
            </motion.div>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Event Highlights Strip */}
      {highlights.length > 0 && (
        <section
          id="explore-event"
          aria-label="Event highlights"
          className="border-b border-white/[0.08] bg-[#07070a]"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08]">
              {highlights.slice(0, 4).map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className="py-7 sm:px-6 first:sm:pl-0 last:sm:pr-0 transition-colors duration-200 hover:bg-white/[0.02]"
                >
                  <div className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-white">
                    {item.metric}
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-[#A855F7]">{item.label}</div>
                  {item.detail && (
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{item.detail}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section: PromptPixel 2.0 Event Overview (Rounds & Format) */}
      <section
        id="event-overview"
        className="relative overflow-hidden py-16 lg:py-20 border-b border-white/[0.08] scroll-mt-32"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[320px] w-[760px] rounded-full bg-[#A855F7]/[0.05] blur-[120px]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#A855F7]">
                Event Overview · Amity University Patna
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                PromptPixel 2.0 — Rounds &amp; Format
              </h2>
              <p className="mt-2.5 text-sm sm:text-base leading-relaxed text-zinc-400">
                Two high-energy days structured across three progressive rounds testing prompt
                engineering, visual logic, and full-stack rapid execution.
              </p>
            </div>
            <a
              href="#event-details"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Read complete recap
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div
            className={
              competitionRounds.length >= 4
                ? 'grid gap-5 sm:grid-cols-2 lg:grid-cols-4 items-stretch'
                : 'grid gap-5 md:grid-cols-3 items-stretch'
            }
          >
            {(competitionRounds.length > 0
              ? [...competitionRounds]
                  .sort((a, b) => a.roundNumber - b.roundNumber)
                  .map((r) => ({
                    key: r.id,
                    number: `${String(r.roundNumber).padStart(2, '0')}.`,
                    day: r.dayLabel.split('·')[0]?.trim() || r.dayLabel,
                    round: `Round ${r.roundNumber}`,
                    name: r.name,
                    subtitle: r.isFinale ? 'Grand Finale' : undefined,
                    summary:
                      r.description ||
                      PROMPTPIXEL_ROUNDS[r.roundNumber - 1]?.summary ||
                      'Live competition evaluation stage.',
                    isFinale: r.isFinale,
                    footerRight:
                      r.status === 'active'
                        ? 'Active Round'
                        : r.isFinale
                          ? '14 Finale Teams'
                          : 'Qualifier Stage',
                  }))
              : PROMPTPIXEL_ROUNDS.map((r) => ({
                  key: r.name,
                  number: r.number,
                  day: r.day,
                  round: r.round,
                  name: r.name,
                  subtitle: 'subtitle' in r ? r.subtitle : undefined,
                  summary: r.summary,
                  isFinale: r.isFinale,
                  footerRight: r.isFinale ? '14 Finale Teams' : 'Qualifier Stage',
                }))
            ).map((round) => (
              <article
                key={round.key}
                className="glass-card group flex flex-col justify-between overflow-hidden rounded-xl p-6 sm:p-7"
              >
                {round.isFinale && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#A855F7]/75 to-transparent"
                  />
                )}

                <div>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-mono text-zinc-500">{round.number}</span>
                    <span
                      className={
                        round.isFinale
                          ? 'font-medium text-[#A855F7]'
                          : 'font-medium text-[#38BDF8]'
                      }
                    >
                      {round.day} — {round.round}
                    </span>
                  </div>

                  <h3 className="mt-4 text-xl font-bold tracking-tight text-white group-hover:text-[#A855F7] transition-colors">
                    {round.name}
                    {round.subtitle ? (
                      <span className="block mt-1 text-sm font-medium text-purple-300/90">
                        ({round.subtitle})
                      </span>
                    ) : null}
                  </h3>

                  <p className="mt-3 text-sm leading-relaxed text-zinc-400">{round.summary}</p>
                </div>

                <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-4 text-xs text-zinc-400">
                  <span>{round.day}</span>
                  <span className="font-mono text-zinc-300">{round.footerRight}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Section: Complete Event Details (Day 1 & Day 2 Editorial Recap) */}
      <section
        id="event-details"
        className="relative overflow-hidden py-16 lg:py-20 border-b border-white/[0.08] bg-[#060609] scroll-mt-32"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-[340px] w-[480px] rounded-full bg-[#38BDF8]/[0.05] blur-[120px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-[340px] w-[480px] rounded-full bg-[#A855F7]/[0.05] blur-[120px]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-medium text-[#38BDF8]">
              Complete Event Details · AWS Student Builder Group
            </p>
            <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Inside PromptPixel 2.0 — Day 1 &amp; Day 2
            </h2>
          </div>

          <div className="grid gap-6 lg:grid-cols-2 items-stretch">
            {/* Day 1 Editorial Card */}
            <article className="glass-card flex flex-col justify-between rounded-xl p-7 sm:p-8">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-zinc-400">
                  <span className="text-[#38BDF8]">Day 1</span>
                  <span aria-hidden="true">·</span>
                  <span>Round 1: Prompt-post</span>
                  <span aria-hidden="true">·</span>
                  <span>Round 2: Hack-the-logo</span>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                  PromptPixel 2.0 Day 1: High Energy, Brilliant Prompts &amp; Intense Competition!
                </h3>

                <div className="space-y-3.5 text-[15px] leading-relaxed text-zinc-300">
                  <p>
                    What an exhilarating start to PromptPixel 2.0 under the grand banner of AWS
                    Student Builder Group at Amity University Patna!
                  </p>
                  <p>
                    First and foremost, a massive THANK YOU to all the brilliant participants who
                    showed up with unmatched enthusiasm, creativity, and passion. Taking the
                    initiative to step up, compete, and showcase your skills is a massive
                    achievement in itself!
                  </p>
                  <p>
                    Day 1 pushed everyone to their creative limits across two intense rounds testing
                    prompt engineering, logic, and rapid ideation. The quality of submissions was
                    mind-blowing, and the fierce competition made the evaluation process an absolute
                    nail-biter!
                  </p>
                  <p className="text-zinc-200">
                    Out of an incredible pool of talent,{' '}
                    <span className="font-semibold text-[#A855F7]">14 powerhouse teams</span> have
                    battled their way into the Grand Finale (Day 2) — with an equal split of{' '}
                    <span className="font-semibold text-white">7 home-ground teams</span> and{' '}
                    <span className="font-semibold text-white">7 guest institutions</span>.
                  </p>
                </div>
              </div>

              <dl className="mt-7 grid grid-cols-3 gap-4 border-t border-white/[0.08] pt-5 text-xs">
                <div>
                  <dt className="text-zinc-500">Qualifier Split</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
                    7 Home · 7 Guest
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Finalists</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#A855F7]">
                    14 Teams
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Rounds</dt>
                  <dd className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
                    2 Rounds
                  </dd>
                </div>
              </dl>
            </article>

            {/* Day 2 Editorial Card */}
            <article className="glass-card flex flex-col justify-between overflow-hidden rounded-xl p-7 sm:p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#A855F7]/70 to-transparent"
              />

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-zinc-400">
                  <span className="text-[#A855F7]">Day 2 · Grand Finale</span>
                  <span aria-hidden="true">·</span>
                  <span>Round 3: Web Command</span>
                </div>

                <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                  PromptPixel 2.0 Day 2: Grand Finale, Unmatched Innovation &amp; A Stellar Wrap-Up!
                </h3>

                <div className="space-y-3.5 text-[15px] leading-relaxed text-zinc-300">
                  <p>
                    Day 2 of PromptPixel 2.0 under the grand banner of AWS Student Builder Group at
                    Amity University Patna was nothing short of electrifying, inspiring, and
                    profoundly impactful!
                  </p>
                  <p>
                    Following the intense qualifiers on Day 1, Day 2 raised the stakes with Round
                    3—a rigorous, full-fledged hackathon-style finale. Teams tackled challenging,
                    real-world problem statements, pushing their capabilities in prompt engineering,
                    logic, and rapid execution to the absolute limit.
                  </p>
                </div>

                <div className="pt-2 space-y-2.5 text-sm text-zinc-400">
                  <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-3">
                    <span>Finale Format</span>
                    <span className="text-zinc-200 font-medium">Full Hackathon Sprint</span>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-3">
                    <span>Core Pillars</span>
                    <span className="text-zinc-200 font-medium">
                      Prompting · Logic · Execution
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t border-white/[0.06] pt-3">
                    <span>Host Campus</span>
                    <span className="text-zinc-200 font-medium">Amity University Patna</span>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5 text-xs">
                <Link
                  to="/leaderboard"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#A855F7] hover:text-[#C084FC] transition-colors"
                >
                  Inspect Finale Standings
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to="/winners"
                  className="inline-flex items-center gap-1.5 font-medium text-zinc-300 hover:text-white transition-colors"
                >
                  Winner Announcements
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Featured Teams & Live Standings Preview */}
      <section className="py-16 lg:py-20 border-b border-white/[0.08]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-medium text-[#38BDF8]">Participating Squads</p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Featured teams
              </h2>
            </div>
            <Link
              to="/teams"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Browse all {teams.length} teams
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {loading && featuredTeams.length === 0 ? (
            <CardGridSkeleton count={3} />
          ) : featuredTeams.length === 0 ? (
            <div className="glass-panel rounded-xl p-10 text-center text-sm text-zinc-400">
              No participating teams have been published yet. Check back once check-in begins.
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-3 items-stretch">
              {featuredTeams.map((team) => {
                const ranking = rankByTeamId.get(team.id);
                return (
                  <article
                    key={team.id}
                    className="glass-card group flex flex-col justify-between rounded-xl p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 text-xs text-zinc-400">
                        <span className="font-mono text-zinc-300">{team.teamCode}</span>
                        <span>{team.track}</span>
                      </div>

                      <h3 className="mt-3 text-lg font-semibold text-white group-hover:text-[#A855F7] transition-colors">
                        {team.name}
                      </h3>

                      {team.projectTitle && (
                        <p className="mt-1 text-xs font-medium text-zinc-300">
                          {team.projectTitle}
                        </p>
                      )}

                      <p className="mt-3 text-sm leading-relaxed text-zinc-400 line-clamp-3">
                        {team.description}
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-4 border-t border-white/[0.08] pt-4 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-zinc-400">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="tabular-nums">{team.members.length} members</span>
                      </span>
                      {ranking ? (
                        <span className="font-mono tabular-nums font-semibold text-white">
                          R{ranking.currentRoundNumber} · {formatCompetitionStatus(ranking.liveStatus)}
                          {ranking.effectiveScore > 0 && (
                            <span className="ml-1.5 font-normal text-purple-300">
                              · {formatScore(ranking.effectiveScore)} pts
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-zinc-500">Qualifier pending</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Asymmetric Split: Latest Announcements + Workshops & Activities */}
      <section className="py-16 lg:py-20 border-b border-white/[0.08] bg-[#060609]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-12">
            {/* Announcements Column */}
            <div className="lg:col-span-6 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#A855F7]">Live Updates</p>
                <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Latest announcements
                </h2>
              </div>

              {topAnnouncements.length === 0 ? (
                <div className="glass-panel rounded-xl p-8 text-sm text-zinc-400">
                  No announcements posted yet. Important schedule changes and judging notices will
                  appear here automatically.
                </div>
              ) : (
                <div className="glass-panel divide-y divide-white/[0.08] rounded-xl overflow-hidden">
                  {topAnnouncements.map((ann) => (
                    <article
                      key={ann.id}
                      className="p-6 transition-colors duration-200 hover:bg-white/[0.03]"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                        {ann.pinned && (
                          <span className="inline-flex items-center gap-1 font-medium text-[#A855F7]">
                            <Pin className="h-3 w-3" aria-hidden="true" />
                            Pinned
                          </span>
                        )}
                        {ann.pinned && <span aria-hidden="true">·</span>}
                        <span
                          className={
                            ann.category === 'Urgent'
                              ? 'text-rose-400 font-medium'
                              : 'text-zinc-300'
                          }
                        >
                          {ann.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ann.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatRelativeTime(ann.createdAt)}</span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-white">{ann.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">{ann.body}</p>
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Activities & Services Column */}
            <div className="lg:col-span-6 space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#38BDF8]">Schedule &amp; Tracks</p>
                  <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    Event activities
                  </h2>
                </div>
                <Link
                  to="/services"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  All activities
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {previewServices.length === 0 ? (
                <div className="glass-panel rounded-xl p-8 text-sm text-zinc-400">
                  Workshops, competitions, and mentor clinics will appear here once published.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 items-stretch">
                  {previewServices.map((svc, idx) => (
                    <Link
                      key={svc.id}
                      to="/services"
                      className="glass-card group rounded-xl p-5 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-zinc-400">
                          <span className="font-mono text-xs text-zinc-500">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <ServiceIcon name={svc.iconName} className="h-4 w-4 text-[#A855F7]" />
                        </div>
                        <h3 className="mt-3 text-sm font-semibold text-white group-hover:text-[#A855F7] transition-colors">
                          {svc.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400 line-clamp-2">
                          {svc.description}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-white/[0.06] text-xs text-zinc-400 truncate">
                        {svc.category} · {svc.schedule || 'Scheduled'}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Participant Event Feedback Form Section */}
      <FeedbackFormSection id="event-feedback" />

      {/* Bottom Callout Strip: Suggestion Box & Winners */}
      <section className="py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="glass-card rounded-xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-white">
                Have feedback for the organizing team?
              </h2>
              <p className="text-sm leading-relaxed text-zinc-300">
                Share workshop requests, venue suggestions, or judging feedback through our private
                suggestion box. Only verified event administrators can read submissions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/suggestions"
                className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-3 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                Submit a Suggestion
              </Link>
              <Link
                to="/winners"
                className="glass-nav-item inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-medium text-white whitespace-nowrap shrink-0"
              >
                Winner Announcements
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
