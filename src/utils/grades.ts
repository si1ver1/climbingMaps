import type {
  ClimbType,
  ClimbingRoute,
  GradeBracket,
  RouteWithDisplayCoords,
} from '../types/climbing';

export const ALL_CLIMB_TYPES: ClimbType[] = ['Boulder', 'TR', 'Sport', 'Trad', 'Aid'];

export const CLIMB_TYPE_META: Record<
  ClimbType,
  {
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    dotClass: string;
    label: string;
  }
> = {
  Boulder: {
    color: '#10b981',
    bgClass: 'bg-emerald-500/15',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/40',
    dotClass: 'bg-emerald-400',
    label: 'Boulder',
  },
  TR: {
    color: '#38bdf8',
    bgClass: 'bg-sky-500/15',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-500/40',
    dotClass: 'bg-sky-400',
    label: 'Top-Rope',
  },
  Sport: {
    color: '#f59e0b',
    bgClass: 'bg-amber-500/15',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    dotClass: 'bg-amber-400',
    label: 'Sport',
  },
  Trad: {
    color: '#a855f7',
    bgClass: 'bg-purple-500/15',
    textClass: 'text-purple-300',
    borderClass: 'border-purple-500/40',
    dotClass: 'bg-purple-400',
    label: 'Trad',
  },
  Aid: {
    color: '#f43f5e',
    bgClass: 'bg-rose-500/15',
    textClass: 'text-rose-300',
    borderClass: 'border-rose-500/40',
    dotClass: 'bg-rose-400',
    label: 'Aid',
  },
};

export const GRADE_BRACKET_LABELS: Record<GradeBracket, string> = {
  all: 'All Grades',
  easy: 'Easy (≤V2 / ≤5.8)',
  moderate: 'Mod (V3–V5 / 5.9–5.10)',
  hard: 'Hard (V6+ / 5.11+)',
};

export function matchesGradeBracket(route: ClimbingRoute, bracket: GradeBracket): boolean {
  if (bracket === 'all') return true;
  const gs = route.gradeSort;
  if (gs < 90) return false; // Unrated excluded when filtering by difficulty bracket

  const isV = gs >= 100 && gs < 200;
  const isYds = gs >= 200 && gs < 300;

  if (bracket === 'easy') {
    return (isV && gs < 103) || (isYds && gs < 209);
  }
  if (bracket === 'moderate') {
    return (isV && gs >= 103 && gs < 106) || (isYds && gs >= 209 && gs < 211);
  }
  if (bracket === 'hard') {
    return (isV && gs >= 106) || (isYds && gs >= 211) || gs >= 300;
  }
  return true;
}

export function getPrimaryType(types: ClimbType[]): ClimbType {
  for (const t of ALL_CLIMB_TYPES) {
    if (types.includes(t)) return t;
  }
  return 'Boulder';
}

export function getPrimaryColor(types: ClimbType[]): string {
  return CLIMB_TYPE_META[getPrimaryType(types)].color;
}

export function formatStars(stars: number): string {
  const full = Math.floor(stars);
  const half = stars - full >= 0.5;
  return '★'.repeat(full) + (half ? '½' : '');
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const p1 = toRad(lat1);
  const p2 = toRad(lat2);
  const dp = toRad(lat2 - lat1);
  const dl = toRad(lng2 - lng1);
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * 6371000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters: number): string {
  const miles = meters / 1609.344;
  if (miles < 0.2) {
    return `${Math.round(meters * 3.28084)} ft`;
  }
  return `${miles.toFixed(miles < 10 ? 2 : 1)} mi`;
}

/**
 * Fans co-located routes on the same boulder/area slightly (~3-6m spiral)
 * so individual route pins never overlap completely at high zoom.
 */
export function getDisplayCoordinates(routes: ClimbingRoute[]): RouteWithDisplayCoords[] {
  const buckets = new Map<string, ClimbingRoute[]>();

  for (const r of routes) {
    const key = `${r.lat.toFixed(5)}_${r.lng.toFixed(5)}`;
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }

  const result: RouteWithDisplayCoords[] = [];
  for (const group of buckets.values()) {
    if (group.length === 1) {
      const r = group[0];
      result.push({ ...r, displayLat: r.lat, displayLng: r.lng });
      continue;
    }

    const total = group.length;
    group.forEach((r, idx) => {
      const ring = Math.floor(idx / 8) + 1;
      const angle = (idx / Math.min(total, 8)) * Math.PI * 2 + ring * 0.45;
      const radiusLat = 0.000032 * ring;
      const radiusLng = 0.000038 * ring;
      result.push({
        ...r,
        displayLat: Number((r.lat + Math.sin(angle) * radiusLat).toFixed(6)),
        displayLng: Number((r.lng + Math.cos(angle) * radiusLng).toFixed(6)),
      });
    });
  }

  return result;
}
