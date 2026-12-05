import { ArrowUpRight, FilePlus2, Radar } from "lucide-react";
import type { RouteKey } from "../types";
import { PostureStrip } from "../components/dashboard/PostureStrip";
import { TrendPanel } from "../components/dashboard/TrendPanel";
import { PillarsPanel, SeverityPanel } from "../components/dashboard/SeverityPanel";
import { TopRulesPanel } from "../components/dashboard/TopRulesPanel";
import { RecentScans } from "../components/dashboard/RecentScans";

export function Overview({ onNavigate }: { onNavigate: (r: RouteKey) => void }) {
  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 animate-fade">
        <div className="flex items-start gap-2.5">
          <Radar size={14} className="mt-[3px] text-lime" />
          <div>
            <p className="text-[13px] leading-tight text-chalk">Good afternoon, Alex.</p>
            <p className="mt-1 text-[11.5px] text-fog-2">
              2 scans finished since you were away · 2 critical issues need review.
            </p>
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

      <div className="space-y-4">
        <PostureStrip />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <TrendPanel />
          </div>
          <SeverityPanel />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <TopRulesPanel />
          </div>
          <PillarsPanel />
        </div>

        <RecentScans onNavigate={onNavigate} />
      </div>
    </div>
  );
}
