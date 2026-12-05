import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Download,
  KeyRound,
  Loader2,
  Search,
  ShieldAlert,
} from "lucide-react";
import {
  getFindings,
  getScan,
  type Finding,
  type Scan,
  type Severity,
} from "../lib/api";
import { SeverityPill } from "../components/ui/Brand";
import { EngineBadge, ScanScore } from "../components/results/EngineBadge";
import type { Navigate } from "../types";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const CATEGORY_ORDER = ["Secrets", "Injection", "Auth", "Crypto", "Dependencies", "Configuration", "Quality"];

export function ResultsPage({
  scanId,
  onNavigate,
}: {
  scanId: string;
  onNavigate: Navigate;
}) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [severity, setSeverity] = useState<Severity[]>([]);
  const [category, setCategory] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  // Load scan metadata (and keep polling while it is still running).
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const load = async () => {
      try {
        const data = await getScan(scanId);
        if (cancelled) return;
        setScan(data);
        setError(null);
        if (data.status === "queued" || data.status === "running") {
          timer = window.setTimeout(load, 1500);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load scan.");
      }
    };
    load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [scanId]);

  // Load findings whenever filters change (server-side filtering).
  useEffect(() => {
    if (!scan || (scan.status !== "complete" && scan.status !== "failed")) return;
    const controller = new AbortController();
    setLoading(true);
    getFindings(scanId, { severity, category, q: query || undefined }, controller.signal)
      .then((res) => setFindings(res.items))
      .catch((err: unknown) => {
        if ((err as Error).name !== "AbortError") {
          setError(err instanceof Error ? err.message : "Could not load findings.");
        }
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [scanId, scan, severity, category, query]);

  const categories = useMemo(() => {
    const present = new Set(findings.map((f) => f.category));
    const known = CATEGORY_ORDER.filter((c) => present.has(c));
    const extra = [...present].filter((c) => !CATEGORY_ORDER.includes(c));
    return [...known, ...extra];
  }, [findings]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const f of findings) out[f.severity] = (out[f.severity] ?? 0) + 1;
    return out;
  }, [findings]);

  const toggle = <T,>(list: T[], value: T, set: (v: T[]) => void) =>
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  if (error && !scan) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <CircleSlash size={28} className="mx-auto text-fog-2" />
        <h2 className="mt-3 text-[15px] font-medium text-chalk">Scan not found</h2>
        <p className="mt-1.5 text-[12px] text-fog-2">{error}</p>
        <button type="button" onClick={() => onNavigate("history")} className="btn btn-ghost mt-5 h-9">
          Back to history
        </button>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 size={20} className="animate-spin text-fog-2" />
      </div>
    );
  }

  const running = scan.status === "queued" || scan.status === "running";
  const failed = scan.status === "failed";
  const engineEntries = Object.entries(scan.engines ?? {});

  return (
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={() => onNavigate("history")}
        className="mb-3 flex items-center gap-1.5 text-[11px] text-fog-2 transition-colors hover:text-chalk"
      >
        <ArrowLeft size={11} /> Scan history
      </button>

      {/* header */}
      <section className="panel relative overflow-hidden animate-rise">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" aria-hidden="true" />
        <div className="relative flex flex-col gap-4 px-5 py-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-panel-2">
              {failed ? (
                <AlertTriangle size={17} className="text-[#ffb4a9]" />
              ) : (
                <ShieldAlert size={17} className={scan.critical ? "text-[#ffb4a9]" : "text-lime"} />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-mono text-[14px] text-chalk">{scan.project}</h2>
                {running && <Loader2 size={12} className="animate-spin text-lime" />}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 font-mono text-[9.5px] text-fog-2">
                <span>{scan.id}</span>
                <span>·</span>
                <span>{scan.file_count} files</span>
                <span>·</span>
                <span>{(scan.total_bytes / 1024).toFixed(1)} KB</span>
                {scan.finished_at && (
                  <>
                    <span>·</span>
                    <span>finished {new Date(scan.finished_at).toLocaleTimeString()}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 md:ml-auto">
            {scan.engine_mode !== "unknown" && <EngineBadge mode={scan.engine_mode} />}
            {scan.status === "complete" && (
              <>
                <a
                  href={`/api/scans/${scan.id}/download`}
                  download
                  className="btn btn-ghost h-8 text-[11.5px]"
                >
                  <Download size={12} /> Report
                </a>
                <ScanScore score={scan.score ?? 0} />
              </>
            )}
          </div>
        </div>

        <div className="relative grid grid-cols-2 divide-line border-t border-line sm:grid-cols-5 sm:divide-x">
          {SEVERITIES.map((s) => (
            <div key={s} className="px-4 py-2.5">
              <p className="micro">{s}</p>
              <p className="num mt-1 text-[16px] leading-none text-chalk">{scan[s] ?? 0}</p>
            </div>
          ))}
        </div>

        {(failed || scan.warnings.length > 0) && (
          <div className="relative border-t border-line px-5 py-2.5">
            {failed ? (
              <p className="flex items-start gap-2 text-[11px] text-[#ffb4a9]">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                {scan.error ?? "Scan failed."}
              </p>
            ) : (
              <ul className="space-y-1">
                {scan.warnings.map((w) => (
                  <li key={w} className="flex items-start gap-2 text-[10.5px] leading-relaxed text-fog-2">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0 text-[#efe1a0]" />
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {engineEntries.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {engineEntries.map(([name, info]) => (
            <span
              key={name}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-panel px-2.5 py-1 font-mono text-[10px] text-fog-2"
            >
              <span
                className="size-1.5 rounded-full"
                style={{
                  background:
                    info.mode === "real" ? "var(--color-lime)" : info.mode === "fallback" ? "var(--color-medium)" : "var(--color-critical)",
                }}
              />
              {name}
              <span className="text-fog-2/70">{info.version ?? info.mode}</span>
              <span className="text-chalk">{info.findings}</span>
            </span>
          ))}
        </div>
      )}

      {/* filters */}
      {scan.status === "complete" && (
        <div className="mt-4 flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSeverity([])}
              className={`rounded-md border px-2 py-1 text-[10.5px] transition-colors ${
                severity.length === 0
                  ? "border-line-2 bg-white/[0.06] text-chalk"
                  : "border-line text-fog-2 hover:text-chalk"
              }`}
            >
              All <span className="num text-fog-2">{findings.length}</span>
            </button>
            {SEVERITIES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggle(severity, s, setSeverity)}
                aria-pressed={severity.includes(s)}
                className={`rounded-md border px-2 py-1 text-[10.5px] capitalize transition-colors ${
                  severity.includes(s)
                    ? "border-line-2 bg-white/[0.06] text-chalk"
                    : "border-line text-fog-2 hover:text-chalk"
                }`}
              >
                {s} <span className="num text-fog-2">{counts[s] ?? 0}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-1 items-center gap-2 lg:justify-end">
            {categories.length > 1 && (
              <div className="hidden items-center gap-1.5 md:flex">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggle(category, c, setCategory)}
                    aria-pressed={category.includes(c)}
                    className={`rounded-md border px-2 py-1 text-[10.5px] transition-colors ${
                      category.includes(c)
                        ? "border-lime/40 bg-lime/[0.08] text-lime"
                        : "border-line text-fog-2 hover:text-chalk"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
            <label className="flex h-7 min-w-[150px] items-center gap-1.5 rounded-md border border-line bg-panel px-2">
              <Search size={11} className="text-fog-2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter path or rule"
                className="w-full bg-transparent text-[11px] text-chalk placeholder:text-fog-2 focus:outline-none"
              />
            </label>
          </div>
        </div>
      )}

      {/* findings */}
      <section className="panel mt-3 overflow-hidden animate-rise" aria-label="Findings">
        {running ? (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <Loader2 size={22} className="animate-spin text-lime" />
            <p className="text-[12.5px] text-chalk">{scan.stage || "Scanning…"}</p>
            <p className="font-mono text-[10px] text-fog-2">findings appear when the scan completes</p>
          </div>
        ) : findings.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
            <div className="grid size-11 place-items-center rounded-xl border border-lime/25 bg-lime/[0.06]">
              <KeyRound size={18} className="text-lime" />
            </div>
            <p className="mt-1 text-[13px] font-medium text-chalk">
              {severity.length || category.length || query ? "No findings match these filters" : "No findings"}
            </p>
            <p className="max-w-sm text-[11.5px] leading-relaxed text-fog-2">
              {severity.length || category.length || query
                ? "Clear the filters to see the full report."
                : "The engines found nothing in this archive. That is the score you want."}
            </p>
            {(severity.length > 0 || category.length > 0 || query) && (
              <button
                type="button"
                onClick={() => {
                  setSeverity([]);
                  setCategory([]);
                  setQuery("");
                }}
                className="btn btn-ghost mt-2 h-8 text-[11.5px]"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,2.4fr)_92px_110px_minmax(0,1.3fr)_56px_24px] gap-3 border-b border-line px-5 py-2 md:grid">
              <span className="micro">Issue</span>
              <span className="micro">Severity</span>
              <span className="micro">Category</span>
              <span className="micro">File</span>
              <span className="micro text-right">Line</span>
              <span />
            </div>
            <ul className="divide-y divide-line/60">
              {findings.map((f) => {
                const expanded = open === f.id;
                return (
                  <li key={f.id} className={expanded ? "bg-white/[0.018]" : ""}>
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? null : f.id)}
                      className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.022] md:grid-cols-[minmax(0,2.4fr)_92px_110px_minmax(0,1.3fr)_56px_24px] md:px-5"
                      aria-expanded={expanded}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <ChevronRight
                          size={12}
                          className={`shrink-0 text-fog-2 transition-transform ${expanded ? "rotate-90" : ""}`}
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] text-chalk">{f.title}</span>
                          <span className="mt-0.5 block truncate font-mono text-[9.5px] text-fog-2 md:hidden">
                            {f.path}:{f.line}
                          </span>
                        </span>
                      </span>
                      <span className="md:hidden">
                        <SeverityPill severity={f.severity} />
                      </span>
                      <span className="hidden md:block">
                        <SeverityPill severity={f.severity} />
                      </span>
                      <span className="hidden text-[11px] text-fog md:block">{f.category}</span>
                      <span className="hidden truncate font-mono text-[10.5px] text-fog-2 md:block">
                        {f.path}
                      </span>
                      <span className="hidden text-right md:block">
                        <span className="num text-[11px] text-fog">{f.line}</span>
                      </span>
                      <ChevronDown
                        size={13}
                        className={`hidden shrink-0 text-fog-2 md:block ${expanded ? "rotate-180" : ""}`}
                      />
                    </button>

                    {expanded && (
                      <div className="animate-fade border-t border-line/70 bg-panel-2/40 px-4 py-4 md:px-5">
                        <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
                          <div className="min-w-0 space-y-3">
                            {f.snippet && (
                              <pre className="overflow-x-auto rounded-lg border border-line bg-[#080909] p-3 font-mono text-[10.5px] leading-relaxed text-fog">
                                {f.snippet}
                              </pre>
                            )}
                            <div>
                              <p className="micro mb-1">Why it matters</p>
                              <p className="text-[11.5px] leading-relaxed text-fog">{f.explanation}</p>
                            </div>
                            <div>
                              <p className="micro mb-1 text-lime/70">Recommended fix</p>
                              <p className="text-[11.5px] leading-relaxed text-chalk">{f.fix}</p>
                            </div>
                          </div>

                          <dl className="space-y-2 rounded-lg border border-line bg-panel px-3 py-2.5 text-[10.5px]">
                            {[
                              ["Rule", f.rule],
                              ["Engine", f.engine],
                              ["Location", `${f.path}:${f.line}`],
                              ["CWE", f.cwe ?? "—"],
                              ["Confidence", f.confidence ?? "—"],
                            ].map(([k, v]) => (
                              <div key={k} className="flex items-start justify-between gap-3">
                                <dt className="shrink-0 text-fog-2">{k}</dt>
                                <dd className="break-all text-right font-mono text-chalk">{v}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t border-line px-5 py-2.5 font-mono text-[9.5px] text-fog-2">
              <span>{findings.length} shown</span>
              <span>{loading ? "refreshing…" : "click a row for detail"}</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
