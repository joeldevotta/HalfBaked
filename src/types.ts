export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface TrendPoint {
  label: string;
  findings: number;
  critical: number;
  scans: number;
}

export type RangeKey = "7d" | "30d" | "90d";

/** App navigation. `results` carries a scan id as its parameter. */
export type RouteKey = "overview" | "new-scan" | "history" | "settings" | "results";

export interface RouteMeta {
  key: RouteKey;
  label: string;
  description: string;
}

/** Navigation handler: route key plus an optional id (used by results). */
export type Navigate = (route: RouteKey, param?: string) => void;
