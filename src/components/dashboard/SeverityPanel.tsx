import type { Stats } from "../../lib/api";
import type { Severity } from "../../types";
import { Donut } from "../ui/Charts";

const SEVERITIES: { key: Severity; label: string; color: string }[] = [
  { key: "critical", label: "Critical", color: "var(--color-critical)" },
  { key: "high", label: "High", color: "var(--color-high)" },
  { key: "medium", label: "Medium", color: "var(--color-medium)" },
  { key: "low", label: "Low", color: "var(--color-low)" },
  { key: "info", label: "Info", color: "var(--color-info)" },
];

export function SeverityPanel({ stats }: { stats: Stats }) {
  const total = stats.findings;
  const rows = SEVERITIES.map((s) => ({ ...s, count: stats[s.key] }));

  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "120ms" }} aria-label="Severity distribution">
      <div className="flex items-start justify-between px-5 py-4">
        <div>
          <span className="micro">02 / Distribution</span>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Severity mix</h2>
        </div>
        <span className="num rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-[10px] text-fog">{total} total</span>
      </div>

      {total === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-8 text-center">
          <p className="text-[12.5px] text-chalk">No findings recorded</p>
          <p className="mt-1 text-[11px] text-fog-2">Completed scans haven’t reported any issues.</p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center gap-5 px-5 pb-5 pt-1 sm:flex-row sm:items-center">
          <Donut
            segments={rows.map((s) => ({ value: s.count, color: s.color }))}
            centerValue={String(total)}
            centerLabel="findings"
            size={148}
            thickness={12}
          />

          <ul className="w-full flex-1 space-y-0">
            {rows.map((s) => {
              const pct = Math.round((s.count / total) * 100);
              return (
                <li key={s.key} className="group border-b border-line/70 py-[7px] last:border-0">
                  <div className="flex items-center gap-2">
                    <span className="size-[6px] rounded-full" style={{ background: s.color }} />
                    <span className="text-[11.5px] text-fog group-hover:text-chalk">{s.label}</span>
                    <span className="num ml-auto text-[11px] text-chalk">{s.count}</span>
                    <span className="num w-8 text-right text-[10px] text-fog-2">{pct}%</span>
                  </div>
                  <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-out"
                      style={{ width: `${pct}%`, background: s.color, opacity: 0.75 }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export function PillarsPanel({ stats }: { stats: Stats }) {
  const total = stats.findings;
  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "180ms" }} aria-label="Findings by category">
      <div className="px-5 py-4">
        <span className="micro">03 / Breakdown</span>
        <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Findings by category</h2>
      </div>
      {stats.categories.length === 0 ? (
        <p className="flex-1 px-5 pb-6 text-[11.5px] text-fog-2">No findings to categorise yet.</p>
      ) : (
        <ul className="flex-1 px-5 pb-4">
          {stats.categories.map((c) => {
            const pct = total ? (c.count / total) * 100 : 0;
            return (
              <li key={c.category} className="py-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11.5px] text-fog">{c.category}</span>
                  <span className="num ml-auto text-[10px] text-fog-2">{Math.round(pct)}%</span>
                  <span className="num w-8 text-right text-[11.5px] text-chalk">{c.count}</span>
                </div>
                <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-lime" style={{ width: `${pct}%`, opacity: 0.8 }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="border-t border-line px-5 py-2.5 font-mono text-[9.5px] leading-relaxed text-fog-2">
        Share of all findings across completed scans.
      </p>
    </section>
  );
}
