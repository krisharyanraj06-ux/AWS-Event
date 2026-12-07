import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { isSchemaMissingError, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  SAMPLE_ANNOUNCEMENTS,
  SAMPLE_EVENT_CONFIG,
  SAMPLE_LEADERBOARD,
  SAMPLE_SERVICES,
  SAMPLE_TEAMS,
  SAMPLE_WINNERS,
} from '../data/sampleData';
import {
  fetchPublicAnnouncements,
  fetchPublicEventConfig,
  fetchPublicLeaderboard,
  fetchPublicServices,
  fetchPublicTeams,
  fetchPublicWinners,
} from '../services/supabaseService';
import type {
  Announcement,
  EventConfig,
  LeaderboardEntry,
  RankedLeaderboardEntry,
  ServiceActivity,
  Team,
  Winner,
} from '../types';
import { rankLeaderboard } from '../utils/ranking';

interface EventDataContextValue {
  eventConfig: EventConfig;
  teams: Team[];
  leaderboard: RankedLeaderboardEntry[];
  winners: Winner[];
  services: ServiceActivity[];
  announcements: Announcement[];
  hasLiveDatabaseData: boolean;
  isShowingSampleData: boolean;
  showSampleWhenEmpty: boolean;
  setShowSampleWhenEmpty: (value: boolean) => void;
  schemaMissing: boolean;
  loading: boolean;
  dataError: string | null;
  lastSyncedAt: Date | null;
  refreshStaticPublicData: () => Promise<void>;
}

const EventDataContext = createContext<EventDataContextValue | null>(null);

export function EventDataProvider({ children }: { children: ReactNode }) {
  const [liveEvent, setLiveEvent] = useState<EventConfig | null>(null);
  const [liveTeams, setLiveTeams] = useState<Team[]>([]);
  const [liveLeaderboard, setLiveLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [liveWinners, setLiveWinners] = useState<Winner[]>([]);
  const [liveServices, setLiveServices] = useState<ServiceActivity[]>([]);
  const [liveAnnouncements, setLiveAnnouncements] = useState<Announcement[]>([]);

  const [showSampleWhenEmpty, setShowSampleWhenEmpty] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const loadAllPublicData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const results = await Promise.allSettled([
      fetchPublicEventConfig(),
      fetchPublicTeams(),
      fetchPublicLeaderboard(),
      fetchPublicWinners(),
      fetchPublicServices(),
      fetchPublicAnnouncements(),
    ]);

    let missingDetected = false;
    let unexpectedError = false;

    const handle = <T,>(res: PromiseSettledResult<T>, apply: (val: T) => void) => {
      if (res.status === 'fulfilled') {
        apply(res.value);
      } else if (isSchemaMissingError(res.reason)) {
        missingDetected = true;
      } else {
        unexpectedError = true;
      }
    };

    handle(results[0], setLiveEvent);
    handle(results[1], setLiveTeams);
    handle(results[2], setLiveLeaderboard);
    handle(results[3], setLiveWinners);
    handle(results[4], setLiveServices);
    handle(results[5], setLiveAnnouncements);

    setSchemaMissing(missingDetected);
    if (unexpectedError && !missingDetected) {
      setDataError('Could not load some event records from Supabase. Showing available content.');
    } else {
      setDataError(null);
    }
    setLastSyncedAt(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAllPublicData();
  }, [loadAllPublicData]);

  // Subscribe to Supabase Realtime for live updates once tables exist
  useEffect(() => {
    if (!isSupabaseConfigured || schemaMissing) return;

    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void loadAllPublicData();
      }, 250);
    };

    const channel = supabase
      .channel('public-event-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, scheduleRefresh)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leaderboard' },
        scheduleRefresh
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'winners' }, scheduleRefresh)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        scheduleRefresh
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, scheduleRefresh)
      .subscribe();

    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [loadAllPublicData, schemaMissing]);

  const hasLiveDatabaseData = Boolean(
    liveEvent ||
      liveTeams.length > 0 ||
      liveLeaderboard.length > 0 ||
      liveServices.length > 0 ||
      liveAnnouncements.length > 0 ||
      liveWinners.length > 0
  );

  const isShowingSampleData = !hasLiveDatabaseData && showSampleWhenEmpty;

  const value = useMemo<EventDataContextValue>(() => {
    const eventConfig = liveEvent ?? SAMPLE_EVENT_CONFIG;
    const teams = hasLiveDatabaseData
      ? liveTeams
      : showSampleWhenEmpty
        ? SAMPLE_TEAMS
        : [];
    const rawLeaderboard = hasLiveDatabaseData
      ? liveLeaderboard
      : showSampleWhenEmpty
        ? SAMPLE_LEADERBOARD
        : [];
    const winners = hasLiveDatabaseData
      ? liveWinners
      : showSampleWhenEmpty
        ? SAMPLE_WINNERS
        : [];
    const services = hasLiveDatabaseData
      ? liveServices
      : showSampleWhenEmpty
        ? SAMPLE_SERVICES
        : [];
    const announcements = hasLiveDatabaseData
      ? liveAnnouncements
      : showSampleWhenEmpty
        ? SAMPLE_ANNOUNCEMENTS
        : [];

    return {
      eventConfig,
      teams,
      leaderboard: rankLeaderboard(rawLeaderboard),
      winners,
      services,
      announcements,
      hasLiveDatabaseData,
      isShowingSampleData,
      showSampleWhenEmpty,
      setShowSampleWhenEmpty,
      schemaMissing,
      loading,
      dataError,
      lastSyncedAt,
      refreshStaticPublicData: loadAllPublicData,
    };
  }, [
    liveEvent,
    liveTeams,
    liveLeaderboard,
    liveWinners,
    liveServices,
    liveAnnouncements,
    hasLiveDatabaseData,
    isShowingSampleData,
    showSampleWhenEmpty,
    schemaMissing,
    loading,
    dataError,
    lastSyncedAt,
    loadAllPublicData,
  ]);

  return <EventDataContext.Provider value={value}>{children}</EventDataContext.Provider>;
}

export function useEventData(): EventDataContextValue {
  const ctx = useContext(EventDataContext);
  if (!ctx) throw new Error('useEventData must be used within EventDataProvider');
  return ctx;
}
