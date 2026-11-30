import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Box,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Compass,
  Download,
  Footprints,
  HardDriveDownload,
  Layers,
  LocateFixed,
  MapPin,
  Mountain,
  Orbit,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import { FilterBar } from './components/FilterBar';
import { RouteDetailCard } from './components/RouteDetailCard';
import {
  WoodsonMapLibre,
  type MapCameraCommand,
  type UserGpsLocation,
} from './components/WoodsonMapLibre';
import {
  ROCK_MODELS,
  getRockModelById,
  getRockModelsForArea,
  getRockModelForRoute,
  HAS_3D_MODEL_AREA_IDS,
  HAS_3D_MODEL_ROUTE_IDS,
} from './data/sampleRockModels';

const RockViewerModal = lazy(() => import('./components/RockViewerModal'));
import { useClimbingState } from './hooks/useClimbingState';
import type { PointOfInterest, RouteSortOption } from './types/climbing';
import {
  ALL_CLIMB_TYPES,
  CLIMB_TYPE_META,
  formatDistance,
  formatStars,
  getPrimaryType,
} from './utils/grades';
import type { BasemapMode } from './utils/mapTiles';
import { getCachedTileCount, precacheWoodsonTiles } from './utils/offlineTiles';

type SheetDetent = 'peek' | 'half' | 'full';

export function App() {
  // Live GPS state (declared before useClimbingState so distance & Nearest sort update reactively)
  const [gpsTracking, setGpsTracking] = useState(false);
  const [userLocation, setUserLocation] = useState<UserGpsLocation | null>(null);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const centeredFirstGpsRef = useRef(false);

  const {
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
  } = useClimbingState(userLocation);

  const [basemapMode, setBasemapMode] = useState<BasemapMode>('satellite');
  const [showTrailsAndParking, setShowTrailsAndParking] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [desktopDrawerOpen, setDesktopDrawerOpen] = useState(true);
  const [mobileDetent, setMobileDetent] = useState<SheetDetent>('peek');
  const [mobileTopExpanded, setMobileTopExpanded] = useState(false);

  const activeFilterCount =
    (filters.search.trim() ? 1 : 0) +
    filters.selectedTypes.length +
    (filters.gradeBracket !== 'all' ? 1 : 0) +
    (filters.minStars > 0 ? 1 : 0) +
    (filters.onlySaved ? 1 : 0);
  const [zoomInfo, setZoomInfo] = useState({ zoom: 14.3, showingRoutes: false });
  const [cameraCmd, setCameraCmd] = useState<MapCameraCommand | null>(null);
  const [selectedPoi, setSelectedPoi] = useState<PointOfInterest | null>(null);
  const [active3dModel, setActive3dModel] = useState<{
    modelId: string;
    initialRouteId?: string;
  } | null>(null);
  const [show3dMenu, setShow3dMenu] = useState(false);
  const menu3dRef = useRef<HTMLDivElement | null>(null);
  const logbookImportRef = useRef<HTMLInputElement | null>(null);
  const compassIconRef = useRef<SVGSVGElement | null>(null);

  // Offline map tile cache state
  const [cachedTileCount, setCachedTileCount] = useState<number>(0);
  const [tileDownloadState, setTileDownloadState] = useState<{
    active: boolean;
    done: number;
    total: number;
  }>({ active: false, done: 0, total: 0 });
  const tileAbortRef = useRef<AbortController | null>(null);

  // Deep link refs
  const initialUrlAppliedRef = useRef(false);

  // Touch drag tracking for mobile bottom sheet header
  const touchStartYRef = useRef<number | null>(null);

  const issueCamera = (cmd: Omit<MapCameraCommand, 'nonce'>) => {
    setCameraCmd({ ...cmd, nonce: Date.now() + Math.random() });
  };

  const getViewportOffset = (forMobileHalfSheet = true): [number, number] => {
    if (window.innerWidth >= 768) {
      return [desktopDrawerOpen ? 195 : 0, 0];
    }
    if (!forMobileHalfSheet) return [0, 0];
    return [0, -Math.round((window.innerHeight * 0.42 - 64) / 2)];
  };

  useEffect(() => {
    getCachedTileCount().then(setCachedTileCount).catch(() => {});
    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      tileAbortRef.current?.abort();
    };
  }, []);

  // Dismiss 3D Rocks menu on click-outside or Escape
  useEffect(() => {
    if (!show3dMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menu3dRef.current && !menu3dRef.current.contains(e.target as Node)) {
        setShow3dMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShow3dMenu(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [show3dMenu]);

  const showToast = (msg: string) => {
    setGpsStatusMsg(msg);
    setTimeout(() => {
      setGpsStatusMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const toggleGpsTracking = () => {
    if (gpsTracking) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      setGpsTracking(false);
      setUserLocation(null);
      centeredFirstGpsRef.current = false;
      return;
    }

    if (!('geolocation' in navigator)) {
      showToast('GPS is not supported by this browser.');
      return;
    }

    setGpsTracking(true);
    centeredFirstGpsRef.current = false;
    showToast('Acquiring GPS signal...');

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const loc: UserGpsLocation = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        setUserLocation(loc);
        if (!centeredFirstGpsRef.current) {
          centeredFirstGpsRef.current = true;
          issueCamera({ type: 'point', lat: loc.lat, lng: loc.lng, zoom: 16.2, pitch: 52 });
          showToast(`GPS locked (±${Math.round(pos.coords.accuracy)}m)`);
        }
      },
      (err) => {
        setGpsTracking(false);
        setUserLocation(null);
        showToast(err.code === 1 ? 'Location permission denied.' : 'Unable to acquire GPS.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
  };

  const handleSelectArea = (areaId: string) => {
    const area = dataset.areas.find((a) => a.id === areaId);
    setSelectedPoi(null);
    selectArea(areaId);
    if (area) {
      const matching = filteredRoutes.filter((r) => r.areaId === areaId);
      const areaRouteList =
        matching.length > 0 ? matching : dataset.routes.filter((r) => r.areaId === areaId);

      // Compute meter distances from area center so extreme GPS outliers don't zoom way out
      const cosLat = Math.cos((area.lat * Math.PI) / 180);
      const withDist = areaRouteList.map((r) => {
        const lng =
          'displayLng' in r && typeof r.displayLng === 'number' ? r.displayLng : r.lng;
        const lat =
          'displayLat' in r && typeof r.displayLat === 'number' ? r.displayLat : r.lat;
        const dx = (lng - area.lng) * 111320 * cosLat;
        const dy = (lat - area.lat) * 111320;
        return { lng, lat, dist: Math.hypot(dx, dy) };
      });

      const sortedDists = [...withDist].sort((a, b) => a.dist - b.dist);
      const medianDist =
        sortedDists.length > 0
          ? sortedDists[Math.floor(sortedDists.length / 2)].dist
          : 0;
      const maxAllowedDist = Math.max(250, medianDist * 2.5);
      const inliers = withDist.filter((p) => p.dist <= maxAllowedDist);
      const fitPoints = inliers.length > 0 ? inliers : withDist;

      let minLng = area.lng;
      let maxLng = area.lng;
      let minLat = area.lat;
      let maxLat = area.lat;

      for (const p of fitPoints) {
        if (p.lng < minLng) minLng = p.lng;
        if (p.lng > maxLng) maxLng = p.lng;
        if (p.lat < minLat) minLat = p.lat;
        if (p.lat > maxLat) maxLat = p.lat;
      }

      if (maxLng - minLng < 0.0004) {
        minLng -= 0.0002;
        maxLng += 0.0002;
      }
      if (maxLat - minLat < 0.0004) {
        minLat -= 0.0002;
        maxLat += 0.0002;
      }

      const isMobile = window.innerWidth < 768;
      const padding = isMobile
        ? { top: 76, bottom: Math.round(window.innerHeight * 0.42), left: 28, right: 56 }
        : { top: 72, bottom: 72, left: desktopDrawerOpen ? 420 : 72, right: 80 };

      issueCamera({
        type: 'area',
        lat: area.lat,
        lng: area.lng,
        bounds: [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        padding,
      });
    }
    setMobileTopExpanded(false);
    if (mobileDetent === 'peek') setMobileDetent('half');
  };

  const handleSelectRoute = (routeId: string) => {
    const route =
      areaRoutes.find((r) => r.id === routeId) ||
      filteredRoutes.find((r) => r.id === routeId);
    setSelectedPoi(null);
    selectRoute(routeId);
    if (route) {
      issueCamera({
        type: 'route',
        lat: route.displayLat,
        lng: route.displayLng,
        zoom: 16.5,
        offset: getViewportOffset(true),
      });
    }
    setMobileTopExpanded(false);
    setMobileDetent('half');
  };

  const handleSelectPoi = (poi: PointOfInterest) => {
    selectRoute(null);
    selectArea(null);
    setSelectedPoi(poi);
    issueCamera({
      type: 'point',
      lat: poi.lat,
      lng: poi.lng,
      zoom: 16.5,
      pitch: 48,
      offset: getViewportOffset(true),
    });
    setMobileTopExpanded(false);
    setMobileDetent('half');
  };

  const handleOverview = () => {
    setSelectedPoi(null);
    selectArea(null);
    setAutoOrbit(false);
    issueCamera({ type: 'overview' });
  };

  // Restore initial selection from URL query parameters (?area=...&route=...&rock=...)
  useEffect(() => {
    if (isLoadingDataset || initialUrlAppliedRef.current || dataset.areas.length === 0) {
      return;
    }
    initialUrlAppliedRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const routeParam = params.get('route');
    const areaParam = params.get('area');
    const rockParam = params.get('rock');

    if (routeParam && dataset.routes.some((r) => r.id === routeParam)) {
      const rWithDisplay = filteredRoutes.find((rt) => rt.id === routeParam);
      const raw = dataset.routes.find((rt) => rt.id === routeParam)!;
      const lat = rWithDisplay ? rWithDisplay.displayLat : raw.lat;
      const lng = rWithDisplay ? rWithDisplay.displayLng : raw.lng;
      selectRoute(routeParam);
      issueCamera({
        type: 'route',
        lat,
        lng,
        zoom: 16.4,
        pitch: 46,
        offset: getViewportOffset(true),
      });
      if (window.innerWidth < 768) {
        setMobileDetent('half');
      }
    } else if (areaParam && dataset.areas.some((a) => a.id === areaParam)) {
      handleSelectArea(areaParam);
    }

    if (rockParam && getRockModelById(rockParam)) {
      setActive3dModel({
        modelId: rockParam,
        initialRouteId: routeParam ?? undefined,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoadingDataset, dataset.areas.length]);

  // Sync current selection to shareable URL params without cluttering history
  useEffect(() => {
    if (!initialUrlAppliedRef.current) return;
    const url = new URL(window.location.href);
    if (selectedAreaId) url.searchParams.set('area', selectedAreaId);
    else url.searchParams.delete('area');

    if (selectedRouteId) url.searchParams.set('route', selectedRouteId);
    else url.searchParams.delete('route');

    if (active3dModel?.modelId) url.searchParams.set('rock', active3dModel.modelId);
    else url.searchParams.delete('rock');

    const next = `${url.pathname}${url.search}${url.hash}`;
    const cur = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== cur) {
      window.history.replaceState(null, '', next);
    }
  }, [selectedAreaId, selectedRouteId, active3dModel]);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const routeParam = params.get('route');
      const areaParam = params.get('area');
      const rockParam = params.get('rock');

      if (routeParam) selectRoute(routeParam);
      else if (areaParam) selectArea(areaParam);
      else selectArea(null);

      setActive3dModel(
        rockParam && getRockModelById(rockParam)
          ? { modelId: rockParam, initialRouteId: routeParam ?? undefined }
          : null
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [selectArea, selectRoute]);

  const handleShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Shareable link copied to clipboard.');
    } catch {
      showToast('Copy URL from your browser address bar.');
    }
  };

  const handleExportLogbook = () => {
    const json = exportLogbookJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `woodson-logbook-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Logbook backup downloaded.');
  };

  const handleToggleOfflineDownload = async () => {
    if (tileDownloadState.active) {
      tileAbortRef.current?.abort();
      setTileDownloadState({ active: false, done: 0, total: 0 });
      showToast('Offline map download paused.');
      return;
    }
    const ac = new AbortController();
    tileAbortRef.current = ac;
    setTileDownloadState({ active: true, done: 0, total: 1 });
    try {
      const { cached } = await precacheWoodsonTiles(
        (done, total) => setTileDownloadState({ active: true, done, total }),
        ac.signal
      );
      setCachedTileCount(cached);
      if (!ac.signal.aborted) {
        showToast(`Offline terrain ready (${cached} tiles cached).`);
      }
    } finally {
      setTileDownloadState({ active: false, done: 0, total: 0 });
    }
  };

  const handleHandleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleHandleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartYRef.current = null;
    if (Math.abs(deltaY) < 28) return; // small tap handled by onClick
    if (deltaY < 0) {
      // Swiped up
      setMobileDetent((d) => (d === 'peek' ? 'half' : 'full'));
    } else {
      // Swiped down
      setMobileDetent((d) => (d === 'full' ? 'half' : 'peek'));
    }
  };

  const cycleMobileDetent = () => {
    setMobileDetent((prev) => (prev === 'peek' ? 'half' : prev === 'half' ? 'full' : 'peek'));
  };

  const drawerContent = (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Drawer Header */}
      <div
        className={`${
          !selectedRoute && !selectedPoi && !selectedArea ? 'hidden md:flex' : 'flex'
        } items-center justify-between border-b border-white/10 px-4 py-2.5 md:py-3`}
      >
        <div className="min-w-0 flex-1 pr-2">
          {selectedRoute ? (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              Route Beta
            </span>
          ) : selectedPoi ? (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
              Trailhead / Parking
            </span>
          ) : selectedArea ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOverview}
                className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-white/20"
              >
                All Areas
              </button>
              <span className="text-[11px] text-slate-400">/</span>
              <span className="truncate text-xs font-semibold text-amber-300">
                {selectedArea.name}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Mountain className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="text-sm font-bold text-white">
                {filteredAreas.length} Climbing Areas
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">
                {filteredRoutes.length} climbs
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {(selectedArea || selectedRoute) && (
            <button
              type="button"
              onClick={handleShareLink}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-cyan-300"
              title="Copy shareable link"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}
          {(selectedArea || selectedPoi) && !selectedRoute && (
            <button
              type="button"
              onClick={handleOverview}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              title="Clear selection"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
        {selectedRoute ? (
          <RouteDetailCard
            route={selectedRoute}
            isFavorite={favorites.has(selectedRoute.id)}
            isTicked={ticks.has(selectedRoute.id)}
            note={notes[selectedRoute.id] ?? ''}
            has3dModel={Boolean(
              getRockModelForRoute(selectedRoute.id, selectedRoute.areaId)
            )}
            distanceLabel={
              routeDistances.has(selectedRoute.id)
                ? formatDistance(routeDistances.get(selectedRoute.id)!)
                : null
            }
            onOpen3dModel={() => {
              const m = getRockModelForRoute(
                selectedRoute.id,
                selectedRoute.areaId
              );
              if (m) {
                setActive3dModel({
                  modelId: m.id,
                  initialRouteId: selectedRoute.id,
                });
              }
            }}
            onToggleFavorite={toggleFavorite}
            onToggleTick={toggleTick}
            onNoteChange={setRouteNote}
            onBack={() => selectRoute(null)}
            onFlyTo={(r) =>
              issueCamera({
                type: 'route',
                lat: r.displayLat,
                lng: r.displayLng,
                zoom: 16.8,
                pitch: 46,
                offset: getViewportOffset(true),
              })
            }
          />
        ) : selectedPoi ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-sky-500 text-xs font-black text-slate-950">
                  {selectedPoi.category === 'parking' ? 'P' : 'TH'}
                </span>
                <h3 className="text-base font-bold text-white">{selectedPoi.name}</h3>
              </div>
              {selectedPoi.description && (
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {selectedPoi.description}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
                <span className="font-mono">
                  {selectedPoi.lat.toFixed(5)}, {selectedPoi.lng.toFixed(5)}
                </span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${selectedPoi.lat},${selectedPoi.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-400/40 px-2.5 py-1.5 font-semibold text-sky-200 hover:bg-sky-500/30"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Directions
                </a>
              </div>
            </div>
          </div>
        ) : selectedArea ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-white">{selectedArea.name}</h3>
                <span className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
                  {selectedArea.gradeRange}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400 line-clamp-3">
                {selectedArea.description}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {ALL_CLIMB_TYPES.filter((t) => selectedArea.typesSummary[t] > 0).map((t) => {
                  const meta = CLIMB_TYPE_META[t];
                  return (
                    <span
                      key={t}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                    >
                      {selectedArea.typesSummary[t]} {t}
                    </span>
                  );
                })}
              </div>

              {(() => {
                const areaModels = getRockModelsForArea(selectedArea.id);
                if (areaModels.length === 0) return null;
                if (areaModels.length === 1) {
                  const areaModel = areaModels[0];
                  return (
                    <button
                      type="button"
                      onClick={() => setActive3dModel({ modelId: areaModel.id })}
                      className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 px-3 py-2 text-xs font-bold text-cyan-200 shadow-lg transition hover:border-cyan-300 hover:from-cyan-500/30 hover:to-emerald-500/30"
                    >
                      <Box className="h-4 w-4 text-cyan-300" />
                      Inspect 3D Rock Replica ({areaModel.routes.length} routes)
                    </button>
                  );
                }
                return (
                  <div className="mt-3 flex flex-col gap-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                      3D Rock Sections ({areaModels.length})
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {areaModels.map((areaModel) => (
                        <button
                          key={areaModel.id}
                          type="button"
                          onClick={() => setActive3dModel({ modelId: areaModel.id })}
                          className="inline-flex w-full items-center justify-between gap-2 rounded-xl border border-cyan-400/45 bg-gradient-to-r from-cyan-500/15 to-emerald-500/15 px-3 py-2 text-xs font-bold text-cyan-200 shadow transition hover:border-cyan-300 hover:from-cyan-500/25 hover:to-emerald-500/25"
                        >
                          <span className="inline-flex items-center gap-2 truncate">
                            <Box className="h-4 w-4 shrink-0 text-cyan-300" />
                            <span className="truncate">{areaModel.title}</span>
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-slate-300">
                            {areaModel.routes.length}{' '}
                            {areaModel.routes.length === 1 ? 'route' : 'routes'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Routes ({areaRoutes.length})
              </span>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
                <ArrowUpDown className="h-3 w-3 text-slate-400" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as RouteSortOption)}
                  className="rounded-md border border-white/10 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none"
                >
                  <option value="stars">Top Rated</option>
                  {userLocation && <option value="nearest">Nearest (GPS)</option>}
                  <option value="grade-asc">Easiest First</option>
                  <option value="grade-desc">Hardest First</option>
                  <option value="name">A – Z</option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-1.5">
              {areaRoutes.map((route) => {
                const meta = CLIMB_TYPE_META[getPrimaryType(route.types)];
                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => handleSelectRoute(route.id)}
                    className="group flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-slate-900/60 px-3 py-2.5 text-left transition hover:border-amber-400/40 hover:bg-slate-800/80"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate text-sm font-semibold text-slate-100 group-hover:text-white">
                          {route.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 pl-4 text-[11px] text-slate-400">
                        <span>{route.types.join(' / ')}</span>
                        {route.stars > 0 && (
                          <span className="text-amber-300">{formatStars(route.stars)}</span>
                        )}
                        {ticks.has(route.id) && (
                          <span className="text-emerald-400">✓ Sent</span>
                        )}
                        {routeDistances.has(route.id) && (
                          <span className="text-sky-300">
                            • {formatDistance(routeDistances.get(route.id)!)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {HAS_3D_MODEL_ROUTE_IDS.has(route.id) && (
                        <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                          3D
                        </span>
                      )}
                      <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-amber-300">
                        {route.grade}
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-slate-300" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Direct route matches when searching or filtering Saved */}
            {matchingRoutesForSearch.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                  Matching Climbs ({filteredRoutes.length})
                </div>
                {matchingRoutesForSearch.map((route) => {
                  const meta = CLIMB_TYPE_META[getPrimaryType(route.types)];
                  return (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => handleSelectRoute(route.id)}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/20 bg-amber-500/5 px-3 py-2 text-left transition hover:border-amber-400/50 hover:bg-amber-500/10"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate text-xs font-bold text-white">
                            {route.name}
                          </span>
                        </div>
                        <div className="pl-4 text-[10px] text-slate-400">
                          {route.areaName} • {route.types.join(' / ')}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 text-xs font-bold text-amber-300">
                        {route.grade}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col gap-2">
              {matchingRoutesForSearch.length > 0 && (
                <div className="px-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Sectors ({filteredAreas.length})
                </div>
              )}
              {filteredAreas.map((area) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => handleSelectArea(area.id)}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/65 p-3 text-left transition hover:border-amber-400/50 hover:bg-slate-800/80"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-white group-hover:text-amber-200">
                        {area.name}
                      </span>
                      {HAS_3D_MODEL_AREA_IDS.has(area.id) && (
                        <span className="shrink-0 rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300">
                          3D
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="font-medium text-slate-300">{area.gradeRange}</span>
                      {areaDistances.has(area.id) && (
                        <>
                          <span>•</span>
                          <span className="font-medium text-sky-300">
                            {formatDistance(areaDistances.get(area.id)!)}
                          </span>
                        </>
                      )}
                      <span>•</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {ALL_CLIMB_TYPES.filter((t) => area.typesSummary[t] > 0).map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: CLIMB_TYPE_META[t].color }}
                            />
                            {area.typesSummary[t]} {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                      {area.routeCount}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-300" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Compact Drawer Utility Footer: Logbook Backup + Offline Map Cache */}
      <div
        className={`${
          mobileDetent === 'full' ? 'flex' : 'hidden'
        } md:flex items-center justify-between gap-2 border-t border-white/10 bg-slate-950/75 px-3 py-2 text-[11px]`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportLogbook}
            title="Export favorites, ticks, & notes to JSON"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-medium text-slate-300 hover:border-white/25 hover:text-white"
          >
            <Download className="h-3 w-3" />
            Backup
          </button>
          <button
            type="button"
            onClick={() => logbookImportRef.current?.click()}
            title="Restore logbook backup JSON"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 font-medium text-slate-300 hover:border-white/25 hover:text-white"
          >
            <Upload className="h-3 w-3" />
            Restore
          </button>
          <input
            ref={logbookImportRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const text = await file.text();
              const res = importLogbookJson(text);
              showToast(res.message);
            }}
          />
        </div>

        <button
          type="button"
          onClick={handleToggleOfflineDownload}
          title="Download Mt. Woodson 3D satellite & terrain tiles for offline crag use"
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-medium transition ${
            tileDownloadState.active
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : cachedTileCount > 0
              ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
              : 'border-white/10 bg-white/5 text-slate-300 hover:border-cyan-400/40 hover:text-cyan-200'
          }`}
        >
          <HardDriveDownload className="h-3 w-3" />
          {tileDownloadState.active
            ? `${tileDownloadState.done}/${tileDownloadState.total}`
            : cachedTileCount > 0
            ? `Offline (${cachedTileCount})`
            : 'Offline Map'}
        </button>
      </div>
    </div>
  );

  const mobileSheetHeight =
    mobileDetent === 'peek'
      ? 'h-auto'
      : mobileDetent === 'half'
      ? 'h-[42dvh]'
      : 'h-[82dvh]';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090d16] text-slate-100">
      {/* Full-bleed 3D Terrain Canvas */}
      <WoodsonMapLibre
        areas={filteredAreas}
        routes={filteredRoutes}
        trails={dataset.trails}
        pointsOfInterest={dataset.pointsOfInterest ?? []}
        selectedAreaId={selectedAreaId}
        selectedRouteId={selectedRouteId}
        basemapMode={basemapMode}
        autoOrbit={autoOrbit}
        showTrailsAndParking={showTrailsAndParking}
        userLocation={userLocation}
        cameraCommand={cameraCmd}
        onSelectArea={handleSelectArea}
        onSelectRoute={handleSelectRoute}
        onSelectPoi={handleSelectPoi}
        onMapInteract={() => {
          if (window.innerWidth < 768) {
            setMobileTopExpanded(false);
            setShow3dMenu(false);
            setMobileDetent((d) => (d === 'peek' ? d : 'peek'));
          }
        }}
        onZoomChange={(zoom, showingRoutes) => setZoomInfo({ zoom, showingRoutes })}
        onBearingChange={(b) => {
          if (compassIconRef.current) {
            compassIconRef.current.style.transform = `rotate(${-b}deg)`;
          }
        }}
      />

      {/* Top-Left Brand + Search & Filter HUD */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center px-3 pt-2.5 safe-pt md:items-start md:pl-4 ${
          show3dMenu ? 'z-40' : 'z-30'
        }`}
      >
        <div className="pointer-events-auto w-full max-w-[460px] rounded-2xl border border-white/15 bg-slate-950/84 p-2 shadow-2xl backdrop-blur-xl md:p-2.5">
          {/* Compact Brand Bar */}
          <div className="relative flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-2">
              <Mountain className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate text-xs font-extrabold tracking-tight text-white">
                Mt. Woodson 3D Atlas
              </span>
              <span className="hidden shrink-0 whitespace-nowrap sm:inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                {dataset.meta.areaCount} areas • {dataset.meta.routeCount} climbs
              </span>
            </div>
            <div ref={menu3dRef} className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMobileTopExpanded((v) => !v);
                  setShow3dMenu(false);
                }}
                aria-expanded={mobileTopExpanded}
                className={`md:hidden inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${
                  mobileTopExpanded || activeFilterCount > 0
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                {mobileTopExpanded ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <Search className="h-3 w-3" />
                )}
                <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Search'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShow3dMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                <Box className="h-3 w-3 text-cyan-300" />
                <span>
                  <span className="hidden sm:inline">3D Rocks</span>
                  <span className="sm:hidden">3D</span> ({ROCK_MODELS.length})
                </span>
              </button>
              {(selectedArea || selectedPoi) && (
                <button
                  type="button"
                  onClick={handleOverview}
                  className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/30"
                >
                  Overview
                </button>
              )}

              {show3dMenu && (
                <div className="absolute right-0 top-8 z-40 w-64 rounded-2xl border border-cyan-400/35 bg-slate-950/95 p-2 shadow-2xl backdrop-blur-xl">
                  <div className="mb-1.5 flex items-center justify-between px-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    <span>Sample 3D Rock Replicas</span>
                    <button
                      type="button"
                      onClick={() => setShow3dMenu(false)}
                      className="rounded p-0.5 text-slate-400 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex flex-col gap-1">
                    {ROCK_MODELS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setShow3dMenu(false);
                          handleSelectArea(m.areaId);
                          setActive3dModel({ modelId: m.id });
                        }}
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/75 px-2.5 py-2 text-left transition hover:border-cyan-400/50 hover:bg-cyan-500/10"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {m.title}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {m.areaName} • {m.routes.length} routes
                          </div>
                        </div>
                        <Box className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className={`${mobileTopExpanded ? 'mt-2 block' : 'hidden'} md:mt-2 md:block`}>
            <FilterBar
              filters={filters}
              onSearchChange={setSearch}
              onToggleType={toggleTypeFilter}
              onGradeBracketChange={setGradeBracket}
              onMinStarsChange={setMinStars}
              onToggleOnlySaved={() => setOnlySaved(!filters.onlySaved)}
              onReset={resetFilters}
            />

            <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-slate-400">
              <span>
                View:{' '}
                <strong className="text-amber-300">
                  {zoomInfo.showingRoutes ? 'Individual Routes' : 'Area Overview'}
                </strong>{' '}
                (z{zoomInfo.zoom.toFixed(1)})
              </span>
              <span>
                {zoomInfo.showingRoutes
                  ? 'Tap any route pin for beta'
                  : 'Select an area to view its route pins'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* GPS Status Toast */}
      {gpsStatusMsg && (
        <div
          className={`pointer-events-none fixed left-1/2 z-40 -translate-x-1/2 rounded-full border border-sky-400/40 bg-slate-950/90 px-4 py-1.5 text-xs font-medium text-sky-200 shadow-2xl backdrop-blur-xl md:top-6 ${
            mobileTopExpanded ? 'top-52' : 'top-16'
          }`}
        >
          {gpsStatusMsg}
        </div>
      )}

      {/* Right Floating 3D Control Stack */}
      <div
        className={`pointer-events-auto absolute right-3 z-20 flex flex-col gap-1.5 transition-[top] duration-200 md:top-4 md:gap-2 ${
          mobileTopExpanded ? 'top-[212px]' : 'top-[64px]'
        }`}
      >
        <button
          type="button"
          onClick={handleOverview}
          title="Reset to Mountain Overview"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-950/82 text-slate-200 shadow-lg backdrop-blur-xl hover:border-amber-400/50 hover:text-amber-300 md:h-10 md:w-10"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={toggleGpsTracking}
          title={gpsTracking ? 'Stop GPS Location' : 'Locate Me (Live GPS)'}
          className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg backdrop-blur-xl transition md:h-10 md:w-10 ${
            gpsTracking
              ? 'border-sky-400 bg-sky-500/25 text-sky-300'
              : 'border-white/15 bg-slate-950/82 text-slate-200 hover:border-sky-400/50 hover:text-sky-300'
          }`}
        >
          <LocateFixed className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => issueCamera({ type: 'toggleTilt' })}
          title="Toggle 3D Tilt / 2D Top-Down"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-950/82 text-slate-200 shadow-lg backdrop-blur-xl hover:border-amber-400/50 hover:text-amber-300 md:h-10 md:w-10"
        >
          <Mountain className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => issueCamera({ type: 'resetNorth' })}
          title="Reset North Bearing"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-950/82 text-slate-200 shadow-lg backdrop-blur-xl hover:border-amber-400/50 hover:text-amber-300 md:h-10 md:w-10"
        >
          <Compass
            ref={compassIconRef}
            className="h-4 w-4 transition-transform duration-150"
            style={{ transform: 'rotate(22deg)' }}
          />
        </button>
        <button
          type="button"
          onClick={() =>
            setBasemapMode((m) =>
              m === 'satellite' ? 'hybrid' : m === 'hybrid' ? 'topo' : 'satellite'
            )
          }
          title={`Basemap: ${basemapMode}`}
          className="flex h-9 w-9 flex-col items-center justify-center rounded-xl border border-white/15 bg-slate-950/82 text-slate-200 shadow-lg backdrop-blur-xl hover:border-amber-400/50 hover:text-amber-300 md:h-10 md:w-10"
        >
          <Layers className="h-4 w-4" />
          <span className="text-[8px] font-bold uppercase">{basemapMode.slice(0, 3)}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowTrailsAndParking((v) => !v)}
          title="Toggle Trails & Parking Pins"
          className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg backdrop-blur-xl transition md:h-10 md:w-10 ${
            showTrailsAndParking
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
              : 'border-white/15 bg-slate-950/82 text-slate-400 hover:border-white/30'
          }`}
        >
          <Footprints className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setAutoOrbit((v) => !v)}
          title="Toggle 3D Auto-Orbit"
          className={`flex h-9 w-9 items-center justify-center rounded-xl border shadow-lg backdrop-blur-xl transition md:h-10 md:w-10 ${
            autoOrbit
              ? 'border-amber-400 bg-amber-500/25 text-amber-300'
              : 'border-white/15 bg-slate-950/82 text-slate-200 hover:border-amber-400/50'
          }`}
        >
          <Orbit className="h-4 w-4" />
        </button>
      </div>

      {/* Desktop Left Glass Drawer */}
      <div className="hidden md:block">
        {!desktopDrawerOpen ? (
          <button
            type="button"
            onClick={() => setDesktopDrawerOpen(true)}
            className="absolute left-4 top-[200px] z-20 flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/85 px-3 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-xl hover:border-amber-400/50"
          >
            <PanelLeftOpen className="h-4 w-4 text-amber-400" />
            Show Climb List ({filteredAreas.length})
          </button>
        ) : (
          <aside className="absolute bottom-4 left-4 top-[200px] z-20 flex w-[380px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-950/84 shadow-2xl backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setDesktopDrawerOpen(false)}
              title="Collapse drawer"
              className="absolute right-10 top-3 z-10 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
            {drawerContent}
          </aside>
        )}
      </div>

      {/* Mobile App-Style Touch-Draggable 3-Detent Bottom Sheet */}
      <div
        className={`md:hidden absolute z-30 flex flex-col bg-slate-950/92 backdrop-blur-2xl transition-all duration-300 ${
          mobileDetent === 'peek'
            ? 'inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] rounded-2xl border border-white/15 shadow-2xl'
            : 'inset-x-0 bottom-0 rounded-t-3xl border-t border-white/15 shadow-[0_-12px_40px_rgba(0,0,0,0.75)] safe-pb'
        } ${mobileSheetHeight}`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={cycleMobileDetent}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              cycleMobileDetent();
            }
          }}
          onTouchStart={handleHandleTouchStart}
          onTouchEnd={handleHandleTouchEnd}
          className="flex w-full cursor-pointer flex-col items-center gap-1 pt-2 pb-2 touch-none"
        >
          <span className="h-1 w-10 rounded-full bg-slate-600" />
          <div className="flex w-full items-center justify-between gap-2 px-3.5 text-xs text-slate-300">
            <span className="truncate font-semibold">
              {selectedRoute
                ? `${selectedRoute.name} (${selectedRoute.grade})`
                : selectedPoi
                ? selectedPoi.name
                : selectedArea
                ? `${selectedArea.name} • ${areaRoutes.length} routes`
                : `${filteredAreas.length} Areas • ${filteredRoutes.length} Climbs`}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {mobileDetent === 'peek' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMobileDetent('half');
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                >
                  Browse <ChevronUp className="h-3.5 w-3.5" />
                </button>
              )}
              {mobileDetent === 'half' && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMobileDetent('full');
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                  >
                    Expand <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMobileDetent('peek');
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-white/20"
                  >
                    Hide <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              {mobileDetent === 'full' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMobileDetent('peek');
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 hover:bg-white/20"
                >
                  Minimize <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {mobileDetent !== 'peek' && (
          <div className="flex-1 overflow-hidden border-t border-white/5">{drawerContent}</div>
        )}
      </div>

      {/* Lazy-Loaded 3D Rock Replica Modal */}
      {active3dModel && (() => {
        const model = getRockModelById(active3dModel.modelId);
        if (!model) return null;
        return (
          <Suspense fallback={null}>
            <RockViewerModal
              model={model}
              initialRouteId={active3dModel.initialRouteId}
              siblingModels={getRockModelsForArea(model.areaId)}
              onSelectModel={(modelId) => setActive3dModel({ modelId })}
              onClose={() => setActive3dModel(null)}
            />
          </Suspense>
        );
      })()}
    </div>
  );
}

export default App;
