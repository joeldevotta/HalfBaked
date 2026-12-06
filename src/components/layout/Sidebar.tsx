import { ChevronDown, FileSearch, History, LayoutGrid, Settings2, ShieldCheck, X } from "lucide-react";
import type { Navigate, RouteKey } from "../../types";
import { getHealth, listScans } from "../../lib/api";
import { useLive } from "../../hooks/useLive";
import { Logo } from "../ui/Brand";

const NAV: { key: RouteKey; label: string; icon: typeof LayoutGrid }[] = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "new-scan", label: "New Scan", icon: FileSearch },
  { key: "history", label: "Scan History", icon: History },
  { key: "settings", label: "Settings", icon: Settings2 },
];

export function Sidebar({
  route,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: {
  route: RouteKey;
  onNavigate: Navigate;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { data } = useLive(
    (signal) => listScans(3, signal),
    [],
    (d) => d.items.some((s) => s.status === "queued" || s.status === "running"),
  );
  const health = useLive((signal) => getHealth(signal));
  const engines = health.data?.engines ?? [];
  const up = engines.filter((e) => e.available).length;
  const state = !health.data
    ? health.error
      ? { title: "Backend unreachable", tone: "text-[#ffb4a9]", note: health.error }
      : { title: "Checking engines…", tone: "text-fog-2", note: "" }
    : up === engines.length && up > 0
      ? { title: "Engines ready", tone: "text-lime", note: "Scans use real Semgrep and Gitleaks." }
      : up > 0
        ? { title: "Engines partially available", tone: "text-[#efe1a0]", note: "Missing engines fall back to labelled heuristics." }
        : { title: "No engines installed", tone: "text-[#f0a04b]", note: "Scans use the labelled heuristic fallback." };
  const total = data?.total ?? 0;
  const recent = data?.items ?? [];

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-ink/75 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[248px] flex-col border-r border-line bg-[#080a0a] transition-transform duration-300 ease-[cubic-bezier(0.22,0.7,0.28,1)] lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Primary navigation"
      >
        <div className="flex h-[60px] items-center justify-between px-5">
          <button
            type="button"
            onClick={() => onNavigate("overview")}
            className="flex items-center gap-2.5 text-left"
            aria-label="Halfbaked home"
          >
            <Logo size={25} />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-chalk">
              halfbaked
              <span className="text-lime">.</span>
            </span>
          </button>
          <button type="button" onClick={onCloseMobile} className="text-fog hover:text-chalk lg:hidden" aria-label="Close navigation">
            <X size={17} />
          </button>
        </div>

        <div className="px-3">
          <button
            type="button"
            className="group flex w-full items-center gap-2.5 rounded-lg border border-line bg-panel px-2.5 py-2 text-left transition-colors hover:border-line-2 hover:bg-panel-2"
          >
            <span className="grid size-6 place-items-center rounded-[5px] bg-lime/10 font-mono text-[10px] font-semibold text-lime">
              HB
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium text-chalk">Personal workspace</span>
              <span className="micro mt-1 block text-[9px]">Free · local engine</span>
            </span>
            <ChevronDown size={13} className="text-fog-2 transition-colors group-hover:text-fog" />
          </button>
        </div>

        <nav className="mt-6 flex-1 overflow-y-auto px-3 pb-4">
          <p className="micro px-2.5 pb-2">Workspace</p>
          <ul className="space-y-0.5">
            {NAV.map(({ key, label, icon: Icon }) => {
              const active = route === key;
              const hint = key === "history" && total > 0 ? String(total) : undefined;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(key);
                      onCloseMobile();
                    }}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13px] transition-colors ${
                      active ? "bg-white/[0.055] text-chalk" : "text-fog hover:bg-white/[0.03] hover:text-chalk"
                    }`}
                  >
                    {active && (
                      <span className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-lime" aria-hidden="true" />
                    )}
                    <Icon
                      size={15}
                      strokeWidth={active ? 2 : 1.75}
                      className={active ? "text-lime" : "text-fog-2 group-hover:text-fog"}
                    />
                    <span className="flex-1 text-left">{label}</span>
                    {hint && (
                      <span className="num rounded border border-line bg-panel px-1.5 py-0.5 text-[10px] text-fog-2">
                        {hint}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mx-2.5 mt-6 hairline-x" />

          <div className="mt-5 flex items-center justify-between px-2.5">
            <p className="micro">Recent</p>
            <span className="micro text-[9px]">{total}</span>
          </div>
          <ul className="mt-2 space-y-0.5">
            {recent.length === 0 && <li className="px-2.5 py-1.5 text-[11px] text-fog-2">No scans yet</li>}
            {recent.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate("results", s.id);
                    onCloseMobile();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-fog transition-colors hover:bg-white/[0.03] hover:text-chalk"
                >
                  <span className="size-1 rounded-full bg-line-2" />
                  <span className="truncate font-mono text-[11px]">{s.project}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-line p-3">
          <div className="rounded-lg border border-line bg-panel p-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={13} className={state.tone} />
              <span className="text-[11.5px] font-medium text-chalk">{state.title}</span>
            </div>
            {state.note && <p className="mt-2 font-mono text-[10px] leading-relaxed text-fog-2">{state.note}</p>}
            {engines.map((e) => (
              <p key={e.name} className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-fog-2">
                <span className={`size-1.5 rounded-full ${e.available ? "bg-lime" : "bg-critical"}`} />
                {e.name}
                <span className="ml-auto truncate text-fog-2/70">{e.available ? (e.version ?? "ready") : "not found"}</span>
              </p>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}
