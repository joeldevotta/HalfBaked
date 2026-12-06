/**
 * API client. `/api` is proxied to the FastAPI sidecar by Vite, so the browser
 * always talks same-origin and there are no CORS or port assumptions.
 */

import { emitScansChanged } from "./events";

export type Severity = "critical" | "high" | "medium" | "low" | "info";
export type ScanStatus = "queued" | "running" | "complete" | "failed";
export type EngineMode = "real" | "partial" | "fallback";

export interface EngineInfo {
  mode: "real" | "fallback" | "unavailable";
  version: string | null;
  detail: string;
  findings: number;
}

export interface Scan {
  id: string;
  project: string;
  status: ScanStatus;
  stage: string;
  created_at: string;
  finished_at: string | null;
  file_count: number;
  total_bytes: number;
  score: number | null;
  findings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  engine_mode: EngineMode | "unknown";
  engines: Record<string, EngineInfo>;
  warnings: string[];
  error: string | null;
}

export interface Finding {
  id: string;
  scan_id: string;
  rule: string;
  title: string;
  severity: Severity;
  category: string;
  path: string;
  line: number;
  end_line: number | null;
  explanation: string;
  fix: string;
  snippet: string | null;
  engine: string;
  cwe: string | null;
  confidence: string | null;
}

export interface Health {
  status: string;
  version: string;
  capabilities: { scanning: boolean; uploads: boolean; persistence: boolean };
  engines: { name: string; available: boolean; version: string | null }[];
  limits: { max_upload_mb: number; max_files: number; scan_timeout_s: number };
  notice: string;
}

export interface ActivityBucket {
  date: string;
  label: string;
  scans: number;
  findings: number;
  critical: number;
  high: number;
}

export interface TopRule {
  rule: string;
  category: string;
  count: number;
  severity: Severity;
}

/** Dashboard aggregates from GET /api/stats. */
export interface Stats {
  scans: number;
  completed: number;
  failed: number;
  running: number;
  projects: number;
  last_scan_at: string | null;
  findings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  files: number;
  avg_score: number | null;
  avg_scan_seconds: number | null;
  window_days: number;
  activity: ActivityBucket[];
  top_rules: TopRule[];
  rules_total: number;
  categories: { category: string; count: number }[];
}

export interface ApiError extends Error {
  status: number;
}

const BASE = "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string | string[] };
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail.join(", ");
    } catch {
      /* keep the generic message */
    }
    const error = new Error(detail) as ApiError;
    error.status = res.status;
    throw error;
  }
  return (await res.json()) as T;
}

export function getHealth(signal?: AbortSignal): Promise<Health> {
  return request<Health>("/api/health", { signal });
}

export function getStats(days = 30, signal?: AbortSignal): Promise<Stats> {
  return request<Stats>(`/api/stats?days=${days}`, { signal });
}

export function listScans(limit = 30, signal?: AbortSignal): Promise<{ items: Scan[]; total: number }> {
  return request(`/api/scans?limit=${limit}`, { signal });
}

// Last status seen per scan, so a queued/running -> finished transition is
// announced exactly once no matter which view happened to be polling.
const lastStatus = new Map<string, ScanStatus>();

export async function getScan(id: string): Promise<Scan> {
  const scan = await request<Scan>(`/api/scans/${id}`);
  const prev = lastStatus.get(id);
  lastStatus.set(id, scan.status);
  if ((prev === "queued" || prev === "running") && (scan.status === "complete" || scan.status === "failed")) {
    emitScansChanged();
  }
  return scan;
}

export function getFindings(
  id: string,
  filters: { severity?: string[]; category?: string[]; q?: string } = {},
  signal?: AbortSignal,
): Promise<{ items: Finding[]; total: number; scan_status: string }> {
  const params = new URLSearchParams();
  if (filters.severity?.length) params.set("severity", filters.severity.join(","));
  if (filters.category?.length) params.set("category", filters.category.join(","));
  if (filters.q) params.set("q", filters.q);
  const qs = params.toString();
  return request(`/api/scans/${id}/findings${qs ? `?${qs}` : ""}`, { signal });
}

export async function deleteScan(id: string): Promise<{ deleted: string }> {
  const res = await request<{ deleted: string }>(`/api/scans/${id}`, { method: "DELETE" });
  lastStatus.delete(id);
  emitScansChanged();
  return res;
}

export interface UploadHandle {
  promise: Promise<{ id: string; project: string; status: string; entries: number }>;
  abort: () => void;
}

/**
 * Upload with real progress. We use XHR rather than fetch because fetch has no
 * upload-progress event; this is what drives the progress bar.
 */
export function uploadArchive(
  file: File,
  onProgress: (percent: number) => void,
): UploadHandle {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<{ id: string; project: string; status: string; entries: number }>(
    (resolve, reject) => {
      const form = new FormData();
      form.append("file", file, file.name);

      xhr.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      });
      xhr.addEventListener("load", () => {
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
        } catch {
          /* fall through to the generic error */
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          const created = body as { id: string; project: string; status: string; entries: number };
          lastStatus.set(created.id, "queued");
          emitScansChanged();
          resolve(created);
        } else {
          const error = new Error(
            typeof body.detail === "string" ? body.detail : `Upload failed (${xhr.status})`,
          ) as ApiError;
          error.status = xhr.status;
          reject(error);
        }
      });
      xhr.addEventListener("error", () => reject(new Error("Network error during upload.")));
      xhr.addEventListener("abort", () => reject(new Error("Upload cancelled.")));
      xhr.open("POST", `${BASE}/api/scans`);
      xhr.send(form);
    },
  );
  return { promise, abort: () => xhr.abort() };
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
