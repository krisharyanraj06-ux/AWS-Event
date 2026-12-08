export type EventStatus = 'upcoming' | 'live' | 'judging' | 'completed';

export type ScoreTrend = 'up' | 'down' | 'steady';

export type RoundStatus = 'pending' | 'in_progress' | 'qualified' | 'eliminated' | 'finalist';

export type CompetitionStatus = 'in_progress' | 'qualified' | 'eliminated' | 'finalist';

export type TeamApprovalStatus = 'pending' | 'approved' | 'rejected';

export type CompetitionRoundState = 'upcoming' | 'active' | 'completed';

export type SuggestionCategory =
  | 'Event Experience'
  | 'Workshops & Sessions'
  | 'Judging & Leaderboard'
  | 'Venue & Logistics'
  | 'Technical Support'
  | 'Other';

export type SuggestionStatus = 'pending' | 'reviewed' | 'implemented' | 'new' | 'archived';

export type ServiceCategory =
  | 'Workshop'
  | 'Competition'
  | 'Learning Session'
  | 'Cloud Activity'
  | 'Special Activity';

export type AnnouncementCategory =
  | 'General'
  | 'Schedule'
  | 'Judging'
  | 'Challenge'
  | 'Urgent';

export type UserRole = 'participant' | 'admin';

export type RankingChangeType =
  | 'manual_override'
  | 'move_up'
  | 'move_down'
  | 'clear_override'
  | 'clear_all'
  | 'auto_recalc';

export interface EventHighlight {
  metric: string;
  label: string;
  detail: string;
}

export interface EventConfig {
  id: string;
  title: string;
  tagline: string;
  headline: string;
  description: string;
  eventDate: string;
  endDate: string;
  venue: string;
  venueDetails: string;
  status: EventStatus;
  countdownEnabled: boolean;
  countdownTarget: string;
  countdownLabel: string;
  winnersPublished: boolean;
  winnerAnnouncementDate: string;
  winnerIntro: string;
  highlights: string[]; // Format: "metric||label||detail"
  contactEmail: string;
  contactPhone: string;
  socialGithub: string;
  socialLinkedin: string;
  socialDiscord: string;
  socialInstagram: string;
  socialYoutube: string;
  socialBuilderCenter: string;
  updatedAt?: Date | null;
}

export interface Team {
  id: string;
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
  approvalStatus?: TeamApprovalStatus;
  contactEmail?: string;
  institution?: string;
  currentRound?: number;
  competitionStatus?: CompetitionStatus;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface CompetitionRound {
  id: string;
  roundNumber: number;
  name: string;
  dayLabel: string;
  description: string;
  status: CompetitionRoundState;
  isFinale: boolean;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface TeamRoundProgress {
  id: string;
  teamId: string;
  roundId: string;
  status: RoundStatus;
  score: number;
  updatedAt?: Date | null;
}

export interface TeamRoundHistoryEntry {
  id: string;
  teamId: string;
  roundId: string | null;
  roundNumber: number;
  roundName: string;
  previousStatus: string;
  newStatus: string;
  previousScore: number;
  newScore: number;
  note: string;
  actorEmail: string;
  createdAt?: Date | null;
}

export interface PublicTeamHistoryEntry {
  id: string;
  roundNumber: number;
  roundName: string;
  previousStatus: string;
  newStatus: string;
  newScore: number;
  createdAt?: Date | null;
}

export interface LeaderboardEntry {
  id: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  track: string;
  members: string[];
  innovationScore: number;
  architectureScore: number;
  executionScore: number;
  bonusPoints: number;
  totalScore: number;
  numericScore?: number;
  manualRank?: number | null;
  manualOverride?: boolean;
  overrideReason?: string;
  overrideUpdatedBy?: string;
  overrideUpdatedAt?: Date | null;
  currentRound?: number;
  competitionStatus?: CompetitionStatus;
  lastDelta: number;
  trend: ScoreTrend;
  published: boolean;
  updatedAt?: Date | null;
}

export interface RankedLeaderboardEntry extends LeaderboardEntry {
  rank: number;
  autoRank: number;
  isManualOverride: boolean;
  effectiveScore: number;
  basePoints: number;
  percentOfLeader: number;
  round1: RoundStatus;
  round2: RoundStatus;
  round3: RoundStatus;
  roundStatuses: Record<number, RoundStatus>;
  totalRoundsCount: number;
  roundsCleared: number;
  currentRoundNumber: number;
  liveStatus: CompetitionStatus;
  stageScore: number;
  stageLabel: string;
  shortStatus: string;
  isEliminated: boolean;
  progressPercent: number;
}

export interface RankingAuditLog {
  id: string;
  teamId: string | null;
  teamName: string;
  previousRank: number;
  newRank: number;
  changeType: RankingChangeType;
  reason: string;
  actorEmail: string;
  createdAt?: Date | null;
}

export interface AdminAllowlistSlot {
  slot: 1 | 2 | 3;
  email: string | null;
  displayName: string;
  isActive: boolean;
  addedBy: string;
  updatedAt?: Date | null;
}

export interface UpgradeSchemaStatus {
  adminAllowlist: boolean;
  competitionRounds: boolean;
  teamRoundProgress: boolean;
  rankingAuditLogs: boolean;
  feedback: boolean;
  allReady: boolean;
}

export interface Winner {
  id: string;
  position: 1 | 2 | 3;
  teamId: string;
  teamCode: string;
  teamName: string;
  projectTitle: string;
  track: string;
  members: string[];
  score: number;
  prize: string;
  description: string;
  announcedDate: string;
  published: boolean;
  updatedAt?: Date | null;
}

export interface Suggestion {
  id: string;
  name: string;
  teamName: string;
  category: SuggestionCategory;
  message: string;
  status: SuggestionStatus;
  adminNotes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export type FeedbackStatus = 'new' | 'reviewed' | 'archived';

export type FeedbackSource = 'feedback' | 'suggestions';

export interface EventFeedback {
  id: string;
  overallRating: number;
  organizationRating: number;
  learningRating: number;
  likedMost: string;
  shouldImprove: string;
  additionalSuggestions: string;
  isAnonymous: boolean;
  name: string;
  teamName: string;
  status: FeedbackStatus;
  adminNotes: string;
  source: FeedbackSource;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ServiceActivity {
  id: string;
  title: string;
  category: ServiceCategory;
  description: string;
  schedule: string;
  location: string;
  speaker: string;
  iconName: string;
  imageUrl: string;
  capacity: string;
  published: boolean;
  displayOrder: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  pinned: boolean;
  published: boolean;
  authorName: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoUrl: string;
  title: string;
  role: UserRole;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface AdminGrant {
  uid: string;
  email: string;
  displayName: string;
  grantedBy: string;
  createdAt?: Date | null;
}

export interface ActivityLog {
  id: string;
  action: string;
  entityType: string;
  entityTitle: string;
  actorEmail: string;
  createdAt?: Date | null;
}

export const EVENT_TRACKS = [
  'Serverless',
  'AI & ML',
  'Cloud Security',
  'DevOps & IaC',
  'Data Engineering',
  'FinOps & Sustainability',
] as const;

export const SUGGESTION_CATEGORIES: SuggestionCategory[] = [
  'Event Experience',
  'Workshops & Sessions',
  'Judging & Leaderboard',
  'Venue & Logistics',
  'Technical Support',
  'Other',
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  'Workshop',
  'Competition',
  'Learning Session',
  'Cloud Activity',
  'Special Activity',
];

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'General',
  'Schedule',
  'Judging',
  'Challenge',
  'Urgent',
];

export const SERVICE_ICON_OPTIONS = [
  'cloud',
  'terminal',
  'shield',
  'cpu',
  'database',
  'layers',
  'trophy',
  'compass',
  'users',
  'zap',
  'code',
  'book',
] as const;

export const MAX_ADMIN_ACCOUNTS = 3;

export const BOOTSTRAP_ADMIN_EMAIL = 'krisharyanraj06@gmail.com';

export const BRAND_ASSETS = {
  logo: '/assets/aistudio/AWS_logo_2116df6f.jpg',
  banner: '/assets/aistudio/AWS_banner_e2f49472.jpg',
} as const;

export const DEFAULT_SOCIAL_LINKS = {
  instagram: 'https://www.instagram.com/aws.sbg.aup?fqnt=aDlkaTJ5N2hpaGth',
  linkedin: 'https://www.linkedin.com/company/aws-student-builder-group-at-amity-university/',
  youtube: 'https://youtube.com/@awssbg_26?si=1wSdBrEWbPD6Vrow',
  builderCenter: 'https://builder.aws.com/?inviteId=15d4b912-4c66-47ff-b4d8-ef37fac8f664',
} as const;
