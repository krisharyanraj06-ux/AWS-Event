import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  SAMPLE_ANNOUNCEMENTS,
  SAMPLE_EVENT_CONFIG,
  SAMPLE_LEADERBOARD,
  SAMPLE_SERVICES,
  SAMPLE_TEAMS,
  SAMPLE_WINNERS,
} from '../data/sampleData';
import type {
  ActivityLog,
  AdminGrant,
  Announcement,
  EventConfig,
  LeaderboardEntry,
  ServiceActivity,
  Suggestion,
  SuggestionCategory,
  SuggestionStatus,
  Team,
  UserProfile,
  Winner,
} from '../types';
import { computeTotalScore, computeTrend, sanitizeScore } from '../utils/ranking';
import { sanitizeUrl } from '../utils/url';
import { generateSafeDocId, SCHEMA_LIMITS } from '../utils/validation';

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  return null;
}

export function mapEventDoc(id: string, data: Record<string, unknown>): EventConfig {
  return {
    id,
    title: String(data.title ?? 'AWS Student Builder Group'),
    tagline: String(data.tagline ?? ''),
    headline: String(data.headline ?? ''),
    description: String(data.description ?? ''),
    eventDate: String(data.eventDate ?? ''),
    endDate: String(data.endDate ?? ''),
    venue: String(data.venue ?? ''),
    venueDetails: String(data.venueDetails ?? ''),
    status: (data.status as EventConfig['status']) ?? 'live',
    countdownEnabled: Boolean(data.countdownEnabled ?? true),
    countdownTarget: String(data.countdownTarget ?? ''),
    countdownLabel: String(data.countdownLabel ?? 'Event countdown'),
    winnersPublished: Boolean(data.winnersPublished ?? false),
    winnerAnnouncementDate: String(data.winnerAnnouncementDate ?? ''),
    winnerIntro: String(data.winnerIntro ?? ''),
    highlights: Array.isArray(data.highlights) ? data.highlights.map(String).slice(0, 6) : [],
    contactEmail: String(data.contactEmail ?? ''),
    contactPhone: String(data.contactPhone ?? ''),
    socialGithub: sanitizeUrl(String(data.socialGithub ?? '')),
    socialLinkedin: sanitizeUrl(String(data.socialLinkedin ?? '')),
    socialDiscord: sanitizeUrl(String(data.socialDiscord ?? '')),
    socialInstagram: sanitizeUrl(String(data.socialInstagram ?? '')),
    socialYoutube: sanitizeUrl(String(data.socialYoutube ?? '')),
    socialBuilderCenter: sanitizeUrl(String(data.socialBuilderCenter ?? '')),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapTeamDoc(id: string, data: Record<string, unknown>): Team {
  return {
    id,
    teamCode: String(data.teamCode ?? ''),
    name: String(data.name ?? ''),
    track: String(data.track ?? ''),
    leaderName: String(data.leaderName ?? ''),
    members: Array.isArray(data.members) ? data.members.map(String).slice(0, 8) : [],
    projectTitle: String(data.projectTitle ?? ''),
    description: String(data.description ?? ''),
    logoUrl: sanitizeUrl(String(data.logoUrl ?? '')),
    featured: Boolean(data.featured ?? false),
    published: Boolean(data.published ?? true),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapLeaderboardDoc(id: string, data: Record<string, unknown>): LeaderboardEntry {
  return {
    id,
    teamId: String(data.teamId ?? id),
    teamCode: String(data.teamCode ?? ''),
    teamName: String(data.teamName ?? ''),
    track: String(data.track ?? ''),
    members: Array.isArray(data.members) ? data.members.map(String).slice(0, 8) : [],
    innovationScore: Number(data.innovationScore ?? 0),
    architectureScore: Number(data.architectureScore ?? 0),
    executionScore: Number(data.executionScore ?? 0),
    bonusPoints: Number(data.bonusPoints ?? 0),
    totalScore: Number(data.totalScore ?? 0),
    lastDelta: Number(data.lastDelta ?? 0),
    trend: (data.trend as LeaderboardEntry['trend']) ?? 'steady',
    published: Boolean(data.published ?? true),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapWinnerDoc(id: string, data: Record<string, unknown>): Winner {
  const pos = Number(data.position ?? 1);
  return {
    id,
    position: (pos === 1 || pos === 2 || pos === 3 ? pos : 1) as 1 | 2 | 3,
    teamId: String(data.teamId ?? ''),
    teamCode: String(data.teamCode ?? ''),
    teamName: String(data.teamName ?? ''),
    projectTitle: String(data.projectTitle ?? ''),
    track: String(data.track ?? ''),
    members: Array.isArray(data.members) ? data.members.map(String).slice(0, 8) : [],
    score: Number(data.score ?? 0),
    prize: String(data.prize ?? ''),
    description: String(data.description ?? ''),
    announcedDate: String(data.announcedDate ?? ''),
    published: Boolean(data.published ?? false),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapServiceDoc(id: string, data: Record<string, unknown>): ServiceActivity {
  return {
    id,
    title: String(data.title ?? ''),
    category: (data.category as ServiceActivity['category']) ?? 'Workshop',
    description: String(data.description ?? ''),
    schedule: String(data.schedule ?? ''),
    location: String(data.location ?? ''),
    speaker: String(data.speaker ?? ''),
    iconName: String(data.iconName ?? 'cloud'),
    imageUrl: sanitizeUrl(String(data.imageUrl ?? '')),
    capacity: String(data.capacity ?? ''),
    published: Boolean(data.published ?? true),
    displayOrder: Number(data.displayOrder ?? 0),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapAnnouncementDoc(id: string, data: Record<string, unknown>): Announcement {
  return {
    id,
    title: String(data.title ?? ''),
    body: String(data.body ?? ''),
    category: (data.category as Announcement['category']) ?? 'General',
    pinned: Boolean(data.pinned ?? false),
    published: Boolean(data.published ?? true),
    authorName: String(data.authorName ?? 'Event Organizers'),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export function mapSuggestionDoc(id: string, data: Record<string, unknown>): Suggestion {
  return {
    id,
    name: String(data.name ?? ''),
    teamName: String(data.teamName ?? ''),
    category: (data.category as SuggestionCategory) ?? 'Other',
    message: String(data.message ?? ''),
    status: (data.status as SuggestionStatus) ?? 'new',
    adminNotes: String(data.adminNotes ?? ''),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Audit Logging (best-effort; never breaks primary action)
// ---------------------------------------------------------------------------
async function recordAdminActivity(
  action: string,
  entityType: string,
  entityTitle: string
): Promise<void> {
  const actorEmail = auth.currentUser?.email;
  if (!actorEmail) return;
  try {
    const logId = generateSafeDocId('log');
    await setDoc(doc(db, 'activity_logs', logId), {
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 40),
      entityTitle: (entityTitle || 'Untitled').slice(0, 140),
      actorEmail: actorEmail.slice(0, 160),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log write skipped:', err);
  }
}

export async function fetchRecentActivityLogs(maxItems = 15): Promise<ActivityLog[]> {
  const path = 'activity_logs';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        action: String(data.action ?? ''),
        entityType: String(data.entityType ?? ''),
        entityTitle: String(data.entityTitle ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Public Suggestion Submission (write-only for public visitors)
// ---------------------------------------------------------------------------
export async function submitSuggestion(payload: {
  name: string;
  teamName: string;
  category: SuggestionCategory;
  message: string;
}): Promise<string> {
  const id = generateSafeDocId('sug');
  const path = `suggestions/${id}`;
  try {
    await setDoc(doc(db, 'suggestions', id), {
      name: payload.name.trim().slice(0, SCHEMA_LIMITS.suggestionNameMax),
      teamName: payload.teamName.trim().slice(0, SCHEMA_LIMITS.suggestionTeamMax),
      category: payload.category,
      message: payload.message.trim().slice(0, SCHEMA_LIMITS.suggestionMessageMax),
      status: 'new',
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------------------------
// Event Config CRUD (Admin)
// ---------------------------------------------------------------------------
export async function saveEventConfig(config: Omit<EventConfig, 'id' | 'updatedAt'>): Promise<void> {
  const path = 'events/main';
  try {
    const ref = doc(db, 'events', 'main');
    const cleanPayload = {
      title: config.title.trim().slice(0, SCHEMA_LIMITS.eventTitleMax),
      tagline: config.tagline.trim().slice(0, SCHEMA_LIMITS.eventTaglineMax),
      headline: config.headline.trim().slice(0, SCHEMA_LIMITS.eventHeadlineMax),
      description: config.description.trim().slice(0, SCHEMA_LIMITS.eventDescriptionMax),
      eventDate: config.eventDate.trim().slice(0, 60),
      endDate: config.endDate.trim().slice(0, 60),
      venue: config.venue.trim().slice(0, SCHEMA_LIMITS.venueMax),
      venueDetails: config.venueDetails.trim().slice(0, SCHEMA_LIMITS.venueDetailsMax),
      status: config.status,
      countdownEnabled: Boolean(config.countdownEnabled),
      countdownTarget: config.countdownTarget.trim().slice(0, 60),
      countdownLabel: config.countdownLabel.trim().slice(0, 80),
      winnersPublished: Boolean(config.winnersPublished),
      winnerAnnouncementDate: config.winnerAnnouncementDate.trim().slice(0, 60),
      winnerIntro: config.winnerIntro.trim().slice(0, SCHEMA_LIMITS.winnerIntroMax),
      highlights: config.highlights
        .map((h) => h.trim().slice(0, SCHEMA_LIMITS.highlightMaxLen))
        .filter(Boolean)
        .slice(0, SCHEMA_LIMITS.highlightMaxItems),
      contactEmail: config.contactEmail.trim().slice(0, 120),
      contactPhone: config.contactPhone.trim().slice(0, 40),
      socialGithub: sanitizeUrl(config.socialGithub).slice(0, SCHEMA_LIMITS.socialUrlMax),
      socialLinkedin: sanitizeUrl(config.socialLinkedin).slice(0, SCHEMA_LIMITS.socialUrlMax),
      socialDiscord: sanitizeUrl(config.socialDiscord).slice(0, SCHEMA_LIMITS.socialUrlMax),
      socialInstagram: sanitizeUrl(config.socialInstagram).slice(0, SCHEMA_LIMITS.socialUrlMax),
      updatedAt: serverTimestamp(),
    };
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, cleanPayload);
    } else {
      await setDoc(ref, cleanPayload);
    }
    await recordAdminActivity('Updated event configuration', 'event', cleanPayload.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Teams + Synchronized Leaderboard CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllTeamsAdmin(): Promise<Team[]> {
  const path = 'teams';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs
      .map((d) => mapTeamDoc(d.id, d.data()))
      .sort((a, b) => a.teamCode.localeCompare(b.teamCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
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
  const teamId = generateSafeDocId('team');
  const path = `teams/${teamId}`;
  const cleanMembers = input.members
    .map((m) => m.trim().slice(0, SCHEMA_LIMITS.teamMemberNameMax))
    .filter(Boolean)
    .slice(0, SCHEMA_LIMITS.teamMembersMax);

  const code = input.teamCode.trim().slice(0, 24);
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.teamNameMax);
  const track = input.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'teams', teamId), {
      teamCode: code,
      name,
      track,
      leaderName: input.leaderName.trim().slice(0, SCHEMA_LIMITS.teamLeaderMax),
      members: cleanMembers,
      projectTitle: input.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      logoUrl: sanitizeUrl(input.logoUrl).slice(0, SCHEMA_LIMITS.urlMax),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'leaderboard', teamId), {
      teamId,
      teamCode: code,
      teamName: name,
      track,
      members: cleanMembers,
      innovationScore: 0,
      architectureScore: 0,
      executionScore: 0,
      bonusPoints: 0,
      totalScore: 0,
      lastDelta: 0,
      trend: 'steady',
      published: Boolean(input.published),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    await recordAdminActivity('Created team', 'team', `${code} · ${name}`);
    return teamId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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
  const path = `teams/${teamId}`;
  const cleanMembers = input.members
    .map((m) => m.trim().slice(0, SCHEMA_LIMITS.teamMemberNameMax))
    .filter(Boolean)
    .slice(0, SCHEMA_LIMITS.teamMembersMax);

  const code = input.teamCode.trim().slice(0, 24);
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.teamNameMax);
  const track = input.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax);

  try {
    const lbRef = doc(db, 'leaderboard', teamId);
    const lbSnap = await getDoc(lbRef);

    const batch = writeBatch(db);
    batch.update(doc(db, 'teams', teamId), {
      teamCode: code,
      name,
      track,
      leaderName: input.leaderName.trim().slice(0, SCHEMA_LIMITS.teamLeaderMax),
      members: cleanMembers,
      projectTitle: input.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      logoUrl: sanitizeUrl(input.logoUrl).slice(0, SCHEMA_LIMITS.urlMax),
      featured: Boolean(input.featured),
      published: Boolean(input.published),
      updatedAt: serverTimestamp(),
    });

    if (lbSnap.exists()) {
      batch.update(lbRef, {
        teamCode: code,
        teamName: name,
        track,
        members: cleanMembers,
        published: Boolean(input.published),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await recordAdminActivity('Updated team details', 'team', `${code} · ${name}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeamCascade(teamId: string, teamLabel: string): Promise<void> {
  const path = `teams/${teamId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'teams', teamId));
    batch.delete(doc(db, 'leaderboard', teamId));
    await batch.commit();
    await recordAdminActivity('Deleted team', 'team', teamLabel);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Leaderboard Score CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllLeaderboardAdmin(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => mapLeaderboardDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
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
  const path = `leaderboard/${team.id}`;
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

  const ref = doc(db, 'leaderboard', team.id);
  try {
    const snap = await getDoc(ref);
    const prev =
      previousTotal ?? (snap.exists() ? Number(snap.data().totalScore ?? 0) : 0);
    const { delta, trend } = computeTrend(prev, totalScore);

    if (snap.exists()) {
      await updateDoc(ref, {
        teamCode: team.teamCode,
        teamName: team.name,
        track: team.track,
        members: team.members.slice(0, SCHEMA_LIMITS.teamMembersMax),
        innovationScore,
        architectureScore,
        executionScore,
        bonusPoints,
        totalScore,
        lastDelta: delta,
        trend,
        published: scores.published ?? team.published,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        teamId: team.id,
        teamCode: team.teamCode,
        teamName: team.name,
        track: team.track,
        members: team.members.slice(0, SCHEMA_LIMITS.teamMembersMax),
        innovationScore,
        architectureScore,
        executionScore,
        bonusPoints,
        totalScore,
        lastDelta: delta,
        trend,
        published: scores.published ?? team.published,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAdminActivity(
      `Updated score to ${totalScore} pts`,
      'leaderboard',
      team.name
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Winners CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllWinnersAdmin(): Promise<Winner[]> {
  const path = 'winners';
  try {
    const snap = await getDocs(query(collection(db, path), limit(10)));
    return snap.docs
      .map((d) => mapWinnerDoc(d.id, d.data()))
      .sort((a, b) => a.position - b.position);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveWinnerSlot(
  slotId: 'first' | 'second' | 'third',
  input: Omit<Winner, 'id' | 'updatedAt'>
): Promise<void> {
  const path = `winners/${slotId}`;
  const ref = doc(db, 'winners', slotId);
  try {
    const snap = await getDoc(ref);
    const payload = {
      position: input.position,
      teamId: input.teamId,
      teamCode: input.teamCode.trim().slice(0, 24),
      teamName: input.teamName.trim().slice(0, SCHEMA_LIMITS.teamNameMax),
      projectTitle: input.projectTitle.trim().slice(0, SCHEMA_LIMITS.projectTitleMax),
      track: input.track.trim().slice(0, SCHEMA_LIMITS.teamTrackMax),
      members: input.members.slice(0, SCHEMA_LIMITS.teamMembersMax),
      score: sanitizeScore(input.score, SCHEMA_LIMITS.totalScoreMax),
      prize: input.prize.trim().slice(0, 120),
      description: input.description.trim().slice(0, SCHEMA_LIMITS.teamDescriptionMax),
      announcedDate: input.announcedDate.trim().slice(0, 60),
      published: Boolean(input.published),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    await recordAdminActivity(
      `Assigned #${input.position} winner`,
      'winner',
      input.teamName
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setAllWinnersPublishState(
  published: boolean,
  eventConfig: EventConfig,
  announcedDate?: string
): Promise<void> {
  const path = 'winners';
  try {
    const snap = await getDocs(query(collection(db, path), limit(10)));
    const batch = writeBatch(db);
    const dateStr = announcedDate ?? eventConfig.winnerAnnouncementDate ?? new Date().toISOString();

    snap.docs.forEach((d) => {
      batch.update(d.ref, {
        published,
        announcedDate: dateStr.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    });

    const eventRef = doc(db, 'events', 'main');
    const eventSnap = await getDoc(eventRef);
    if (eventSnap.exists()) {
      batch.update(eventRef, {
        winnersPublished: published,
        winnerAnnouncementDate: dateStr.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(eventRef, {
        title: eventConfig.title,
        tagline: eventConfig.tagline,
        headline: eventConfig.headline,
        description: eventConfig.description,
        eventDate: eventConfig.eventDate,
        endDate: eventConfig.endDate,
        venue: eventConfig.venue,
        venueDetails: eventConfig.venueDetails,
        status: eventConfig.status,
        countdownEnabled: eventConfig.countdownEnabled,
        countdownTarget: eventConfig.countdownTarget,
        countdownLabel: eventConfig.countdownLabel,
        winnersPublished: published,
        winnerAnnouncementDate: dateStr.slice(0, 60),
        winnerIntro: eventConfig.winnerIntro,
        highlights: eventConfig.highlights.slice(0, 6),
        contactEmail: eventConfig.contactEmail,
        contactPhone: eventConfig.contactPhone,
        socialGithub: eventConfig.socialGithub,
        socialLinkedin: eventConfig.socialLinkedin,
        socialDiscord: eventConfig.socialDiscord,
        socialInstagram: eventConfig.socialInstagram,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await recordAdminActivity(
      published ? 'Published winner announcements' : 'Hid winner announcements',
      'winner',
      'Podium Results'
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWinnerSlot(slotId: string): Promise<void> {
  const path = `winners/${slotId}`;
  try {
    await deleteDoc(doc(db, 'winners', slotId));
    await recordAdminActivity('Cleared winner slot', 'winner', slotId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Suggestions CRUD (Admin-only read/update/delete)
// ---------------------------------------------------------------------------
export async function fetchAllSuggestionsAdmin(): Promise<Suggestion[]> {
  const path = 'suggestions';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSuggestionDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateSuggestionAdmin(
  id: string,
  status: SuggestionStatus,
  adminNotes: string
): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await updateDoc(doc(db, 'suggestions', id), {
      status,
      adminNotes: adminNotes.trim().slice(0, SCHEMA_LIMITS.adminNotesMax),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity(`Marked suggestion ${status}`, 'suggestion', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSuggestionAdmin(id: string): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await deleteDoc(doc(db, 'suggestions', id));
    await recordAdminActivity('Deleted suggestion', 'suggestion', id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Services / Activities CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllServicesAdmin(): Promise<ServiceActivity[]> {
  const path = 'services';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => mapServiceDoc(d.id, d.data()))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createServiceActivity(
  input: Omit<ServiceActivity, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeDocId('svc');
  const path = `services/${id}`;
  try {
    await setDoc(doc(db, 'services', id), {
      title: input.title.trim().slice(0, SCHEMA_LIMITS.serviceTitleMax),
      category: input.category,
      description: input.description.trim().slice(0, SCHEMA_LIMITS.serviceDescriptionMax),
      schedule: input.schedule.trim().slice(0, 100),
      location: input.location.trim().slice(0, 120),
      speaker: input.speaker.trim().slice(0, 100),
      iconName: (input.iconName.trim() || 'cloud').slice(0, 40),
      imageUrl: sanitizeUrl(input.imageUrl).slice(0, SCHEMA_LIMITS.urlMax),
      capacity: input.capacity.trim().slice(0, 40),
      published: Boolean(input.published),
      displayOrder: Math.max(0, Math.min(1000, Math.round(Number(input.displayOrder) || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity('Created activity', 'service', input.title.trim());
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateServiceActivity(
  id: string,
  input: Omit<ServiceActivity, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `services/${id}`;
  try {
    await updateDoc(doc(db, 'services', id), {
      title: input.title.trim().slice(0, SCHEMA_LIMITS.serviceTitleMax),
      category: input.category,
      description: input.description.trim().slice(0, SCHEMA_LIMITS.serviceDescriptionMax),
      schedule: input.schedule.trim().slice(0, 100),
      location: input.location.trim().slice(0, 120),
      speaker: input.speaker.trim().slice(0, 100),
      iconName: (input.iconName.trim() || 'cloud').slice(0, 40),
      imageUrl: sanitizeUrl(input.imageUrl).slice(0, SCHEMA_LIMITS.urlMax),
      capacity: input.capacity.trim().slice(0, 40),
      published: Boolean(input.published),
      displayOrder: Math.max(0, Math.min(1000, Math.round(Number(input.displayOrder) || 0))),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity('Updated activity', 'service', input.title.trim());
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteServiceActivity(id: string, title: string): Promise<void> {
  const path = `services/${id}`;
  try {
    await deleteDoc(doc(db, 'services', id));
    await recordAdminActivity('Deleted activity', 'service', title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Announcements CRUD (Admin)
// ---------------------------------------------------------------------------
export async function fetchAllAnnouncementsAdmin(): Promise<Announcement[]> {
  const path = 'announcements';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => mapAnnouncementDoc(d.id, d.data()))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAnnouncement(
  input: Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = generateSafeDocId('ann');
  const path = `announcements/${id}`;
  try {
    await setDoc(doc(db, 'announcements', id), {
      title: input.title.trim().slice(0, SCHEMA_LIMITS.announcementTitleMax),
      body: input.body.trim().slice(0, SCHEMA_LIMITS.announcementBodyMax),
      category: input.category,
      pinned: Boolean(input.pinned),
      published: Boolean(input.published),
      authorName: (input.authorName.trim() || 'Event Organizers').slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity('Posted announcement', 'announcement', input.title.trim());
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAnnouncement(
  id: string,
  input: Omit<Announcement, 'id' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await updateDoc(doc(db, 'announcements', id), {
      title: input.title.trim().slice(0, SCHEMA_LIMITS.announcementTitleMax),
      body: input.body.trim().slice(0, SCHEMA_LIMITS.announcementBodyMax),
      category: input.category,
      pinned: Boolean(input.pinned),
      published: Boolean(input.published),
      authorName: (input.authorName.trim() || 'Event Organizers').slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity('Updated announcement', 'announcement', input.title.trim());
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnnouncement(id: string, title: string): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await deleteDoc(doc(db, 'announcements', id));
    await recordAdminActivity('Deleted announcement', 'announcement', title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin Profile & Admin Grants Management
// ---------------------------------------------------------------------------
export async function updateOwnProfile(
  uid: string,
  updates: { displayName: string; title: string }
): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      displayName: updates.displayName.trim().slice(0, 100),
      title: updates.title.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
    await recordAdminActivity('Updated admin profile', 'profile', updates.displayName.trim() || uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllProfilesAdmin(): Promise<UserProfile[]> {
  const path = 'profiles';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        displayName: String(data.displayName ?? ''),
        email: String(data.email ?? ''),
        photoUrl: sanitizeUrl(String(data.photoUrl ?? '')),
        title: String(data.title ?? ''),
        role: (data.role as UserProfile['role']) ?? 'participant',
        createdAt: toDate(data.createdAt),
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminGrants(): Promise<AdminGrant[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        grantedBy: String(data.grantedBy ?? ''),
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function grantAdminAccess(target: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<void> {
  const uid = target.uid.trim();
  const path = `admins/${uid}`;
  const grantedBy = auth.currentUser?.email ?? 'admin';
  try {
    await setDoc(doc(db, 'admins', uid), {
      uid,
      email: target.email.trim().slice(0, 160),
      displayName: target.displayName.trim().slice(0, 100),
      grantedBy: grantedBy.slice(0, 160),
      createdAt: serverTimestamp(),
    });
    const profRef = doc(db, 'profiles', uid);
    const profSnap = await getDoc(profRef);
    if (profSnap.exists()) {
      await updateDoc(profRef, { role: 'admin', updatedAt: serverTimestamp() });
    }
    await recordAdminActivity('Granted admin access', 'admin', target.email.trim());
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeAdminAccess(uid: string, email: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
    const profRef = doc(db, 'profiles', uid);
    const profSnap = await getDoc(profRef);
    if (profSnap.exists()) {
      await updateDoc(profRef, { role: 'participant', updatedAt: serverTimestamp() });
    }
    await recordAdminActivity('Revoked admin access', 'admin', email);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Explicit One-Click Demo Data Seeder (Admin action only — never on mount)
// ---------------------------------------------------------------------------
export async function seedSampleEventDataToFirestore(): Promise<void> {
  const path = 'batch/seed';
  try {
    const batch = writeBatch(db);

    const { id: _eid, updatedAt: _eu, ...eventFields } = SAMPLE_EVENT_CONFIG;
    batch.set(doc(db, 'events', 'main'), {
      ...eventFields,
      updatedAt: serverTimestamp(),
    });

    for (const team of SAMPLE_TEAMS) {
      batch.set(doc(db, 'teams', team.id), {
        teamCode: team.teamCode,
        name: team.name,
        track: team.track,
        leaderName: team.leaderName,
        members: team.members,
        projectTitle: team.projectTitle,
        description: team.description,
        logoUrl: team.logoUrl,
        featured: team.featured,
        published: team.published,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const lb of SAMPLE_LEADERBOARD) {
      batch.set(doc(db, 'leaderboard', lb.id), {
        teamId: lb.teamId,
        teamCode: lb.teamCode,
        teamName: lb.teamName,
        track: lb.track,
        members: lb.members,
        innovationScore: lb.innovationScore,
        architectureScore: lb.architectureScore,
        executionScore: lb.executionScore,
        bonusPoints: lb.bonusPoints,
        totalScore: lb.totalScore,
        lastDelta: lb.lastDelta,
        trend: lb.trend,
        published: lb.published,
        updatedAt: serverTimestamp(),
      });
    }

    for (const winner of SAMPLE_WINNERS) {
      batch.set(doc(db, 'winners', winner.id), {
        position: winner.position,
        teamId: winner.teamId,
        teamCode: winner.teamCode,
        teamName: winner.teamName,
        projectTitle: winner.projectTitle,
        track: winner.track,
        members: winner.members,
        score: winner.score,
        prize: winner.prize,
        description: winner.description,
        announcedDate: winner.announcedDate,
        published: winner.published,
        updatedAt: serverTimestamp(),
      });
    }

    for (const svc of SAMPLE_SERVICES) {
      batch.set(doc(db, 'services', svc.id), {
        title: svc.title,
        category: svc.category,
        description: svc.description,
        schedule: svc.schedule,
        location: svc.location,
        speaker: svc.speaker,
        iconName: svc.iconName,
        imageUrl: svc.imageUrl,
        capacity: svc.capacity,
        published: svc.published,
        displayOrder: svc.displayOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const ann of SAMPLE_ANNOUNCEMENTS) {
      batch.set(doc(db, 'announcements', ann.id), {
        title: ann.title,
        body: ann.body,
        category: ann.category,
        pinned: ann.pinned,
        published: ann.published,
        authorName: ann.authorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await recordAdminActivity('Loaded sample event dataset', 'system', 'All Collections');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
