# Mt. Woodson 3D Climbing Atlas

An interactive, responsive 3D rock climbing map and photogrammetry boulder viewer for **Mount Woodson, California**, designed for both desktop planning and mobile offline PWA use.

**Live Site (GitHub Pages):** https://si1ver1.github.io/climbingMaps/

## Features

### Interactive 3D Terrain Map
- **53 climbing areas**, **821 routes**, **99 trails & approach paths**, and **9 trailhead/parking POIs** compiled for Mount Woodson.
- Full-bleed WebGL 3D terrain powered by **MapLibre GL JS v5** with zero-API-key open map layers:
  - **ESRI World Imagery** satellite tiles
  - **AWS Mapzen Terrarium DEM** 3D elevation terrain
  - **USGS National Map Topo** overlay / hybrid mode
- Distinct GPU-rendered area shields, discipline-colored route pins (shown cleanly when an area is selected), trailhead/parking badges, live GPS tracking with distance calculations & **Nearest** sorting, shareable `?area=&route=&rock=` deep links, compass reset, auto-orbit, and camera angle preservation when zooming into areas.

### Filtering & Personal Logbook
- Filter by climbing discipline (`Boulder`, `TR`, `Sport`, `Trad`, `Aid`), grade bracket, minimum star rating, saved status, and keyword search.
- Persistent browser `localStorage` support for favorites, ticked sends, and personal route notes, plus **Backup / Restore JSON** export & import.

### Close-Up 3D Rock Replica Viewer
- Lazy-loaded **Three.js** PBR 3D viewer (`RoomEnvironment` lighting, anisotropic textures, dynamic shadows).
- Includes 3 CC0 2K photogrammetry sample boulders from Poly Haven (mapped to *Robbins Boulder*, *The Goblin Prow*, and *Out of Sight Fin*).
- **2D Topo Line Overlays**: Surface-snapped flat screen-space lines (`Line2`) with thick white/dark outlines on the active selection, direct line clicking, and clickable route labels anchored at the bottom of each line.
- **Scale Reference, Sun Angle & Auto-Rotate**: Toggle a proportional 5'10" climber & crashpad silhouette for scale, preview morning-to-evening light across steep faces, or press `Escape` to close.
- **3D Topo Authoring & Custom `.glb` / `.gltf` Scans**: Drag and drop your own Mount Woodson photogrammetry scans onto the viewport, plot holds in Draw Mode, capture the camera angle, and copy a ready-to-paste `RockRouteOverlay` JSON snippet.

### Mobile & Offline PWA
- Touch-draggable 3-detent mobile bottom sheet alongside a collapsible desktop HUD drawer.
- Installable web app manifest, app-shell caching, and an **Offline Map** tile downloader for caching Mount Woodson satellite & DEM terrain tiles before losing trail reception.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Lucide Icons
- **3D Mapping:** MapLibre GL JS v5
- **3D Rock Viewer:** Three.js (`GLTFLoader`, `DRACOLoader`, `Line2`, `OrbitControls`, `RoomEnvironment`)

## Local Development

```bash
npm install
npm run dev
```

Build and preview the production bundle locally:

```bash
npm run build
npm run preview
```

> By default, production builds use `/climbingMaps/` as the Vite base path for GitHub Pages. To build for a root domain (`/`), set `VITE_BASE_PATH=/` before running `npm run build`.

## Data & Sample Model Scripts

Python scripts in `scripts/` document how the dataset and CC0 sample models were assembled:
- `scripts/fetch_woodson_data.py` — compiles climbing areas, routes, and trails into `src/data/woodson.json`
- `scripts/enrich_kml_routes.py` — enriches route GPS coordinates using the Mount Woodson My Map KML
- `scripts/fetch_sample_rocks.py` — downloads the 2K CC0 Poly Haven glTF boulder models into `public/models/`

### Compressing Real Photogrammetry `.glb` Scans
Before committing new Mount Woodson boulder scans to GitHub Pages, optimize geometry and textures with `gltf-transform` (typically cuts file sizes by 70–85%):

```bash
npx @gltf-transform/cli optimize raw-scan.glb compressed-scan.glb --compress draco --texture-compress webp --texture-size 2048
```

## GitHub Pages Deployment

This repository includes an automated workflow at `.github/workflows/deploy.yml` that builds and publishes `./dist` whenever changes are pushed to `main`.

To enable hosting on your repository:
1. Open your GitHub repository **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or manually run the **Deploy to GitHub Pages** workflow from the **Actions** tab).

Your site will be live at https://si1ver1.github.io/climbingMaps/.

## Credits & Attribution

- Route & area metadata: Mountain Project Mount Woodson index and the Mount Woodson climbing Google My Map
- Sample 3D rock photogrammetry scans: [Poly Haven](https://polyhaven.com/) (CC0)
- Map imagery, elevation & topo layers: ESRI World Imagery, AWS Terrain Tiles (Mapzen Terrarium), and USGS The National Map
