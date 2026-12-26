import type { RouteRecord } from '../types/booking';

export interface SearchStopRow {
  route_id: string;
  stop_name: string;
  stop_order: number;
  is_boarding: boolean;
  is_dropping: boolean;
}

/**
 * Returns every unique selectable origin (route origins + all boarding points).
 */
export function buildOriginOptions(
  routes: RouteRecord[],
  stops: SearchStopRow[],
  currentOrigin?: string
): string[] {
  const byLower = new Map<string, string>();
  const add = (raw: string) => {
    const label = raw.trim();
    if (!label) return;
    const key = label.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, label);
  };

  const activeRouteIds = new Set(routes.map((r) => r.id));
  for (const r of routes) add(r.origin);
  for (const s of stops) {
    if (activeRouteIds.has(s.route_id) && s.is_boarding) add(s.stop_name);
  }
  if (currentOrigin) add(currentOrigin);

  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * Returns every valid destination for the selected origin:
 * - if no origin is picked: all route destinations + all dropping points
 * - if an origin is picked: only destinations / dropping points that come
 *   AFTER that origin in travel order on at least one active route.
 */
export function buildDestinationOptions(
  routes: RouteRecord[],
  stops: SearchStopRow[],
  selectedOrigin?: string,
  currentDestination?: string
): string[] {
  const byLower = new Map<string, string>();
  const add = (raw: string) => {
    const label = raw.trim();
    if (!label) return;
    const key = label.toLowerCase();
    if (!byLower.has(key)) byLower.set(key, label);
  };

  const qOrig = (selectedOrigin || '').trim().toLowerCase();
  const stopsByRoute = new Map<string, SearchStopRow[]>();
  for (const s of stops) {
    const arr = stopsByRoute.get(s.route_id) || [];
    arr.push(s);
    stopsByRoute.set(s.route_id, arr);
  }

  for (const r of routes) {
    const rStops = stopsByRoute.get(r.id) || [];
    if (!qOrig) {
      add(r.destination);
      for (const s of rStops) {
        if (s.is_dropping) add(s.stop_name);
      }
      continue;
    }

    const origIsMain = r.origin.trim().toLowerCase() === qOrig;
    const origStopOrders = rStops
      .filter((s) => s.is_boarding && s.stop_name.trim().toLowerCase() === qOrig)
      .map((s) => s.stop_order);

    if (!origIsMain && origStopOrders.length === 0) continue;

    const minOrigOrder = origIsMain ? -1 : Math.min(...origStopOrders);

    // Main route destination always comes after any origin/boarding stop on this route
    if (r.destination.trim().toLowerCase() !== qOrig) {
      add(r.destination);
    }
    for (const s of rStops) {
      if (
        s.is_dropping &&
        s.stop_order > minOrigOrder &&
        s.stop_name.trim().toLowerCase() !== qOrig
      ) {
        add(s.stop_name);
      }
    }
  }

  if (currentDestination) add(currentDestination);

  return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
}
