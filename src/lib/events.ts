/** Tiny pub/sub so any view can announce "scan data changed" (upload accepted,
 * scan finished, scan deleted) and live views can refetch. */
const listeners = new Set<() => void>();

export function emitScansChanged(): void {
  listeners.forEach((fn) => fn());
}

export function onScansChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
