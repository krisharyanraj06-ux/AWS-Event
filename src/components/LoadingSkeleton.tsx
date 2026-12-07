export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-xl border border-white/8 bg-[#0a0a0e] divide-y divide-white/6" aria-busy="true" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-6 px-5 py-4">
          <div className="flex items-center gap-4 flex-1">
            <div className="h-5 w-8 rounded bg-white/8" />
            <div className="space-y-2 flex-1 max-w-xs">
              <div className="h-4 w-3/4 rounded bg-white/8" />
              <div className="h-3 w-1/2 rounded bg-white/5" />
            </div>
          </div>
          <div className="h-4 w-20 rounded bg-white/8" />
          <div className="h-5 w-14 rounded bg-white/8" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading cards">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="rounded-xl border border-white/8 bg-[#0a0a0e] p-6 space-y-3">
          <div className="h-3 w-28 rounded bg-white/6" />
          <div className="h-5 w-2/3 rounded bg-white/10" />
          <div className="h-3 w-full rounded bg-white/6" />
          <div className="h-3 w-5/6 rounded bg-white/6" />
        </div>
      ))}
    </div>
  );
}
