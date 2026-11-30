import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type {
  ClimbingArea,
  PointOfInterest,
  RouteWithDisplayCoords,
  TrailLine,
} from '../types/climbing';
import {
  buildWoodsonMapStyle,
  WOODSON_DEFAULT_VIEW,
  type BasemapMode,
} from '../utils/mapTiles';
import { ALL_CLIMB_TYPES, getPrimaryColor } from '../utils/grades';
import { registerMapIcons } from '../utils/mapIcons';
import {
  HAS_3D_MODEL_AREA_IDS,
  HAS_3D_MODEL_ROUTE_IDS,
} from '../data/sampleRockModels';

export interface MapCameraCommand {
  nonce: number;
  type: 'overview' | 'area' | 'route' | 'point' | 'toggleTilt' | 'resetNorth';
  lat?: number;
  lng?: number;
  zoom?: number;
  pitch?: number;
  bounds?: [[number, number], [number, number]];
  padding?: { top: number; bottom: number; left: number; right: number };
  offset?: [number, number];
}

export interface UserGpsLocation {
  lat: number;
  lng: number;
  accuracy?: number;
}

interface WoodsonMapLibreProps {
  areas: ClimbingArea[];
  routes: RouteWithDisplayCoords[];
  trails: TrailLine[];
  pointsOfInterest: PointOfInterest[];
  selectedAreaId: string | null;
  selectedRouteId: string | null;
  basemapMode: BasemapMode;
  autoOrbit?: boolean;
  showTrailsAndParking?: boolean;
  userLocation?: UserGpsLocation | null;
  cameraCommand?: MapCameraCommand | null;
  onSelectArea: (areaId: string) => void;
  onSelectRoute: (routeId: string) => void;
  onSelectPoi?: (poi: PointOfInterest) => void;
  onZoomChange?: (zoom: number, showingRoutes: boolean) => void;
  onBearingChange?: (bearing: number) => void;
  onMapInteract?: () => void;
}

const INTERACTIVE_LAYERS = [
  'routes-circle',
  'routes-label',
  'pois-icon',
  'pois-label',
  'areas-icon',
  'areas-label',
] as const;

export function WoodsonMapLibre({
  areas,
  routes,
  trails,
  pointsOfInterest,
  selectedAreaId,
  selectedRouteId,
  basemapMode,
  autoOrbit = false,
  showTrailsAndParking = true,
  userLocation = null,
  cameraCommand,
  onSelectArea,
  onSelectRoute,
  onSelectPoi,
  onZoomChange,
  onBearingChange,
  onMapInteract,
}: WoodsonMapLibreProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const orbitFrameRef = useRef<number | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Refs to avoid stale closures and prevent zoom/rotate from causing React re-renders
  const onSelectAreaRef = useRef(onSelectArea);
  onSelectAreaRef.current = onSelectArea;
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;
  const onSelectPoiRef = useRef(onSelectPoi);
  onSelectPoiRef.current = onSelectPoi;
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  const onBearingChangeRef = useRef(onBearingChange);
  onBearingChangeRef.current = onBearingChange;
  const onMapInteractRef = useRef(onMapInteract);
  onMapInteractRef.current = onMapInteract;
  const selectedAreaIdRef = useRef(selectedAreaId);
  selectedAreaIdRef.current = selectedAreaId;
  const poisRef = useRef(pointsOfInterest);
  poisRef.current = pointsOfInterest;
  const lastShowRoutesRef = useRef<boolean | null>(null);
  const hoveredRef = useRef<{ source: string; id: string | number } | null>(null);
  const lastExecutedCameraNonceRef = useRef<number | null>(null);

  // Build GeoJSON FeatureCollections cleanly only when data/selection changes
  const areasGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: areas.map((a) => {
        const primaryType = ALL_CLIMB_TYPES.find(
          (t) => a.typesSummary[t] > 0
        );
        const primaryColor = getPrimaryColor(primaryType ? [primaryType] : ['Boulder']);
        return {
          type: 'Feature',
          id: a.id,
          properties: {
            id: a.id,
            name: a.name,
            routeCount: a.routeCount,
            label: `${a.name} (${a.routeCount})`,
            primaryColor,
            isSelected: a.id === selectedAreaId,
            has3dModel: HAS_3D_MODEL_AREA_IDS.has(a.id),
          },
          geometry: { type: 'Point', coordinates: [a.lng, a.lat] },
        };
      }),
    }),
    [areas, selectedAreaId]
  );

  const routesGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: routes.map((r) => ({
        type: 'Feature',
        id: r.id,
        properties: {
          id: r.id,
          name: r.name,
          areaId: r.areaId,
          grade: r.grade,
          stars: r.stars,
          color: getPrimaryColor(r.types),
          isClassic: r.stars >= 3,
          isSelected: r.id === selectedRouteId,
          has3dModel: HAS_3D_MODEL_ROUTE_IDS.has(r.id),
        },
        geometry: { type: 'Point', coordinates: [r.displayLng, r.displayLat] },
      })),
    }),
    [routes, selectedRouteId]
  );

  const poisGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: pointsOfInterest.map((p) => ({
        type: 'Feature',
        id: p.id,
        properties: {
          id: p.id,
          name: p.name,
          shortName: p.name.replace(/^Parking\s*/i, ''),
          badge: p.category === 'parking' ? 'P' : 'TH',
        },
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      })),
    }),
    [pointsOfInterest]
  );

  const userGpsGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: userLocation
        ? [
            {
              type: 'Feature',
              id: 'user-gps',
              properties: {},
              geometry: {
                type: 'Point',
                coordinates: [userLocation.lng, userLocation.lat],
              },
            },
          ]
        : [],
    }),
    [userLocation]
  );

  // Sync route/area layer visibility & filters directly on MapLibre without React state churn
  const syncModeLayers = (map: maplibregl.Map, zoom: number, areaId: string | null) => {
    const showRoutes = Boolean(areaId);
    const vis = showRoutes ? 'visible' : 'none';
    const filterExpr: maplibregl.FilterSpecification | null = areaId
      ? ['==', ['get', 'areaId'], areaId]
      : null;

    for (const layerId of ['routes-halo', 'routes-circle', 'routes-label']) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', vis);
        map.setFilter(layerId, filterExpr);
      }
    }

    if (map.getLayer('areas-hover-ring')) {
      map.setPaintProperty('areas-hover-ring', 'circle-opacity', [
        'case',
        ['get', 'isSelected'],
        0,
        ['boolean', ['feature-state', 'hover'], false],
        0.35,
        0,
      ]);
    }

    if (map.getLayer('areas-icon')) {
      map.setPaintProperty(
        'areas-icon',
        'icon-opacity',
        showRoutes ? ['case', ['get', 'isSelected'], 0, 0.72] : 1.0
      );
    }

    if (map.getLayer('areas-label')) {
      if (showRoutes) {
        map.setPaintProperty('areas-label', 'text-opacity', [
          'case',
          ['get', 'isSelected'],
          0.35,
          0.58,
        ]);
        map.setPaintProperty('areas-label', 'text-color', [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          '#fbbf24',
          '#cbd5e1',
        ]);
        map.setLayoutProperty('areas-label', 'text-size', [
          'case',
          ['get', 'isSelected'],
          11.5,
          10,
        ]);
      } else {
        map.setPaintProperty('areas-label', 'text-opacity', 1.0);
        map.setPaintProperty('areas-label', 'text-color', [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          '#fbbf24',
          '#fef3c7',
        ]);
        map.setLayoutProperty('areas-label', 'text-size', 11.5);
      }
    }

    if (lastShowRoutesRef.current !== showRoutes) {
      lastShowRoutesRef.current = showRoutes;
      onZoomChangeRef.current?.(zoom, showRoutes);
    }
  };

  // Initialize MapLibre GPU 3D instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = new maplibregl.Map({
      container: el,
      style: buildWoodsonMapStyle(basemapMode),
      center: WOODSON_DEFAULT_VIEW.center,
      zoom: WOODSON_DEFAULT_VIEW.zoom,
      pitch: WOODSON_DEFAULT_VIEW.pitch,
      bearing: WOODSON_DEFAULT_VIEW.bearing,
      maxPitch: 80,
      minZoom: 11.5,
      maxZoom: 19,
      fadeDuration: 120,
      maxTileCacheSize: 80,
      attributionControl: { compact: true },
      aroundCenter: false,
      rotateDegreesPerPixelMoved: 0.45,
    } as maplibregl.MapOptions & {
      aroundCenter?: boolean;
      rotateDegreesPerPixelMoved?: number;
    });

    map.on('load', () => {
      registerMapIcons(map);

      // 1. Trails Sources & Layers
      const mainRoadFeatures = trails
        .filter((t) => t.category === 'Main Road')
        .map((t) => ({
          type: 'Feature' as const,
          properties: { id: t.id, name: t.name },
          geometry: { type: 'LineString' as const, coordinates: t.coordinates },
        }));

      const approachFeatures = trails
        .filter((t) => t.category !== 'Main Road')
        .map((t) => ({
          type: 'Feature' as const,
          properties: { id: t.id, name: t.name },
          geometry: { type: 'LineString' as const, coordinates: t.coordinates },
        }));

      map.addSource('woodson-main-roads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: mainRoadFeatures },
      });
      map.addSource('woodson-approach-trails', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: approachFeatures },
      });

      const trailVis = showTrailsAndParking ? 'visible' : 'none';

      map.addLayer({
        id: 'woodson-main-roads-casing',
        type: 'line',
        source: 'woodson-main-roads',
        layout: { 'line-join': 'round', 'line-cap': 'round', visibility: trailVis },
        paint: { 'line-color': '#090d16', 'line-width': 5, 'line-opacity': 0.75 },
      });

      map.addLayer({
        id: 'woodson-main-roads-line',
        type: 'line',
        source: 'woodson-main-roads',
        layout: { 'line-join': 'round', 'line-cap': 'round', visibility: trailVis },
        paint: { 'line-color': '#fbbf24', 'line-width': 2.4, 'line-opacity': 0.92 },
      });

      map.addLayer({
        id: 'woodson-approach-trails-line',
        type: 'line',
        source: 'woodson-approach-trails',
        minzoom: 14.0,
        layout: { 'line-join': 'round', 'line-cap': 'round', visibility: trailVis },
        paint: {
          'line-color': '#fcd34d',
          'line-width': 1.5,
          'line-dasharray': [2, 2],
          'line-opacity': 0.7,
        },
      });

      // 2. Areas GeoJSON Source & GPU Layers
      map.addSource('woodson-areas', {
        type: 'geojson',
        promoteId: 'id',
        data: areasGeoJson,
      });

      map.addLayer({
        id: 'areas-hover-ring',
        type: 'circle',
        source: 'woodson-areas',
        paint: {
          'circle-radius': 18,
          'circle-color': '#fbbf24',
          'circle-opacity': [
            'case',
            ['get', 'isSelected'],
            0,
            ['boolean', ['feature-state', 'hover'], false],
            0.35,
            0,
          ],
        },
      });

      map.addLayer({
        id: 'areas-icon',
        type: 'symbol',
        source: 'woodson-areas',
        layout: {
          'icon-image': [
            'case',
            ['get', 'has3dModel'],
            'area-shield-3d',
            'area-shield',
          ],
          'icon-size': 0.92,
          'icon-allow-overlap': true,
          'icon-ignore-placement': false,
          'symbol-sort-key': ['-', 1000, ['get', 'routeCount']],
        },
        paint: {
          'icon-opacity': 1,
        },
      });

      map.addLayer({
        id: 'areas-label',
        type: 'symbol',
        source: 'woodson-areas',
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11.5,
          'text-transform': 'uppercase',
          'text-letter-spacing': 0.04,
          'text-offset': [0, -1.45],
          'text-anchor': 'bottom',
          'text-max-width': 15,
          'text-padding': 4,
          'text-allow-overlap': false,
          'symbol-sort-key': ['-', 1000, ['get', 'routeCount']],
        },
        paint: {
          'text-color': [
            'case',
            ['boolean', ['feature-state', 'hover'], false],
            '#fbbf24',
            '#fef3c7',
          ],
          'text-halo-color': '#090d16',
          'text-halo-width': 2.4,
          'text-halo-blur': 0.5,
        },
      });

      // 3. POIs (Parking & Trailheads)
      map.addSource('woodson-pois', {
        type: 'geojson',
        promoteId: 'id',
        data: poisGeoJson,
      });

      map.addLayer({
        id: 'pois-icon',
        type: 'symbol',
        source: 'woodson-pois',
        layout: {
          visibility: trailVis,
          'icon-image': 'parking-badge',
          'icon-size': 0.72,
          'icon-allow-overlap': true,
        },
      });

      map.addLayer({
        id: 'pois-label',
        type: 'symbol',
        source: 'woodson-pois',
        minzoom: 13.5,
        layout: {
          visibility: trailVis,
          'text-field': ['concat', '[', ['get', 'badge'], '] ', ['get', 'shortName']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10.5,
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#7dd3fc',
          'text-halo-color': '#090d16',
          'text-halo-width': 2,
        },
      });

      // 4. Individual Routes GeoJSON Source & GPU Layers
      map.addSource('woodson-routes', {
        type: 'geojson',
        promoteId: 'id',
        data: routesGeoJson,
      });

      map.addLayer({
        id: 'routes-halo',
        type: 'circle',
        source: 'woodson-routes',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': [
            'case',
            ['get', 'isSelected'],
            17,
            ['boolean', ['feature-state', 'hover'], false],
            16,
            13,
          ],
          'circle-color': [
            'case',
            ['get', 'has3dModel'],
            '#22d3ee',
            ['get', 'color'],
          ],
          'circle-opacity': [
            'case',
            ['get', 'isSelected'],
            0.38,
            ['boolean', ['feature-state', 'hover'], false],
            0.34,
            ['get', 'has3dModel'],
            0.28,
            0,
          ],
        },
      });

      map.addLayer({
        id: 'routes-circle',
        type: 'circle',
        source: 'woodson-routes',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': [
            'case',
            ['get', 'isSelected'],
            10,
            ['boolean', ['feature-state', 'hover'], false],
            9.5,
            ['get', 'has3dModel'],
            8,
            ['get', 'isClassic'],
            7.5,
            6.5,
          ],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': [
            'case',
            ['get', 'isSelected'],
            2.8,
            ['boolean', ['feature-state', 'hover'], false],
            2.5,
            ['get', 'has3dModel'],
            2.4,
            ['get', 'isClassic'],
            2,
            1.5,
          ],
          'circle-stroke-color': [
            'case',
            ['get', 'isSelected'],
            '#ffffff',
            ['boolean', ['feature-state', 'hover'], false],
            '#ffffff',
            ['get', 'has3dModel'],
            '#22d3ee',
            ['get', 'isClassic'],
            '#fbbf24',
            '#090d16',
          ],
        },
      });

      map.addLayer({
        id: 'routes-label',
        type: 'symbol',
        source: 'woodson-routes',
        layout: {
          visibility: 'none',
          'text-field': [
            'step',
            ['zoom'],
            [
              'case',
              ['get', 'isSelected'],
              ['concat', ['get', 'name'], ' · ', ['get', 'grade']],
              ['get', 'grade'],
            ],
            15.8,
            ['concat', ['get', 'name'], ' · ', ['get', 'grade']],
          ],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['case', ['get', 'isSelected'], 12.5, 11],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-max-width': 13,
          'text-padding': 3,
          'text-allow-overlap': false,
          'symbol-sort-key': [
            'case',
            ['get', 'isSelected'],
            0,
            ['-', 10, ['get', 'stars']],
          ],
        },
        paint: {
          'text-color': ['case', ['get', 'isSelected'], '#fde68a', '#f8fafc'],
          'text-halo-color': '#090d16',
          'text-halo-width': 2.2,
          'text-halo-blur': 0.4,
        },
      });

      // 5. Live GPS User Location GPU Dot
      map.addSource('woodson-user-gps', {
        type: 'geojson',
        data: userGpsGeoJson,
      });

      map.addLayer({
        id: 'user-gps-halo',
        type: 'circle',
        source: 'woodson-user-gps',
        paint: {
          'circle-radius': 14,
          'circle-color': '#38bdf8',
          'circle-opacity': 0.28,
        },
      });

      map.addLayer({
        id: 'user-gps-dot',
        type: 'circle',
        source: 'woodson-user-gps',
        paint: {
          'circle-radius': 6.5,
          'circle-color': '#0ea5e9',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#ffffff',
        },
      });

      syncModeLayers(map, map.getZoom(), selectedAreaIdRef.current);
      setMapReady(true);
    });

    // Unified GPU hover state with zero DOM churn
    const clearHover = () => {
      if (hoveredRef.current) {
        try {
          map.setFeatureState(hoveredRef.current, { hover: false });
        } catch {
          // ignore if source removed
        }
        hoveredRef.current = null;
      }
    };

    const getPriorityLayers = (): string[] =>
      INTERACTIVE_LAYERS.filter((id) => Boolean(map.getLayer(id)));

    map.on('mousemove', (e) => {
      const layers = getPriorityLayers();
      if (layers.length === 0) return;

      const hits = map.queryRenderedFeatures(e.point, { layers });
      if (hits.length === 0) {
        clearHover();
        map.getCanvas().style.cursor = '';
        return;
      }

      // Pick highest-priority layer match
      let topHit = hits[0];
      for (const layerId of layers) {
        const match = hits.find((h) => h.layer.id === layerId);
        if (match) {
          topHit = match;
          break;
        }
      }

      const fid = topHit.id ?? topHit.properties?.id;
      const src = topHit.source;
      if (fid !== undefined && src) {
        if (
          hoveredRef.current &&
          (hoveredRef.current.source !== src || hoveredRef.current.id !== fid)
        ) {
          clearHover();
        }
        if (!hoveredRef.current) {
          hoveredRef.current = { source: src, id: fid };
          map.setFeatureState(hoveredRef.current, { hover: true });
        }
        map.getCanvas().style.cursor = 'pointer';
      }
    });

    map.on('mouseleave', () => {
      clearHover();
      map.getCanvas().style.cursor = '';
    });

    // Single priority click handler — delegates camera movement cleanly to App cameraCommand
    map.on('click', (e) => {
      const layers = getPriorityLayers();
      if (layers.length === 0) {
        onMapInteractRef.current?.();
        return;
      }

      const hits = map.queryRenderedFeatures(e.point, { layers });
      if (hits.length === 0) {
        onMapInteractRef.current?.();
        return;
      }

      let topHit = hits[0];
      for (const layerId of layers) {
        const match = hits.find((h) => h.layer.id === layerId);
        if (match) {
          topHit = match;
          break;
        }
      }

      const lid = topHit.layer.id;
      const pid = String(topHit.properties?.id ?? topHit.id ?? '');
      if (!pid) return;

      if (lid.startsWith('routes-')) {
        onSelectRouteRef.current(pid);
      } else if (lid.startsWith('pois-')) {
        const poi = poisRef.current.find((p) => p.id === pid);
        if (poi) onSelectPoiRef.current?.(poi);
      } else if (lid.startsWith('areas-')) {
        onSelectAreaRef.current(pid);
      }
    });

    const handleZoomEnd = () => {
      const z = map.getZoom();
      const showRoutes = Boolean(selectedAreaIdRef.current);
      lastShowRoutesRef.current = showRoutes;
      onZoomChangeRef.current?.(z, showRoutes);
    };

    const handleRotate = () => {
      onBearingChangeRef.current?.(map.getBearing());
    };

    const handleDragStart = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (e.originalEvent) {
        onMapInteractRef.current?.();
      }
    };

    map.on('zoomend', handleZoomEnd);
    map.on('rotate', handleRotate);
    map.on('dragstart', handleDragStart);

    const ro = new ResizeObserver(() => {
      map.resize();
    });
    ro.observe(el);

    mapRef.current = map;

    return () => {
      if (orbitFrameRef.current) cancelAnimationFrame(orbitFrameRef.current);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push updated GeoJSON data to GPU sources only when state changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('woodson-areas') as maplibregl.GeoJSONSource | undefined)?.setData(
      areasGeoJson
    );
  }, [areasGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('woodson-routes') as maplibregl.GeoJSONSource | undefined)?.setData(
      routesGeoJson
    );
  }, [routesGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('woodson-pois') as maplibregl.GeoJSONSource | undefined)?.setData(
      poisGeoJson
    );
  }, [poisGeoJson, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource('woodson-user-gps') as maplibregl.GeoJSONSource | undefined)?.setData(
      userGpsGeoJson
    );
  }, [userGpsGeoJson, mapReady]);

  // Sync area/route visibility when selectedAreaId changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncModeLayers(map, map.getZoom(), selectedAreaId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAreaId, mapReady]);

  // Basemap mode switching
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const showSat = basemapMode === 'satellite' || basemapMode === 'hybrid';
    const showTopo = basemapMode === 'topo' || basemapMode === 'hybrid';
    const topoOpacity = basemapMode === 'hybrid' ? 0.44 : 1.0;

    if (map.getLayer('satellite-layer')) {
      map.setLayoutProperty('satellite-layer', 'visibility', showSat ? 'visible' : 'none');
    }
    if (map.getLayer('topo-layer')) {
      map.setLayoutProperty('topo-layer', 'visibility', showTopo ? 'visible' : 'none');
      map.setPaintProperty('topo-layer', 'raster-opacity', topoOpacity);
    }
  }, [basemapMode, mapReady]);

  // Trails & Parking layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const vis = showTrailsAndParking ? 'visible' : 'none';
    for (const layerId of [
      'woodson-main-roads-casing',
      'woodson-main-roads-line',
      'woodson-approach-trails-line',
      'pois-icon',
      'pois-label',
    ]) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', vis);
      }
    }
  }, [showTrailsAndParking, mapReady]);

  // Auto-orbit spin toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (!autoOrbit) {
      if (orbitFrameRef.current) {
        cancelAnimationFrame(orbitFrameRef.current);
        orbitFrameRef.current = null;
      }
      return;
    }

    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      if (mapRef.current && !mapRef.current.isMoving()) {
        mapRef.current.setBearing((mapRef.current.getBearing() + dt * 7) % 360);
      }
      orbitFrameRef.current = requestAnimationFrame(tick);
    };
    orbitFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (orbitFrameRef.current) cancelAnimationFrame(orbitFrameRef.current);
    };
  }, [autoOrbit, mapReady]);

  // Single imperative camera controller (snappy easeTo transitions, guarded until map & DEM terrain are ready)
  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !mapReady ||
      !cameraCommand ||
      lastExecutedCameraNonceRef.current === cameraCommand.nonce
    ) {
      return;
    }

    const clampOffset = (offset?: [number, number]): [number, number] | undefined => {
      if (!offset) return undefined;
      const container = map.getContainer();
      const maxX = Math.round(Math.max(240, container.clientWidth) * 0.28);
      const maxY = Math.round(Math.max(240, container.clientHeight) * 0.28);
      return [
        Math.max(-maxX, Math.min(maxX, offset[0])),
        Math.max(-maxY, Math.min(maxY, offset[1])),
      ];
    };

    const executeCamera = () => {
      if (lastExecutedCameraNonceRef.current === cameraCommand.nonce) return;
      lastExecutedCameraNonceRef.current = cameraCommand.nonce;

      if (cameraCommand.type === 'overview') {
        map.easeTo({
          center: WOODSON_DEFAULT_VIEW.center,
          zoom: WOODSON_DEFAULT_VIEW.zoom,
          pitch: WOODSON_DEFAULT_VIEW.pitch,
          bearing: WOODSON_DEFAULT_VIEW.bearing,
          duration: 750,
        });
      } else if (cameraCommand.type === 'area') {
        if (cameraCommand.bounds) {
          const container = map.getContainer();
          const w = Math.max(240, container.clientWidth);
          const h = Math.max(240, container.clientHeight);
          const raw = cameraCommand.padding ?? { top: 64, bottom: 64, left: 64, right: 64 };
          let top = Math.max(24, raw.top);
          let bottom = Math.max(24, raw.bottom);
          let left = Math.max(24, raw.left);
          let right = Math.max(24, raw.right);

          const maxHoriz = w * 0.65;
          if (left + right > maxHoriz) {
            const s = maxHoriz / (left + right);
            left = Math.max(24, Math.round(left * s));
            right = Math.max(24, Math.round(right * s));
          }

          const maxVert = h * 0.68;
          if (top + bottom > maxVert) {
            const s = maxVert / (top + bottom);
            top = Math.max(24, Math.round(top * s));
            bottom = Math.max(24, Math.round(bottom * s));
          }

          map.fitBounds(cameraCommand.bounds, {
            padding: { top, bottom, left, right },
            maxZoom: 16.8,
            bearing: map.getBearing(),
            pitch: cameraCommand.pitch ?? Math.min(map.getPitch(), 48),
            duration: 750,
          });
        } else if (cameraCommand.lat !== undefined && cameraCommand.lng !== undefined) {
          const safeOffset = clampOffset(cameraCommand.offset);
          map.easeTo({
            center: [cameraCommand.lng, cameraCommand.lat],
            zoom: Math.min(Math.max(map.getZoom(), cameraCommand.zoom ?? 16.2), 16.8),
            bearing: map.getBearing(),
            pitch: cameraCommand.pitch ?? Math.min(map.getPitch(), 48),
            ...(safeOffset ? { offset: safeOffset } : {}),
            duration: 700,
          });
        }
      } else if (
        cameraCommand.type === 'route' &&
        cameraCommand.lat !== undefined &&
        cameraCommand.lng !== undefined
      ) {
        const safeOffset = clampOffset(cameraCommand.offset);
        map.easeTo({
          center: [cameraCommand.lng, cameraCommand.lat],
          zoom: Math.min(Math.max(map.getZoom(), cameraCommand.zoom ?? 16.4), 17.0),
          pitch: cameraCommand.pitch ?? Math.min(map.getPitch(), 46),
          ...(safeOffset ? { offset: safeOffset } : {}),
          duration: 650,
        });
      } else if (
        cameraCommand.type === 'point' &&
        cameraCommand.lat !== undefined &&
        cameraCommand.lng !== undefined
      ) {
        const safeOffset = clampOffset(cameraCommand.offset);
        map.easeTo({
          center: [cameraCommand.lng, cameraCommand.lat],
          zoom: Math.min(Math.max(map.getZoom(), cameraCommand.zoom ?? 16.3), 16.8),
          pitch: cameraCommand.pitch ?? Math.min(map.getPitch(), 48),
          ...(safeOffset ? { offset: safeOffset } : {}),
          duration: 650,
        });
      } else if (cameraCommand.type === 'toggleTilt') {
        const curPitch = map.getPitch();
        map.easeTo({ pitch: curPitch > 20 ? 0 : 58, duration: 480 });
      } else if (cameraCommand.type === 'resetNorth') {
        map.easeTo({ bearing: 0, pitch: 52, duration: 500 });
      }
    };

    const targetsCoord =
      (cameraCommand.type === 'route' ||
        cameraCommand.type === 'point' ||
        (cameraCommand.type === 'area' && !cameraCommand.bounds)) &&
      cameraCommand.lat !== undefined &&
      cameraCommand.lng !== undefined;

    if (
      targetsCoord &&
      map.queryTerrainElevation([cameraCommand.lng!, cameraCommand.lat!]) === null
    ) {
      let called = false;
      const runOnce = () => {
        if (called) return;
        called = true;
        map.off('idle', runOnce);
        window.clearTimeout(timer);
        executeCamera();
      };
      const timer = window.setTimeout(runOnce, 900);
      map.once('idle', runOnce);
      return () => {
        called = true;
        map.off('idle', runOnce);
        window.clearTimeout(timer);
      };
    }

    executeCamera();
  }, [cameraCommand, mapReady]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090d16]">
      <div ref={containerRef} className="h-full w-full" />
      {!mapReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#090d16]/80 backdrop-blur-sm">
          <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-slate-900/90 px-4 py-2 text-xs font-medium text-slate-200 shadow-xl">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-amber-400" />
            Loading 3D Mount Woodson Terrain...
          </div>
        </div>
      )}
    </div>
  );
}
