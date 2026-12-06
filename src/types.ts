/** Dashboard demo-data shapes (clearly sample data, separate from live scans). */
export interface ScanSummary {
  id: string;
  project: string;
  branch: string;
  timeAgo: string;
  findings: number;
  critical: number;
  score: number;
  status: "complete" | "running" | "failed";
  engine: string;
}

export interface TrendPoint {
  label: string;
  detected: number;
  resolved: number;
}

export type RangeKey = "7d" | "30d" | "90d";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface SeverityBucket {
  key: Severity;
  label: string;
  count: number;
  color: string;
}

/** App navigation. `results` carries a scan id as its parameter. */
export type RouteKey = "overview" | "new-scan" | "history" | "settings" | "results";

export interface RouteMeta {
  key: RouteKey;
  label: string;
  description: string;
}

/** Navigation handler: route key plus an optional id (used by results). */
export type Navigate = (route: RouteKey, param?: string) => void;
