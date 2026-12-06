import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Database, HardDrive, ShieldCheck, Terminal } from "lucide-react";
import { getHealth, type Health } from "../lib/api";

const GROUPS = [
  {
    icon: HardDrive,
    title: "Uploads",
    rows: [
      ["Max archive size", "25 MB"],
      ["Allowed format", "ZIP (no nested archives)"],
      ["Extraction", "temp dir · traversal guarded"],
    ] as [string, string][],
  },
  {
    icon: Database,
    title: "Data",
    rows: [
      ["Database", "SQLite (local file)"],
      ["Retention", "Scans kept until deleted"],
      ["Source retention", "Deleted after scan"],
    ] as [string, string][],
  },
];

type EngineState = Health["engines"][number];

/**
 * Live engine status.
 *
 * The static copy here used to claim "auto-detect" regardless of what was
 * actually installed, which is exactly the kind of false reassurance this app
 * is meant to avoid. We now show the health endpoint's real answer, and say
 * plainly that scans fall back to labelled heuristics when an engine is absent.
 */
function EnginePanel() {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(setHealth)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const engines: EngineState[] = health?.engines ?? [];
  const allPresent = engines.length > 0 && engines.every((e) => e.available);

  return (
    <section className="panel animate-rise" style={{ animationDelay: "120ms" }}>
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2">
          <Terminal size={13} className="text-fog-2" />
          <h3 className="text-[12.5px] font-medium text-chalk">Engines</h3>
        </div>
        <span
          className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
          style={
            failed
              ? { color: "#8b938e", borderColor: "rgba(139,147,142,0.24)" }
              : health === null
                ? { color: "#8b938e", borderColor: "rgba(139,147,142,0.24)" }
                : allPresent
                  ? { color: "#c9f75a", background: "rgba(201,247,90,0.08)", borderColor: "rgba(201,247,90,0.26)" }
                  : { color: "#f0c66c", background: "rgba(240,198,108,0.09)", borderColor: "rgba(240,198,108,0.26)" }
          }
        >
          {failed ? "status unavailable" : health === null ? "checking…" : allPresent ? "all engines ready" : "degraded"}
        </span>
      </div>

      <dl className="divide-y divide-line/60">
        {(engines.length > 0 ? engines : ["semgrep", "gitleaks"].map((name) => ({ name, available: false, version: null }))).map(
          (engine) => (
            <div key={engine.name} className="flex items-center justify-between gap-4 px-5 py-3">
              <dt className="text-[12px] capitalize text-fog">{engine.name}</dt>
              <dd className="flex items-center gap-2 font-mono text-[11px] text-chalk">
                <span className="tabular-nums text-fog-2">{engine.version ?? "—"}</span>
                {engine.available ? (
                  <span className="inline-flex items-center gap-1 text-[#c9f75a]">
                    <CheckCircle2 size={12} /> ready
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#f0a04b]">
                    <AlertTriangle size={12} /> missing
                  </span>
                )}
              </dd>
            </div>
          ),
        )}
        <div className="flex items-center justify-between gap-4 px-5 py-3">
          <dt className="text-[12px] text-fog">Fallback</dt>
          <dd className="font-mono text-[11px] text-fog-2">labelled heuristic mode</dd>
        </div>
      </dl>

      {failed && (
        <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-fog">
          Could not reach the scan service, so engine availability is unknown. Scans will report their own engine mode.
        </p>
      )}
      {!failed && health !== null && !allPresent && (
        <p className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-fog">
          A missing engine falls back to labelled pattern heuristics, and affected scans are marked{" "}
          <span className="text-[#f0c66c]">partial</span>. Run{" "}
          <code className="font-mono text-chalk">python backend/scripts/install_engines.py</code> to install it.
        </p>
      )}
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-[900px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <div className="panel flex items-start gap-3 px-5 py-4 animate-rise">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-lime" />
          <div>
            <h2 className="text-[13px] font-medium text-chalk">Defaults are read-only in this milestone</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-fog">
              Settings become editable once the backend persists workspace configuration. Showing defaults only.
            </p>
          </div>
        </div>

        {GROUPS.map((g, i) => (
          <section
            key={g.title}
            className="panel animate-rise"
            style={{ animationDelay: `${(i + 1) * 60}ms` }}
          >
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <g.icon size={13} className="text-fog-2" />
              <h3 className="text-[12.5px] font-medium text-chalk">{g.title}</h3>
            </div>
            <dl className="divide-y divide-line/60">
              {g.rows.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 px-5 py-3">
                  <dt className="text-[12px] text-fog">{k}</dt>
                  <dd className="font-mono text-[11px] text-chalk">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <EnginePanel />
      </div>
    </div>
  );
}
