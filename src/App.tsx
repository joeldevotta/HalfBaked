import { useEffect, useState } from "react";
import { Sidebar } from "./components/layout/Sidebar";
import { Topbar } from "./components/layout/Topbar";
import { CommandPalette } from "./components/layout/CommandPalette";
import { Overview } from "./pages/Overview";
import { NewScan } from "./pages/NewScan";
import { HistoryPage } from "./pages/HistoryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ResultsPage } from "./pages/ResultsPage";
import type { RouteKey } from "./types";

const ROUTES: RouteKey[] = ["overview", "new-scan", "history", "settings", "results"];

interface Route {
  key: RouteKey;
  param?: string;
}

/** Hash routes: #/overview, #/new-scan, #/results/scn_abc123 */
function readHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [key, param] = raw.split("/");
  if (!(ROUTES as string[]).includes(key)) return { key: "overview" };
  if (key === "results" && !param) return { key: "history" };
  return { key: key as RouteKey, param };
}

export default function App() {
  const [route, setRoute] = useState<Route>(readHash);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setRoute(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = (key: RouteKey, param?: string) => {
    window.location.hash = param ? `/${key}/${param}` : `/${key}`;
    setRoute({ key, param });
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const activeKey: RouteKey = route.key;

  return (
    <div className="min-h-screen bg-ink">
      <Sidebar
        route={activeKey}
        onNavigate={navigate}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="lg:pl-[248px]">
        <Topbar
          route={activeKey}
          onOpenMobile={() => setMobileOpen(true)}
          onSearch={() => setSearchOpen(true)}
        />
        <main>
          {route.key === "overview" && <Overview onNavigate={navigate} />}
          {route.key === "new-scan" && <NewScan onNavigate={navigate} />}
          {route.key === "history" && <HistoryPage onNavigate={navigate} />}
          {route.key === "settings" && <SettingsPage />}
          {route.key === "results" && route.param && (
            <ResultsPage scanId={route.param} onNavigate={navigate} />
          )}
        </main>
      </div>

      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} onNavigate={navigate} />
    </div>
  );
}
