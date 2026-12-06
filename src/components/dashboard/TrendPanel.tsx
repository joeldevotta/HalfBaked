import { useState } from "react";
import type { RangeKey } from "../../types";
import { trendFor } from "../../data/demo";
import { TrendChart } from "../ui/TrendChart";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "7d", label: "7d" },
  { key: "30d", label: "30d" },
  { key: "90d", label: "90d" },
];

export function TrendPanel() {
  const [range, setRange] = useState<RangeKey>("30d");
  const data = trendFor(range);
  const detected = data.reduce((a, d) => a + d.detected, 0);
  const resolved = data.reduce((a, d) => a + d.resolved, 0);
  const net = detected - resolved;

  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "60ms" }} aria-label="Findings trend">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="micro">01 / Signal</span>
          </div>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Findings over time</h2>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-3 text-[10.5px] text-fog sm:flex">
            <span className="flex items-center gap-1.5">
              <span className="h-[2px] w-3 rounded-full bg-lime" /> Detected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-[2px] w-3 rounded-full border-t border-dashed border-fog-2" /> Resolved
            </span>
          </div>
          <div className="flex rounded-md border border-line bg-panel-2 p-0.5" role="group" aria-label="Time range">
            {RANGES.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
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
          <span className="num text-[17px] text-chalk">{detected}</span>
          <span className="text-[10.5px] text-fog-2">detected</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="num text-[17px] text-chalk">{resolved}</span>
          <span className="text-[10.5px] text-fog-2">resolved</span>
        </div>
        <div className="ml-auto flex items-baseline gap-1.5">
          <span className={`num text-[11px] ${net > 0 ? "text-[#f0a04b]" : "text-lime"}`}>
            {net > 0 ? "+" : ""}
            {net}
          </span>
          <span className="text-[10.5px] text-fog-2">net backlog</span>
        </div>
      </div>

      <div className="px-3 pb-3 pt-2">
        <TrendChart data={data} />
      </div>
    </section>
  );
}
