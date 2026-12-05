import { Bell, Command, Menu, Search } from "lucide-react";
import type { RouteKey } from "../../types";

const TITLES: Record<RouteKey, { crumb: string; title: string; sub: string }> = {
  overview: { crumb: "Dashboard", title: "Overview", sub: "Posture across every project you've scanned." },
  "new-scan": { crumb: "Scans", title: "New Scan", sub: "Upload a source archive and audit it before deploy." },
  history: { crumb: "Scans", title: "Scan History", sub: "Every audit run, newest first." },
  settings: { crumb: "Workspace", title: "Settings", sub: "Upload limits, engine options and data retention." },
  results: { crumb: "Scans", title: "Scan Results", sub: "Findings from a completed audit." },
};

export function Topbar({
  route,
  onOpenMobile,
  onSearch,
}: {
  route: RouteKey;
  onOpenMobile: () => void;
  onSearch: () => void;
}) {
  const meta = TITLES[route];
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur-xl">
      <div className="flex h-[60px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onOpenMobile}
          className="grid size-8 place-items-center rounded-md border border-line text-fog hover:text-chalk lg:hidden"
          aria-label="Open navigation"
        >
          <Menu size={16} />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-fog-2">
            <span>Halfbaked</span>
            <span className="text-line-2">/</span>
            <span className="text-fog">{meta.crumb}</span>
          </div>
          <h1 className="mt-0.5 truncate text-[14px] font-medium tracking-[-0.01em] text-chalk">{meta.title}</h1>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onSearch}
            className="hidden h-8 items-center gap-2 rounded-md border border-line bg-panel px-2.5 text-[12px] text-fog-2 transition-colors hover:border-line-2 hover:text-fog md:flex"
            aria-label="Search projects and findings"
          >
            <Search size={13} />
            <span>Search</span>
            <kbd className="ml-6 flex items-center gap-0.5 rounded border border-line-2 bg-panel-3 px-1 py-0.5 font-mono text-[9px] text-fog-2">
              <Command size={8} /> K
            </kbd>
          </button>

        <span className="relative hidden items-center gap-1.5 rounded-full border border-line bg-panel px-2.5 py-1 text-[10.5px] font-medium text-fog sm:flex">
          <span className="size-1 rounded-full bg-[#79817c]" />
          Demo data
        </span>

          <button
            type="button"
            className="relative grid size-8 place-items-center rounded-md border border-line bg-panel text-fog transition-colors hover:border-line-2 hover:text-chalk"
            aria-label="Notifications"
          >
            <Bell size={14} />
            <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-lime ring-2 ring-panel" />
          </button>

          <div className="ml-0.5 flex items-center gap-2">
            <div className="grid size-8 place-items-center rounded-full border border-line-2 bg-panel-3 font-mono text-[11px] font-medium text-fog">
              AR
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
