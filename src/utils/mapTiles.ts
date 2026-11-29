import type { StyleSpecification } from 'maplibre-gl';

export const WOODSON_CENTER: [number, number] = [-116.9735, 33.0014];
export const WOODSON_DEFAULT_VIEW = {
  center: WOODSON_CENTER,
  zoom: 14.3,
  pitch: 56,
  bearing: -22,
};

export const AREA_TO_ROUTE_ZOOM_THRESHOLD = 15.5;

export const ESRI_SATELLITE_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

export const AWS_TERRARIUM_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const USGS_TOPO_TILES =
  'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}';

export type BasemapMode = 'satellite' | 'hybrid' | 'topo';

export function buildWoodsonMapStyle(mode: BasemapMode = 'satellite'): StyleSpecification {
  const showSat = mode === 'satellite' || mode === 'hybrid';
  const showTopo = mode === 'topo' || mode === 'hybrid';
  const topoOpacity = mode === 'hybrid' ? 0.44 : 1.0;

  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [ESRI_SATELLITE_TILES],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
      'usgs-topo': {
        type: 'raster',
        tiles: [USGS_TOPO_TILES],
        tileSize: 256,
        maxzoom: 16,
        attribution: 'Topo © USGS National Map',
      },
      'terrain-dem': {
        type: 'raster-dem',
        tiles: [AWS_TERRARIUM_TILES],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 15,
        attribution: 'Elevation © Mapzen / AWS Open Data',
      },
    },
    terrain: {
      source: 'terrain-dem',
      exaggeration: 1.25,
    },
    sky: {
      'sky-color': '#0b1424',
      'horizon-color': '#1e293b',
      'horizon-fog-blend': 0.7,
      'fog-color': '#0f172a',
      'fog-ground-blend': 0.55,
      'atmosphere-blend': 0.75,
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#090d16' },
      },
      {
        id: 'satellite-layer',
        type: 'raster',
        source: 'esri-satellite',
        layout: {
          visibility: showSat ? 'visible' : 'none',
        },
        paint: {
          'raster-opacity': 1,
        },
      },
      {
        id: 'topo-layer',
        type: 'raster',
        source: 'usgs-topo',
        layout: {
          visibility: showTopo ? 'visible' : 'none',
        },
        paint: {
          'raster-opacity': topoOpacity,
        },
      },
    ],
  };
}
