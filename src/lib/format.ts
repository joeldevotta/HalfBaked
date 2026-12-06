import type { RangeKey } from "../types";
import type { Scan, ScanStatus } from "./api";

export const RANGE_DAYS: Record<RangeKey, number> = { "7d": 7, "30d": 30, "90d": 90 };

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  if (seconds < 1) return "<1s";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function gradeFor(score: number | null): string {
  if (score === null) return "—";
  return score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 50 ? "D" : "F";
}

/** StatusDot only knows three states; a queued scan reads as running. */
export const dotStatus = (s: ScanStatus): "complete" | "running" | "failed" => (s === "queued" ? "running" : s);

export function engineLabel(scan: Scan): string {
  if (scan.status === "queued" || scan.status === "running") return "pending";
  const used = Object.entries(scan.engines ?? {})
    .filter(([, e]) => e.mode !== "unavailable")
    .map(([name]) => name);
  if (used.length) return used.join(" + ");
  return scan.engine_mode === "unknown" ? "—" : scan.engine_mode;
}

export function topSeverity(scan: Scan): "critical" | "high" | "medium" | "low" | "info" | null {
  for (const s of ["critical", "high", "medium", "low", "info"] as const) if (scan[s] > 0) return s;
  return null;
}
