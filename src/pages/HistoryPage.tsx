import { ChevronRight, GitBranch, History } from "lucide-react";
import type { Navigate } from "../types";
import { recentScans } from "../data/demo";
import { SeverityPill, StatusDot } from "../components/ui/Brand";

export function HistoryPage({ onNavigate }: { onNavigate: Navigate }) {
  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <section className="panel overflow-hidden animate-rise">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <span className="micro">Archive</span>
            <h2 className="mt-1.5 text-[14px] font-medium text-chalk">Scan history</h2>
          </div>
          <span className="rounded-full border border-lime/25 bg-lime/[0.07] px-2.5 py-1 font-mono text-[10px] text-lime">
            demo dataset
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-y border-line bg-panel-2/40">
                <th className="micro px-5 py-2.5 font-normal">Scan</th>
                <th className="micro px-3 py-2.5 font-normal">Branch</th>
                <th className="micro px-3 py-2.5 font-normal">Status</th>
                <th className="micro px-3 py-2.5 text-right font-normal">Findings</th>
                <th className="micro px-3 py-2.5 font-normal">Top severity</th>
                <th className="micro px-5 py-2.5 text-right font-normal">Score</th>
              </tr>
            </thead>
            <tbody>
              {recentScans.map((s) => (
                <tr key={s.id} onClick={() => onNavigate("results", s.id)} className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-white/[0.02]">
                  <td className="px-5 py-3">
                    <p className="font-mono text-[11.5px] text-chalk">{s.project}</p>
                    <p className="font-mono text-[9.5px] text-fog-2">{s.id} · {s.timeAgo}</p>
                  </td>
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-1 font-mono text-[10.5px] text-fog">
                      <GitBranch size={9} /> {s.branch}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <span className="flex items-center gap-1.5 text-[11px] capitalize text-fog">
                      <StatusDot status={s.status} /> {s.status}
                    </span>
                  </td>
                  <td className="num px-3 py-3 text-right text-[11.5px] text-chalk">{s.findings || "—"}</td>
                  <td className="px-3 py-3">
                    {s.critical > 0 ? <SeverityPill severity="critical" /> : <span className="text-[10.5px] text-fog-2">none</span>}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span className="num text-[11.5px] text-chalk">{s.status === "failed" ? "—" : s.score}</span>
                    <ChevronRight size={12} className="ml-2 inline text-line-2" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-line px-4 py-3 text-[11px] text-fog-2">
        <History size={13} />
        Real scan history will replace this sample once the backend is connected.
      </div>
    </div>
  );
}
