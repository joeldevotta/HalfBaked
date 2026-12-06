import { useState } from "react";
import { ArrowUpRight, FilePlus2, Radar } from "lucide-react";
import type { Navigate, RangeKey } from "../types";
import { getStats, listScans } from "../lib/api";
import { RANGE_DAYS, greeting, plural } from "../lib/format";
import { useLive } from "../hooks/useLive";
import { PostureStrip } from "../components/dashboard/PostureStrip";
import { TrendPanel } from "../components/dashboard/TrendPanel";
import { PillarsPanel, SeverityPanel } from "../components/dashboard/SeverityPanel";
import { TopRulesPanel } from "../components/dashboard/TopRulesPanel";
import { RecentScans } from "../components/dashboard/RecentScans";
import {
  DashboardEmpty,
  DashboardError,
  DashboardSkeleton,
  RefreshBanner,
} from "../components/dashboard/DashboardStates";

export function Overview({ onNavigate }: { onNavigate: Navigate }) {
  const [range, setRange] = useState<RangeKey>("30d");
  const stats = useLive((signal) => getStats(RANGE_DAYS[range], signal), [range], (d) => d.running > 0);
  const recent = useLive(
    (signal) => listScans(6, signal),
    [],
    (d) => d.items.some((s) => s.status === "queued" || s.status === "running"),
  );
  const s = stats.data;

  const summary = !s
    ? "Loading your scan data…"
    : s.scans === 0
      ? "No scans yet. Upload an archive to get started."
      : `${plural(s.completed, "scan")} completed · ${plural(s.critical, "critical finding")} across them.`;

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 animate-fade">
        <div className="flex items-start gap-2.5">
          <Radar size={14} className="mt-[3px] text-lime" />
          <div>
            <p className="text-[13px] leading-tight text-chalk">{greeting()}.</p>
            <p className="mt-1 text-[11.5px] text-fog-2">{summary}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-ghost h-8 text-[12px]">
            Export report
            <ArrowUpRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => onNavigate("new-scan")}
            className="btn btn-primary h-8 text-[12px]"
          >
            <FilePlus2 size={13} />
            New scan
          </button>
        </div>
      </div>

      {stats.error && s && <RefreshBanner message={stats.error} onRetry={stats.refresh} />}

      {!s && stats.error ? (
        <DashboardError message={stats.error} onRetry={stats.refresh} />
      ) : !s ? (
        <DashboardSkeleton />
      ) : s.scans === 0 ? (
        <DashboardEmpty onNavigate={onNavigate} />
      ) : (
        <div className="space-y-4">
          <PostureStrip stats={s} />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <TrendPanel stats={s} range={range} onRange={setRange} />
            </div>
            <SeverityPanel stats={s} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <TopRulesPanel stats={s} />
            </div>
            <PillarsPanel stats={s} />
          </div>

          <RecentScans
            scans={recent.data?.items ?? null}
            total={recent.data?.total ?? s.scans}
            error={recent.error}
            onRetry={recent.refresh}
            onNavigate={onNavigate}
          />
        </div>
      )}
    </div>
  );
}
