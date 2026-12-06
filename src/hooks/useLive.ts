import { useCallback, useEffect, useState } from "react";
import { onScansChanged } from "../lib/events";

/**
 * Fetch data and keep it fresh: refetches when scan data changes anywhere in
 * the app, when the tab regains focus, and (optionally) every 3s while
 * `pollWhile(data)` is true, e.g. while a scan is still running.
 * Previous data stays on screen during a refetch; `loading` is first-load only.
 */
export function useLive<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[] = [],
  pollWhile?: (data: T) => boolean,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const off = onScansChanged(refresh);
    window.addEventListener("focus", refresh);
    return () => {
      off();
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    fetcher(controller.signal)
      .then((next) => {
        setData(next);
        setError(null);
        if (pollWhile?.(next)) timer = window.setTimeout(refresh, 3000);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Request failed.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line -- fetcher/pollWhile are intentionally read from the latest render via `deps`
  }, [tick, refresh, ...deps]);

  return { data, error, loading, refresh };
}
