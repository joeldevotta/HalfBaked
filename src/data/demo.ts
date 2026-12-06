import type { RangeKey, ScanSummary, SeverityBucket, TrendPoint } from "../types";

export const DEMO_META = {
  label: "Demo dataset",
  projects: 24,
  issues: 312,
  critical: 7,
  score: 74,
  previousScore: 69,
  files: 18640,
  avgScan: "38s",
  engineVersion: "semgrep 1.96 · gitleaks 8.24",
} as const;

export const severityData: SeverityBucket[] = [
  { key: "critical", label: "Critical", count: 7, color: "var(--color-critical)" },
  { key: "high", label: "High", count: 38, color: "var(--color-high)" },
  { key: "medium", label: "Medium", count: 96, color: "var(--color-medium)" },
  { key: "low", label: "Low", count: 121, color: "var(--color-low)" },
  { key: "info", label: "Info", count: 50, color: "var(--color-info)" },
];

const trend30: TrendPoint[] = [
  { label: "Nov 6", detected: 9, resolved: 4 },
  { label: "Nov 9", detected: 14, resolved: 7 },
  { label: "Nov 12", detected: 11, resolved: 12 },
  { label: "Nov 15", detected: 21, resolved: 9 },
  { label: "Nov 18", detected: 17, resolved: 16 },
  { label: "Nov 21", detected: 26, resolved: 13 },
  { label: "Nov 24", detected: 19, resolved: 22 },
  { label: "Nov 27", detected: 31, resolved: 18 },
  { label: "Nov 30", detected: 24, resolved: 27 },
  { label: "Dec 3", detected: 16, resolved: 29 },
];

const trend7 = trend30.slice(-4);
const trend90 = [
  { label: "Sep", detected: 41, resolved: 22 },
  { label: "Oct", detected: 68, resolved: 51 },
  { label: "Nov", detected: 122, resolved: 96 },
  { label: "Dec", detected: 44, resolved: 63 },
];

export const trendFor = (range: RangeKey): TrendPoint[] => {
  if (range === "7d") return trend7;
  if (range === "90d") return trend90;
  return trend30;
};

export const recentScans: ScanSummary[] = [
  {
    id: "scn_9f3a",
    project: "orbit-notes",
    branch: "main",
    timeAgo: "4m ago",
    findings: 18,
    critical: 2,
    score: 61,
    status: "complete",
    engine: "semgrep + gitleaks",
  },
  {
    id: "scn_71cd",
    project: "pulse-api",
    branch: "feat/payments",
    timeAgo: "22m ago",
    findings: 31,
    critical: 3,
    score: 54,
    status: "complete",
    engine: "semgrep + gitleaks",
  },
  {
    id: "scn_b204",
    project: "ledger-cli",
    branch: "main",
    timeAgo: "1h ago",
    findings: 4,
    critical: 0,
    score: 93,
    status: "complete",
    engine: "semgrep + gitleaks",
  },
  {
    id: "scn_5e18",
    project: "loom-ui",
    branch: "main",
    timeAgo: "3h ago",
    findings: 12,
    critical: 1,
    score: 78,
    status: "complete",
    engine: "semgrep + gitleaks",
  },
  {
    id: "scn_a6f1",
    project: "atlas-worker",
    branch: "chore/queue",
    timeAgo: "5h ago",
    findings: 0,
    critical: 0,
    score: 0,
    status: "failed",
    engine: "archive rejected",
  },
  {
    id: "scn_02d9",
    project: "signal-mobile",
    branch: "main",
    timeAgo: "9h ago",
    findings: 9,
    critical: 0,
    score: 88,
    status: "complete",
    engine: "semgrep + gitleaks",
  },
];

export const topRules = [
  { rule: "hardcoded-api-key", category: "Secrets", count: 46, severity: "critical" },
  { rule: "sql-string-concatenation", category: "Injection", count: 33, severity: "critical" },
  { rule: "outdated-dependency", category: "Dependencies", count: 61, severity: "high" },
  { rule: "missing-authz-check", category: "Auth", count: 27, severity: "high" },
  { rule: "unhandled-promise", category: "Quality", count: 41, severity: "medium" },
  { rule: "unsafe-innerhtml", category: "Injection", count: 18, severity: "high" },
];

export const pillars = [
  { label: "Secrets hygiene", score: 61, delta: 6 },
  { label: "Injection safety", score: 74, delta: 3 },
  { label: "Auth coverage", score: 86, delta: 9 },
  { label: "Dependencies", score: 69, delta: -2 },
  { label: "Code quality", score: 81, delta: 4 },
];

export const activityLog = [
  { time: "14:22", text: "orbit-notes finished — 2 critical secrets found", tone: "critical" },
  { time: "14:04", text: "pulse-api finished — 31 findings across 214 files", tone: "neutral" },
  { time: "13:41", text: "atlas-worker archive rejected — nested zip", tone: "warn" },
  { time: "12:58", text: "ledger-cli score improved 86 → 93", tone: "good" },
];
