import { Database, HardDrive, ShieldCheck, Terminal } from "lucide-react";

const GROUPS = [
  {
    icon: HardDrive,
    title: "Uploads",
    rows: [
      ["Max archive size", "25 MB"],
      ["Allowed format", "ZIP (no nested archives)"],
      ["Extraction", "temp dir · traversal guarded"],
    ],
  },
  {
    icon: Terminal,
    title: "Engines",
    rows: [
      ["Static analysis", "Semgrep — auto-detect"],
      ["Secrets", "Gitleaks — auto-detect"],
      ["Fallback", "Labelled heuristic mode"],
    ],
  },
  {
    icon: Database,
    title: "Data",
    rows: [
      ["Database", "SQLite (local file)"],
      ["Retention", "Scans kept until deleted"],
      ["Source retention", "Deleted after scan"],
    ],
  },
];

export function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-[900px] px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <div className="panel flex items-start gap-3 px-5 py-4 animate-rise">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-lime" />
          <div>
            <h2 className="text-[13px] font-medium text-chalk">Defaults are read-only in this milestone</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-fog">
              Settings become editable once the backend persists workspace configuration. Showing defaults only.
            </p>
          </div>
        </div>

        {GROUPS.map((g, i) => (
          <section
            key={g.title}
            className="panel animate-rise"
            style={{ animationDelay: `${(i + 1) * 60}ms` }}
          >
            <div className="flex items-center gap-2 border-b border-line px-5 py-3">
              <g.icon size={13} className="text-fog-2" />
              <h3 className="text-[12.5px] font-medium text-chalk">{g.title}</h3>
            </div>
            <dl className="divide-y divide-line/60">
              {g.rows.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 px-5 py-3">
                  <dt className="text-[12px] text-fog">{k}</dt>
                  <dd className="font-mono text-[11px] text-chalk">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
