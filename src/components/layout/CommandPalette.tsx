import { useEffect, useState } from "react";
import type { RouteKey } from "../../types";
import { FileSearch, History, LayoutGrid, Search, Settings2, X } from "lucide-react";

const ITEMS: { key: RouteKey; label: string; hint: string; icon: typeof LayoutGrid }[] = [
  { key: "overview", label: "Overview", hint: "Dashboard", icon: LayoutGrid },
  { key: "new-scan", label: "New Scan", hint: "Upload archive", icon: FileSearch },
  { key: "history", label: "Scan History", hint: "All runs", icon: History },
  { key: "settings", label: "Settings", hint: "Workspace", icon: Settings2 },
];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (r: RouteKey) => void;
}) {
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!open) {
      setQ("");
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const results = ITEMS.filter((i) => (i.label + i.hint).toLowerCase().includes(q.toLowerCase()));

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/70 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-[460px] overflow-hidden rounded-xl border border-line-2 bg-panel shadow-2xl animate-rise"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search size={14} className="text-fog-2" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Jump to a page…"
            className="flex-1 bg-transparent text-[13px] text-chalk placeholder:text-fog-2 focus:outline-none"
          />
          <button type="button" onClick={onClose} className="text-fog-2 hover:text-chalk" aria-label="Close">
            <X size={14} />
          </button>
        </div>
        <ul className="p-1.5">
          {results.map(({ key, label, hint, icon: Icon }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => {
                  onNavigate(key);
                  onClose();
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-white/[0.05]"
              >
                <Icon size={14} className="text-fog-2" />
                <span className="text-[12.5px] text-chalk">{label}</span>
                <span className="ml-auto font-mono text-[9.5px] uppercase tracking-wider text-fog-2">{hint}</span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-[12px] text-fog-2">No matches</li>
          )}
        </ul>
        <div className="border-t border-line px-4 py-2 font-mono text-[9px] uppercase tracking-wider text-fog-2">
          Esc to close · ⌘K to open
        </div>
      </div>
    </div>
  );
}
