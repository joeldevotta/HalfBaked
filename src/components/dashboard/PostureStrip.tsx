import { ArrowUpRight, Bug, FileSearch, ShieldAlert } from "lucide-react";
import { timeAgo, type Stats } from "../../lib/api";
import { formatDuration, gradeFor, plural } from "../../lib/format";
import { Sparkline } from "../ui/Charts";

function ScoreGauge({ score }: { score: number | null }) {
  const size = 104;
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const sweep = 0.72;
  const arc = c * sweep;
  const filled = ((score ?? 0) / 100) * (arc - 6);

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-[126deg]" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#1b201e"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${arc} ${c}`}
        />
        {score !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="url(#score-grad)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.min(filled + 6, arc)} ${c}`}
            style={{ filter: "drop-shadow(0 0 6px rgba(201,247,90,0.25))" }}
          />
        )}
        <defs>
          <linearGradient id="score-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8fbf3a" />
            <stop offset="100%" stopColor="var(--color-lime)" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
        <span className="num text-[30px] font-medium leading-none tracking-[-0.04em] text-chalk">{score ?? "—"}</span>
        <span className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-fog-2">/ 100</span>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  meta,
  icon: Icon,
}: {
  label: string;
  value: string;
  meta: React.ReactNode;
  icon: typeof FileSearch;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between px-5 py-5 sm:px-6">
      <div className="flex items-center gap-1.5">
        <Icon size={12} className="text-fog-2" strokeWidth={1.9} />
        <span className="micro">{label}</span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <span className="num text-[27px] font-medium leading-none tracking-[-0.035em] text-chalk sm:text-[30px]">{value}</span>
        <div className="hidden sm:block">{meta}</div>
      </div>
      <div className="mt-3 sm:hidden">{meta}</div>
    </div>
  );
}

export function PostureStrip({ stats }: { stats: Stats }) {
  const score = stats.avg_score;
  const series = (key: "scans" | "findings") => stats.activity.map((b) => b[key]);
  const scanSeries = series("scans");
  const findingSeries = series("findings");
  const spark = (values: number[], color?: string) =>
    values.some((v) => v > 0) && values.length > 1 ? <Sparkline values={values} width={64} height={22} color={color} /> : null;

  return (
    <section className="panel relative overflow-hidden animate-rise" aria-label="Current security posture">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" aria-hidden="true" />
      <div className="relative flex flex-col md:flex-row">
        <div className="flex items-center gap-5 border-b border-line px-5 py-5 md:w-[300px] md:shrink-0 md:border-b-0 md:border-r md:px-6">
          <ScoreGauge score={score} />
          <div className="min-w-0">
            <p className="micro">Security score</p>
            <p className="mt-1.5 flex items-baseline gap-1.5 text-[13px] text-chalk">
              Grade <span className="num text-[15px] font-semibold text-lime">{gradeFor(score)}</span>
            </p>
            <p className="mt-2 font-mono text-[10px] leading-snug text-fog-2">
              {stats.completed > 0 ? `avg of ${plural(stats.completed, "completed scan")}` : "no completed scans"}
            </p>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Stat
            label="Scans performed"
            value={stats.scans.toLocaleString()}
            icon={FileSearch}
            meta={
              <div className="flex items-center gap-2">
                {spark(scanSeries)}
                <span className="num text-[10px] leading-tight text-fog">
                  <span className="text-lime">{stats.completed} done</span>
                  {stats.failed > 0 && <span className="text-[#ffb4a9]"> · {stats.failed} failed</span>}
                  {stats.running > 0 && <span> · {stats.running} running</span>}
                </span>
              </div>
            }
          />
          <Stat
            label="Findings"
            value={stats.findings.toLocaleString()}
            icon={Bug}
            meta={
              <div className="flex items-center gap-2">
                {spark(findingSeries, "#8b938e")}
                <span className="num text-[10px] text-fog-2">{plural(stats.rules_total, "rule")}</span>
              </div>
            }
          />
          <Stat
            label="Critical findings"
            value={stats.critical.toLocaleString()}
            icon={ShieldAlert}
            meta={
              <span className="inline-flex items-center gap-1 rounded-md bg-high/10 px-1.5 py-0.5 font-mono text-[10px] text-[#f6c99a]">
                <ArrowUpRight size={10} /> {stats.high} high
              </span>
            }
          />
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-5 py-2.5 font-mono text-[10px] text-fog-2 md:px-6">
        <span className="text-fog">{stats.last_scan_at ? `Last scan ${timeAgo(stats.last_scan_at)}` : "No scans yet"}</span>
        <span className="hidden sm:inline">·</span>
        <span>{plural(stats.projects, "project")}</span>
        <span className="hidden sm:inline">·</span>
        <span>{stats.files.toLocaleString()} files inspected</span>
        <span className="hidden sm:inline">·</span>
        <span>avg scan {formatDuration(stats.avg_scan_seconds)}</span>
        <span className="ml-auto hidden items-center gap-1.5 sm:flex">
          <span className="size-1 rounded-full bg-lime" /> live data
        </span>
      </div>
    </section>
  );
}
