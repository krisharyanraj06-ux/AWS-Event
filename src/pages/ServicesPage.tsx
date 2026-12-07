import { useMemo, useState } from 'react';
import { Clock, Layers, MapPin, Search, User, Users, X } from 'lucide-react';
import { useEventData } from '../context/EventDataContext';
import { ServiceIcon } from '../components/ServiceIcon';
import { SafeImage } from '../components/SafeImage';
import { EmptyState } from '../components/EmptyState';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { Modal } from '../components/Modal';
import { SERVICE_CATEGORIES, type ServiceActivity } from '../types';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function ServicesPage() {
  useDocumentTitle('Workshops & Activities');
  const {
    services,
    loading,
    hasLiveDatabaseData,
    isShowingSampleData,
    setShowSampleWhenEmpty,
  } = useEventData();

  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [activeService, setActiveService] = useState<ServiceActivity | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (category !== 'All' && svc.category !== category) return false;
      if (!q) return true;
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.description.toLowerCase().includes(q) ||
        svc.category.toLowerCase().includes(q) ||
        svc.location.toLowerCase().includes(q) ||
        svc.speaker.toLowerCase().includes(q)
      );
    });
  }, [services, category, search]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/8 pb-8">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-slate-400">
            <span className="text-[#38BDF8]">Program & Services</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{services.length} published activities</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Workshops & event activities
          </h1>
          <p className="text-sm sm:text-base text-slate-300">
            Hands-on technical labs, timed cloud competitions, security clinics, and speaker
            sessions hosted throughout the event.
          </p>
        </div>

        {!hasLiveDatabaseData && (
          <button
            type="button"
            onClick={() => setShowSampleWhenEmpty(!isShowingSampleData)}
            className="self-start md:self-auto rounded-lg border border-white/12 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/6 transition-colors whitespace-nowrap shrink-0"
          >
            {isShowingSampleData ? 'Show empty live state' : 'Preview sample activities'}
          </button>
        )}
      </div>

      {loading && services.length === 0 ? (
        <CardGridSkeleton count={6} />
      ) : services.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6 text-[#A855F7]" aria-hidden="true" />}
          title="No activities published yet"
          description="Workshops, competitions, and cloud learning sessions will appear here once added by the organizing team."
          action={
            !hasLiveDatabaseData ? (
              <button
                type="button"
                onClick={() => setShowSampleWhenEmpty(true)}
                className="rounded-lg bg-[#9333EA] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#A855F7] transition-colors"
              >
                Preview sample activities
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search workshops, speakers, or rooms…"
                aria-label="Search event activities"
                className="w-full rounded-lg border border-white/12 bg-[#0a0a0e] pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#A855F7] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear activity search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by activity category">
              {['All', ...SERVICE_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  aria-pressed={category === cat}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-[#9333EA] text-white font-semibold'
                      : 'border border-white/10 bg-[#0a0a0e] text-slate-300 hover:text-white hover:border-white/20'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching activities"
              description="Try selecting a different category or clearing your search query."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setCategory('All');
                    setSearch('');
                  }}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white hover:bg-white/6 transition-colors"
                >
                  Reset filters
                </button>
              }
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((svc, idx) => (
                <article
                  key={svc.id}
                  className="glass-card flex flex-col justify-between overflow-hidden rounded-xl"
                >
                  <div>
                    {svc.imageUrl ? (
                      <SafeImage
                        src={svc.imageUrl}
                        alt={svc.title}
                        className="h-44 w-full object-cover border-b border-white/8"
                        fallback={null}
                      />
                    ) : null}

                    <div className="p-6">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-slate-400">
                          <span className="font-mono text-slate-500 mr-1.5">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          {svc.category}
                        </span>
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-[#A855F7]">
                          <ServiceIcon name={svc.iconName} className="h-4 w-4" />
                        </div>
                      </div>

                      <h2 className="mt-3 text-lg font-semibold text-white">{svc.title}</h2>

                      <p className="mt-2.5 text-sm leading-relaxed text-slate-400 line-clamp-3">
                        {svc.description}
                      </p>

                      <dl className="mt-5 space-y-2 text-xs text-slate-300">
                        {svc.schedule && (
                          <div className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                            <span>{svc.schedule}</span>
                          </div>
                        )}
                        {svc.location && (
                          <div className="flex items-center gap-2">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span>{svc.location}</span>
                          </div>
                        )}
                        {svc.speaker && (
                          <div className="flex items-center gap-2">
                            <User className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">{svc.speaker}</span>
                          </div>
                        )}
                      </dl>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 px-6 py-3.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {svc.capacity || 'Open session'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveService(svc)}
                      className="font-semibold text-[#A855F7] hover:text-[#C084FC] transition-colors whitespace-nowrap"
                    >
                      Session details
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      <Modal
        open={Boolean(activeService)}
        onClose={() => setActiveService(null)}
        title={activeService?.title ?? 'Activity Details'}
        description={activeService?.category}
      >
        {activeService && (
          <div className="space-y-5">
            {activeService.imageUrl && (
              <SafeImage
                src={activeService.imageUrl}
                alt={activeService.title}
                className="h-52 w-full rounded-lg border border-white/10 object-cover"
              />
            )}
            <p className="text-sm leading-relaxed text-slate-300">{activeService.description}</p>
            <div className="grid gap-3 sm:grid-cols-2 border-y border-white/8 py-4 text-sm">
              <div>
                <div className="text-xs text-slate-400">Schedule</div>
                <div className="mt-0.5 text-white">{activeService.schedule || 'TBD'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Location</div>
                <div className="mt-0.5 text-white">{activeService.location || 'TBD'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Facilitator / Speaker</div>
                <div className="mt-0.5 text-white">{activeService.speaker || 'Organizing Team'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Capacity</div>
                <div className="mt-0.5 text-white">{activeService.capacity || 'Open attendance'}</div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveService(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm font-medium text-white hover:bg-white/6"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
