import { useState } from "react";
import { ChevronRight, History, Loader2, Trash2 } from "lucide-react";
import type { Navigate } from "../types";
import { deleteScan, listScans, timeAgo, type Scan } from "../lib/api";
import { dotStatus, engineLabel, topSeverity } from "../lib/format";
import { useLive } from "../hooks/useLive";
import { SeverityPill, StatusDot } from "../components/ui/Brand";

export function HistoryPage({ onNavigate }: { onNavigate: Navigate }) {
  const { data, error, refresh } = useLive(
    (signal) => listScans(100, signal),
    [],
    (d) => d.items.some((s) => s.status === "queued" || s.status === "running"),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const remove = async (scan: Scan) => {
    if (!window.confirm(`Delete scan "${scan.project}"? Its findings are removed too.`)) return;
    setBusy(scan.id);
    setDeleteError(null);
    try {
      await deleteScan(scan.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete scan.");
    } finally {
      setBusy(null);
    }
  };

  const scans = data?.items ?? null;

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <section className="panel overflow-hidden animate-rise">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <span className="micro">Archive</span>
            <h2 className="mt-1.5 text-[14px] font-medium text-chalk">Scan history</h2>
          </div>
          <span className="rounded-full border border-lime/25 bg-lime/[0.07] px-2.5 py-1 font-mono text-[10px] text-lime">
            {data ? `${data.total} ${data.total === 1 ? "scan" : "scans"}` : "…"}
          </span>
        </div>

        {deleteError && (
          <p className="border-t border-line px-5 py-2 text-[11px] text-[#ffb4a9]" role="alert">
            {deleteError}
          </p>
        )}

        {error && !scans ? (
          <div className="flex flex-col items-center gap-2 border-t border-line px-5 py-14 text-center" role="alert">
            <p className="text-[12px] text-[#ffb4a9]">Couldn’t load scan history: {error}</p>
            <button type="button" onClick={refresh} className="btn btn-ghost h-8 text-[12px]">
              Retry
            </button>
          </div>
        ) : !scans ? (
          <div className="flex justify-center border-t border-line py-14">
            <Loader2 size={18} className="animate-spin text-fog-2" />
          </div>
        ) : scans.length === 0 ? (
          <div className="flex flex-col items-center gap-2 border-t border-line px-5 py-14 text-center">
            <History size={18} className="text-fog-2" />
            <p className="text-[12.5px] text-chalk">No scans yet</p>
            <button type="button" onClick={() => onNavigate("new-scan")} className="btn btn-primary mt-2 h-8 text-[12px]">
              Run a scan
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-y border-line bg-panel-2/40">
                  <th className="micro px-5 py-2.5 font-normal">Scan</th>
                  <th className="micro px-3 py-2.5 font-normal">Engine</th>
                  <th className="micro px-3 py-2.5 font-normal">Status</th>
                  <th className="micro px-3 py-2.5 text-right font-normal">Findings</th>
                  <th className="micro px-3 py-2.5 font-normal">Top severity</th>
                  <th className="micro px-3 py-2.5 text-right font-normal">Score</th>
                  <th className="w-10 px-3 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {scans.map((s) => {
                  const sev = topSeverity(s);
                  return (
                    <tr
                      key={s.id}
                      onClick={() => onNavigate("results", s.id)}
                      className="cursor-pointer border-b border-line/60 last:border-0 hover:bg-white/[0.02]"
                    >
                      <td className="px-5 py-3">
                        <p className="font-mono text-[11.5px] text-chalk">{s.project}</p>
                        <p className="font-mono text-[9.5px] text-fog-2">
                          {s.id} · {timeAgo(s.created_at)}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-mono text-[10.5px] text-fog">{engineLabel(s)}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="flex items-center gap-1.5 text-[11px] capitalize text-fog">
                          <StatusDot status={dotStatus(s.status)} /> {s.status}
                        </span>
                      </td>
                      <td className="num px-3 py-3 text-right text-[11.5px] text-chalk">
                        {s.status === "complete" ? s.findings : "—"}
                      </td>
                      <td className="px-3 py-3">
                        {s.status === "complete" && sev ? (
                          <SeverityPill severity={sev} />
                        ) : (
                          <span className="text-[10.5px] text-fog-2">{s.status === "complete" ? "none" : "—"}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="num text-[11.5px] text-chalk">
                          {s.status === "complete" && s.score !== null ? s.score : "—"}
                        </span>
                        <ChevronRight size={12} className="ml-2 inline text-line-2" />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          aria-label={`Delete scan ${s.project}`}
                          disabled={busy === s.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void remove(s);
                          }}
                          className="text-fog-2 transition-colors hover:text-[#ffb4a9] disabled:opacity-40"
                        >
                          {busy === s.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
