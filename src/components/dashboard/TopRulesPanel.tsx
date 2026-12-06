import { ArrowRight, CornerDownRight } from "lucide-react";
import type { Stats } from "../../lib/api";
import { SeverityPill } from "../ui/Brand";

export function TopRulesPanel({ stats }: { stats: Stats }) {
  const rules = stats.top_rules;
  const max = Math.max(...rules.map((r) => r.count), 1);

  return (
    <section className="panel animate-rise" style={{ animationDelay: "240ms" }} aria-label="Most frequent rules">
      <div className="flex items-start justify-between px-5 py-4">
        <div>
          <span className="micro">04 / Recurrence</span>
          <h2 className="mt-1.5 text-[14px] font-medium tracking-[-0.01em] text-chalk">Top triggered rules</h2>
        </div>
        <span className="hidden font-mono text-[9.5px] text-fog-2 sm:block">all time</span>
      </div>

      {rules.length === 0 ? (
        <p className="border-t border-line px-5 py-8 text-center text-[11.5px] text-fog-2">No rules have triggered yet.</p>
      ) : (
        <div className="overflow-x-auto scrollbar-none">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr className="border-y border-line">
                <th className="micro px-5 py-2 font-normal">Rule</th>
                <th className="micro px-2 py-2 font-normal">Category</th>
                <th className="micro px-2 py-2 font-normal">Severity</th>
                <th className="micro px-5 py-2 text-right font-normal">Hits</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.rule} className="group border-b border-line/60 transition-colors last:border-0 hover:bg-white/[0.018]">
                  <td className="px-5 py-2.5">
                    <span className="flex items-center gap-2 font-mono text-[11px] text-fog group-hover:text-chalk">
                      <CornerDownRight size={11} className="text-line-2" />
                      {r.rule}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-[11px] text-fog-2">{r.category}</td>
                  <td className="px-2 py-2.5">
                    <SeverityPill severity={r.severity} />
                  </td>
                  <td className="px-5 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="hidden h-[3px] w-16 overflow-hidden rounded-full bg-line sm:block">
                        <div className="h-full rounded-full bg-fog-2" style={{ width: `${(r.count / max) * 100}%` }} />
                      </div>
                      <span className="num text-[11px] text-chalk">{r.count}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-line px-5 py-2.5">
        <span className="font-mono text-[9.5px] text-fog-2">
          {rules.length} of {stats.rules_total} rules shown
        </span>
        <button type="button" className="flex items-center gap-1 text-[10.5px] text-fog transition-colors hover:text-lime">
          All rules <ArrowRight size={10} />
        </button>
      </div>
    </section>
  );
}
