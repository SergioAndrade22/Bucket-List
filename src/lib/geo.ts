import type { CityStop } from '../types/travel';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 1) return '< 1 km';
  if (km >= 1000) return `${Math.round(km).toLocaleString('en-US')} km`;
  return `${Math.round(km)} km`;
}

/**
 * Generates a gentle curved LineString between two points for flights and ferries.
 */
export function buildRouteCoordinates(
  from: [number, number],
  to: [number, number],
  curved: boolean,
  steps = 36,
): Array<[number, number]> {
  const [lng1, lat1] = from;
  const [lng2, lat2] = to;

  if (!curved) {
    return [
      [lng1, lat1],
      [lng2, lat2],
    ];
  }

  // Handle anti-meridian shortest path delta
  let dLng = lng2 - lng1;
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;
  const dLat = lat2 - lat1;
  const dist = Math.hypot(dLng, dLat);

  // Perpendicular arch proportional to route length, capped so local curves stay graceful
  const curvature = Math.min(0.24, Math.max(0.08, dist * 0.015));
  const nx = dist === 0 ? 0 : -dLat / dist;
  const ny = dist === 0 ? 0 : dLng / dist;
  const sign = dLng >= 0 ? 1 : -1;

  const midLng = lng1 + dLng / 2 + nx * dist * curvature * sign;
  const midLat = Math.max(-82, Math.min(82, lat1 + dLat / 2 + ny * dist * curvature * sign));

  const coords: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const oneMinus = 1 - t;
    const lng = oneMinus * oneMinus * lng1 + 2 * oneMinus * t * midLng + t * t * (lng1 + dLng);
    const lat = oneMinus * oneMinus * lat1 + 2 * oneMinus * t * midLat + t * t * lat2;
    coords.push([lng, Math.max(-85, Math.min(85, lat))]);
  }
  return coords;
}

export function getRouteMidpoint(coords: Array<[number, number]>): [number, number] {
  if (coords.length === 0) return [0, 0];
  if (coords.length === 2) {
    return [(coords[0][0] + coords[1][0]) / 2, (coords[0][1] + coords[1][1]) / 2];
  }
  return coords[Math.floor(coords.length / 2)];
}

export function getCitiesBounds(
  cities: CityStop[],
): [[number, number], [number, number]] | null {
  if (cities.length === 0) return null;
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const c of cities) {
    if (c.longitude < minLng) minLng = c.longitude;
    if (c.longitude > maxLng) maxLng = c.longitude;
    if (c.latitude < minLat) minLat = c.latitude;
    if (c.latitude > maxLat) maxLat = c.latitude;
  }
  if (!Number.isFinite(minLng)) return null;
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function formatCoordPair(lat: number, lng: number): string {
  const latStr = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}`;
  const lngStr = `${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lngStr}`;
}
