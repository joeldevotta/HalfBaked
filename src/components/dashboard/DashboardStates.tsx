import { AlertTriangle, FilePlus2, RefreshCw, ShieldCheck } from "lucide-react";
import type { Navigate } from "../../types";

const bar = "animate-pulse rounded bg-white/[0.05]";

export function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="panel h-[168px] p-5">
        <div className={`${bar} h-24 w-24 rounded-full`} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="panel h-[340px] p-5 lg:col-span-2">
          <div className={`${bar} h-3 w-24`} />
          <div className={`${bar} mt-3 h-4 w-40`} />
          <div className={`${bar} mt-8 h-44 w-full`} />
        </div>
        <div className="panel h-[340px] p-5">
          <div className={`${bar} h-3 w-24`} />
          <div className={`${bar} mx-auto mt-10 size-36 rounded-full`} />
        </div>
      </div>
      <div className="panel h-[260px] p-5">
        <div className={`${bar} h-3 w-24`} />
        <div className={`${bar} mt-6 h-3 w-full`} />
        <div className={`${bar} mt-3 h-3 w-5/6`} />
        <div className={`${bar} mt-3 h-3 w-4/6`} />
      </div>
    </div>
  );
}

export function DashboardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="panel flex flex-col items-center gap-2 px-6 py-16 text-center animate-rise" role="alert">
      <AlertTriangle size={22} className="text-[#ffb4a9]" />
      <p className="mt-1 text-[13px] font-medium text-chalk">Couldn’t load dashboard data</p>
      <p className="max-w-sm text-[11.5px] leading-relaxed text-fog-2">{message}</p>
      <button type="button" onClick={onRetry} className="btn btn-ghost mt-3 h-8 text-[12px]">
        <RefreshCw size={12} /> Retry
      </button>
    </div>
  );
}

/** Shown above live data when a background refresh fails; stale data stays visible. */
export function RefreshBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      className="mb-4 flex items-center gap-2 rounded-lg border border-critical/25 bg-critical/[0.07] px-3 py-2 text-[11px] text-[#ffb4a9]"
      role="alert"
    >
      <AlertTriangle size={12} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">Refresh failed: {message}. Showing the last loaded data.</span>
      <button type="button" onClick={onRetry} className="shrink-0 underline-offset-2 hover:underline">
        Retry
      </button>
    </div>
  );
}

export function DashboardEmpty({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <div className="panel relative overflow-hidden px-6 py-20 text-center animate-rise">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" aria-hidden="true" />
      <div className="relative flex flex-col items-center">
        <div className="grid size-12 place-items-center rounded-xl border border-lime/25 bg-lime/[0.06]">
          <ShieldCheck size={20} className="text-lime" />
        </div>
        <h2 className="mt-4 text-[15px] font-medium text-chalk">No scans yet</h2>
        <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-fog-2">
          Upload a source archive to audit it for secrets and vulnerabilities. Your posture score, severity mix and
          activity will appear here.
        </p>
        <button type="button" onClick={() => onNavigate("new-scan")} className="btn btn-primary mt-5 h-9">
          <FilePlus2 size={13} />
          Run your first scan
        </button>
      </div>
    </div>
  );
}
