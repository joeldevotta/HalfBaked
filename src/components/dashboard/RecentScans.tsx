import { ArrowUpRight, RefreshCw } from "lucide-react";
import { timeAgo, type Scan } from "../../lib/api";
import { dotStatus, engineLabel, formatWhen } from "../../lib/format";
import type { Navigate } from "../../types";
import { StatusDot } from "../ui/Brand";

function ScoreCell({ scan }: { scan: Scan }) {
  if (scan.score === null || scan.status !== "complete") return <span className="text-[11px] text-fog-2">—</span>;
  const tone = scan.score >= 85 ? "text-lime" : scan.score >= 65 ? "text-[#efe1a0]" : "text-[#ffb4a9]";
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="hidden h-[3px] w-10 overflow-hidden rounded-full bg-line md:block">
        <div className="h-full rounded-full bg-current opacity-80" style={{ width: `${scan.score}%` }} />
      </div>
      <span className={`num text-[11.5px] ${tone}`}>{scan.score}</span>
    </div>
  );
}

export function RecentScans({
  scans,
  total,
  error,
  onRetry,
  onNavigate,
}: {
  scans: Scan[] | null;
  total: number;
  error: string | null;
  onRetry: () => void;
  onNavigate: Navigate;
}) {
  return (
    <section className="panel animate-rise" style={{ animationDelay: "300ms" }} aria-label="Recent scan activity">
      <div className="flex items-start justify-between px-5 py-4">
        <div>
          <span className="micro">05 / Activity</span>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Recent scans</h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("history")}
          className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[10.5px] text-fog transition-colors hover:border-line-2 hover:text-chalk"
        >
          History <ArrowUpRight size={10} />
        </button>
      </div>

      {error && !scans ? (
        <div className="flex flex-col items-center gap-2 border-t border-line px-5 py-8 text-center" role="alert">
          <p className="text-[11.5px] text-[#ffb4a9]">Couldn’t load recent scans: {error}</p>
          <button type="button" onClick={onRetry} className="btn btn-ghost h-8 text-[12px]">
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      ) : !scans ? (
        <div className="space-y-3 border-t border-line px-5 py-5" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-5 animate-pulse rounded bg-white/[0.05]" />
          ))}
        </div>
      ) : scans.length === 0 ? (
        <p className="border-t border-line px-5 py-8 text-center text-[11.5px] text-fog-2">No scans yet.</p>
      ) : (
        <div className="overflow-x-auto scrollbar-none">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-y border-line">
                <th className="micro px-5 py-2 font-normal">Project</th>
                <th className="micro px-2 py-2 font-normal">Status</th>
                <th className="micro px-2 py-2 font-normal">Engine</th>
                <th className="micro px-2 py-2 text-right font-normal">Findings</th>
                <th className="micro px-2 py-2 text-right font-normal">Critical</th>
                <th className="micro px-5 py-2 text-right font-normal">Score</th>
              </tr>
            </thead>
            <tbody>
              {scans.map((scan) => (
                <tr
                  key={scan.id}
                  className="group cursor-pointer border-b border-line/60 transition-colors last:border-0 hover:bg-white/[0.02]"
                  onClick={() => onNavigate("results", scan.id)}
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line bg-panel-2 font-mono text-[10px] text-fog">
                        {scan.project.slice(0, 2).toLowerCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11.5px] text-chalk">{scan.project}</p>
                        <p className="mt-0.5 font-mono text-[9.5px] text-fog-2">{formatWhen(scan.created_at)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-2 py-3">
                    <span className="flex items-center gap-1.5 text-[11px] capitalize text-fog">
                      <StatusDot status={dotStatus(scan.status)} />
                      <span className={scan.status === "failed" ? "text-[#ffb4a9]" : ""}>{scan.status}</span>
                    </span>
                    <span className="ml-[12px] font-mono text-[9px] text-fog-2">{timeAgo(scan.created_at)}</span>
                  </td>
                  <td className="px-2 py-3">
                    <span className="rounded border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[9.5px] text-fog-2">
                      {engineLabel(scan)}
                    </span>
                  </td>
                  <td className="px-2 py-3 text-right">
                    <span className="num text-[11.5px] text-chalk">{scan.status === "complete" ? scan.findings : "—"}</span>
                  </td>
                  <td className="px-2 py-3 text-right">
                    {scan.critical > 0 ? (
                      <span className="num inline-flex min-w-[20px] justify-center rounded bg-critical/10 px-1.5 py-0.5 text-[10.5px] text-[#ffb4a9]">
                        {scan.critical}
                      </span>
                    ) : (
                      <span className="text-[11px] text-fog-2">{scan.status === "complete" ? 0 : "—"}</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <ScoreCell scan={scan} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-line px-5 py-2.5 font-mono text-[9.5px] text-fog-2">
        <span>
          showing {scans?.length ?? 0} of {total} {total === 1 ? "scan" : "scans"}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-1 rounded-full bg-lime" /> live data
        </span>
      </div>
    </section>
  );
}
