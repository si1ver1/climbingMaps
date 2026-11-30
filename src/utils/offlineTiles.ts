import { AWS_TERRARIUM_TILES, ESRI_SATELLITE_TILES } from './mapTiles';

export const OFFLINE_TILE_CACHE = 'woodson-map-tiles-v1';

// Core Mount Woodson climbing corridor bounding box
const WOODSON_OFFLINE_BOUNDS = {
  minLat: 32.99,
  maxLat: 33.016,
  minLng: -116.992,
  maxLng: -116.952,
};

function lngToTileX(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
      Math.pow(2, z)
  );
}

function buildTileUrlList(): string[] {
  const urls: string[] = [];
  const addLayer = (template: string, zooms: number[]) => {
    for (const z of zooms) {
      const xMin = lngToTileX(WOODSON_OFFLINE_BOUNDS.minLng, z);
      const xMax = lngToTileX(WOODSON_OFFLINE_BOUNDS.maxLng, z);
      const yMin = latToTileY(WOODSON_OFFLINE_BOUNDS.maxLat, z);
      const yMax = latToTileY(WOODSON_OFFLINE_BOUNDS.minLat, z);
      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          urls.push(
            template
              .replace('{z}', String(z))
              .replace('{x}', String(x))
              .replace('{y}', String(y))
          );
        }
      }
    }
  };

  addLayer(ESRI_SATELLITE_TILES, [14, 15, 16]);
  addLayer(AWS_TERRARIUM_TILES, [14, 15]);
  return urls;
}

export async function getCachedTileCount(): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  const cache = await caches.open(OFFLINE_TILE_CACHE);
  const keys = await cache.keys();
  return keys.length;
}

export async function clearCachedTiles(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(OFFLINE_TILE_CACHE);
}

export async function precacheWoodsonTiles(
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<{ total: number; cached: number }> {
  if (typeof caches === 'undefined') {
    return { total: 0, cached: 0 };
  }
  const cache = await caches.open(OFFLINE_TILE_CACHE);
  const urls = buildTileUrlList();
  const total = urls.length;
  let done = 0;
  let cursor = 0;

  onProgress(0, total);

  const worker = async () => {
    while (cursor < total) {
      if (signal?.aborted) return;
      const idx = cursor++;
      const url = urls[idx];
      try {
        const existing = await cache.match(url);
        if (!existing) {
          const res = await fetch(url, { mode: 'cors', signal });
          if (res.ok) {
            await cache.put(url, res);
          }
        }
      } catch {
        // Fallback for servers without CORS headers or transient network drops
        if (!signal?.aborted) {
          try {
            const opaque = await fetch(url, { mode: 'no-cors', signal });
            if (opaque.type === 'opaque') {
              await cache.put(url, opaque);
            }
          } catch {
            // Skip failed tile
          }
        }
      } finally {
        done++;
        onProgress(done, total);
      }
    }
  };

  const concurrency = Math.min(6, Math.max(1, total));
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const cached = await getCachedTileCount();
  return { total, cached };
}
