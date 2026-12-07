import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Database,
  Inbox,
  Layers,
  RefreshCw,
  Users,
} from 'lucide-react';
import { AdminLayout, type AdminSectionId } from '../layouts/AdminLayout';
import { useEventData } from '../context/EventDataContext';
import { useToast } from '../context/ToastContext';
import {
  fetchAllAnnouncementsAdmin,
  fetchAllFeedbackAdmin,
  fetchAllLeaderboardAdmin,
  fetchAllServicesAdmin,
  fetchAllSuggestionsAdmin,
  fetchAllTeamsAdmin,
  fetchAllWinnersAdmin,
  fetchRecentActivityLogs,
  seedSampleEventDataToSupabase,
} from '../services/supabaseService';
import { extractFriendlyErrorMessage } from '../lib/supabase';
import type {
  ActivityLog,
  Announcement,
  EventFeedback,
  LeaderboardEntry,
  ServiceActivity,
  Suggestion,
  Team,
  Winner,
} from '../types';
import { formatRelativeTime } from '../utils/countdown';
import { computeFeedbackStats, isEncodedFeedbackMessage } from '../utils/feedback';
import { formatOrdinal, rankLeaderboard } from '../utils/ranking';
import { EventManager } from './EventManager';
import { TeamManager } from './TeamManager';
import { LeaderboardManager } from './LeaderboardManager';
import { WinnerManager } from './WinnerManager';
import { FeedbackManager } from './FeedbackManager';
import { SuggestionManager } from './SuggestionManager';
import { ServiceManager } from './ServiceManager';
import { ContentManager } from './ContentManager';
import { AdminSettings } from './AdminSettings';
import { ConfirmModal } from '../components/ConfirmModal';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function AdminDashboardPage() {
  useDocumentTitle('Admin Dashboard');
  const { eventConfig, hasLiveDatabaseData, refreshStaticPublicData } = useEventData();
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedConfirmOpen, setSeedConfirmOpen] = useState(false);

  const [teams, setTeams] = useState<Team[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [feedback, setFeedback] = useState<EventFeedback[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [services, setServices] = useState<ServiceActivity[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [t, lb, w, rawSug, svc, ann, logs] = await Promise.all([
        fetchAllTeamsAdmin(),
        fetchAllLeaderboardAdmin(),
        fetchAllWinnersAdmin(),
        fetchAllSuggestionsAdmin(),
        fetchAllServicesAdmin(),
        fetchAllAnnouncementsAdmin(),
        fetchRecentActivityLogs(12),
      ]);
      const fb = await fetchAllFeedbackAdmin(rawSug);
      const regularSuggestions = rawSug.filter((s) => !isEncodedFeedbackMessage(s.message));

      setTeams(t);
      setLeaderboard(lb);
      setWinners(w);
      setFeedback(fb);
      setSuggestions(regularSuggestions);
      setServices(svc);
      setAnnouncements(ann);
      setActivityLogs(logs);
      await refreshStaticPublicData();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Failed to load admin records.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [refreshStaticPublicData, showToast]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  const handleSeedDemoData = async () => {
    setSeeding(true);
    try {
      await seedSampleEventDataToSupabase();
      showToast('Sample event dataset saved to Supabase. Everything is now editable!', 'success');
      setSeedConfirmOpen(false);
      await loadAllAdminData();
    } catch (err) {
      showToast(extractFriendlyErrorMessage(err, 'Could not seed sample data.'), 'error');
    } finally {
      setSeeding(false);
    }
  };

  const totalParticipants = useMemo(
    () => teams.reduce((sum, t) => sum + t.members.length, 0),
    [teams]
  );

  const unreadSuggestionsCount = useMemo(
    () => suggestions.filter((s) => s.status === 'new').length,
    [suggestions]
  );

  const feedbackStats = useMemo(() => computeFeedbackStats(feedback), [feedback]);
  const unreadFeedbackCount = feedbackStats.newCount;

  const publishedWinnersCount = useMemo(
    () => (eventConfig.winnersPublished ? winners.filter((w) => w.published).length : 0),
    [winners, eventConfig.winnersPublished]
  );

  const topRanked = useMemo(() => rankLeaderboard(leaderboard).slice(0, 5), [leaderboard]);

  const kpis = [
    {
      label: 'Total Teams',
      value: String(teams.length),
      sub: `${teams.filter((t) => t.published).length} published`,
      target: 'teams' as AdminSectionId,
    },
    {
      label: 'Total Participants',
      value: String(totalParticipants),
      sub: teams.length > 0 ? `Avg ${(totalParticipants / teams.length).toFixed(1)} / team` : 'Across teams',
      target: 'teams' as AdminSectionId,
    },
    {
      label: 'Event Feedback',
      value: String(feedback.length),
      sub:
        feedbackStats.avgOverall !== null
          ? `Avg ${feedbackStats.avgOverall.toFixed(1)}/5 · ${unreadFeedbackCount} new`
          : `${suggestions.length} suggestions logged`,
      target: 'feedback' as AdminSectionId,
    },
    {
      label: 'Published Winners',
      value: `${publishedWinnersCount} / 3`,
      sub: eventConfig.winnersPublished ? 'Live publicly' : 'Hidden pending',
      target: 'winners' as AdminSectionId,
    },
    {
      label: 'Total Activities',
      value: String(services.length),
      sub: `${services.filter((s) => s.published).length} published`,
      target: 'services' as AdminSectionId,
    },
    {
      label: 'Event Status',
      value: eventConfig.status.charAt(0).toUpperCase() + eventConfig.status.slice(1),
      sub: hasLiveDatabaseData ? 'Live database synced' : 'Awaiting initial data',
      target: 'event' as AdminSectionId,
    },
  ];

  const headerAction = (
    <button
      type="button"
      onClick={() => void loadAllAdminData()}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/6 disabled:opacity-50 transition-colors whitespace-nowrap"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
      Refresh
    </button>
  );

  return (
    <AdminLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      unreadFeedbackCount={unreadFeedbackCount}
      unreadSuggestionsCount={unreadSuggestionsCount}
      headerAction={headerAction}
    >
      {activeSection === 'overview' && (
        <div className="space-y-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Event Overview</h2>
              <p className="mt-1 text-sm text-slate-400">
                Real-time operational metrics for {eventConfig.title}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSeedConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#A855F7]/40 bg-[#A855F7]/10 px-4 py-2.5 text-xs font-semibold text-[#A855F7] hover:bg-[#A855F7]/18 transition-colors whitespace-nowrap self-start md:self-auto"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              {teams.length === 0 ? 'Load Sample Event Data' : 'Re-seed Sample Data'}
            </button>
          </div>

          {/* 6 KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={() => setActiveSection(kpi.target)}
                className="group rounded-xl border border-white/8 bg-[#0a0a0e] p-5 text-left hover:border-white/18 transition-colors"
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{kpi.label}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[#A855F7]"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-2 font-mono tabular-nums text-3xl font-bold text-white">
                  {kpi.value}
                </div>
                <div className="mt-1.5 text-xs text-slate-400">{kpi.sub}</div>
              </button>
            ))}
          </div>

          {/* Two-Column Overview: Top Standings + Recent Admin Activity */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6 rounded-xl border border-white/8 bg-[#0a0a0e] overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
                <h3 className="text-sm font-semibold text-white">Qualifier Leaders</h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('leaderboard')}
                  className="text-xs font-medium text-[#A855F7] hover:text-[#C084FC]"
                >
                  Manage qualifiers
                </button>
              </div>
              {topRanked.length === 0 ? (
                <div className="p-8 text-center text-xs text-zinc-400">
                  No teams tracked in the qualifier table yet.
                </div>
              ) : (
                <ul className="divide-y divide-white/6 text-sm">
                  {topRanked.map((entry) => (
                    <li
                      key={entry.teamId}
                      className="flex items-center justify-between gap-4 px-5 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono tabular-nums text-xs font-bold text-[#A855F7] w-7">
                          {formatOrdinal(entry.rank)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate">{entry.teamName}</div>
                          <div className="text-xs text-zinc-400 truncate">{entry.stageLabel}</div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-white whitespace-nowrap">
                        {entry.shortStatus}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="lg:col-span-6 rounded-xl border border-white/8 bg-[#0a0a0e] overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
                <h3 className="text-sm font-semibold text-white">Recent Organizer Activity</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {activityLogs.length} events
                </span>
              </div>
              {activityLogs.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Updates made inside the dashboard will be logged here.
                </div>
              ) : (
                <ul className="divide-y divide-white/6 text-xs">
                  {activityLogs.map((log) => (
                    <li
                      key={log.id}
                      className="flex items-start justify-between gap-4 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-100 font-medium truncate">
                          {log.action}:{' '}
                          <span className="text-slate-300 font-normal">{log.entityTitle}</span>
                        </div>
                        <div className="mt-0.5 text-slate-500 truncate">{log.actorEmail}</div>
                      </div>
                      <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                        {formatRelativeTime(log.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Quick Jump Shortcuts */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { id: 'teams' as AdminSectionId, label: 'Add a Team', icon: Users },
              { id: 'leaderboard' as AdminSectionId, label: 'Update Qualifiers', icon: BarChart3 },
              { id: 'winners' as AdminSectionId, label: 'Publish Winners', icon: Award },
              { id: 'services' as AdminSectionId, label: 'Add Activity', icon: Layers },
              { id: 'suggestions' as AdminSectionId, label: 'Review Feedback', icon: Inbox },
            ]
              .slice(0, 4)
              .map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSection(id)}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/8 bg-[#0a0a0e] px-4 py-3 text-sm font-medium text-slate-200 hover:border-[#A855F7]/40 hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[#A855F7]" aria-hidden="true" />
                    {label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                </button>
              ))}
          </div>
        </div>
      )}

      {activeSection === 'event' && (
        <EventManager eventConfig={eventConfig} onSaved={() => void loadAllAdminData()} />
      )}

      {activeSection === 'teams' && (
        <TeamManager teams={teams} onChanged={loadAllAdminData} />
      )}

      {activeSection === 'leaderboard' && (
        <LeaderboardManager
          teams={teams}
          entries={leaderboard}
          onChanged={loadAllAdminData}
        />
      )}

      {activeSection === 'winners' && (
        <WinnerManager
          eventConfig={eventConfig}
          teams={teams}
          leaderboard={leaderboard}
          winners={winners}
          onChanged={loadAllAdminData}
        />
      )}

      {activeSection === 'feedback' && (
        <FeedbackManager feedback={feedback} onChanged={loadAllAdminData} />
      )}

      {activeSection === 'suggestions' && (
        <SuggestionManager suggestions={suggestions} onChanged={loadAllAdminData} />
      )}

      {activeSection === 'services' && (
        <ServiceManager services={services} onChanged={loadAllAdminData} />
      )}

      {activeSection === 'content' && (
        <ContentManager
          eventConfig={eventConfig}
          announcements={announcements}
          onChanged={loadAllAdminData}
        />
      )}

      {activeSection === 'settings' && <AdminSettings />}

      <ConfirmModal
        open={seedConfirmOpen}
        title="Load sample event data"
        message="This writes the sample event configuration, 6 student teams, 6 leaderboard scores, 3 winners, 6 activities, and 3 announcements directly into your live Supabase tables. All records can be edited or deleted immediately afterward."
        confirmLabel="Load Sample Data"
        variant="primary"
        busy={seeding}
        onConfirm={() => void handleSeedDemoData()}
        onCancel={() => setSeedConfirmOpen(false)}
      />
    </AdminLayout>
  );
}
