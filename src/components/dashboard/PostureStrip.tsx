import { ArrowDownRight, ArrowUpRight, FolderGit2, ShieldAlert, ShieldCheck } from "lucide-react";
import { DEMO_META } from "../../data/demo";
import { Sparkline } from "../ui/Charts";

function ScoreGauge({ score }: { score: number }) {
  const size = 104;
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const sweep = 0.72;
  const arc = c * sweep;
  const filled = (score / 100) * (arc - 6);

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
        <defs>
          <linearGradient id="score-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8fbf3a" />
            <stop offset="100%" stopColor="var(--color-lime)" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
        <span className="num text-[30px] font-medium leading-none tracking-[-0.04em] text-chalk">{score}</span>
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
  accent,
}: {
  label: string;
  value: string;
  meta: React.ReactNode;
  icon: typeof FolderGit2;
  accent?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col justify-between px-5 py-5 sm:px-6">
      <div className="flex items-center gap-1.5">
        <Icon size={12} className={accent ? "text-lime" : "text-fog-2"} strokeWidth={1.9} />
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

export function PostureStrip() {
  const score = DEMO_META.score;
  return (
    <section className="panel relative overflow-hidden animate-rise" aria-label="Current security posture">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" aria-hidden="true" />
      <div className="relative flex flex-col md:flex-row">
        <div className="flex items-center gap-5 border-b border-line px-5 py-5 md:w-[300px] md:shrink-0 md:border-b-0 md:border-r md:px-6">
          <ScoreGauge score={score} />
          <div className="min-w-0">
            <p className="micro">Security score</p>
            <p className="mt-1.5 flex items-baseline gap-1.5 text-[13px] text-chalk">
              Grade <span className="num text-[15px] font-semibold text-lime">B</span>
            </p>
            <p className="mt-2 inline-flex items-center gap-1 rounded-md bg-lime/10 px-1.5 py-0.5 font-mono text-[10px] text-lime">
              <ArrowUpRight size={10} /> {score - DEMO_META.previousScore} pts / 30d
            </p>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Stat
            label="Projects scanned"
            value={String(DEMO_META.projects)}
            icon={FolderGit2}
            meta={
              <div className="flex items-center gap-2">
                <Sparkline values={[12, 14, 13, 17, 16, 20, 21, 24]} width={64} height={22} />
                <span className="num text-[10px] text-lime">+4</span>
              </div>
            }
          />
          <Stat
            label="Issues detected"
            value={String(DEMO_META.issues)}
            icon={ShieldAlert}
            meta={
              <div className="flex items-center gap-2">
                <Sparkline values={[220, 240, 231, 268, 251, 287, 298, 312]} width={64} height={22} color="#8b938e" />
                <span className="num text-[10px] text-fog">+14</span>
              </div>
            }
          />
          <Stat
            label="Critical vulns"
            value={String(DEMO_META.critical)}
            icon={ShieldCheck}
            accent
            meta={
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md bg-critical/10 px-1.5 py-0.5 font-mono text-[10px] text-[#ffb4a9]">
                  <ArrowDownRight size={10} /> 3
                </span>
                <span className="num text-[10px] text-fog-2">open</span>
              </div>
            }
          />
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-5 py-2.5 font-mono text-[10px] text-fog-2 md:px-6">
        <span className="text-fog">Last 30 days</span>
        <span className="hidden sm:inline">·</span>
        <span>{DEMO_META.files.toLocaleString()} files inspected</span>
        <span className="hidden sm:inline">·</span>
        <span>median scan {DEMO_META.avgScan}</span>
        <span className="ml-auto hidden items-center gap-1.5 sm:flex">
          <span className="size-1 rounded-full bg-fog-2" /> sample dataset
        </span>
      </div>
    </section>
  );
}
