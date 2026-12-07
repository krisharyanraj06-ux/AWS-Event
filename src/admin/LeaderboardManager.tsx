import { useMemo, useState, type FormEvent } from 'react';
import { BarChart3, CheckCircle2, Clock, Pencil, Save, XCircle } from 'lucide-react';
import type { LeaderboardEntry, RoundStatus, Team } from '../types';
import { upsertLeaderboardQualifier } from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import {
  computeQualifierSummary,
  decodeRoundStatus,
  QUALIFIER_ROUNDS,
  rankLeaderboard,
} from '../utils/ranking';
import { Modal } from '../components/Modal';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

interface LeaderboardManagerProps {
  teams: Team[];
  entries: LeaderboardEntry[];
  onChanged: () => Promise<void>;
}

const NEXT_STATUS: Record<RoundStatus, RoundStatus> = {
  pending: 'qualified',
  qualified: 'eliminated',
  eliminated: 'pending',
};

function RoundToggleButton({
  status,
  disabled,
  label,
  onClick,
}: {
  status: RoundStatus;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  const tone =
    status === 'qualified'
      ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
      : status === 'eliminated'
        ? 'border-rose-500/40 bg-rose-500/12 text-rose-300 hover:bg-rose-500/20'
        : 'border-white/12 bg-white/[0.03] text-zinc-400 hover:border-purple-400/40 hover:text-zinc-200';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      title="Click to cycle: Pending → Qualified → Not Qualified"
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${tone}`}
    >
      {status === 'qualified' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {status === 'eliminated' && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
      {status === 'pending' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
      <span>
        {status === 'qualified'
          ? 'Qualified'
          : status === 'eliminated'
            ? 'Out'
            : 'Pending'}
      </span>
    </button>
  );
}

export function LeaderboardManager({ teams, entries, onChanged }: LeaderboardManagerProps) {
  const { showToast } = useToast();
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [round1, setRound1] = useState<RoundStatus>('pending');
  const [round2, setRound2] = useState<RoundStatus>('pending');
  const [round3, setRound3] = useState<RoundStatus>('pending');
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [quickBusyKey, setQuickBusyKey] = useState<string | null>(null);

  const entryByTeamId = useMemo(
    () => new Map(entries.map((e) => [e.teamId, e])),
    [entries]
  );

  const mergedRanked = useMemo(() => {
    const combined: LeaderboardEntry[] = teams.map((team) => {
      const existing = entryByTeamId.get(team.id);
      if (existing) return existing;
      return {
        id: team.id,
        teamId: team.id,
        teamCode: team.teamCode,
        teamName: team.name,
        track: team.track,
        members: team.members,
        innovationScore: 0,
        architectureScore: 0,
        executionScore: 0,
        bonusPoints: 0,
        totalScore: 0,
        lastDelta: 0,
        trend: 'steady',
        published: team.published,
      };
    });
    return rankLeaderboard(combined);
  }, [teams, entryByTeamId]);

  const openEditor = (teamId: string) => {
    const team = teams.find((t) => t.id === teamId);
    if (!team) return;
    const existing = entryByTeamId.get(teamId);
    setEditingTeam(team);
    setRound1(decodeRoundStatus(existing?.innovationScore ?? 0));
    setRound2(decodeRoundStatus(existing?.architectureScore ?? 0));
    setRound3(decodeRoundStatus(existing?.executionScore ?? 0));
    setPublished(existing?.published ?? team.published);
  };

  const handleSaveQualifiers = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTeam) return;
    setSaving(true);
    try {
      const prev = entryByTeamId.get(editingTeam.id)?.totalScore ?? 0;
      await upsertLeaderboardQualifier(
        editingTeam,
        { round1, round2, round3, published },
        prev
      );
      showToast(`Updated round qualifiers for ${editingTeam.name}. Standings synced.`, 'success');
      setEditingTeam(null);
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to update qualifier status.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCycle = async (teamId: string, roundKey: 'round1' | 'round2' | 'round3') => {
    const team = teams.find((t) => t.id === teamId);
    if (!team) return;
    const existing = entryByTeamId.get(teamId);
    const current = {
      round1: decodeRoundStatus(existing?.innovationScore ?? 0),
      round2: decodeRoundStatus(existing?.architectureScore ?? 0),
      round3: decodeRoundStatus(existing?.executionScore ?? 0),
    };
    const nextState = NEXT_STATUS[current[roundKey]];
    const updated = { ...current, [roundKey]: nextState };

    // Auto-qualify earlier rounds if an admin advances a team directly to a later round
    if (roundKey === 'round3' && nextState === 'qualified') {
      updated.round1 = 'qualified';
      updated.round2 = 'qualified';
    } else if (roundKey === 'round2' && nextState === 'qualified') {
      updated.round1 = 'qualified';
    }

    setQuickBusyKey(`${teamId}:${roundKey}`);
    try {
      await upsertLeaderboardQualifier(
        team,
        { ...updated, published: existing?.published ?? team.published },
        existing?.totalScore ?? 0
      );
      const roundMeta = QUALIFIER_ROUNDS.find((r) => r.key === roundKey);
      showToast(
        `${team.name} · ${roundMeta?.label ?? roundKey} marked ${nextState === 'eliminated' ? 'Not Qualified' : nextState}.`,
        'success'
      );
      await onChanged();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Quick round update failed.'), 'error');
    } finally {
      setQuickBusyKey(null);
    }
  };

  const previewSummary = computeQualifierSummary({ round1, round2, round3 });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">Three-Round Qualifier Management</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Click any round status badge to cycle between Pending, Qualified, and Not Qualified.
          Public standings reorder and sync automatically.
        </p>
      </div>

      {teams.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No teams available"
          description="Add teams in the Teams tab first, then return here to advance them across Round 1, Round 2, and the Grand Finale."
        />
      ) : (
        <div className="glass-panel overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-zinc-400">
                  <th scope="col" className="py-3 pl-5 pr-3 w-14">#</th>
                  <th scope="col" className="py-3 px-3">Team</th>
                  <th scope="col" className="py-3 px-3">R1 · Prompt-post</th>
                  <th scope="col" className="py-3 px-3">R2 · Hack-the-logo</th>
                  <th scope="col" className="py-3 px-3">R3 · Web Command</th>
                  <th scope="col" className="py-3 px-3 text-right">Cleared</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {mergedRanked.map((row) => (
                  <tr key={row.teamId} className="hover:bg-purple-500/[0.04]">
                    <td
                      className={`py-3.5 pl-5 pr-3 font-mono tabular-nums font-bold ${
                        row.round3 === 'qualified'
                          ? 'text-[#A855F7]'
                          : row.round2 === 'qualified'
                            ? 'text-purple-300'
                            : row.round1 === 'qualified'
                              ? 'text-[#38BDF8]'
                              : 'text-zinc-500'
                      }`}
                    >
                      #{row.rank}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="font-semibold text-white">{row.teamName}</div>
                      <div className="text-xs text-zinc-400">
                        <span className="font-mono">{row.teamCode}</span> · {row.track}
                        {!row.published && <span className="text-purple-300"> · Hidden</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <RoundToggleButton
                        status={row.round1}
                        disabled={quickBusyKey === `${row.teamId}:round1`}
                        label={`Toggle Round 1 status for ${row.teamName}`}
                        onClick={() => void handleQuickCycle(row.teamId, 'round1')}
                      />
                    </td>
                    <td className="py-3.5 px-3">
                      <RoundToggleButton
                        status={row.round2}
                        disabled={quickBusyKey === `${row.teamId}:round2`}
                        label={`Toggle Round 2 status for ${row.teamName}`}
                        onClick={() => void handleQuickCycle(row.teamId, 'round2')}
                      />
                    </td>
                    <td className="py-3.5 px-3">
                      <RoundToggleButton
                        status={row.round3}
                        disabled={quickBusyKey === `${row.teamId}:round3`}
                        label={`Toggle Round 3 status for ${row.teamName}`}
                        onClick={() => void handleQuickCycle(row.teamId, 'round3')}
                      />
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-white whitespace-nowrap">
                      {row.shortStatus}
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditor(row.teamId)}
                        className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2.5 py-1 text-xs font-medium text-white hover:bg-[#9333EA] transition-colors"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editingTeam)}
        onClose={() => !saving && setEditingTeam(null)}
        title={editingTeam ? `Qualifier Status · ${editingTeam.name}` : 'Qualifier Status'}
        description={editingTeam ? `${editingTeam.teamCode} · ${editingTeam.track}` : undefined}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveQualifiers(e)} className="space-y-5">
          <div className="space-y-4">
            {(
              [
                {
                  meta: QUALIFIER_ROUNDS[0],
                  value: round1,
                  setter: setRound1,
                },
                {
                  meta: QUALIFIER_ROUNDS[1],
                  value: round2,
                  setter: setRound2,
                },
                {
                  meta: QUALIFIER_ROUNDS[2],
                  value: round3,
                  setter: setRound3,
                },
              ] as const
            ).map(({ meta, value, setter }) => (
              <div
                key={meta.key}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#040406] p-3.5"
              >
                <div>
                  <div className="text-xs text-zinc-400">
                    {meta.day} · {meta.label}
                  </div>
                  <div className="text-sm font-semibold text-white">{meta.name}</div>
                </div>
                <div
                  role="group"
                  aria-label={`${meta.label} status`}
                  className="inline-flex items-center rounded-md border border-white/10 bg-[#0a0a0e] p-0.5 text-xs"
                >
                  {(
                    [
                      { id: 'pending', label: 'Pending' },
                      { id: 'qualified', label: 'Qualified' },
                      { id: 'eliminated', label: 'Out' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setter(opt.id)}
                      className={`rounded px-2.5 py-1 font-medium transition-colors ${
                        value === opt.id
                          ? opt.id === 'qualified'
                            ? 'bg-emerald-600 text-white'
                            : opt.id === 'eliminated'
                              ? 'bg-rose-600 text-white'
                              : 'bg-white/15 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#040406] px-4 py-3">
            <div>
              <div className="text-xs font-medium text-zinc-400">Resulting Progression</div>
              <div className="text-xs text-zinc-300 mt-0.5">{previewSummary.stageLabel}</div>
            </div>
            <span className="font-mono tabular-nums text-lg font-bold text-[#A855F7]">
              {previewSummary.shortStatus}
            </span>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 accent-[#A855F7]"
            />
            Visible on public qualifier standings
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={() => setEditingTeam(null)}
              disabled={saving}
              className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-white/6"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9333EA] px-5 py-2 text-sm font-semibold text-white hover:bg-[#A855F7] disabled:opacity-60"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Updating…' : 'Save Qualifier Status'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
