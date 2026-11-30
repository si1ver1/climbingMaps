import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ClimbType,
  ClimbingArea,
  FilterState,
  GradeBracket,
  RouteSortOption,
  RouteWithDisplayCoords,
  WoodsonDataset,
} from '../types/climbing';
import {
  getDisplayCoordinates,
  haversineMeters,
  matchesGradeBracket,
} from '../utils/grades';

const FAVORITES_KEY = 'woodson_3d_favorites_v1';
const TICKS_KEY = 'woodson_3d_ticks_v1';
const NOTES_KEY = 'woodson_3d_notes_v1';

const EMPTY_DATASET: WoodsonDataset = {
  meta: {
    generatedAt: '',
    sourcesUsed: [],
    mpBlocked: false,
    theCragBlocked: false,
    areaCount: 0,
    routeCount: 0,
    poiCount: 0,
    kmlPointCount: 0,
    bounds: {
      minLat: 32.97,
      maxLat: 33.04,
      minLng: -117.02,
      maxLng: -116.93,
    },
  },
  areas: [],
  routes: [],
  trails: [],
  pointsOfInterest: [],
};

function loadSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function loadRecord(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function useClimbingState(
  userLocation?: { lat: number; lng: number } | null
) {
  const [dataset, setDataset] = useState<WoodsonDataset>(EMPTY_DATASET);
  const [isLoadingDataset, setIsLoadingDataset] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    import('../data/woodson.json')
      .then((mod) => {
        if (cancelled) return;
        const loaded = (mod.default ?? mod) as unknown as WoodsonDataset;
        setDataset(loaded);
        setIsLoadingDataset(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoadingDataset(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [filters, setFilters] = useState<FilterState>({
    search: '',
    selectedTypes: [],
    gradeBracket: 'all',
    minStars: 0,
    onlySaved: false,
  });

  const [sortBy, setSortBy] = useState<RouteSortOption>('stars');
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<Set<string>>(() => loadSet(FAVORITES_KEY));
  const [ticks, setTicks] = useState<Set<string>>(() => loadSet(TICKS_KEY));
  const [notes, setNotes] = useState<Record<string, string>>(() => loadRecord(NOTES_KEY));

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
    } catch {
      // ignore storage quota errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(TICKS_KEY, JSON.stringify([...ticks]));
    } catch {
      // ignore storage quota errors
    }
  }, [ticks]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch {
      // ignore storage quota errors
    }
  }, [notes]);

  const toggleFavorite = useCallback((routeId: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(routeId)) next.delete(routeId);
      else next.add(routeId);
      return next;
    });
  }, []);

  const toggleTick = useCallback((routeId: string) => {
    setTicks((prev) => {
      const next = new Set(prev);
      if (next.has(routeId)) next.delete(routeId);
      else next.add(routeId);
      return next;
    });
  }, []);

  const setRouteNote = useCallback((routeId: string, note: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (!note.trim()) {
        delete next[routeId];
      } else {
        next[routeId] = note;
      }
      return next;
    });
  }, []);

  const toggleTypeFilter = useCallback((type: ClimbType) => {
    setFilters((prev) => {
      const exists = prev.selectedTypes.includes(type);
      return {
        ...prev,
        selectedTypes: exists
          ? prev.selectedTypes.filter((t) => t !== type)
          : [...prev.selectedTypes, type],
      };
    });
  }, []);

  const setSearch = useCallback((search: string) => {
    setFilters((prev) => ({ ...prev, search }));
  }, []);

  const setGradeBracket = useCallback((gradeBracket: GradeBracket) => {
    setFilters((prev) => ({ ...prev, gradeBracket }));
  }, []);

  const setMinStars = useCallback((minStars: number) => {
    setFilters((prev) => ({ ...prev, minStars }));
  }, []);

  const setOnlySaved = useCallback((onlySaved: boolean) => {
    setFilters((prev) => ({ ...prev, onlySaved }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters({
      search: '',
      selectedTypes: [],
      gradeBracket: 'all',
      minStars: 0,
      onlySaved: false,
    });
  }, []);

  const allRoutesWithCoords: RouteWithDisplayCoords[] = useMemo(
    () => getDisplayCoordinates(dataset.routes),
    [dataset.routes]
  );

  const areaDistances = useMemo(() => {
    const map = new Map<string, number>();
    if (!userLocation) return map;
    for (const a of dataset.areas) {
      map.set(a.id, haversineMeters(userLocation.lat, userLocation.lng, a.lat, a.lng));
    }
    return map;
  }, [dataset.areas, userLocation]);

  const routeDistances = useMemo(() => {
    const map = new Map<string, number>();
    if (!userLocation) return map;
    for (const r of allRoutesWithCoords) {
      map.set(r.id, haversineMeters(userLocation.lat, userLocation.lng, r.lat, r.lng));
    }
    return map;
  }, [allRoutesWithCoords, userLocation]);

  const filteredRoutes = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const list = allRoutesWithCoords.filter((r) => {
      if (filters.selectedTypes.length > 0) {
        const matchesType = r.types.some((t) => filters.selectedTypes.includes(t));
        if (!matchesType) return false;
      }
      if (!matchesGradeBracket(r, filters.gradeBracket)) return false;
      if (r.stars < filters.minStars) return false;
      if (filters.onlySaved && !favorites.has(r.id) && !ticks.has(r.id)) return false;
      if (q) {
        const hay = `${r.name} ${r.areaName} ${r.subArea} ${r.grade} ${r.types.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'nearest' && userLocation) {
        const da = routeDistances.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const db = routeDistances.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (Math.abs(da - db) > 1) return da - db;
        return b.stars - a.stars;
      }
      if (sortBy === 'stars' || sortBy === 'nearest') {
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (a.gradeSort !== b.gradeSort) return a.gradeSort - b.gradeSort;
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'grade-asc') {
        if (a.gradeSort !== b.gradeSort) return a.gradeSort - b.gradeSort;
        return b.stars - a.stars;
      }
      if (sortBy === 'grade-desc') {
        if (b.gradeSort !== a.gradeSort) return b.gradeSort - a.gradeSort;
        return b.stars - a.stars;
      }
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [
    allRoutesWithCoords,
    filters,
    favorites,
    ticks,
    sortBy,
    userLocation,
    routeDistances,
  ]);

  const filteredAreas: ClimbingArea[] = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const countsByArea = new Map<string, number>();
    for (const r of filteredRoutes) {
      countsByArea.set(r.areaId, (countsByArea.get(r.areaId) || 0) + 1);
    }

    const hasActiveFilters =
      filters.selectedTypes.length > 0 ||
      filters.gradeBracket !== 'all' ||
      filters.minStars > 0 ||
      filters.onlySaved ||
      q.length > 0;

    const list = dataset.areas
      .filter((a) => {
        if (!hasActiveFilters) return true;
        const routeMatchCount = countsByArea.get(a.id) || 0;
        const areaNameMatches = q.length > 0 && a.name.toLowerCase().includes(q);
        return routeMatchCount > 0 || areaNameMatches;
      })
      .map((a) => ({
        ...a,
        routeCount: hasActiveFilters ? countsByArea.get(a.id) ?? 0 : a.routeCount,
      }));

    if (sortBy === 'nearest' && userLocation) {
      list.sort(
        (a, b) =>
          (areaDistances.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (areaDistances.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      );
    }

    return list;
  }, [
    dataset.areas,
    filteredRoutes,
    filters,
    sortBy,
    userLocation,
    areaDistances,
  ]);

  const selectedArea = useMemo(
    () => dataset.areas.find((a) => a.id === selectedAreaId) ?? null,
    [dataset.areas, selectedAreaId]
  );

  const selectedRoute = useMemo(
    () => allRoutesWithCoords.find((r) => r.id === selectedRouteId) ?? null,
    [allRoutesWithCoords, selectedRouteId]
  );

  const areaRoutes = useMemo(() => {
    if (!selectedAreaId) return filteredRoutes;
    return filteredRoutes.filter((r) => r.areaId === selectedAreaId);
  }, [filteredRoutes, selectedAreaId]);

  // Direct route matches when searching from overview (or filtering by Saved)
  const matchingRoutesForSearch = useMemo(() => {
    const q = filters.search.trim();
    if (q.length >= 2 || filters.onlySaved) {
      return filteredRoutes.slice(0, 25);
    }
    return [];
  }, [filteredRoutes, filters.search, filters.onlySaved]);

  const selectArea = useCallback((areaId: string | null) => {
    setSelectedAreaId(areaId);
    setSelectedRouteId(null);
  }, []);

  const selectRoute = useCallback(
    (routeId: string | null) => {
      setSelectedRouteId(routeId);
      if (routeId) {
        const found = allRoutesWithCoords.find((r) => r.id === routeId);
        if (found) setSelectedAreaId(found.areaId);
      }
    },
    [allRoutesWithCoords]
  );

  const exportLogbookJson = useCallback(
    () =>
      JSON.stringify(
        {
          version: 1,
          exportedAt: new Date().toISOString(),
          favorites: [...favorites],
          ticks: [...ticks],
          notes,
        },
        null,
        2
      ),
    [favorites, ticks, notes]
  );

  const importLogbookJson = useCallback(
    (raw: string): { ok: boolean; message: string } => {
      try {
        const parsed = JSON.parse(raw) as {
          favorites?: unknown;
          ticks?: unknown;
          notes?: unknown;
        };
        if (!parsed || typeof parsed !== 'object') {
          return { ok: false, message: 'Invalid backup file format.' };
        }
        const incomingFavs = Array.isArray(parsed.favorites)
          ? parsed.favorites.filter((x): x is string => typeof x === 'string')
          : [];
        const incomingTicks = Array.isArray(parsed.ticks)
          ? parsed.ticks.filter((x): x is string => typeof x === 'string')
          : [];
        const incomingNotes: Record<string, string> = {};
        if (parsed.notes && typeof parsed.notes === 'object') {
          for (const [k, v] of Object.entries(parsed.notes)) {
            if (typeof v === 'string' && v.trim()) {
              incomingNotes[k] = v;
            }
          }
        }

        setFavorites((prev) => new Set([...prev, ...incomingFavs]));
        setTicks((prev) => new Set([...prev, ...incomingTicks]));
        setNotes((prev) => ({ ...prev, ...incomingNotes }));

        return {
          ok: true,
          message: `Imported ${incomingFavs.length} saved, ${incomingTicks.length} ticks, ${Object.keys(incomingNotes).length} notes.`,
        };
      } catch {
        return { ok: false, message: 'Could not parse logbook JSON file.' };
      }
    },
    []
  );

  return {
    dataset,
    isLoadingDataset,
    filters,
    sortBy,
    setSortBy,
    setSearch,
    toggleTypeFilter,
    setGradeBracket,
    setMinStars,
    setOnlySaved,
    resetFilters,
    filteredAreas,
    filteredRoutes,
    areaRoutes,
    matchingRoutesForSearch,
    areaDistances,
    routeDistances,
    selectedAreaId,
    selectedRouteId,
    selectedArea,
    selectedRoute,
    selectArea,
    selectRoute,
    favorites,
    ticks,
    notes,
    toggleFavorite,
    toggleTick,
    setRouteNote,
    exportLogbookJson,
    importLogbookJson,
  };
}
