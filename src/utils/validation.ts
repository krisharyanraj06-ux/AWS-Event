import {
  ANNOUNCEMENT_CATEGORIES,
  SERVICE_CATEGORIES,
  SUGGESTION_CATEGORIES,
  type AnnouncementCategory,
  type EventHighlight,
  type ServiceCategory,
  type SuggestionCategory,
} from '../types';
import { isSafeAssetOrExternalUrl } from './url';

// Verbatim schema constraints synced with firebase-blueprint.json & firestore.rules
export const SCHEMA_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]{1,128}$/,
  teamCodePattern: /^[A-Za-z0-9_-]{2,24}$/,
  eventTitleMax: 140,
  eventTaglineMax: 200,
  eventHeadlineMax: 160,
  eventDescriptionMax: 2000,
  venueMax: 200,
  venueDetailsMax: 300,
  winnerIntroMax: 600,
  highlightMaxItems: 6,
  highlightMaxLen: 220,
  teamNameMax: 100,
  teamTrackMax: 60,
  teamLeaderMax: 100,
  teamMembersMax: 8,
  teamMemberNameMax: 100,
  teamDescriptionMax: 1000,
  projectTitleMax: 140,
  urlMax: 500,
  socialUrlMax: 300,
  suggestionNameMax: 100,
  suggestionTeamMax: 100,
  suggestionMessageMin: 10,
  suggestionMessageMax: 1500,
  adminNotesMax: 500,
  serviceTitleMax: 120,
  serviceDescriptionMin: 5,
  serviceDescriptionMax: 1200,
  announcementTitleMax: 140,
  announcementBodyMin: 5,
  announcementBodyMax: 1200,
  scoreMax: 1000,
  bonusMax: 2000,
  totalScoreMax: 10000,
} as const;

export interface ValidationErrors {
  [field: string]: string;
}

export function generateSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function validateSuggestionInput(input: {
  name: string;
  teamName: string;
  category: string;
  message: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  const name = input.name.trim();
  const teamName = input.teamName.trim();
  const message = input.message.trim();

  if (name.length > SCHEMA_LIMITS.suggestionNameMax) {
    errors.name = `Name must be ${SCHEMA_LIMITS.suggestionNameMax} characters or fewer.`;
  }
  if (teamName.length > SCHEMA_LIMITS.suggestionTeamMax) {
    errors.teamName = `Team name must be ${SCHEMA_LIMITS.suggestionTeamMax} characters or fewer.`;
  }
  if (!SUGGESTION_CATEGORIES.includes(input.category as SuggestionCategory)) {
    errors.category = 'Please choose a valid suggestion category.';
  }
  if (message.length < SCHEMA_LIMITS.suggestionMessageMin) {
    errors.message = `Please enter at least ${SCHEMA_LIMITS.suggestionMessageMin} characters so organizers have actionable feedback.`;
  } else if (message.length > SCHEMA_LIMITS.suggestionMessageMax) {
    errors.message = `Message must be ${SCHEMA_LIMITS.suggestionMessageMax} characters or fewer.`;
  }
  return errors;
}

export function validateTeamInput(input: {
  teamCode: string;
  name: string;
  track: string;
  leaderName: string;
  members: string[];
  projectTitle: string;
  description: string;
  logoUrl: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  const code = input.teamCode.trim();
  const name = input.name.trim();
  const track = input.track.trim();
  const leader = input.leaderName.trim();
  const cleanMembers = input.members.map((m) => m.trim()).filter(Boolean);

  if (!SCHEMA_LIMITS.teamCodePattern.test(code)) {
    errors.teamCode = 'Team ID must be 2–24 characters using letters, numbers, hyphens, or underscores.';
  }
  if (name.length < 2 || name.length > SCHEMA_LIMITS.teamNameMax) {
    errors.name = `Team name must be 2–${SCHEMA_LIMITS.teamNameMax} characters.`;
  }
  if (track.length < 2 || track.length > SCHEMA_LIMITS.teamTrackMax) {
    errors.track = `Track must be 2–${SCHEMA_LIMITS.teamTrackMax} characters.`;
  }
  if (leader.length < 2 || leader.length > SCHEMA_LIMITS.teamLeaderMax) {
    errors.leaderName = `Team leader name must be 2–${SCHEMA_LIMITS.teamLeaderMax} characters.`;
  }
  if (cleanMembers.length === 0) {
    errors.members = 'Add at least one team member.';
  } else if (cleanMembers.length > SCHEMA_LIMITS.teamMembersMax) {
    errors.members = `A maximum of ${SCHEMA_LIMITS.teamMembersMax} team members is allowed.`;
  } else if (cleanMembers.some((m) => m.length > SCHEMA_LIMITS.teamMemberNameMax)) {
    errors.members = `Each member name must be ${SCHEMA_LIMITS.teamMemberNameMax} characters or fewer.`;
  }
  if (input.projectTitle.trim().length > SCHEMA_LIMITS.projectTitleMax) {
    errors.projectTitle = `Project title must be ${SCHEMA_LIMITS.projectTitleMax} characters or fewer.`;
  }
  if (input.description.trim().length > SCHEMA_LIMITS.teamDescriptionMax) {
    errors.description = `Description must be ${SCHEMA_LIMITS.teamDescriptionMax} characters or fewer.`;
  }
  if (input.logoUrl.trim() && !isSafeAssetOrExternalUrl(input.logoUrl.trim())) {
    errors.logoUrl = 'Logo URL must start with https:// or /assets/.';
  } else if (input.logoUrl.trim().length > SCHEMA_LIMITS.urlMax) {
    errors.logoUrl = `Logo URL must be ${SCHEMA_LIMITS.urlMax} characters or fewer.`;
  }
  return errors;
}

export function validateServiceInput(input: {
  title: string;
  category: string;
  description: string;
  schedule: string;
  location: string;
  imageUrl: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  if (input.title.trim().length < 2 || input.title.trim().length > SCHEMA_LIMITS.serviceTitleMax) {
    errors.title = `Title must be 2–${SCHEMA_LIMITS.serviceTitleMax} characters.`;
  }
  if (!SERVICE_CATEGORIES.includes(input.category as ServiceCategory)) {
    errors.category = 'Select a valid activity category.';
  }
  const desc = input.description.trim();
  if (desc.length < SCHEMA_LIMITS.serviceDescriptionMin || desc.length > SCHEMA_LIMITS.serviceDescriptionMax) {
    errors.description = `Description must be ${SCHEMA_LIMITS.serviceDescriptionMin}–${SCHEMA_LIMITS.serviceDescriptionMax} characters.`;
  }
  if (input.schedule.trim().length > 100) {
    errors.schedule = 'Schedule label must be 100 characters or fewer.';
  }
  if (input.location.trim().length > 120) {
    errors.location = 'Location must be 120 characters or fewer.';
  }
  if (input.imageUrl.trim() && !isSafeAssetOrExternalUrl(input.imageUrl.trim())) {
    errors.imageUrl = 'Image URL must start with https:// or /assets/.';
  }
  return errors;
}

export function validateAnnouncementInput(input: {
  title: string;
  body: string;
  category: string;
}): ValidationErrors {
  const errors: ValidationErrors = {};
  if (input.title.trim().length < 2 || input.title.trim().length > SCHEMA_LIMITS.announcementTitleMax) {
    errors.title = `Title must be 2–${SCHEMA_LIMITS.announcementTitleMax} characters.`;
  }
  if (
    input.body.trim().length < SCHEMA_LIMITS.announcementBodyMin ||
    input.body.trim().length > SCHEMA_LIMITS.announcementBodyMax
  ) {
    errors.body = `Body must be ${SCHEMA_LIMITS.announcementBodyMin}–${SCHEMA_LIMITS.announcementBodyMax} characters.`;
  }
  if (!ANNOUNCEMENT_CATEGORIES.includes(input.category as AnnouncementCategory)) {
    errors.category = 'Select a valid announcement category.';
  }
  return errors;
}

export function parseHighlight(raw: string): EventHighlight {
  const parts = raw.split('||').map((s) => s.trim());
  return {
    metric: parts[0] || '',
    label: parts[1] || '',
    detail: parts[2] || '',
  };
}

export function serializeHighlight(h: EventHighlight): string {
  const clean = (s: string) => s.replace(/\|\|/g, '/').trim();
  return `${clean(h.metric)}||${clean(h.label)}||${clean(h.detail)}`.slice(
    0,
    SCHEMA_LIMITS.highlightMaxLen
  );
}

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePublicTeamRegistration(input: {
  teamCode: string;
  name: string;
  track: string;
  leaderName: string;
  contactEmail: string;
  institution?: string;
  members: string[];
  projectTitle: string;
  description: string;
}): ValidationErrors {
  const errors = validateTeamInput({
    teamCode: input.teamCode,
    name: input.name,
    track: input.track,
    leaderName: input.leaderName,
    members: input.members,
    projectTitle: input.projectTitle,
    description: input.description,
    logoUrl: '',
  });

  const email = input.contactEmail.trim().toLowerCase();
  if (!SIMPLE_EMAIL_PATTERN.test(email) || email.length > 160) {
    errors.contactEmail = 'Please enter a valid team contact email address.';
  }
  if ((input.institution ?? '').trim().length > 140) {
    errors.institution = 'Institution name must be 140 characters or fewer.';
  }
  return errors;
}

export function validateAdminSlotEmail(slot: number, email: string): string | null {
  if (slot !== 1 && slot !== 2 && slot !== 3) {
    return 'Admin allowlist is strictly limited to 3 accounts (slots 1, 2, and 3).';
  }
  const clean = email.trim().toLowerCase();
  if (!clean) {
    return 'Enter an email address to assign this admin slot.';
  }
  if (!SIMPLE_EMAIL_PATTERN.test(clean) || clean.length > 160) {
    return 'Enter a valid email address (for example, organizer@example.com).';
  }
  return null;
}

export function normalizeSuggestionStatus(
  status: string | undefined | null
): 'pending' | 'reviewed' | 'implemented' | 'archived' {
  switch ((status ?? '').toLowerCase()) {
    case 'reviewed':
      return 'reviewed';
    case 'implemented':
      return 'implemented';
    case 'archived':
      return 'archived';
    case 'pending':
    case 'new':
    default:
      return 'pending';
  }
}

