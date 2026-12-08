import {
  assertSupabaseConfigured,
  isMissingColumnError,
  isRpcMissingError,
  isSchemaMissingError,
  supabase,
} from '../lib/supabase';
import {
  SAMPLE_ANNOUNCEMENTS,
  SAMPLE_EVENT_CONFIG,
  SAMPLE_LEADERBOARD,
  SAMPLE_SERVICES,
  SAMPLE_TEAMS,
  SAMPLE_WINNERS,
} from '../data/sampleData';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_SOCIAL_LINKS,
  type ActivityLog,
  type AdminAllowlistSlot,
  type AdminGrant,
  type Announcement,
  type CompetitionRound,
  type CompetitionRoundState,
  type CompetitionStatus,
  type EventConfig,
  type EventFeedback,
  type FeedbackSource,
  type FeedbackStatus,
  type LeaderboardEntry,
  type PublicTeamHistoryEntry,
  type RankingAuditLog,
  type RankingChangeType,
  type RoundStatus,
  type ServiceActivity,
  type Suggestion,
  type SuggestionCategory,
  type SuggestionStatus,
  type Team,
  type TeamApprovalStatus,
  type TeamRoundHistoryEntry,
  type TeamRoundProgress,
  type UpgradeSchemaStatus,
  type UserProfile,
  type Winner,
} from '../types';
import {
  clampRating,
  FEEDBACK_LIMITS,
  parseFeedbackFromSuggestion,
  serializeFeedbackToSuggestionMessage,
  type FeedbackFormInput,
} from '../utils/feedback';
import {
  computeQualifierSummary,
  computeTotalScore,
  computeTrend,
  DEFAULT_COMPETITION_ROUNDS,
  encodeRoundStatus,
  sanitizeScore,
} from '../utils/ranking';
import { sanitizeUrl } from '../utils/url';
import { normalizeSuggestionStatus, SCHEMA_LIMITS } from '../utils/validation';

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toNullableIso(value: string | undefined | null): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

interface RawMemberRow {
  full_name?: unknown;
  is_leader?: unknown;
  created_at?: unknown;
}

function extractMembers(raw: unknown, fallbackLeader?: string): string[] {
  if (Array.isArray(raw) && raw.length > 0) {
    const sorted = [...(raw as RawMemberRow[])].sort((a, b) => {
      if (Boolean(a.is_leader) !== Boolean(b.is_leader)) return a.is_leader ? -1 : 1;
      return String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''));
    });
    const names = sorted
      .map((m) => String(m.full_name ?? '').trim())
      .filter(Boolean)
      .slice(0, SCHEMA_LIMITS.teamMembersMax);
    if (names.length > 0) return names;
  }
  return fallbackLeader?.trim() ? [fallbackLeader.trim()] : [];
}

// ---------------------------------------------------------------------------
// Row Mappers (snake_case PostgreSQL -> camelCase TypeScript)
// ---------------------------------------------------------------------------
export function mapEventRow(row: Record<string, unknown>): EventConfig {
  return {
    id: String(row.id ?? 'main'),
    title: String(row.title ?? 'AWS Student Builder Group'),
    tagline: String(row.tagline ?? ''),
    headline: String(row.headline ?? ''),
    description: String(row.description ?? ''),
    eventDate: row.event_date ? String(row.event_date) : '',
    endDate: row.end_date ? String(row.end_date) : '',
    venue: String(row.venue ?? ''),
    venueDetails: String(row.venue_details ?? ''),
    status: (row.status as EventConfig['status']) ?? 'live',
    countdownEnabled: Boolean(row.countdown_enabled ?? true),
    countdownTarget: row.countdown_target ? String(row.countdown_target) : '',
    countdownLabel: String(row.countdown_label ?? 'Submission deadline'),
    winnersPublished: Boolean(row.winners_published ?? false),
    winnerAnnouncementDate: row.winner_announcement_date
      ? String(row.winner_announcement_date)
      : '',
    winnerIntro: String(row.winner_intro ?? ''),
    highlights: Array.isArray(row.highlights) ? row.highlights.map(String).slice(0, 6) : [],
    contactEmail: String(row.contact_email ?? ''),
    contactPhone: String(row.contact_phone ?? ''),
    socialGithub: sanitizeUrl(String(row.social_github ?? '')),
    socialLinkedin:
      sanitizeUrl(String(row.social_linkedin ?? '')) || DEFAULT_SOCIAL_LINKS.linkedin,
    socialDiscord: sanitizeUrl(String(row.social_discord ?? '')),
    socialInstagram:
      sanitizeUrl(String(row.social_instagram ?? '')) || DEFAULT_SOCIAL_LINKS.instagram,
    socialYoutube:
      sanitizeUrl(String(row.social_youtube ?? '')) || DEFAULT_SOCIAL_LINKS.youtube,
    socialBuilderCenter:
      sanitizeUrl(String(row.social_builder_center ?? '')) || DEFAULT_SOCIAL_LINKS.builderCenter,
    updatedAt: toDate(row.updated_at),
  };
}

export function mapTeamRow(row: Record<string, unknown>): Team {
  const leaderName = String(row.leader_name ?? '');
  const rawApproval = String(row.approval_status ?? 'approved');
  const approvalStatus: TeamApprovalStatus =
    rawApproval === 'pending' || rawApproval === 'rejected' ? rawApproval : 'approved';
  const rawCompStatus = String(row.competition_status ?? 'in_progress');
  const competitionStatus: CompetitionStatus =
    rawCompStatus === 'qualified' ||
    rawCompStatus === 'eliminated' ||
    rawCompStatus === 'finalist'
      ? rawCompStatus
      : 'in_progress';
  const currentRound = Number(row.current_round ?? 1);

  return {
    id: String(row.id ?? ''),
    teamCode: String(row.team_code ?? ''),
    name: String(row.name ?? ''),
    track: String(row.track ?? ''),
    leaderName,
    members: extractMembers(row.team_members, leaderName),
    projectTitle: String(row.project_title ?? ''),
    description: String(row.description ?? ''),
    logoUrl: sanitizeUrl(String(row.logo_url ?? '')),
    featured: Boolean(row.featured ?? false),
    published: Boolean(row.published ?? true),
    approvalStatus,
    currentRound: Number.isFinite(currentRound) && currentRound >= 1 ? Math.round(currentRound) : 1,
    competitionStatus,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapLeaderboardRow(row: Record<string, unknown>): LeaderboardEntry {
  const joinedTeam = (
    Array.isArray(row.teams) ? row.teams[0] : row.teams
  ) as Record<string, unknown> | null | undefined;

  const innovationScore = Number(row.innovation_score ?? 0);
  const architectureScore = Number(row.architecture_score ?? 0);
  const executionScore = Number(row.execution_score ?? 0);
  const bonusPoints = Number(row.bonus_points ?? 0);
  const totalScore =
    row.total_score !== undefined && row.total_score !== null
      ? Number(row.total_score)
      : computeTotalScore({ innovationScore, architectureScore, executionScore, bonusPoints });
  const numericScore =
    row.numeric_score !== undefined && row.numeric_score !== null
      ? Number(row.numeric_score)
      : 0;
  const rawManualRank = row.manual_rank;
  const manualRank =
    rawManualRank !== undefined && rawManualRank !== null && Number.isFinite(Number(rawManualRank))
      ? Math.max(1, Math.round(Number(rawManualRank)))
      : null;

  const leaderName = joinedTeam ? String(joinedTeam.leader_name ?? '') : '';
  const rawCompStatus = joinedTeam ? String(joinedTeam.competition_status ?? '') : '';
  const competitionStatus: CompetitionStatus | undefined =
    rawCompStatus === 'in_progress' ||
    rawCompStatus === 'qualified' ||
    rawCompStatus === 'eliminated' ||
    rawCompStatus === 'finalist'
      ? rawCompStatus
      : undefined;

  return {
    id: String(row.id ?? row.team_id ?? ''),
    teamId: String(row.team_id ?? ''),
    teamCode: joinedTeam ? String(joinedTeam.team_code ?? '') : '',
    teamName: joinedTeam ? String(joinedTeam.name ?? 'Unnamed Team') : 'Unnamed Team',
    track: joinedTeam ? String(joinedTeam.track ?? '') : '',
    members: joinedTeam ? extractMembers(joinedTeam.team_members, leaderName) : [],
    innovationScore,
    architectureScore,
    executionScore,
    bonusPoints,
    totalScore,
    numericScore: Number.isFinite(numericScore) ? numericScore : 0,
    manualRank,
    manualOverride: Boolean(row.manual_override ?? false) && manualRank !== null,
    overrideReason: String(row.override_reason ?? ''),
    overrideUpdatedBy: String(row.override_updated_by ?? ''),
    overrideUpdatedAt: toDate(row.override_updated_at),
    currentRound:
      joinedTeam && joinedTeam.current_round !== undefined
        ? Math.max(1, Math.round(Number(joinedTeam.current_round) || 1))
        : undefined,
    competitionStatus,
    lastDelta: Number(row.last_delta ?? 0),
    trend: (row.trend as LeaderboardEntry['trend']) ?? 'steady',
    published: Boolean(row.published ?? true),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapCompetitionRoundRow(row: Record<string, unknown>): CompetitionRound {
  const rawState = String(row.status ?? 'upcoming');
  const status: CompetitionRoundState =
    rawState === 'active' || rawState === 'completed' ? rawState : 'upcoming';
  return {
    id: String(row.id ?? ''),
    roundNumber: Math.max(1, Math.round(Number(row.round_number ?? 1))),
    name: String(row.name ?? 'Round'),
    dayLabel: String(row.day_label ?? 'Day 1'),
    description: String(row.description ?? ''),
    status,
    isFinale: Boolean(row.is_finale ?? false),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapRoundProgressRow(row: Record<string, unknown>): TeamRoundProgress {
  const raw = String(row.status ?? 'pending');
  const status: RoundStatus =
    raw === 'in_progress' || raw === 'qualified' || raw === 'eliminated' || raw === 'finalist'
      ? raw
      : 'pending';
  return {
    id: String(row.id ?? ''),
    teamId: String(row.team_id ?? ''),
    roundId: String(row.round_id ?? ''),
    status,
    score: Number.isFinite(Number(row.score)) ? Number(row.score) : 0,
    updatedAt: toDate(row.updated_at),
  };
}

export function mapWinnerRow(row: Record<string, unknown>): Winner {
  const joinedTeam = (
    Array.isArray(row.teams) ? row.teams[0] : row.teams
  ) as Record<string, unknown> | null | undefined;
  const pos = Number(row.position ?? 1);
  const leaderName = joinedTeam ? String(joinedTeam.leader_name ?? '') : '';

  return {
    id: String(row.id ?? ''),
    position: (pos === 1 || pos === 2 || pos === 3 ? pos : 1) as 1 | 2 | 3,
    teamId: String(row.team_id ?? ''),
    teamCode: joinedTeam ? String(joinedTeam.team_code ?? '') : '',
    teamName: joinedTeam ? String(joinedTeam.name ?? '') : '',
    projectTitle: joinedTeam ? String(joinedTeam.project_title ?? '') : '',
    track: joinedTeam ? String(joinedTeam.track ?? '') : '',
    members: joinedTeam ? extractMembers(joinedTeam.team_members, leaderName) : [],
    score: Number(row.score ?? 0),
    prize: String(row.prize ?? ''),
    description: String(row.description ?? ''),
    announcedDate: row.announced_date ? String(row.announced_date) : '',
    published: Boolean(row.published ?? false),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapServiceRow(row: Record<string, unknown>): ServiceActivity {
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    category: (row.category as ServiceActivity['category']) ?? 'Workshop',
    description: String(row.description ?? ''),
    schedule: String(row.schedule ?? ''),
    location: String(row.location ?? ''),
    speaker: String(row.speaker ?? ''),
    iconName: String(row.icon_name ?? 'cloud'),
    imageUrl: sanitizeUrl(String(row.image_url ?? '')),
    capacity: String(row.capacity ?? ''),
    published: Boolean(row.published ?? true),
    displayOrder: Number(row.display_order ?? 0),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapAnnouncementRow(row: Record<string, unknown>): Announcement {
  return {
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    category: (row.category as Announcement['category']) ?? 'General',
    pinned: Boolean(row.pinned ?? false),
    published: Boolean(row.published ?? true),
    authorName: String(row.author_name ?? 'Event Organizers'),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapSuggestionRow(row: Record<string, unknown>): Suggestion {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    teamName: String(row.team_name ?? ''),
    category: (row.category as SuggestionCategory) ?? 'Other',
    message: String(row.message ?? ''),
    status: normalizeSuggestionStatus(String(row.status ?? 'pending')),
    adminNotes: String(row.admin_notes ?? ''),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

export function mapFeedbackRow(row: Record<string, unknown>): EventFeedback {
  const isAnonymous = Boolean(row.is_anonymous ?? false);
  return {
    id: String(row.id ?? ''),
    overallRating: clampRating(row.overall_rating),
    organizationRating: clampRating(row.organization_rating),
    learningRating: clampRating(row.learning_rating),
    likedMost: String(row.liked_most ?? ''),
    shouldImprove: String(row.should_improve ?? ''),
    additionalSuggestions: String(row.additional_suggestions ?? ''),
    isAnonymous,
    name: isAnonymous ? '' : String(row.name ?? ''),
    teamName: isAnonymous ? '' : String(row.team_name ?? ''),
    status: (row.status as FeedbackStatus) ?? 'new',
    adminNotes: String(row.admin_notes ?? ''),
    source: 'feedback',
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Public Reads
// ---------------------------------------------------------------------------
export async function fetchPublicEventConfig(): Promise<EventConfig | null> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('id', 'main')
    .maybeSingle();
  if (error) throw error;
  return data ? mapEventRow(data as Record<string, unknown>) : null;
}

export async function fetchPublicTeams(): Promise<Team[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('teams')
    .select(
      'id, team_code, name, track, leader_name, project_title, description, logo_url, featured, published, approval_status, current_round, competition_status, created_at, updated_at, team_members(full_name, is_leader, created_at)'
    )
    .eq('published', true)
    .eq('approval_status', 'approved')
    .order('team_code', { ascending: true })
    .limit(150);

  if (error) {
    if (isMissingColumnError(error)) {
      const { data: legacyData, error: legacyErr } = await supabase
        .from('teams')
        .select(
          'id, team_code, name, track, leader_name, project_title, description, logo_url, featured, published, created_at, updated_at, team_members(full_name, is_leader, created_at)'
        )
        .eq('published', true)
        .order('team_code', { ascending: true })
        .limit(150);
      if (legacyErr) throw legacyErr;
      return (legacyData ?? []).map((row) => mapTeamRow(row as Record<string, unknown>));
    }
    throw error;
  }
  return (data ?? []).map((row) => mapTeamRow(row as Record<string, unknown>));
}

export async function fetchPublicLeaderboard(): Promise<LeaderboardEntry[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('leaderboard')
    .select(
      '*, teams!inner(id, team_code, name, track, leader_name, current_round, competition_status, approval_status, team_members(full_name, is_leader, created_at))'
    )
    .eq('published', true)
    .order('total_score', { ascending: false })
    .limit(150);

  if (error) {
    if (isMissingColumnError(error)) {
      const { data: legacyData, error: legacyErr } = await supabase
        .from('leaderboard')
        .select(
          '*, teams!inner(id, team_code, name, track, leader_name, team_members(full_name, is_leader, created_at))'
        )
        .eq('published', true)
        .order('total_score', { ascending: false })
        .limit(150);
      if (legacyErr) throw legacyErr;
      return (legacyData ?? []).map((row) => mapLeaderboardRow(row as Record<string, unknown>));
    }
    throw error;
  }
  return (data ?? [])
    .filter((row) => {
      const t = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return !t?.approval_status || t.approval_status === 'approved';
    })
    .map((row) => mapLeaderboardRow(row as Record<string, unknown>));
}

export async function fetchPublicCompetitionRounds(): Promise<CompetitionRound[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('competition_rounds')
    .select('*')
    .order('round_number', { ascending: true })
    .limit(20);
  if (error) {
    if (isSchemaMissingError(error)) return DEFAULT_COMPETITION_ROUNDS;
    throw error;
  }
  const rows = (data ?? []).map((row) => mapCompetitionRoundRow(row as Record<string, unknown>));
  return rows.length > 0 ? rows : DEFAULT_COMPETITION_ROUNDS;
}

export async function fetchPublicTeamRoundProgress(): Promise<TeamRoundProgress[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('team_round_progress')
    .select('id, team_id, round_id, status, score, updated_at')
    .limit(1000);
  if (error) {
    if (isSchemaMissingError(error)) return [];
    throw error;
  }
  return (data ?? []).map((row) => mapRoundProgressRow(row as Record<string, unknown>));
}

export async function fetchPublicTeamHistory(teamId: string): Promise<PublicTeamHistoryEntry[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('get_public_team_history', {
    p_team_id: teamId,
  });
  if (error) {
    if (isRpcMissingError(error) || isSchemaMissingError(error)) return [];
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.map((row: Record<string, unknown>) => ({
    id: String(row.id ?? ''),
    roundNumber: Number(row.round_number ?? 1),
    roundName: String(row.round_name ?? ''),
    previousStatus: String(row.previous_status ?? 'pending'),
    newStatus: String(row.new_status ?? 'pending'),
    newScore: Number(row.new_score ?? 0),
    createdAt: toDate(row.created_at),
  }));
}

export async function fetchPublicWinners(): Promise<Winner[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('winners')
    .select('*, teams!inner(id, team_code, name, project_title, track, leader_name, team_members(full_name, is_leader, created_at))')
    .eq('published', true)
    .order('position', { ascending: true })
    .limit(10);
  if (error) throw error;
  return (data ?? []).map((row) => mapWinnerRow(row as Record<string, unknown>));
}

export async function fetchPublicServices(): Promise<ServiceActivity[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .eq('published', true)
    .order('display_order', { ascending: true })
    .order('title', { ascending: true })
    .limit(60);
  if (error) throw error;
  return (data ?? []).map((row) => mapServiceRow(row as Record<string, unknown>));
}

export async function fetchPublicAnnouncements(): Promise<Announcement[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .eq('published', true)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) throw error;
  return (data ?? []).map((row) => mapAnnouncementRow(row as Record<string, unknown>));
}

// ---------------------------------------------------------------------------
// Audit Logging (best-effort; never blocks primary admin mutation)
// ---------------------------------------------------------------------------
async function recordAdminActivity(
  action: string,
  entityType: string,
  entityTitle: string
): Promise<void> {
  try {
    const { data } = await supabase.auth.getUser();
    const actorEmail = data.user?.email;
    if (!actorEmail) return;
    await supabase.from('activity_logs').insert({
      action: action.slice(0, 120),
      entity_type: entityType.slice(0, 50),
      entity_title: (entityTitle || 'Untitled').slice(0, 160),
      actor_email: actorEmail.slice(0, 160),
    });
  } catch {
    // Non-critical audit entry skipped silently
  }
}

export async function fetchRecentActivityLogs(maxItems = 15): Promise<ActivityLog[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(maxItems);

  if (error) {
    // Gracefully return empty list if optional activity_logs table wasn't created yet
    if (error.code === 'PGRST205' || error.code === '42P01') return [];
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: String(row.id ?? ''),
    action: String(row.action ?? ''),
    entityType: String(row.entity_type ?? ''),
    entityTitle: String(row.entity_title ?? ''),
    actorEmail: String(row.actor_email ?? ''),
    createdAt: toDate(row.created_at),
  }));
}

// ---------------------------------------------------------------------------
// Public Suggestion Submission (write-only for public visitors — NO .select())
// ---------------------------------------------------------------------------
export async function submitSuggestion(payload: {
  name: string;
  teamName: string;
  category: SuggestionCategory;
  message: string;
}): Promise<string> {
  assertSupabaseConfigured();
  const id = generateUuid();
  const baseRow = {
    id,
    name: payload.name.trim().slice(0, SCHEMA_LIMITS.suggestionNameMax),
    team_name: payload.teamName.trim().slice(0, SCHEMA_LIMITS.suggestionTeamMax),
    category: payload.category,
    message: payload.message.trim().slice(0, SCHEMA_LIMITS.suggestionMessageMax),
    admin_notes: '',
  };

  const { error } = await supabase.from('suggestions').insert({
    ...baseRow,
    status: 'pending',
  });

  if (error) {
    // Graceful compatibility if live DB still runs pre-003 check constraint ('new' | 'reviewed' | 'archived')
    if (error.code === '23514' || error.code === '42501') {
      const { error: fallbackErr } = await supabase.from('suggestions').insert({
        ...baseRow,
        status: 'new',
      });
      if (fallbackErr) throw fallbackErr;
      return id;
    }
    throw error;
  }
  return id;
}

// ---------------------------------------------------------------------------
// Public Team Registration (SECURITY DEFINER RPC -> creates PENDING team only)
// ---------------------------------------------------------------------------
export async function registerTeamPublic(payload: {
  teamCode: string;
  name: string;
  track: string;
  leaderName: string;
  contactEmail: string;
  institution?: string;
  members: string[];
  projectTitle: string;
  description: string;
}): Promise<string> {
  assertSupabaseConfigured();
  const cleanMembers = Array.from(
    new Set(
      payload.members
        .map((m) => m.trim().slice(0, SCHEMA_LIMITS.teamMemberNameMax))
        .filter(Boolean)
    )
  ).slice(0, SCHEMA_LIMITS.teamMembersMax);

  const { data, error } = await supabase.rpc('register_team_public', {
    p_team_code: payload.teamCode.trim().toUpperCase().slice(0, 24),
    p_name: payload.name.trim().slice(0, SCHEMA_LIMITS.teamNameMax),
    p_track: payload.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax),
    p_leader_name: payload.leaderName.trim().slice(0, SCHEMA_LIMITS.teamLeaderMax),
    p_members: cleanMembers,
    p_project_title: payload.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
    p_description: payload.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
    p_contact_email: payload.contactEmail.trim().toLowerCase().slice(0, 160),
    p_institution: (payload.institution ?? '').trim().slice(0, 140),
  });

  if (error) {
    if (isRpcMissingError(error)) {
      throw new Error(
        'Public team registration requires running supabase/migrations/003_live_event_upgrade.sql in your Supabase SQL Editor first.'
      );
    }
    throw error;
  }
  return String(data ?? '');
}

// ---------------------------------------------------------------------------
// Public Event Feedback Submission (write-only — NO .select())
// Uses dedicated public.feedback table when present, and falls back seamlessly
// to the existing private public.suggestions table so zero setup blocks users.
// ---------------------------------------------------------------------------
export async function submitEventFeedback(
  payload: FeedbackFormInput
): Promise<{ id: string; source: FeedbackSource }> {
  assertSupabaseConfigured();
  const id = generateUuid();
  const isAnonymous = Boolean(payload.isAnonymous);
  const cleanName = isAnonymous ? '' : payload.name.trim().slice(0, FEEDBACK_LIMITS.nameMax);
  const cleanTeam = isAnonymous
    ? ''
    : payload.teamName.trim().slice(0, FEEDBACK_LIMITS.teamNameMax);
  const overallRating = clampRating(payload.overallRating);
  const organizationRating = clampRating(payload.organizationRating);
  const learningRating = clampRating(payload.learningRating);
  const likedMost = payload.likedMost.trim().slice(0, FEEDBACK_LIMITS.likedMostMax);
  const shouldImprove = payload.shouldImprove.trim().slice(0, FEEDBACK_LIMITS.shouldImproveMax);
  const additionalSuggestions = payload.additionalSuggestions
    .trim()
    .slice(0, FEEDBACK_LIMITS.additionalSuggestionsMax);

  const { error: feedbackErr } = await supabase.from('feedback').insert({
    id,
    overall_rating: overallRating,
    organization_rating: organizationRating,
    learning_rating: learningRating,
    liked_most: likedMost,
    should_improve: shouldImprove,
    additional_suggestions: additionalSuggestions,
    is_anonymous: isAnonymous,
    name: cleanName,
    team_name: cleanTeam,
    status: 'new',
    admin_notes: '',
  });

  if (!feedbackErr) {
    return { id, source: 'feedback' };
  }

  if (!isSchemaMissingError(feedbackErr)) {
    throw feedbackErr;
  }

  const encodedMessage = serializeFeedbackToSuggestionMessage({
    overallRating,
    organizationRating,
    learningRating,
    likedMost,
    shouldImprove,
    additionalSuggestions,
    isAnonymous,
  });

  const { error: fallbackErr } = await supabase.from('suggestions').insert({
    id,
    name: cleanName,
    team_name: cleanTeam,
    category: 'Event Experience',
    message: encodedMessage,
    status: 'new',
    admin_notes: '',
  });
  if (fallbackErr) throw fallbackErr;

  return { id, source: 'suggestions' };
}

// ---------------------------------------------------------------------------
// Event Config CRUD (Admin)
// ---------------------------------------------------------------------------
export async function saveEventConfig(
  config: Omit<EventConfig, 'id' | 'updatedAt'>
): Promise<void> {
  assertSupabaseConfigured();
  const cleanTitle = config.title.trim().slice(0, SCHEMA_LIMITS.eventTitleMax);
  const basePayload = {
    id: 'main',
    title: cleanTitle,
    tagline: config.tagline.trim().slice(0, SCHEMA_LIMITS.eventTaglineMax),
    headline: config.headline.trim().slice(0, SCHEMA_LIMITS.eventHeadlineMax),
    description: config.description.trim().slice(0, SCHEMA_LIMITS.eventDescriptionMax),
    event_date: toNullableIso(config.eventDate),
    end_date: toNullableIso(config.endDate),
    venue: config.venue.trim().slice(0, SCHEMA_LIMITS.venueMax),
    venue_details: config.venueDetails.trim().slice(0, SCHEMA_LIMITS.venueDetailsMax),
    status: config.status,
    countdown_enabled: Boolean(config.countdownEnabled),
    countdown_target: toNullableIso(config.countdownTarget),
    countdown_label: config.countdownLabel.trim().slice(0, 80),
    winners_published: Boolean(config.winnersPublished),
    winner_announcement_date: toNullableIso(config.winnerAnnouncementDate),
    winner_intro: config.winnerIntro.trim().slice(0, SCHEMA_LIMITS.winnerIntroMax),
    highlights: config.highlights
      .map((h) => h.trim().slice(0, SCHEMA_LIMITS.highlightMaxLen))
      .filter(Boolean)
      .slice(0, SCHEMA_LIMITS.highlightMaxItems),
    contact_email: config.contactEmail.trim().slice(0, 120),
    contact_phone: config.contactPhone.trim().slice(0, 40),
    social_github: sanitizeUrl(config.socialGithub).slice(0, SCHEMA_LIMITS.socialUrlMax),
    social_linkedin: sanitizeUrl(config.socialLinkedin).slice(0, SCHEMA_LIMITS.socialUrlMax),
    social_discord: sanitizeUrl(config.socialDiscord).slice(0, SCHEMA_LIMITS.socialUrlMax),
    social_instagram: sanitizeUrl(config.socialInstagram).slice(0, SCHEMA_LIMITS.socialUrlMax),
  };

  const extendedPayload = {
    ...basePayload,
    social_youtube: sanitizeUrl(config.socialYoutube).slice(0, SCHEMA_LIMITS.socialUrlMax),
    social_builder_center: sanitizeUrl(config.socialBuilderCenter).slice(
      0,
      SCHEMA_LIMITS.socialUrlMax
    ),
  };

  const { error } = await supabase.from('events').upsert(extendedPayload, { onConflict: 'id' });
  if (error) {
    // Gracefully support Supabase schemas created before social_youtube/social_builder_center existed
    if (error.code === 'PGRST204' || error.message?.includes('social_')) {
      const { error: fallbackErr } = await supabase
        .from('events')
        .upsert(basePayload, { onConflict: 'id' });
      if (fallbackErr) throw fallbackErr;
    } else {
      throw error;
    }
  }
  await recordAdminActivity('Updated event configuration', 'event', cleanTitle);
}

// ---------------------------------------------------------------------------
// Teams + Team Members + Leaderboard CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllTeamsAdmin(): Promise<Team[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('teams')
    .select('*, team_members(full_name, is_leader, created_at)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;

  const teams = (data ?? []).map((row) => mapTeamRow(row as Record<string, unknown>));

  // Best-effort attach private contact emails from admin-only team_contacts table
  try {
    const { data: contacts, error: cErr } = await supabase
      .from('team_contacts')
      .select('team_id, contact_email, institution');
    if (!cErr && Array.isArray(contacts)) {
      const contactMap = new Map(
        contacts.map((c) => [
          String(c.team_id),
          {
            email: String(c.contact_email ?? ''),
            institution: String(c.institution ?? ''),
          },
        ])
      );
      for (const team of teams) {
        const contact = contactMap.get(team.id);
        if (contact) {
          team.contactEmail = contact.email;
          team.institution = contact.institution;
        }
      }
    }
  } catch {
    // Optional migration 003 table not applied yet
  }

  return teams;
}

export async function setTeamApprovalStatusAdmin(
  team: Team,
  decision: 'approved' | 'rejected'
): Promise<void> {
  assertSupabaseConfigured();
  const isApproved = decision === 'approved';
  const { error } = await supabase
    .from('teams')
    .update({
      approval_status: decision,
      published: isApproved,
    })
    .eq('id', team.id);

  if (error) {
    if (isMissingColumnError(error)) {
      const { error: fallbackErr } = await supabase
        .from('teams')
        .update({ published: isApproved })
        .eq('id', team.id);
      if (fallbackErr) throw fallbackErr;
    } else {
      throw error;
    }
  }

  if (isApproved) {
    // Ensure a leaderboard row exists without overwriting any existing scores or manual override
    const { data: existingLb } = await supabase
      .from('leaderboard')
      .select('id')
      .eq('team_id', team.id)
      .maybeSingle();

    if (!existingLb) {
      await supabase.from('leaderboard').insert({
        team_id: team.id,
        innovation_score: encodeRoundStatus('in_progress'),
        architecture_score: 0,
        execution_score: 0,
        bonus_points: 0,
        last_delta: 0,
        trend: 'steady',
        published: true,
      });
    } else {
      await supabase.from('leaderboard').update({ published: true }).eq('team_id', team.id);
    }

    // Best-effort initialize Round 1 progress
    try {
      const { data: r1 } = await supabase
        .from('competition_rounds')
        .select('id')
        .eq('round_number', 1)
        .maybeSingle();
      if (r1?.id) {
        await supabase.from('team_round_progress').upsert(
          {
            team_id: team.id,
            round_id: r1.id,
            status: 'in_progress',
            score: 0,
          },
          { onConflict: 'team_id,round_id', ignoreDuplicates: true }
        );
      }
    } catch {
      // Optional 003 table
    }
  } else {
    await supabase.from('leaderboard').update({ published: false }).eq('team_id', team.id);
  }

  await recordAdminActivity(
    isApproved ? 'Approved team registration' : 'Rejected team registration',
    'team',
    `${team.teamCode} · ${team.name}`
  );
}

async function replaceTeamMembers(
  teamId: string,
  members: string[],
  leaderName: string
): Promise<void> {
  const { error: delError } = await supabase
    .from('team_members')
    .delete()
    .eq('team_id', teamId);
  if (delError) throw delError;

  const cleanMembers = Array.from(
    new Set(
      members
        .map((m) => m.trim().slice(0, SCHEMA_LIMITS.teamMemberNameMax))
        .filter(Boolean)
    )
  ).slice(0, SCHEMA_LIMITS.teamMembersMax);

  const normalizedLeader = leaderName.trim().toLowerCase();
  if (cleanMembers.length === 0 && leaderName.trim()) {
    cleanMembers.push(leaderName.trim().slice(0, SCHEMA_LIMITS.teamMemberNameMax));
  }

  if (cleanMembers.length > 0) {
    const rows = cleanMembers.map((fullName) => ({
      team_id: teamId,
      full_name: fullName,
      role_title: fullName.toLowerCase() === normalizedLeader ? 'Team Lead' : 'Builder',
      is_leader: fullName.toLowerCase() === normalizedLeader,
    }));
    const { error: insError } = await supabase.from('team_members').insert(rows);
    if (insError) throw insError;
  }
}

export async function createTeamWithLeaderboard(input: {
  teamCode: string;
  name: string;
  track: string;
  leaderName: string;
  members: string[];
  projectTitle: string;
  description: string;
  logoUrl: string;
  featured: boolean;
  published: boolean;
}): Promise<string> {
  assertSupabaseConfigured();
  const code = input.teamCode.trim().slice(0, 24);
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.teamNameMax);
  const track = input.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax);
  const leaderName = input.leaderName.trim().slice(0, SCHEMA_LIMITS.teamLeaderMax);

  const { data: teamRow, error: teamErr } = await supabase
    .from('teams')
    .insert({
      team_code: code,
      name,
      track,
      leader_name: leaderName,
      project_title: input.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      logo_url: sanitizeUrl(input.logoUrl).slice(0, SCHEMA_LIMITS.urlMax),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
    })
    .select('id')
    .single();

  if (teamErr) throw teamErr;
  const teamId = String(teamRow.id);

  await replaceTeamMembers(teamId, input.members, leaderName);

  const { error: lbErr } = await supabase.from('leaderboard').insert({
    team_id: teamId,
    innovation_score: 0,
    architecture_score: 0,
    execution_score: 0,
    bonus_points: 0,
    last_delta: 0,
    trend: 'steady',
    published: Boolean(input.published),
  });
  if (lbErr) throw lbErr;

  await recordAdminActivity('Created team', 'team', `${code} · ${name}`);
  return teamId;
}

export async function updateTeamAndSyncLeaderboard(
  teamId: string,
  input: {
    teamCode: string;
    name: string;
    track: string;
    leaderName: string;
    members: string[];
    projectTitle: string;
    description: string;
    logoUrl: string;
    featured: boolean;
    published: boolean;
  }
): Promise<void> {
  assertSupabaseConfigured();
  const code = input.teamCode.trim().slice(0, 24);
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.teamNameMax);
  const track = input.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax);
  const leaderName = input.leaderName.trim().slice(0, SCHEMA_LIMITS.teamLeaderMax);

  const { error: teamErr } = await supabase
    .from('teams')
    .update({
      team_code: code,
      name,
      track,
      leader_name: leaderName,
      project_title: input.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      logo_url: sanitizeUrl(input.logoUrl).slice(0, SCHEMA_LIMITS.urlMax),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
    })
    .eq('id', teamId);

  if (teamErr) throw teamErr;

  await replaceTeamMembers(teamId, input.members, leaderName);

  await supabase
    .from('leaderboard')
    .update({ published: Boolean(input.published) })
    .eq('team_id', teamId);

  await recordAdminActivity('Updated team details', 'team', `${code} · ${name}`);
}

export async function deleteTeamCascade(teamId: string, teamLabel: string): Promise<void> {
  assertSupabaseConfigured();
  // Foreign keys on team_members, leaderboard, and winners use ON DELETE CASCADE
  const { error } = await supabase.from('teams').delete().eq('id', teamId);
  if (error) throw error;
  await recordAdminActivity('Deleted team', 'team', teamLabel);
}

// ---------------------------------------------------------------------------
// Leaderboard Score CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllLeaderboardAdmin(): Promise<LeaderboardEntry[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('leaderboard')
    .select('*, teams!inner(id, team_code, name, track, leader_name, team_members(full_name, is_leader, created_at))')
    .order('total_score', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((row) => mapLeaderboardRow(row as Record<string, unknown>));
}

export async function upsertLeaderboardScore(
  team: Team,
  scores: {
    innovationScore: number;
    architectureScore: number;
    executionScore: number;
    bonusPoints: number;
    published?: boolean;
  },
  previousTotal?: number
): Promise<void> {
  assertSupabaseConfigured();
  const innovationScore = sanitizeScore(scores.innovationScore, SCHEMA_LIMITS.scoreMax);
  const architectureScore = sanitizeScore(scores.architectureScore, SCHEMA_LIMITS.scoreMax);
  const executionScore = sanitizeScore(scores.executionScore, SCHEMA_LIMITS.scoreMax);
  const bonusPoints = sanitizeScore(scores.bonusPoints, SCHEMA_LIMITS.bonusMax);
  const totalScore = computeTotalScore({
    innovationScore,
    architectureScore,
    executionScore,
    bonusPoints,
  });

  let prev = previousTotal;
  if (prev === undefined) {
    const { data: existing } = await supabase
      .from('leaderboard')
      .select('total_score')
      .eq('team_id', team.id)
      .maybeSingle();
    prev = existing ? Number(existing.total_score ?? 0) : 0;
  }

  const { delta, trend } = computeTrend(prev, totalScore);

  const { error } = await supabase.from('leaderboard').upsert(
    {
      team_id: team.id,
      innovation_score: innovationScore,
      architecture_score: architectureScore,
      execution_score: executionScore,
      bonus_points: bonusPoints,
      last_delta: delta,
      trend,
      published: scores.published ?? team.published,
    },
    { onConflict: 'team_id' }
  );

  if (error) throw error;
  await recordAdminActivity(`Updated score to ${totalScore}`, 'leaderboard', team.name);
}

export async function upsertLeaderboardQualifier(
  team: Team,
  rounds: {
    round1: RoundStatus;
    round2: RoundStatus;
    round3: RoundStatus;
    numericScore?: number;
    published?: boolean;
  },
  previousTotal?: number
): Promise<void> {
  assertSupabaseConfigured();
  const r1 = encodeRoundStatus(rounds.round1);
  const r2 = encodeRoundStatus(rounds.round2);
  const r3 = encodeRoundStatus(rounds.round3);
  const totalScore = r1 + r2 + r3;

  const { data: existing } = await supabase
    .from('leaderboard')
    .select('id, total_score')
    .eq('team_id', team.id)
    .maybeSingle();

  const prev = previousTotal ?? (existing ? Number(existing.total_score ?? 0) : 0);
  const { delta, trend } = computeTrend(prev, totalScore);

  const baseFields: Record<string, unknown> = {
    innovation_score: r1,
    architecture_score: r2,
    execution_score: r3,
    bonus_points: 0,
    last_delta: delta,
    trend,
    published: rounds.published ?? team.published,
  };

  if (rounds.numericScore !== undefined && Number.isFinite(rounds.numericScore)) {
    baseFields.numeric_score = sanitizeScore(rounds.numericScore, SCHEMA_LIMITS.totalScoreMax);
  }

  // IMPORTANT: Deliberately omit manual_rank / manual_override so automatic qualifier & score
  // updates NEVER overwrite an active manual ranking override.
  const writeOp = existing
    ? supabase.from('leaderboard').update(baseFields).eq('team_id', team.id)
    : supabase.from('leaderboard').insert({ team_id: team.id, ...baseFields });

  const { error } = await writeOp;
  if (error) {
    if (isMissingColumnError(error) && 'numeric_score' in baseFields) {
      delete baseFields.numeric_score;
      const retryOp = existing
        ? supabase.from('leaderboard').update(baseFields).eq('team_id', team.id)
        : supabase.from('leaderboard').insert({ team_id: team.id, ...baseFields });
      const { error: retryErr } = await retryOp;
      if (retryErr) throw retryErr;
    } else {
      throw error;
    }
  }

  const summary = computeQualifierSummary(rounds);

  // Best-effort sync teams.current_round & competition_status
  try {
    await supabase
      .from('teams')
      .update({
        current_round: summary.currentRoundNumber,
        competition_status: summary.liveStatus,
      })
      .eq('id', team.id);
  } catch {
    // Optional 003 columns
  }

  await recordAdminActivity(
    `Updated qualifier (${summary.shortStatus} · R${summary.currentRoundNumber})`,
    'leaderboard',
    team.name
  );
}

// ---------------------------------------------------------------------------
// Advanced Leaderboard Score & Manual Ranking Override CRUD (Admin)
// ---------------------------------------------------------------------------
async function getCurrentActorEmail(): Promise<string> {
  try {
    const { data } = await supabase.auth.getUser();
    return (data.user?.email ?? '').slice(0, 160);
  } catch {
    return '';
  }
}

async function recordRankingAudit(entry: {
  teamId: string | null;
  teamName: string;
  previousRank: number;
  newRank: number;
  changeType: RankingChangeType;
  reason?: string;
}): Promise<void> {
  try {
    const actorEmail = await getCurrentActorEmail();
    await supabase.from('ranking_audit_logs').insert({
      team_id: entry.teamId,
      team_name: entry.teamName.slice(0, 120),
      previous_rank: Math.max(0, Math.round(entry.previousRank)),
      new_rank: Math.max(0, Math.round(entry.newRank)),
      change_type: entry.changeType,
      reason: (entry.reason ?? '').trim().slice(0, 240),
      actor_email: actorEmail,
    });
  } catch {
    // Non-blocking audit insert if 003 table not yet migrated
  }
}

export async function updateLeaderboardNumericScoreAdmin(
  team: Team,
  numericScore: number,
  published?: boolean
): Promise<void> {
  assertSupabaseConfigured();
  const cleanScore = sanitizeScore(numericScore, SCHEMA_LIMITS.totalScoreMax);
  const { data: existing } = await supabase
    .from('leaderboard')
    .select('id')
    .eq('team_id', team.id)
    .maybeSingle();

  const op = existing
    ? supabase
        .from('leaderboard')
        .update({
          numeric_score: cleanScore,
          ...(published !== undefined ? { published } : {}),
        })
        .eq('team_id', team.id)
    : supabase.from('leaderboard').insert({
        team_id: team.id,
        innovation_score: 0,
        architecture_score: 0,
        execution_score: 0,
        bonus_points: 0,
        numeric_score: cleanScore,
        last_delta: 0,
        trend: 'steady',
        published: published ?? team.published,
      });

  const { error } = await op;
  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        'Numeric judge scores require running supabase/migrations/003_live_event_upgrade.sql in your Supabase SQL Editor first.'
      );
    }
    throw error;
  }

  await recordAdminActivity(`Updated numeric score to ${cleanScore}`, 'leaderboard', team.name);
}

export async function setLeaderboardManualRankAdmin(params: {
  teamId: string;
  teamName: string;
  previousRank: number;
  newRank: number;
  changeType: RankingChangeType;
  reason?: string;
  published?: boolean;
  displaced?: {
    teamId: string;
    teamName: string;
    previousRank: number;
    newRank: number;
  };
}): Promise<void> {
  assertSupabaseConfigured();
  const targetRank = Math.max(1, Math.min(500, Math.round(params.newRank)));
  const actorEmail = await getCurrentActorEmail();
  const nowIso = new Date().toISOString();
  const cleanReason = (params.reason ?? '').trim().slice(0, 240);

  const { data: existing } = await supabase
    .from('leaderboard')
    .select('id')
    .eq('team_id', params.teamId)
    .maybeSingle();

  const fields = {
    manual_rank: targetRank,
    manual_override: true,
    override_reason: cleanReason,
    override_updated_by: actorEmail,
    override_updated_at: nowIso,
  };

  const op = existing
    ? supabase.from('leaderboard').update(fields).eq('team_id', params.teamId)
    : supabase.from('leaderboard').insert({
        team_id: params.teamId,
        innovation_score: 0,
        architecture_score: 0,
        execution_score: 0,
        bonus_points: 0,
        published: params.published ?? true,
        ...fields,
      });

  const { error } = await op;
  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        'Manual ranking overrides require running supabase/migrations/003_live_event_upgrade.sql in your Supabase SQL Editor first.'
      );
    }
    throw error;
  }

  await recordRankingAudit({
    teamId: params.teamId,
    teamName: params.teamName,
    previousRank: params.previousRank,
    newRank: targetRank,
    changeType: params.changeType,
    reason: cleanReason,
  });

  if (params.displaced) {
    const dRank = Math.max(1, Math.min(500, Math.round(params.displaced.newRank)));
    await supabase
      .from('leaderboard')
      .update({
        manual_rank: dRank,
        manual_override: true,
        override_updated_by: actorEmail,
        override_updated_at: nowIso,
      })
      .eq('team_id', params.displaced.teamId);

    await recordRankingAudit({
      teamId: params.displaced.teamId,
      teamName: params.displaced.teamName,
      previousRank: params.displaced.previousRank,
      newRank: dRank,
      changeType: params.changeType === 'move_up' ? 'move_down' : 'move_up',
      reason: `Swapped with ${params.teamName}`,
    });
  }

  await recordAdminActivity(
    `Manual rank #${params.previousRank} -> #${targetRank}`,
    'leaderboard',
    params.teamName
  );
}

export async function clearLeaderboardManualRankAdmin(
  teamId: string,
  teamName: string,
  previousRank: number
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('leaderboard')
    .update({
      manual_rank: null,
      manual_override: false,
      override_reason: '',
      override_updated_at: null,
    })
    .eq('team_id', teamId);
  if (error) throw error;

  await recordRankingAudit({
    teamId,
    teamName,
    previousRank,
    newRank: 0,
    changeType: 'clear_override',
    reason: 'Returned to automatic ranking',
  });
  await recordAdminActivity('Cleared manual rank override', 'leaderboard', teamName);
}

export async function clearAllManualOverridesAdmin(activeOverrideCount: number): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('leaderboard')
    .update({
      manual_rank: null,
      manual_override: false,
      override_reason: '',
      override_updated_at: null,
    })
    .eq('manual_override', true);
  if (error) throw error;

  await recordRankingAudit({
    teamId: null,
    teamName: 'All Pinned Teams',
    previousRank: activeOverrideCount,
    newRank: 0,
    changeType: 'clear_all',
    reason: 'Reset all manual ranking overrides to automatic scoring',
  });
  await recordAdminActivity(
    `Reset ${activeOverrideCount} manual rank override(s)`,
    'leaderboard',
    'Automatic Rankings'
  );
}

export async function fetchRankingAuditLogsAdmin(maxItems = 30): Promise<RankingAuditLog[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('ranking_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(maxItems);

  if (error) {
    if (isSchemaMissingError(error)) return [];
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: String(row.id ?? ''),
    teamId: row.team_id ? String(row.team_id) : null,
    teamName: String(row.team_name ?? ''),
    previousRank: Number(row.previous_rank ?? 0),
    newRank: Number(row.new_rank ?? 0),
    changeType: (row.change_type as RankingChangeType) ?? 'manual_override',
    reason: String(row.reason ?? ''),
    actorEmail: String(row.actor_email ?? ''),
    createdAt: toDate(row.created_at),
  }));
}

// ---------------------------------------------------------------------------
// Multi-Round Competition Management & History (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllCompetitionRoundsAdmin(): Promise<{
  rounds: CompetitionRound[];
  tableReady: boolean;
}> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('competition_rounds')
    .select('*')
    .order('round_number', { ascending: true })
    .limit(20);
  if (error) {
    if (isSchemaMissingError(error)) {
      return { rounds: DEFAULT_COMPETITION_ROUNDS, tableReady: false };
    }
    throw error;
  }
  return {
    rounds: (data ?? []).map((row) => mapCompetitionRoundRow(row as Record<string, unknown>)),
    tableReady: true,
  };
}

export async function createCompetitionRoundAdmin(input: {
  roundNumber: number;
  name: string;
  dayLabel: string;
  description: string;
  status: CompetitionRoundState;
  isFinale: boolean;
}): Promise<string> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('competition_rounds')
    .insert({
      round_number: Math.max(1, Math.min(20, Math.round(input.roundNumber))),
      name: input.name.trim().slice(0, 100),
      day_label: input.dayLabel.trim().slice(0, 40) || 'Day 1',
      description: input.description.trim().slice(0, 400),
      status: input.status,
      is_finale: Boolean(input.isFinale),
    })
    .select('id')
    .single();
  if (error) throw error;
  await recordAdminActivity(
    `Created Round ${input.roundNumber}`,
    'round',
    input.name.trim()
  );
  return String(data.id);
}

export async function updateCompetitionRoundAdmin(
  id: string,
  input: {
    roundNumber: number;
    name: string;
    dayLabel: string;
    description: string;
    status: CompetitionRoundState;
    isFinale: boolean;
  }
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('competition_rounds')
    .update({
      round_number: Math.max(1, Math.min(20, Math.round(input.roundNumber))),
      name: input.name.trim().slice(0, 100),
      day_label: input.dayLabel.trim().slice(0, 40) || 'Day 1',
      description: input.description.trim().slice(0, 400),
      status: input.status,
      is_finale: Boolean(input.isFinale),
    })
    .eq('id', id);
  if (error) throw error;
  await recordAdminActivity(
    `Updated Round ${input.roundNumber} (${input.status})`,
    'round',
    input.name.trim()
  );
}

export async function deleteCompetitionRoundAdmin(
  id: string,
  label: string
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('competition_rounds').delete().eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Deleted round', 'round', label);
}

export async function updateTeamRoundProgressAdmin(params: {
  team: Team;
  round: CompetitionRound;
  allRounds: CompetitionRound[];
  existingProgress: TeamRoundProgress[];
  newStatus: RoundStatus;
  newScore: number;
  note?: string;
}): Promise<void> {
  assertSupabaseConfigured();
  const cleanScore = sanitizeScore(params.newScore, 1000);
  const prevRow = params.existingProgress.find(
    (p) => p.teamId === params.team.id && p.roundId === params.round.id
  );
  const previousStatus = prevRow?.status ?? 'pending';
  const previousScore = prevRow?.score ?? 0;

  const { error } = await supabase.from('team_round_progress').upsert(
    {
      team_id: params.team.id,
      round_id: params.round.id,
      status: params.newStatus,
      score: cleanScore,
    },
    { onConflict: 'team_id,round_id' }
  );

  if (error) {
    if (isSchemaMissingError(error)) {
      throw new Error(
        'Multi-round tracking requires running supabase/migrations/003_live_event_upgrade.sql in your Supabase SQL Editor first.'
      );
    }
    throw error;
  }

  // Record immutable competition history
  const actorEmail = await getCurrentActorEmail();
  try {
    await supabase.from('team_round_history').insert({
      team_id: params.team.id,
      round_id: params.round.id,
      round_number: params.round.roundNumber,
      round_name: params.round.name.slice(0, 100),
      previous_status: previousStatus,
      new_status: params.newStatus,
      previous_score: previousScore,
      new_score: cleanScore,
      note: (params.note ?? '').trim().slice(0, 240),
      actor_email: actorEmail,
    });
  } catch {
    // Non-blocking history log
  }

  // Sync legacy leaderboard 3-round columns + numeric sum WITHOUT overwriting manual_override
  const updatedMap = new Map<string, { status: RoundStatus; score: number }>();
  for (const p of params.existingProgress) {
    if (p.teamId === params.team.id) {
      updatedMap.set(p.roundId, { status: p.status, score: p.score });
    }
  }
  updatedMap.set(params.round.id, { status: params.newStatus, score: cleanScore });

  const ordered = [...params.allRounds].sort((a, b) => a.roundNumber - b.roundNumber);
  const statusFor = (num: number): RoundStatus => {
    const r = ordered.find((x) => x.roundNumber === num);
    return r ? (updatedMap.get(r.id)?.status ?? 'pending') : 'pending';
  };

  let totalNumeric = 0;
  let currentRoundNum = ordered[0]?.roundNumber ?? 1;
  let liveCompStatus: CompetitionStatus = 'in_progress';

  for (const r of ordered) {
    const item = updatedMap.get(r.id);
    if (!item) continue;
    totalNumeric += item.score;
    if (item.status === 'finalist') {
      currentRoundNum = r.roundNumber;
      liveCompStatus = 'finalist';
    } else if (item.status === 'eliminated' && liveCompStatus !== 'finalist') {
      currentRoundNum = r.roundNumber;
      liveCompStatus = 'eliminated';
    } else if (item.status === 'in_progress' && liveCompStatus !== 'finalist') {
      currentRoundNum = r.roundNumber;
      liveCompStatus = 'in_progress';
    } else if (item.status === 'qualified' && liveCompStatus !== 'finalist') {
      const nextR = ordered.find((x) => x.roundNumber > r.roundNumber);
      currentRoundNum = nextR ? nextR.roundNumber : r.roundNumber;
      liveCompStatus = r.isFinale ? 'finalist' : 'qualified';
    }
  }

  const r1 = encodeRoundStatus(statusFor(1));
  const r2 = encodeRoundStatus(statusFor(2));
  const r3 = encodeRoundStatus(statusFor(3));

  const { data: existingLb } = await supabase
    .from('leaderboard')
    .select('id, numeric_score')
    .eq('team_id', params.team.id)
    .maybeSingle();

  const lbUpdate: Record<string, unknown> = {
    innovation_score: r1,
    architecture_score: r2,
    execution_score: r3,
    published: params.team.published,
  };
  if (totalNumeric > 0) {
    lbUpdate.numeric_score = Math.round(totalNumeric * 100) / 100;
  }

  if (existingLb) {
    await supabase.from('leaderboard').update(lbUpdate).eq('team_id', params.team.id);
  } else {
    await supabase.from('leaderboard').insert({
      team_id: params.team.id,
      bonus_points: 0,
      last_delta: 0,
      trend: 'steady',
      ...lbUpdate,
    });
  }

  await supabase
    .from('teams')
    .update({
      current_round: currentRoundNum,
      competition_status: liveCompStatus,
    })
    .eq('id', params.team.id);

  await recordAdminActivity(
    `R${params.round.roundNumber} marked ${params.newStatus}`,
    'round',
    params.team.name
  );
}

export async function advanceTeamToNextRoundAdmin(params: {
  team: Team;
  fromRound: CompetitionRound;
  nextRound: CompetitionRound | null;
  allRounds: CompetitionRound[];
  existingProgress: TeamRoundProgress[];
}): Promise<void> {
  const currentRow = params.existingProgress.find(
    (p) => p.teamId === params.team.id && p.roundId === params.fromRound.id
  );
  const currentScore = currentRow?.score ?? 0;

  if (!params.nextRound) {
    await updateTeamRoundProgressAdmin({
      team: params.team,
      round: params.fromRound,
      allRounds: params.allRounds,
      existingProgress: params.existingProgress,
      newStatus: 'finalist',
      newScore: currentScore,
      note: 'Promoted to Finalist status',
    });
    return;
  }

  // 1. Mark current round as qualified
  await updateTeamRoundProgressAdmin({
    team: params.team,
    round: params.fromRound,
    allRounds: params.allRounds,
    existingProgress: params.existingProgress,
    newStatus: 'qualified',
    newScore: currentScore,
    note: `Qualified to Round ${params.nextRound.roundNumber} (${params.nextRound.name})`,
  });

  // 2. Place team into next round as finalist (if finale) or in_progress
  const nextExisting = params.existingProgress.find(
    (p) => p.teamId === params.team.id && p.roundId === params.nextRound!.id
  );
  const refreshedProgress: TeamRoundProgress[] = [
    ...params.existingProgress.filter(
      (p) => !(p.teamId === params.team.id && p.roundId === params.fromRound.id)
    ),
    {
      id: currentRow?.id ?? 'tmp',
      teamId: params.team.id,
      roundId: params.fromRound.id,
      status: 'qualified',
      score: currentScore,
    },
  ];

  await updateTeamRoundProgressAdmin({
    team: params.team,
    round: params.nextRound,
    allRounds: params.allRounds,
    existingProgress: refreshedProgress,
    newStatus: params.nextRound.isFinale ? 'finalist' : 'in_progress',
    newScore: nextExisting?.score ?? 0,
    note: `Advanced from Round ${params.fromRound.roundNumber} (${params.fromRound.name})`,
  });
}

export async function fetchTeamRoundHistoryAdmin(
  teamId?: string,
  maxItems = 40
): Promise<TeamRoundHistoryEntry[]> {
  assertSupabaseConfigured();
  let query = supabase
    .from('team_round_history')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(maxItems);

  if (teamId) {
    query = query.eq('team_id', teamId);
  }

  const { data, error } = await query;
  if (error) {
    if (isSchemaMissingError(error)) return [];
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: String(row.id ?? ''),
    teamId: String(row.team_id ?? ''),
    roundId: row.round_id ? String(row.round_id) : null,
    roundNumber: Number(row.round_number ?? 1),
    roundName: String(row.round_name ?? ''),
    previousStatus: String(row.previous_status ?? 'pending'),
    newStatus: String(row.new_status ?? 'pending'),
    previousScore: Number(row.previous_score ?? 0),
    newScore: Number(row.new_score ?? 0),
    note: String(row.note ?? ''),
    actorEmail: String(row.actor_email ?? ''),
    createdAt: toDate(row.created_at),
  }));
}

// ---------------------------------------------------------------------------
// Winners CRUD (Admin)
// ---------------------------------------------------------------------------
const SLOT_TO_POSITION: Record<string, 1 | 2 | 3> = {
  first: 1,
  second: 2,
  third: 3,
};

export async function fetchAllWinnersAdmin(): Promise<Winner[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('winners')
    .select('*, teams!inner(id, team_code, name, project_title, track, leader_name, team_members(full_name, is_leader, created_at))')
    .order('position', { ascending: true })
    .limit(10);
  if (error) throw error;
  return (data ?? []).map((row) => mapWinnerRow(row as Record<string, unknown>));
}

export async function saveWinnerSlot(
  slotId: 'first' | 'second' | 'third',
  input: Omit<Winner, 'id' | 'updatedAt'>
): Promise<void> {
  assertSupabaseConfigured();
  const position = SLOT_TO_POSITION[slotId] ?? input.position;
  const { error } = await supabase.from('winners').upsert(
    {
      position,
      team_id: input.teamId,
      score: sanitizeScore(input.score, SCHEMA_LIMITS.totalScoreMax),
      prize: input.prize.trim().slice(0, 120),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      announced_date: toNullableIso(input.announcedDate) ?? new Date().toISOString(),
      published: Boolean(input.published),
    },
    { onConflict: 'position' }
  );
  if (error) throw error;
  await recordAdminActivity(`Assigned #${position} winner`, 'winner', input.teamName);
}

export async function setAllWinnersPublishState(
  published: boolean,
  eventConfig: EventConfig,
  announcedDate?: string
): Promise<void> {
  assertSupabaseConfigured();
  const dateIso =
    toNullableIso(announcedDate ?? eventConfig.winnerAnnouncementDate) ??
    new Date().toISOString();

  const { error: winErr } = await supabase
    .from('winners')
    .update({ published, announced_date: dateIso })
    .in('position', [1, 2, 3]);
  if (winErr) throw winErr;

  const { error: evtErr } = await supabase.from('events').upsert(
    {
      id: 'main',
      title: eventConfig.title,
      tagline: eventConfig.tagline,
      headline: eventConfig.headline,
      description: eventConfig.description,
      event_date: toNullableIso(eventConfig.eventDate),
      end_date: toNullableIso(eventConfig.endDate),
      venue: eventConfig.venue,
      venue_details: eventConfig.venueDetails,
      status: eventConfig.status,
      countdown_enabled: eventConfig.countdownEnabled,
      countdown_target: toNullableIso(eventConfig.countdownTarget),
      countdown_label: eventConfig.countdownLabel,
      winners_published: published,
      winner_announcement_date: dateIso,
      winner_intro: eventConfig.winnerIntro,
      highlights: eventConfig.highlights.slice(0, 6),
      contact_email: eventConfig.contactEmail,
      contact_phone: eventConfig.contactPhone,
      social_github: sanitizeUrl(eventConfig.socialGithub),
      social_linkedin: sanitizeUrl(eventConfig.socialLinkedin),
      social_discord: sanitizeUrl(eventConfig.socialDiscord),
      social_instagram: sanitizeUrl(eventConfig.socialInstagram),
    },
    { onConflict: 'id' }
  );
  if (evtErr) throw evtErr;

  await recordAdminActivity(
    published ? 'Published winner announcements' : 'Hid winner announcements',
    'winner',
    'Podium Results'
  );
}

export async function deleteWinnerSlot(slotId: string): Promise<void> {
  assertSupabaseConfigured();
  const pos = SLOT_TO_POSITION[slotId];
  const query = pos
    ? supabase.from('winners').delete().eq('position', pos)
    : supabase.from('winners').delete().eq('id', slotId);
  const { error } = await query;
  if (error) throw error;
  await recordAdminActivity('Cleared winner slot', 'winner', slotId);
}

// ---------------------------------------------------------------------------
// Suggestions CRUD (Admin-only read/update/delete)
// ---------------------------------------------------------------------------
export async function fetchAllSuggestionsAdmin(): Promise<Suggestion[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('suggestions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(250);
  if (error) throw error;
  return (data ?? []).map((row) => mapSuggestionRow(row as Record<string, unknown>));
}

export async function updateSuggestionAdmin(
  id: string,
  status: SuggestionStatus,
  adminNotes: string
): Promise<void> {
  assertSupabaseConfigured();
  const cleanNotes = adminNotes.trim().slice(0, SCHEMA_LIMITS.adminNotesMax);
  const { error } = await supabase
    .from('suggestions')
    .update({
      status,
      admin_notes: cleanNotes,
    })
    .eq('id', id);

  if (error) {
    if (error.code === '23514') {
      if (status === 'pending') {
        const { error: retryErr } = await supabase
          .from('suggestions')
          .update({ status: 'new', admin_notes: cleanNotes })
          .eq('id', id);
        if (retryErr) throw retryErr;
        await recordAdminActivity('Marked suggestion pending', 'suggestion', id.slice(0, 8));
        return;
      }
      if (status === 'implemented') {
        throw new Error(
          'Marking suggestions as Implemented requires running supabase/migrations/003_live_event_upgrade.sql in your Supabase SQL Editor first.'
        );
      }
    }
    throw error;
  }
  await recordAdminActivity(`Marked suggestion ${status}`, 'suggestion', id.slice(0, 8));
}

export async function deleteSuggestionAdmin(id: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('suggestions').delete().eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Deleted suggestion', 'suggestion', id.slice(0, 8));
}

// ---------------------------------------------------------------------------
// Event Feedback CRUD (Admin-only read/update/delete; RLS enforced)
// ---------------------------------------------------------------------------
export async function fetchAllFeedbackAdmin(
  preloadedSuggestions?: Suggestion[]
): Promise<EventFeedback[]> {
  assertSupabaseConfigured();

  let dedicatedRows: EventFeedback[] = [];
  const { data, error } = await supabase
    .from('feedback')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(250);

  if (error) {
    if (!isSchemaMissingError(error)) {
      throw error;
    }
  } else {
    dedicatedRows = (data ?? []).map((row) => mapFeedbackRow(row as Record<string, unknown>));
  }

  const suggestionPool = preloadedSuggestions ?? (await fetchAllSuggestionsAdmin());
  const embeddedRows = suggestionPool
    .map(parseFeedbackFromSuggestion)
    .filter((entry): entry is EventFeedback => entry !== null);

  const byId = new Map<string, EventFeedback>();
  for (const row of embeddedRows) byId.set(row.id, row);
  for (const row of dedicatedRows) byId.set(row.id, row);

  return Array.from(byId.values()).sort((a, b) => {
    const timeA = a.createdAt ? a.createdAt.getTime() : 0;
    const timeB = b.createdAt ? b.createdAt.getTime() : 0;
    return timeB - timeA;
  });
}

export async function updateFeedbackAdmin(
  id: string,
  source: FeedbackSource,
  status: FeedbackStatus,
  adminNotes: string
): Promise<void> {
  assertSupabaseConfigured();
  const table = source === 'feedback' ? 'feedback' : 'suggestions';
  const { error } = await supabase
    .from(table)
    .update({
      status,
      admin_notes: adminNotes.trim().slice(0, FEEDBACK_LIMITS.adminNotesMax),
    })
    .eq('id', id);
  if (error) throw error;
  await recordAdminActivity(`Marked feedback ${status}`, 'feedback', id.slice(0, 8));
}

export async function deleteFeedbackAdmin(id: string, source: FeedbackSource): Promise<void> {
  assertSupabaseConfigured();
  const table = source === 'feedback' ? 'feedback' : 'suggestions';
  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Deleted feedback entry', 'feedback', id.slice(0, 8));
}

// ---------------------------------------------------------------------------
// Services / Activities CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllServicesAdmin(): Promise<ServiceActivity[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .order('display_order', { ascending: true })
    .order('title', { ascending: true })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((row) => mapServiceRow(row as Record<string, unknown>));
}

export async function createServiceActivity(
  input: Omit<ServiceActivity, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('services')
    .insert({
      title: input.title.trim().slice(0, SCHEMA_LIMITS.serviceTitleMax),
      category: input.category,
      description: input.description.trim().slice(0, SCHEMA_LIMITS.serviceDescriptionMax),
      schedule: input.schedule.trim().slice(0, 100),
      location: input.location.trim().slice(0, 120),
      speaker: input.speaker.trim().slice(0, 100),
      icon_name: (input.iconName.trim() || 'cloud').slice(0, 40),
      image_url: sanitizeUrl(input.imageUrl).slice(0, SCHEMA_LIMITS.urlMax),
      capacity: input.capacity.trim().slice(0, 40),
      published: Boolean(input.published),
      display_order: Math.max(0, Math.min(1000, Math.round(Number(input.displayOrder) || 0))),
    })
    .select('id')
    .single();
  if (error) throw error;
  await recordAdminActivity('Created activity', 'service', input.title.trim());
  return String(data.id);
}

export async function updateServiceActivity(
  id: string,
  input: Omit<ServiceActivity, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('services')
    .update({
      title: input.title.trim().slice(0, SCHEMA_LIMITS.serviceTitleMax),
      category: input.category,
      description: input.description.trim().slice(0, SCHEMA_LIMITS.serviceDescriptionMax),
      schedule: input.schedule.trim().slice(0, 100),
      location: input.location.trim().slice(0, 120),
      speaker: input.speaker.trim().slice(0, 100),
      icon_name: (input.iconName.trim() || 'cloud').slice(0, 40),
      image_url: sanitizeUrl(input.imageUrl).slice(0, SCHEMA_LIMITS.urlMax),
      capacity: input.capacity.trim().slice(0, 40),
      published: Boolean(input.published),
      display_order: Math.max(0, Math.min(1000, Math.round(Number(input.displayOrder) || 0))),
    })
    .eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Updated activity', 'service', input.title.trim());
}

export async function deleteServiceActivity(id: string, title: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('services').delete().eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Deleted activity', 'service', title);
}

// ---------------------------------------------------------------------------
// Announcements CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllAnnouncementsAdmin(): Promise<Announcement[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []).map((row) => mapAnnouncementRow(row as Record<string, unknown>));
}

export async function createAnnouncement(
  input: Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      title: input.title.trim().slice(0, SCHEMA_LIMITS.announcementTitleMax),
      body: input.body.trim().slice(0, SCHEMA_LIMITS.announcementBodyMax),
      category: input.category,
      pinned: Boolean(input.pinned),
      published: Boolean(input.published),
      author_name: (input.authorName.trim() || 'Event Organizers').slice(0, 80),
    })
    .select('id')
    .single();
  if (error) throw error;
  await recordAdminActivity('Posted announcement', 'announcement', input.title.trim());
  return String(data.id);
}

export async function updateAnnouncement(
  id: string,
  input: Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('announcements')
    .update({
      title: input.title.trim().slice(0, SCHEMA_LIMITS.announcementTitleMax),
      body: input.body.trim().slice(0, SCHEMA_LIMITS.announcementBodyMax),
      category: input.category,
      pinned: Boolean(input.pinned),
      published: Boolean(input.published),
      author_name: (input.authorName.trim() || 'Event Organizers').slice(0, 80),
    })
    .eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Updated announcement', 'announcement', input.title.trim());
}

export async function deleteAnnouncement(id: string, title: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  if (error) throw error;
  await recordAdminActivity('Deleted announcement', 'announcement', title);
}

// ---------------------------------------------------------------------------
// Admin Profile & Role Management (backed by public.profiles)
// ---------------------------------------------------------------------------
export async function updateOwnProfile(
  uid: string,
  updates: { displayName: string; title: string }
): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: updates.displayName.trim().slice(0, 100),
      title: updates.title.trim().slice(0, 100),
    })
    .eq('id', uid);
  if (error) throw error;
  await recordAdminActivity('Updated admin profile', 'profile', updates.displayName.trim() || uid);
}

export async function fetchAllProfilesAdmin(): Promise<UserProfile[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;

  return (data ?? []).map((row) => ({
    uid: String(row.id ?? ''),
    displayName: String(row.display_name ?? ''),
    email: String(row.email ?? ''),
    photoUrl: sanitizeUrl(String(row.photo_url ?? '')),
    title: String(row.title ?? ''),
    role: (row.role as UserProfile['role']) ?? 'participant',
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  }));
}

export async function fetchAdminGrants(): Promise<AdminGrant[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('role', 'admin')
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw error;

  return (data ?? [])
    .filter(
      (row) =>
        String(row.email ?? '').toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
    )
    .map((row) => ({
      uid: String(row.id ?? ''),
      email: String(row.email ?? ''),
      displayName: String(row.display_name ?? ''),
      grantedBy: 'Administrator',
      createdAt: toDate(row.updated_at ?? row.created_at),
    }));
}

export async function grantAdminAccess(target: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<void> {
  assertSupabaseConfigured();
  const uid = target.uid.trim();
  const email = target.email.trim().toLowerCase();

  let query = supabase
    .from('profiles')
    .update({
      role: 'admin',
      title: 'Event Administrator',
      ...(target.displayName.trim()
        ? { display_name: target.displayName.trim().slice(0, 100) }
        : {}),
    });

  if (uid) {
    query = query.eq('id', uid);
  } else {
    query = query.ilike('email', email);
  }

  const { data, error } = await query.select('id, email');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'No registered Supabase user found with that ID or email. Ask the co-organizer to create an account first.'
    );
  }
  await recordAdminActivity('Granted admin access', 'admin', email || uid);
}

export async function revokeAdminAccess(uid: string, email: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('profiles')
    .update({ role: 'participant', title: 'Participant' })
    .eq('id', uid);
  if (error) throw error;
  await recordAdminActivity('Revoked admin access', 'admin', email);
}

// ---------------------------------------------------------------------------
// Strict 3-Account Server-Side Admin Allowlist Verification & Management
// ---------------------------------------------------------------------------
export async function verifyServerAdminAccess(): Promise<{
  isAdmin: boolean;
  slot: 1 | 2 | 3 | null;
  displayName: string;
  source: 'rpc' | 'legacy';
}> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('verify_admin_access');
  if (error) {
    if (isRpcMissingError(error) || isSchemaMissingError(error)) {
      // Pre-003 compatibility: invoke existing server-side public.is_admin() SQL function if available
      const { data: legacyBool, error: legacyErr } = await supabase.rpc('is_admin');
      if (!legacyErr && typeof legacyBool === 'boolean') {
        return { isAdmin: legacyBool, slot: legacyBool ? 1 : null, displayName: '', source: 'legacy' };
      }
      return { isAdmin: false, slot: null, displayName: '', source: 'legacy' };
    }
    return { isAdmin: false, slot: null, displayName: '', source: 'rpc' };
  }

  const obj = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  const rawSlot = Number(obj.slot);
  const slot: 1 | 2 | 3 | null = rawSlot === 1 || rawSlot === 2 || rawSlot === 3 ? rawSlot : null;

  return {
    isAdmin: Boolean(obj.is_admin),
    slot,
    displayName: String(obj.display_name ?? ''),
    source: 'rpc',
  };
}

export async function fetchAdminAllowlist(): Promise<{
  slots: AdminAllowlistSlot[];
  tableReady: boolean;
}> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('admin_allowlist')
    .select('*')
    .order('slot', { ascending: true });

  const defaultSlots: AdminAllowlistSlot[] = [
    {
      slot: 1,
      email: BOOTSTRAP_ADMIN_EMAIL,
      displayName: 'Primary Organizer',
      isActive: true,
      addedBy: 'bootstrap',
    },
    { slot: 2, email: null, displayName: '', isActive: false, addedBy: 'bootstrap' },
    { slot: 3, email: null, displayName: '', isActive: false, addedBy: 'bootstrap' },
  ];

  if (error) {
    if (isSchemaMissingError(error)) {
      return { slots: defaultSlots, tableReady: false };
    }
    throw error;
  }

  const bySlot = new Map<number, AdminAllowlistSlot>();
  for (const row of data ?? []) {
    const s = Number(row.slot);
    if (s !== 1 && s !== 2 && s !== 3) continue;
    bySlot.set(s, {
      slot: s,
      email: row.email ? String(row.email) : null,
      displayName: String(row.display_name ?? ''),
      isActive: Boolean(row.is_active ?? false),
      addedBy: String(row.added_by ?? 'system'),
      updatedAt: toDate(row.updated_at),
    });
  }

  return {
    slots: ([1, 2, 3] as const).map((s) => bySlot.get(s) ?? defaultSlots[s - 1]),
    tableReady: true,
  };
}

export async function saveAdminAllowlistSlot(
  slot: 1 | 2 | 3,
  email: string,
  displayName: string
): Promise<void> {
  assertSupabaseConfigured();
  if (slot !== 1 && slot !== 2 && slot !== 3) {
    throw new Error('Admin allowlist is strictly capped at 3 slots (1, 2, and 3).');
  }
  const normalizedEmail = email.trim().toLowerCase().slice(0, 160);
  const actorEmail = await getCurrentActorEmail();

  const { error } = await supabase
    .from('admin_allowlist')
    .update({
      email: normalizedEmail,
      display_name: displayName.trim().slice(0, 100),
      is_active: true,
      added_by: actorEmail || 'admin',
    })
    .eq('slot', slot);

  if (error) throw error;
  await recordAdminActivity(`Updated Admin Slot ${slot}`, 'admin', normalizedEmail);
}

export async function clearAdminAllowlistSlot(slot: 2 | 3, previousEmail: string): Promise<void> {
  assertSupabaseConfigured();
  const actorEmail = await getCurrentActorEmail();
  const { error } = await supabase
    .from('admin_allowlist')
    .update({
      email: null,
      display_name: '',
      is_active: false,
      added_by: actorEmail || 'admin',
    })
    .eq('slot', slot);

  if (error) throw error;
  await recordAdminActivity(
    `Cleared Admin Slot ${slot}`,
    'admin',
    previousEmail || `Slot ${slot}`
  );
}

export async function checkUpgradeSchemaStatus(): Promise<UpgradeSchemaStatus> {
  assertSupabaseConfigured();
  const probe = async (table: string): Promise<boolean> => {
    const { error } = await supabase.from(table).select('*', { head: true, count: 'exact' });
    return !error || !isSchemaMissingError(error);
  };

  const [adminAllowlist, competitionRounds, teamRoundProgress, rankingAuditLogs, feedback] =
    await Promise.all([
      probe('admin_allowlist'),
      probe('competition_rounds'),
      probe('team_round_progress'),
      probe('ranking_audit_logs'),
      probe('feedback'),
    ]);

  return {
    adminAllowlist,
    competitionRounds,
    teamRoundProgress,
    rankingAuditLogs,
    feedback,
    allReady:
      adminAllowlist && competitionRounds && teamRoundProgress && rankingAuditLogs && feedback,
  };
}

// ---------------------------------------------------------------------------
// Explicit One-Click Sample Data Seeder (Admin action only)
// ---------------------------------------------------------------------------
export async function seedSampleEventDataToSupabase(): Promise<void> {
  assertSupabaseConfigured();

  // 1. Event Config
  const { id: _eid, updatedAt: _eu, ...eventFields } = SAMPLE_EVENT_CONFIG;
  await saveEventConfig(eventFields);

  // 2. Teams (upsert by unique team_code) + Members
  const sampleIdToRealUuid = new Map<string, string>();
  for (const team of SAMPLE_TEAMS) {
    const { data: savedTeam, error: teamErr } = await supabase
      .from('teams')
      .upsert(
        {
          team_code: team.teamCode,
          name: team.name,
          track: team.track,
          leader_name: team.leaderName,
          project_title: team.projectTitle,
          description: team.description,
          logo_url: sanitizeUrl(team.logoUrl),
          featured: team.featured,
          published: team.published,
        },
        { onConflict: 'team_code' }
      )
      .select('id')
      .single();

    if (teamErr) throw teamErr;
    const realId = String(savedTeam.id);
    sampleIdToRealUuid.set(team.id, realId);
    await replaceTeamMembers(realId, team.members, team.leaderName);
  }

  // 3. Leaderboard scores (upsert by team_id; total_score is generated by PostgreSQL)
  for (const lb of SAMPLE_LEADERBOARD) {
    const realTeamId = sampleIdToRealUuid.get(lb.teamId);
    if (!realTeamId) continue;
    const { error: lbErr } = await supabase.from('leaderboard').upsert(
      {
        team_id: realTeamId,
        innovation_score: lb.innovationScore,
        architecture_score: lb.architectureScore,
        execution_score: lb.executionScore,
        bonus_points: lb.bonusPoints,
        last_delta: lb.lastDelta,
        trend: lb.trend,
        published: lb.published,
      },
      { onConflict: 'team_id' }
    );
    if (lbErr) throw lbErr;
  }

  // 4. Winners (upsert by position)
  for (const winner of SAMPLE_WINNERS) {
    const realTeamId = sampleIdToRealUuid.get(winner.teamId);
    if (!realTeamId) continue;
    const { error: winErr } = await supabase.from('winners').upsert(
      {
        position: winner.position,
        team_id: realTeamId,
        score: winner.score,
        prize: winner.prize,
        description: winner.description,
        announced_date: toNullableIso(winner.announcedDate) ?? new Date().toISOString(),
        published: winner.published,
      },
      { onConflict: 'position' }
    );
    if (winErr) throw winErr;
  }

  // 5. Services (avoid duplicate titles on re-seed)
  const { data: existingServices } = await supabase.from('services').select('title');
  const existingSvcTitles = new Set((existingServices ?? []).map((r) => String(r.title)));
  const newServices = SAMPLE_SERVICES.filter((s) => !existingSvcTitles.has(s.title)).map((svc) => ({
    title: svc.title,
    category: svc.category,
    description: svc.description,
    schedule: svc.schedule,
    location: svc.location,
    speaker: svc.speaker,
    icon_name: svc.iconName,
    image_url: sanitizeUrl(svc.imageUrl),
    capacity: svc.capacity,
    published: svc.published,
    display_order: svc.displayOrder,
  }));
  if (newServices.length > 0) {
    const { error: svcErr } = await supabase.from('services').insert(newServices);
    if (svcErr) throw svcErr;
  }

  // 6. Announcements (avoid duplicate titles on re-seed)
  const { data: existingAnns } = await supabase.from('announcements').select('title');
  const existingAnnTitles = new Set((existingAnns ?? []).map((r) => String(r.title)));
  const newAnns = SAMPLE_ANNOUNCEMENTS.filter((a) => !existingAnnTitles.has(a.title)).map((ann) => ({
    title: ann.title,
    body: ann.body,
    category: ann.category,
    pinned: ann.pinned,
    published: ann.published,
    author_name: ann.authorName,
  }));
  if (newAnns.length > 0) {
    const { error: annErr } = await supabase.from('announcements').insert(newAnns);
    if (annErr) throw annErr;
  }

  await recordAdminActivity('Loaded sample event dataset', 'system', 'All Supabase Tables');
}
