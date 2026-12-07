import { assertSupabaseConfigured, isSchemaMissingError, supabase } from '../lib/supabase';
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
  type AdminGrant,
  type Announcement,
  type EventConfig,
  type EventFeedback,
  type FeedbackSource,
  type FeedbackStatus,
  type LeaderboardEntry,
  type RoundStatus,
  type ServiceActivity,
  type Suggestion,
  type SuggestionCategory,
  type SuggestionStatus,
  type Team,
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
  encodeRoundStatus,
  sanitizeScore,
} from '../utils/ranking';
import { sanitizeUrl } from '../utils/url';
import { SCHEMA_LIMITS } from '../utils/validation';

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

  const leaderName = joinedTeam ? String(joinedTeam.leader_name ?? '') : '';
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
    lastDelta: Number(row.last_delta ?? 0),
    trend: (row.trend as LeaderboardEntry['trend']) ?? 'steady',
    published: Boolean(row.published ?? true),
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
    status: (row.status as SuggestionStatus) ?? 'new',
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
    .select('*, team_members(full_name, is_leader, created_at)')
    .eq('published', true)
    .order('team_code', { ascending: true })
    .limit(150);
  if (error) throw error;
  return (data ?? []).map((row) => mapTeamRow(row as Record<string, unknown>));
}

export async function fetchPublicLeaderboard(): Promise<LeaderboardEntry[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('leaderboard')
    .select('*, teams!inner(id, team_code, name, track, leader_name, team_members(full_name, is_leader, created_at))')
    .eq('published', true)
    .order('total_score', { ascending: false })
    .limit(150);
  if (error) throw error;
  return (data ?? []).map((row) => mapLeaderboardRow(row as Record<string, unknown>));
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
  const { error } = await supabase.from('suggestions').insert({
    id,
    name: payload.name.trim().slice(0, SCHEMA_LIMITS.suggestionNameMax),
    team_name: payload.teamName.trim().slice(0, SCHEMA_LIMITS.suggestionTeamMax),
    category: payload.category,
    message: payload.message.trim().slice(0, SCHEMA_LIMITS.suggestionMessageMax),
    status: 'new',
    admin_notes: '',
  });
  if (error) throw error;
  return id;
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
    .order('team_code', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((row) => mapTeamRow(row as Record<string, unknown>));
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
    published?: boolean;
  },
  previousTotal?: number
): Promise<void> {
  assertSupabaseConfigured();
  const r1 = encodeRoundStatus(rounds.round1);
  const r2 = encodeRoundStatus(rounds.round2);
  const r3 = encodeRoundStatus(rounds.round3);
  const totalScore = r1 + r2 + r3;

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
      innovation_score: r1,
      architecture_score: r2,
      execution_score: r3,
      bonus_points: 0,
      last_delta: delta,
      trend,
      published: rounds.published ?? team.published,
    },
    { onConflict: 'team_id' }
  );

  if (error) throw error;
  const summary = computeQualifierSummary(rounds);
  await recordAdminActivity(`Updated qualifier (${summary.shortStatus})`, 'leaderboard', team.name);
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
  const { error } = await supabase
    .from('suggestions')
    .update({
      status,
      admin_notes: adminNotes.trim().slice(0, SCHEMA_LIMITS.adminNotesMax),
    })
    .eq('id', id);
  if (error) throw error;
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
