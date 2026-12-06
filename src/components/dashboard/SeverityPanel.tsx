import { severityData, pillars } from "../../data/demo";
import { Donut } from "../ui/Charts";

export function SeverityPanel() {
  const total = severityData.reduce((a, s) => a + s.count, 0);

  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "120ms" }} aria-label="Severity distribution">
      <div className="flex items-start justify-between px-5 py-4">
        <div>
          <span className="micro">02 / Distribution</span>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Severity mix</h2>
        </div>
        <span className="num rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-[10px] text-fog">{total} total</span>
      </div>

      <div className="flex flex-1 flex-col items-center gap-5 px-5 pb-5 pt-1 sm:flex-row sm:items-center">
        <Donut
          segments={severityData.map((s) => ({ value: s.count, color: s.color }))}
          centerValue={String(total)}
          centerLabel="findings"
          size={148}
          thickness={12}
        />

        <ul className="w-full flex-1 space-y-0">
          {severityData.map((s) => {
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
    </section>
  );
}

export function PillarsPanel() {
  return (
    <section className="panel flex flex-col animate-rise" style={{ animationDelay: "180ms" }} aria-label="Security pillars">
      <div className="px-5 py-4">
        <span className="micro">03 / Breakdown</span>
        <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Posture by category</h2>
      </div>
      <ul className="flex-1 px-5 pb-4">
        {pillars.map((p) => {
          const tone = p.score >= 85 ? "var(--color-lime)" : p.score >= 70 ? "var(--color-medium)" : "var(--color-critical)";
          return (
            <li key={p.label} className="py-2">
              <div className="flex items-center gap-2">
                <span className="text-[11.5px] text-fog">{p.label}</span>
                <span className={`num ml-auto text-[11px] ${p.delta >= 0 ? "text-lime" : "text-[#f0a04b]"}`}>
                  {p.delta >= 0 ? "+" : ""}
                  {p.delta}
                </span>
                <span className="num w-7 text-right text-[11.5px] text-chalk">{p.score}</span>
              </div>
              <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${p.score}%`, background: tone, opacity: 0.85 }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line px-5 py-2.5 font-mono text-[9.5px] leading-relaxed text-fog-2">
        Weighted from rule severity × confidence. Demo values.
      </p>
    </section>
  );
}
