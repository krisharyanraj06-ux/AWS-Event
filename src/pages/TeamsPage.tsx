import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  History,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { EmptyState } from '../components/EmptyState';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { Modal } from '../components/Modal';
import { SafeImage } from '../components/SafeImage';
import { useToast } from '../context/ToastContext';
import {
  EVENT_TRACKS,
  type PublicTeamHistoryEntry,
  type RoundStatus,
  type Team,
} from '../types';
import {
  fetchPublicTeamHistory,
  registerTeamPublic,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  formatCompetitionStatus,
  formatRoundStatus,
  formatScore,
} from '../utils/ranking';
import {
  SCHEMA_LIMITS,
  validatePublicTeamRegistration,
  type ValidationErrors,
} from '../utils/validation';
import { evaluateSuggestionSpamGuard } from '../utils/spamGuard';
import { formatDisplayDate } from '../utils/countdown';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const REG_COOLDOWN_STORAGE_KEY = 'sbg_last_team_reg_ms';

function TeamMonogram({ team }: { team: Team }) {
  const initials = team.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#121218] font-mono text-sm font-bold text-[#A855F7]">
      {initials || 'SB'}
    </div>
  );
}

function roundStatusTextColor(status: RoundStatus): string {
  switch (status) {
    case 'finalist':
      return 'text-[#C084FC]';
    case 'qualified':
      return 'text-emerald-400';
    case 'in_progress':
      return 'text-[#38BDF8]';
    case 'eliminated':
      return 'text-rose-400';
    default:
      return 'text-zinc-400';
  }
}

export function TeamsPage() {
  useDocumentTitle('Team Directory & Registration');
  const { showToast } = useToast();
  const {
    teams,
    competitionRounds,
    leaderboard,
    loading,
    hasLiveDatabaseData,
    isShowingSampleData,
    setShowSampleWhenEmpty,
  } = useEventData();

  const [search, setSearch] = useState('');
  const [selectedTrack, setSelectedTrack] = useState('All');
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [historyEntries, setHistoryEntries] = useState<PublicTeamHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Public Team Registration modal state
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    teamCode: '',
    name: '',
    track: EVENT_TRACKS[0] as string,
    institution: '',
    leaderName: '',
    contactEmail: '',
    members: [''],
    projectTitle: '',
    description: '',
    website: '', // honeypot
  });
  const [regErrors, setRegErrors] = useState<ValidationErrors>({});
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regReceipt, setRegReceipt] = useState<{
    teamName: string;
    teamCode: string;
  } | null>(null);

  const orderedRounds = useMemo(
    () => [...competitionRounds].sort((a, b) => a.roundNumber - b.roundNumber),
    [competitionRounds]
  );

  const rankByTeamId = useMemo(
    () => new Map(leaderboard.map((entry) => [entry.teamId, entry])),
    [leaderboard]
  );

  const tracks = useMemo(() => {
    const unique = Array.from(new Set(teams.map((t) => t.track).filter(Boolean))).sort();
    return ['All', ...unique];
  }, [teams]);

  const totalParticipants = useMemo(
    () => teams.reduce((sum, team) => sum + team.members.length, 0),
    [teams]
  );

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teams.filter((team) => {
      if (selectedTrack !== 'All' && team.track !== selectedTrack) return false;
      if (!q) return true;
      return (
        team.name.toLowerCase().includes(q) ||
        team.teamCode.toLowerCase().includes(q) ||
        team.leaderName.toLowerCase().includes(q) ||
        team.projectTitle.toLowerCase().includes(q) ||
        team.track.toLowerCase().includes(q) ||
        team.members.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [teams, search, selectedTrack]);

  useEffect(() => {
    let active = true;
    if (!selectedTeam || !hasLiveDatabaseData) {
      setHistoryEntries([]);
      setHistoryLoading(false);
      return;
    }
    setHistoryLoading(true);
    fetchPublicTeamHistory(selectedTeam.id)
      .then((rows) => {
        if (active) setHistoryEntries(rows);
      })
      .catch(() => {
        if (active) setHistoryEntries([]);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTeam, hasLiveDatabaseData]);

  const openRegisterModal = () => {
    const suggestedCode = `PP-${201 + teams.length}`;
    setRegForm({
      teamCode: suggestedCode,
      name: '',
      track: EVENT_TRACKS[0],
      institution: '',
      leaderName: '',
      contactEmail: '',
      members: [''],
      projectTitle: '',
      description: '',
      website: '',
    });
    setRegErrors({});
    setRegReceipt(null);
    setRegisterOpen(true);
  };

  const updateRegMember = (idx: number, value: string) => {
    setRegForm((prev) => {
      const next = [...prev.members];
      next[idx] = value;
      return { ...prev, members: next };
    });
  };

  const addRegMember = () => {
    if (regForm.members.length >= SCHEMA_LIMITS.teamMembersMax) return;
    setRegForm((prev) => ({ ...prev, members: [...prev.members, ''] }));
  };

  const removeRegMember = (idx: number) => {
    setRegForm((prev) => {
      const next = prev.members.filter((_, i) => i !== idx);
      return { ...prev, members: next.length > 0 ? next : [''] };
    });
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();

    let lastMs: number | null = null;
    try {
      const raw = window.localStorage.getItem(REG_COOLDOWN_STORAGE_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) lastMs = parsed;
      }
    } catch {
      // ignore storage access issues
    }

    const spamCheck = evaluateSuggestionSpamGuard({
      honeypot: regForm.website,
      lastSubmittedAtMs: lastMs,
    });
    if (!spamCheck.allowed) {
      if (spamCheck.reason === 'honeypot') {
        setRegReceipt({
          teamName: regForm.name.trim() || 'Your team',
          teamCode: regForm.teamCode.trim().toUpperCase(),
        });
        return;
      }
      setRegErrors({
        form: `Please wait ${spamCheck.retryAfterSeconds}s before submitting another team registration.`,
      });
      return;
    }

    const cleanMembers = regForm.members.map((m) => m.trim()).filter(Boolean);
    const validation = validatePublicTeamRegistration({
      teamCode: regForm.teamCode,
      name: regForm.name,
      track: regForm.track,
      institution: regForm.institution,
      leaderName: regForm.leaderName,
      contactEmail: regForm.contactEmail,
      members: cleanMembers,
      projectTitle: regForm.projectTitle,
      description: regForm.description,
    });
    setRegErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setRegSubmitting(true);
    try {
      await registerTeamPublic({
        teamCode: regForm.teamCode.trim().toUpperCase(),
        name: regForm.name.trim(),
        track: regForm.track.trim(),
        institution: regForm.institution.trim(),
        leaderName: regForm.leaderName.trim(),
        contactEmail: regForm.contactEmail.trim().toLowerCase(),
        members: cleanMembers,
        projectTitle: regForm.projectTitle.trim(),
        description: regForm.description.trim(),
      });
      try {
        window.localStorage.setItem(REG_COOLDOWN_STORAGE_KEY, String(Date.now()));
      } catch {
        // ignore storage errors
      }
      setRegReceipt({
        teamName: regForm.name.trim(),
        teamCode: regForm.teamCode.trim().toUpperCase(),
      });
      showToast('Team registration submitted for organizer approval.', 'success');
    } catch (err) {
      const msg = extractFriendlyErrorMessage(
        err,
        'Could not submit team registration. Please try again.'
      );
      setRegErrors({ form: msg });
      showToast(msg, 'error');
    } finally {
      setRegSubmitting(false);
    }
  };

  const selectedRanking = selectedTeam ? rankByTeamId.get(selectedTeam.id) : undefined;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/8 pb-8">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-400">
            <span className="text-[#38BDF8]">Directory</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{teams.length} teams</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{totalParticipants} builders</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Participating teams
          </h1>
          <p className="text-sm sm:text-base text-slate-300">
            Meet every approved student squad competing in PromptPixel 2.0, inspect their live
            round progression, or register a new team for organizer approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto shrink-0">
          {!hasLiveDatabaseData && (
            <button
              type="button"
              onClick={() => setShowSampleWhenEmpty(!isShowingSampleData)}
              className="rounded-lg border border-white/12 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/6 transition-colors whitespace-nowrap"
            >
              {isShowingSampleData ? 'Show empty live state' : 'Preview sample teams'}
            </button>
          )}
          <button
            type="button"
            onClick={openRegisterModal}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Register a Team
          </button>
        </div>
      </div>

      {loading && teams.length === 0 ? (
        <CardGridSkeleton count={6} />
      ) : teams.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6 text-[#38BDF8]" aria-hidden="true" />}
          title="No approved teams published yet"
          description="Register your squad now for organizer review, or check back once participating teams are approved."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openRegisterModal}
                className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Register a Team
              </button>
              {!hasLiveDatabaseData && (
                <button
                  type="button"
                  onClick={() => setShowSampleWhenEmpty(true)}
                  className="rounded-lg border border-white/15 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/6 transition-colors"
                >
                  Preview sample teams
                </button>
              )}
            </div>
          }
        />
      ) : (
        <>
          {/* Search & Track Filters */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:w-72 shrink-0">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search team, ID, leader, member…"
                aria-label="Search participating teams"
                className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-9 py-2 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear team search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5 lg:justify-end"
              role="group"
              aria-label="Filter teams by track"
            >
              {tracks.map((track) => (
                <button
                  key={track}
                  type="button"
                  onClick={() => setSelectedTrack(track)}
                  aria-pressed={selectedTrack === track}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedTrack === track
                      ? 'bg-[#9333EA] text-white font-semibold'
                      : 'border border-white/10 bg-[#0a0a0e] text-slate-300 hover:text-white hover:border-white/20'
                  }`}
                >
                  {track}
                </button>
              ))}
            </div>
          </div>

          {filteredTeams.length === 0 ? (
            <EmptyState
              title="No teams match your filter"
              description="Try a different search keyword or switch back to all tracks."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSelectedTrack('All');
                  }}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white hover:bg-white/6 transition-colors"
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filteredTeams.map((team) => {
                const ranking = rankByTeamId.get(team.id);
                const liveRound = ranking?.currentRoundNumber ?? team.currentRound ?? 1;
                const liveStatus = ranking?.liveStatus ?? team.competitionStatus ?? 'in_progress';
                const statusColor =
                  liveStatus === 'finalist'
                    ? 'text-[#C084FC]'
                    : liveStatus === 'qualified'
                      ? 'text-emerald-400'
                      : liveStatus === 'eliminated'
                        ? 'text-rose-400'
                        : 'text-[#38BDF8]';

                return (
                  <article
                    key={team.id}
                    className="glass-card flex flex-col justify-between rounded-xl p-6"
                  >
                    <div>
                      <div className="flex items-start gap-3.5">
                        <SafeImage
                          src={team.logoUrl}
                          alt={`${team.name} logo`}
                          className="h-11 w-11 shrink-0 rounded-lg border border-white/10 object-cover"
                          fallback={<TeamMonogram team={team} />}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span className="font-mono text-slate-300">{team.teamCode}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{team.track}</span>
                          </div>
                          <h2 className="mt-1 text-lg font-semibold text-white truncate">
                            {team.name}
                          </h2>
                        </div>
                      </div>

                      {team.projectTitle && (
                        <p className="mt-4 text-xs font-semibold text-slate-200">
                          {team.projectTitle}
                        </p>
                      )}

                      <p className="mt-2 text-sm leading-relaxed text-slate-400 line-clamp-3">
                        {team.description || 'Project summary coming soon.'}
                      </p>

                      <div className="mt-4 space-y-1.5 text-xs text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <UserCheck
                            className="h-3.5 w-3.5 text-[#38BDF8] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-slate-400">Lead:</span>
                          <span className="font-medium text-white truncate">{team.leaderName}</span>
                        </div>
                        <p className="text-slate-400 leading-relaxed">
                          Members: {team.members.join(', ')}
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/8 pt-4">
                      <div className="font-mono tabular-nums text-xs min-w-0 truncate">
                        <span className={`font-semibold ${statusColor}`}>
                          R{liveRound} · {formatCompetitionStatus(liveStatus)}
                        </span>
                        {ranking && ranking.effectiveScore > 0 && (
                          <span className="ml-1.5 text-zinc-400">
                            · {formatScore(ranking.effectiveScore)} pts
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTeam(team)}
                        className="text-xs font-semibold text-[#A855F7] hover:text-[#C084FC] transition-colors whitespace-nowrap shrink-0"
                      >
                        View details
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Team Detail Modal */}
      <Modal
        open={Boolean(selectedTeam)}
        onClose={() => setSelectedTeam(null)}
        title={selectedTeam?.name ?? 'Team Details'}
        description={
          selectedTeam ? `${selectedTeam.teamCode} · ${selectedTeam.track}` : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedTeam && (
          <div className="space-y-6">
            {selectedTeam.projectTitle && (
              <div>
                <h3 className="text-xs font-medium text-slate-400">Project Title</h3>
                <p className="mt-1 text-base font-semibold text-white">
                  {selectedTeam.projectTitle}
                </p>
              </div>
            )}

            <div>
              <h3 className="text-xs font-medium text-slate-400">Overview</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                {selectedTeam.description || 'No description provided yet.'}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 border-y border-white/8 py-4">
              <div>
                <h3 className="text-xs font-medium text-slate-400">Team Leader</h3>
                <p className="mt-1 text-sm font-medium text-white">{selectedTeam.leaderName}</p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-zinc-400">Live Standing</h3>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#C084FC]">
                  {selectedRanking
                    ? `#${selectedRanking.rank} · R${selectedRanking.currentRoundNumber} ${formatCompetitionStatus(selectedRanking.liveStatus)}`
                    : `R${selectedTeam.currentRound ?? 1} · ${formatCompetitionStatus(selectedTeam.competitionStatus ?? 'in_progress')}`}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-medium text-zinc-400">Total Score</h3>
                <p className="mt-1 font-mono tabular-nums text-sm font-semibold text-white">
                  {selectedRanking
                    ? `${formatScore(selectedRanking.effectiveScore)} pts`
                    : 'Pending'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-medium text-slate-400 mb-2">
                Team Members ({selectedTeam.members.length})
              </h3>
              <ul className="grid gap-2 sm:grid-cols-2 text-sm text-slate-200">
                {selectedTeam.members.map((member) => (
                  <li
                    key={member}
                    className="flex items-center justify-between border-b border-white/6 pb-1.5"
                  >
                    <span>{member}</span>
                    {member === selectedTeam.leaderName && (
                      <span className="text-xs text-[#38BDF8]">Lead</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {selectedRanking && (
              <div className="space-y-3 pt-1">
                <h3 className="text-xs font-medium text-zinc-400">
                  Competition Round Breakdown ({orderedRounds.length} rounds)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {orderedRounds.map((round) => {
                    const status = selectedRanking.roundStatuses[round.roundNumber] ?? 'pending';
                    return (
                      <div
                        key={round.id}
                        className="rounded-lg border border-white/[0.08] bg-[#08080c] px-3.5 py-2.5"
                      >
                        <div className="text-[11px] text-zinc-400">
                          Round {round.roundNumber} · {round.name}
                        </div>
                        <div className={`mt-1 text-sm font-semibold ${roundStatusTextColor(status)}`}>
                          {formatRoundStatus(status)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Sanitized Public Competition History */}
            {hasLiveDatabaseData && (historyLoading || historyEntries.length > 0) && (
              <div className="space-y-2.5 pt-1">
                <h3 className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                  <History className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                  Round Progression History
                </h3>
                {historyLoading ? (
                  <p className="text-xs text-zinc-500">Loading history…</p>
                ) : (
                  <ul className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#08080c] text-xs">
                    {historyEntries.slice(0, 8).map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                      >
                        <div className="text-zinc-200">
                          <span className="font-mono text-zinc-400">R{item.roundNumber}</span>{' '}
                          <span className="font-medium">{item.roundName}</span>
                          <span className="mx-1.5 text-zinc-600">→</span>
                          <span className="font-semibold text-[#C084FC] capitalize">
                            {item.newStatus.replace('_', ' ')}
                          </span>
                          {item.newScore > 0 && (
                            <span className="ml-2 font-mono text-zinc-400">
                              ({formatScore(item.newScore)} pts)
                            </span>
                          )}
                        </div>
                        {item.createdAt && (
                          <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                            {formatDisplayDate(item.createdAt, true)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Link
                to="/leaderboard"
                onClick={() => setSelectedTeam(null)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#38BDF8] hover:text-sky-300"
              >
                <Award className="h-4 w-4" aria-hidden="true" />
                Open Live Leaderboard
              </Link>
              <button
                type="button"
                onClick={() => setSelectedTeam(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-white hover:bg-white/6"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Public Register a Team Modal */}
      <Modal
        open={registerOpen}
        onClose={() => !regSubmitting && setRegisterOpen(false)}
        title="Register a Participating Team"
        description="Submitted teams are queued privately for organizer approval before appearing on the public directory and leaderboard."
        maxWidthClass="max-w-2xl"
      >
        {regReceipt ? (
          <div className="space-y-5 py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12">
              <CheckCircle2 className="h-6 w-6 text-emerald-400" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">Registration received</h3>
              <p className="text-sm text-zinc-300 max-w-md mx-auto">
                <strong className="text-white">{regReceipt.teamName}</strong> (
                <span className="font-mono text-[#C084FC]">{regReceipt.teamCode}</span>) has been
                submitted and is awaiting approval by an AWS Student Builder Group organizer.
              </p>
              <p className="text-xs text-zinc-500 pt-1">
                Your contact email is stored privately and visible only to verified administrators.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                className="rounded-lg bg-[#9333EA] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                Back to Team Directory
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleRegisterSubmit(e)} noValidate className="space-y-4">
            {/* Hidden honeypot field */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="reg-website">Website</label>
              <input
                id="reg-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={regForm.website}
                onChange={(e) => setRegForm({ ...regForm, website: e.target.value })}
              />
            </div>

            {regErrors.form && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300"
              >
                {regErrors.form}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="reg-code" className="block text-xs font-medium text-zinc-300">
                  Team ID *
                </label>
                <input
                  id="reg-code"
                  type="text"
                  maxLength={24}
                  value={regForm.teamCode}
                  onChange={(e) => setRegForm({ ...regForm, teamCode: e.target.value })}
                  placeholder="PP-201"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm font-mono text-white focus:border-[#A855F7] focus:outline-none"
                />
                {regErrors.teamCode && (
                  <p className="text-xs text-rose-400">{regErrors.teamCode}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-track" className="block text-xs font-medium text-zinc-300">
                  Competition Track *
                </label>
                <select
                  id="reg-track"
                  value={regForm.track}
                  onChange={(e) => setRegForm({ ...regForm, track: e.target.value })}
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                >
                  {EVENT_TRACKS.map((tr) => (
                    <option key={tr} value={tr}>
                      {tr}
                    </option>
                  ))}
                </select>
                {regErrors.track && <p className="text-xs text-rose-400">{regErrors.track}</p>}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="reg-name" className="block text-xs font-medium text-zinc-300">
                  Team Name *
                </label>
                <input
                  id="reg-name"
                  type="text"
                  maxLength={SCHEMA_LIMITS.teamNameMax}
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                  placeholder="Cloud Spark"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
                {regErrors.name && <p className="text-xs text-rose-400">{regErrors.name}</p>}
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-inst" className="block text-xs font-medium text-zinc-300">
                  Institution / Campus (optional)
                </label>
                <input
                  id="reg-inst"
                  type="text"
                  maxLength={140}
                  value={regForm.institution}
                  onChange={(e) => setRegForm({ ...regForm, institution: e.target.value })}
                  placeholder="Amity University Patna"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
                {regErrors.institution && (
                  <p className="text-xs text-rose-400">{regErrors.institution}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="reg-leader" className="block text-xs font-medium text-zinc-300">
                  Team Leader Name *
                </label>
                <input
                  id="reg-leader"
                  type="text"
                  maxLength={SCHEMA_LIMITS.teamLeaderMax}
                  value={regForm.leaderName}
                  onChange={(e) => setRegForm({ ...regForm, leaderName: e.target.value })}
                  placeholder="Full name"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
                {regErrors.leaderName && (
                  <p className="text-xs text-rose-400">{regErrors.leaderName}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="reg-email" className="block text-xs font-medium text-zinc-300">
                  Leader Contact Email *{' '}
                  <span className="font-normal text-zinc-500">(private)</span>
                </label>
                <input
                  id="reg-email"
                  type="email"
                  maxLength={160}
                  value={regForm.contactEmail}
                  onChange={(e) => setRegForm({ ...regForm, contactEmail: e.target.value })}
                  placeholder="leader@university.edu"
                  className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                />
                {regErrors.contactEmail && (
                  <p className="text-xs text-rose-400">{regErrors.contactEmail}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">
                  Team Members * (1–{SCHEMA_LIMITS.teamMembersMax}, include team leader)
                </span>
                {regForm.members.length < SCHEMA_LIMITS.teamMembersMax && (
                  <button
                    type="button"
                    onClick={addRegMember}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#A855F7] hover:text-[#C084FC]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add member
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {regForm.members.map((member, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.teamMemberNameMax}
                      value={member}
                      onChange={(e) => updateRegMember(idx, e.target.value)}
                      placeholder={`Member ${idx + 1} full name`}
                      aria-label={`Registration member ${idx + 1}`}
                      className="flex-1 rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
                    />
                    {regForm.members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRegMember(idx)}
                        aria-label={`Remove registration member ${idx + 1}`}
                        className="rounded-lg p-2 text-zinc-400 hover:bg-white/8 hover:text-rose-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {regErrors.members && <p className="text-xs text-rose-400">{regErrors.members}</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-project" className="block text-xs font-medium text-zinc-300">
                Project Title (optional)
              </label>
              <input
                id="reg-project"
                type="text"
                maxLength={SCHEMA_LIMITS.projectTitleMax}
                value={regForm.projectTitle}
                onChange={(e) => setRegForm({ ...regForm, projectTitle: e.target.value })}
                placeholder="Brief title of your concept or focus area"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
              {regErrors.projectTitle && (
                <p className="text-xs text-rose-400">{regErrors.projectTitle}</p>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="reg-desc" className="block text-xs font-medium text-zinc-300">
                Short Team / Idea Summary (optional)
              </label>
              <textarea
                id="reg-desc"
                rows={2}
                maxLength={SCHEMA_LIMITS.teamDescriptionMax}
                value={regForm.description}
                onChange={(e) => setRegForm({ ...regForm, description: e.target.value })}
                placeholder="Tell organizers about your squad and what you plan to build…"
                className="w-full rounded-lg border border-white/12 bg-[#040406] px-3 py-2 text-sm text-white focus:border-[#A855F7] focus:outline-none"
              />
              {regErrors.description && (
                <p className="text-xs text-rose-400">{regErrors.description}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-white/8 pt-4">
              <button
                type="button"
                disabled={regSubmitting}
                onClick={() => setRegisterOpen(false)}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-white/6"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={regSubmitting}
                className="rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60 transition-colors"
              >
                {regSubmitting ? 'Submitting…' : 'Submit Registration'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
