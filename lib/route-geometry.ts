/**
 * Fetch real route geometry from the Mapbox Directions API.
 *
 * LLMs cannot reliably reproduce large coordinate arrays, so route geometries
 * are fetched server-side after chapter generation — mirroring trip-planner-ai.
 */

export interface RouteGeometry {
  type: "LineString";
  coordinates: [number, number][];
}

/**
 * Fetch the driving route between two coordinates.
 * Returns a GeoJSON LineString, or null on error.
 */
export async function fetchRouteGeometry(
  from: [number, number],
  to: [number, number],
  token: string
): Promise<RouteGeometry | null> {
  const coords = `${from[0]},${from[1]};${to[0]},${to[1]}`;
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${coords}?access_token=${token}&geometries=geojson&overview=full`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    return (data.routes?.[0]?.geometry as RouteGeometry) ?? null;
  } catch {
    return null;
  }
}

/**
 * Inject routeGeometry into each chapter by calling the Directions API.
 * The first chapter always gets null (no incoming route).
 * Errors are silently ignored — straight lines are the fallback.
 */
export async function injectRouteGeometries(
  chapters: Array<{ location: { center: [number, number] }; routeGeometry?: unknown }>
): Promise<void> {
  const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

  chapters[0].routeGeometry = null;

  for (let i = 1; i < chapters.length; i++) {
    const from = chapters[i - 1].location.center;
    const to = chapters[i].location.center;
    const geometry = await fetchRouteGeometry(from, to, token);
    if (geometry) {
      chapters[i].routeGeometry = geometry;
    }
  }
}
