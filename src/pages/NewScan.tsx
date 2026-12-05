import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, Check, FileArchive, Loader2, ShieldCheck, UploadCloud, X } from "lucide-react";
import { formatBytes, getScan, uploadArchive, type Scan, type UploadHandle } from "../lib/api";
import type { Navigate } from "../types";

type Phase = "idle" | "selected" | "uploading" | "scanning" | "done" | "error";

const STAGES: { key: string; label: string; match: string[] }[] = [
  { key: "upload", label: "Upload", match: ["uploading"] },
  { key: "validate", label: "Validate archive", match: ["queued", "validating"] },
  { key: "scan", label: "Run engines", match: ["analysing", "running"] },
  { key: "report", label: "Build report", match: ["complete"] },
];

function stageIndex(phase: Phase, stage: string): number {
  if (phase === "uploading") return 0;
  if (phase === "done") return 3;
  const norm = stage.toLowerCase();
  const found = STAGES.findIndex((s) => s.match.some((m) => norm.includes(m)));
  return found === -1 ? 1 : found;
}

export function NewScan({ onNavigate }: { onNavigate: Navigate }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const handleRef = useRef<UploadHandle | null>(null);

  const reset = () => {
    handleRef.current?.abort();
    handleRef.current = null;
    setFile(null);
    setProgress(0);
    setError(null);
    setScan(null);
    setPhase("idle");
  };

  const pick = (next: File | null) => {
    setError(null);
    setScan(null);
    if (!next) {
      setFile(null);
      setPhase("idle");
      return;
    }
    if (!next.name.toLowerCase().endsWith(".zip")) {
      setFile(null);
      setPhase("error");
      setError("Only .zip archives are accepted.");
      return;
    }
    setFile(next);
    setPhase("selected");
  };

  const start = useCallback(async () => {
    if (!file) return;
    setPhase("uploading");
    setProgress(0);
    setError(null);

    const handle = uploadArchive(file, setProgress);
    handleRef.current = handle;
    try {
      const created = await handle.promise;
      setPhase("scanning");
      const id = created.id;

      // Poll until the scan settles. 2s cadence keeps load low.
      for (let attempt = 0; attempt < 150; attempt += 1) {
        const current = await getScan(id);
        setScan(current);
        if (current.status === "complete" || current.status === "failed") {
          setPhase(current.status === "complete" ? "done" : "error");
          if (current.status === "failed") setError(current.error ?? "Scan failed.");
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      setPhase("error");
      setError("Scan is taking longer than expected. Check Scan History.");
    } catch (err) {
      setPhase("error");
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      handleRef.current = null;
    }
  }, [file]);

  useEffect(() => () => handleRef.current?.abort(), []);

  const activeStage = stageIndex(phase, scan?.stage ?? "");
  const busy = phase === "uploading" || phase === "scanning";

  return (
    <div className="mx-auto w-full max-w-[980px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        {/* ---------------- upload card ---------------- */}
        <section className="panel overflow-hidden animate-rise">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="micro">Upload</span>
              <span className="h-3 w-px bg-line-2" />
              <span className="font-mono text-[10px] text-fog-2">.zip · max 25 MB</span>
            </div>
            {phase !== "idle" && (
              <button
                type="button"
                onClick={reset}
                disabled={busy}
                className="flex items-center gap-1 text-[10.5px] text-fog-2 transition-colors hover:text-chalk disabled:opacity-40"
              >
                <X size={11} /> Reset
              </button>
            )}
          </div>

          <div className="p-5">
            {phase === "idle" || phase === "selected" || phase === "error" ? (
              <>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    if (!busy) pick(e.dataTransfer.files?.[0] ?? null);
                  }}
                  onClick={() => inputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
                  }}
                  className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors ${
                    dragging
                      ? "border-lime/60 bg-lime/[0.04]"
                      : "border-line-2 bg-panel-2/40 hover:border-fog-2/60 hover:bg-panel-2"
                  }`}
                >
                  <input
                    ref={inputRef}
                    type="file"
                    accept=".zip,application/zip"
                    className="sr-only"
                    onChange={(e) => pick(e.target.files?.[0] ?? null)}
                  />
                  <div
                    className={`grid size-12 place-items-center rounded-xl border transition-colors ${
                      dragging ? "border-lime/40 bg-lime/10" : "border-line bg-panel"
                    }`}
                  >
                    <UploadCloud size={20} className={dragging ? "text-lime" : "text-fog"} />
                  </div>
                  <p className="mt-4 text-[13.5px] font-medium text-chalk">
                    {file ? file.name : "Drop a source archive, or click to browse"}
                  </p>
                  <p className="mt-1.5 max-w-sm text-[11.5px] leading-relaxed text-fog-2">
                    {file
                      ? `${formatBytes(file.size)} · ready to scan`
                      : "Your code is extracted to a temp directory, scanned, then deleted. Nothing is executed."}
                  </p>
                </div>

                {error && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-critical/25 bg-critical/[0.07] px-3 py-2.5">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[#ffb4a9]" />
                    <div>
                      <p className="text-[11.5px] font-medium text-[#ffb4a9]">Archive rejected</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-fog">{error}</p>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!file || phase === "error"}
                    onClick={start}
                    className="btn btn-primary h-9 flex-1 disabled:cursor-not-allowed disabled:opacity-35 sm:flex-none"
                  >
                    Start scan <ArrowRight size={13} />
                  </button>
                  <span className="ml-auto hidden font-mono text-[9.5px] text-fog-2 sm:block">
                    semgrep + gitleaks · no execution
                  </span>
                </div>
              </>
            ) : (
              <>
                {/* progress */}
                <div className="flex items-center gap-3">
                  <div className="grid size-9 place-items-center rounded-lg border border-line bg-panel-2">
                    {phase === "done" ? (
                      <Check size={16} className="text-lime" />
                    ) : (
                      <Loader2 size={16} className="animate-spin text-lime" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-chalk">
                      {phase === "uploading" ? "Uploading archive" : phase === "done" ? "Scan complete" : scan?.stage || "Queued"}
                    </p>
                    <p className="truncate font-mono text-[10px] text-fog-2">{file?.name}</p>
                  </div>
                  <span className="num text-[13px] text-chalk">
                    {phase === "uploading" ? `${progress}%` : phase === "done" ? "100%" : ""}
                  </span>
                </div>

                <div className="mt-3 h-1 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-lime transition-[width] duration-500 ease-out"
                    style={{
                      width:
                        phase === "uploading"
                          ? `${progress * 0.45}%`
                          : phase === "done"
                            ? "100%"
                            : `${45 + activeStage * 18}%`,
                    }}
                  />
                </div>

                <ol className="mt-5 space-y-0">
                  {STAGES.map((s, i) => {
                    const state = i < activeStage ? "done" : i === activeStage ? "active" : "pending";
                    return (
                      <li key={s.key} className="flex items-center gap-3 border-b border-line/60 py-2.5 last:border-0">
                        <span
                          className={`grid size-5 shrink-0 place-items-center rounded-full border text-[9px] ${
                            state === "done"
                              ? "border-lime/40 bg-lime/15 text-lime"
                              : state === "active"
                                ? "border-lime/40 bg-lime/10 text-lime"
                                : "border-line bg-panel-2 text-fog-2"
                          }`}
                        >
                          {state === "done" ? <Check size={10} /> : i + 1}
                        </span>
                        <span className={`text-[11.5px] ${state === "pending" ? "text-fog-2" : "text-chalk"}`}>
                          {s.label}
                        </span>
                        {state === "active" && <Loader2 size={11} className="ml-auto animate-spin text-lime" />}
                        {state === "done" && <Check size={11} className="ml-auto text-lime/70" />}
                      </li>
                    );
                  })}
                </ol>

                {phase === "done" && scan && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate("results", scan.id)}
                      className="btn btn-primary h-9"
                    >
                      View findings
                      <span className="num rounded bg-black/15 px-1.5 py-0.5 text-[10.5px]">{scan.findings}</span>
                      <ArrowRight size={13} />
                    </button>
                    <button type="button" onClick={reset} className="btn btn-ghost h-9">
                      Scan another
                    </button>
                  </div>
                )}

                {phase === "scanning" && scan && (
                  <p className="mt-4 font-mono text-[10px] text-fog-2">
                    scan {scan.id} · {scan.file_count || "—"} files · engines running in sandbox
                  </p>
                )}
              </>
            )}
          </div>
        </section>

        {/* ---------------- side rail ---------------- */}
        <aside className="space-y-3">
          <div className="panel p-4 animate-rise" style={{ animationDelay: "60ms" }}>
            <div className="flex items-center gap-2">
              <ShieldCheck size={13} className="text-lime" />
              <h2 className="text-[12px] font-medium text-chalk">What runs</h2>
            </div>
            <ul className="mt-3 space-y-2.5">
              {[
                ["Semgrep", "injection, auth, crypto"],
                ["Gitleaks", "secrets, tokens, keys"],
                ["Heuristics", "only if an engine is missing"],
              ].map(([name, desc]) => (
                <li key={name}>
                  <p className="font-mono text-[11px] text-chalk">{name}</p>
                  <p className="text-[10.5px] text-fog-2">{desc}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-4 animate-rise" style={{ animationDelay: "120ms" }}>
            <h2 className="text-[12px] font-medium text-chalk">Archive rules</h2>
            <ul className="mt-2.5 space-y-1.5 text-[10.5px] leading-relaxed text-fog-2">
              <li>· 25 MB compressed limit</li>
              <li>· 4,000 entries max</li>
              <li>· No symlinks or nested zips</li>
              <li>· Path traversal rejected</li>
              <li>· npm_modules &amp; .git skipped</li>
            </ul>
          </div>

          <div className="panel p-4 animate-rise" style={{ animationDelay: "180ms" }}>
            <div className="flex items-center gap-2">
              <FileArchive size={13} className="text-fog-2" />
              <h2 className="text-[12px] font-medium text-chalk">Need a test archive?</h2>
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-fog-2">
              A deliberately vulnerable sample ships with the project at{" "}
              <code className="rounded bg-panel-3 px-1 py-0.5 font-mono text-[10px] text-lime">
                backend/fixtures/vuln.zip
              </code>
              .
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
