import type { Stats } from "../../lib/api";
import { plural } from "../../lib/format";
import type { RangeKey, TrendPoint } from "../../types";
import { TrendChart } from "../ui/TrendChart";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
];

export function TrendPanel({
  stats,
  range,
  onRange,
}: {
  stats: Stats;
  range: RangeKey;
  onRange: (r: RangeKey) => void;
}) {
  const data: TrendPoint[] = stats.activity.map((b) => ({
    label: b.label,
    findings: b.findings,
    critical: b.critical,
    scans: b.scans,
  }));
  const scans = data.reduce((a, d) => a + d.scans, 0);
  const findings = data.reduce((a, d) => a + d.findings, 0);
  const critical = data.reduce((a, d) => a + d.critical, 0);

  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "60ms" }} aria-label="Findings trend">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div>
          <span className="micro">01 / Signal</span>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Scan activity</h2>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-3 text-[10.5px] text-fog sm:flex">
            <span className="flex items-center gap-1.5">
              <span className="h-[2px] w-3 rounded-full bg-lime" /> Findings
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-[2px] w-3 rounded-full border-t border-dashed border-fog-2" /> Critical
            </span>
          </div>
          <div className="flex rounded-md border border-line bg-panel-2 p-0.5" role="group" aria-label="Time range">
            {RANGES.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => onRange(key)}
                aria-pressed={range === key}
                className={`num rounded px-2 py-[3px] text-[10.5px] transition-colors ${
                  range === key ? "bg-white/[0.07] text-chalk" : "text-fog-2 hover:text-fog"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-5 border-y border-line px-5 py-2.5">
        <div className="flex items-baseline gap-2">
          <span className="num text-[17px] text-chalk">{scans}</span>
          <span className="text-[10.5px] text-fog-2">scans</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="num text-[17px] text-chalk">{findings}</span>
          <span className="text-[10.5px] text-fog-2">findings</span>
        </div>
        <div className="ml-auto flex items-baseline gap-1.5">
          <span className={`num text-[11px] ${critical > 0 ? "text-[#ffb4a9]" : "text-lime"}`}>{critical}</span>
          <span className="text-[10.5px] text-fog-2">critical</span>
        </div>
      </div>

      <div className="px-3 pb-3 pt-2">
        {scans === 0 ? (
          <div className="flex h-[232px] flex-col items-center justify-center text-center">
            <p className="text-[12.5px] text-chalk">No scans in the last {plural(stats.window_days, "day")}</p>
            <p className="mt-1 text-[11px] text-fog-2">Try a longer range, or run a new scan.</p>
          </div>
        ) : (
          <TrendChart data={data} />
        )}
      </div>
    </section>
  );
}
