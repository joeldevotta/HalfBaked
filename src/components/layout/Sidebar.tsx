import { ChevronDown, FileSearch, History, LayoutGrid, Settings2, ShieldCheck, X } from "lucide-react";
import type { RouteKey } from "../../types";
import { Logo } from "../ui/Brand";

const NAV: { key: RouteKey; label: string; icon: typeof LayoutGrid; hint?: string }[] = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "new-scan", label: "New Scan", icon: FileSearch },
  { key: "history", label: "Scan History", icon: History, hint: "24" },
  { key: "settings", label: "Settings", icon: Settings2 },
];

export function Sidebar({
  route,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}: {
  route: RouteKey;
  onNavigate: (r: RouteKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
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
            {NAV.map(({ key, label, icon: Icon, hint }) => {
              const active = route === key;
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
            <span className="micro text-[9px]">6</span>
          </div>
          <ul className="mt-2 space-y-0.5">
            {["orbit-notes", "pulse-api", "ledger-cli"].map((p) => (
              <li key={p}>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate("history");
                    onCloseMobile();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-fog transition-colors hover:bg-white/[0.03] hover:text-chalk"
                >
                  <span className="size-1 rounded-full bg-line-2" />
                  <span className="truncate font-mono text-[11px]">{p}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-line p-3">
          <div className="rounded-lg border border-line bg-panel p-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={13} className="text-fog-2" />
              <span className="text-[11.5px] font-medium text-chalk">Engines not connected</span>
            </div>
            <p className="mt-2 font-mono text-[10px] leading-relaxed text-fog-2">
              Milestone 1 · dashboard only. Scanner lands with the backend.
            </p>
            <p className="mt-1 font-mono text-[10px] text-fog-2">semgrep · gitleaks · planned</p>
          </div>
        </div>
      </aside>
    </>
  );
}
