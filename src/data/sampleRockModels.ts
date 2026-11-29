export type ProceduralBoulderPreset = 'robbins' | 'goblin' | 'out-of-sight';

export interface RockRouteOverlay {
  routeId: string;
  name: string;
  grade: string;
  type: 'Boulder' | 'Trad' | 'TR' | 'Sport';
  color: string;
  description: string;
  /** Camera position in spherical coords around boulder center: [azimuthDeg, elevationDeg, distance] */
  cameraAngle: [number, number, number];
  /** Normalized 3D ray directions from boulder core to guide surface-snapped tube points */
  guideDirs: [number, number, number][];
}

export interface RockModelEntry {
  id: string;
  areaId: string;
  areaName: string;
  title: string;
  preset: ProceduralBoulderPreset;
  glbUrl?: string;
  heightFt: string;
  aspectNote: string;
  captureNote: string;
  routes: RockRouteOverlay[];
}

export const ROCK_MODELS: RockModelEntry[] = [
  {
    id: 'robbins-boulder-model',
    areaId: 'robbins-boulder',
    areaName: 'Robbins Boulder',
    title: 'Robbins Boulder',
    preset: 'robbins',
    glbUrl: `${import.meta.env.BASE_URL}models/namaqualand_boulder_02/namaqualand_boulder_02_2k.gltf`,
    heightFt: '24 ft',
    aspectNote: 'West / South-West granite faces • Afternoon sun',
    captureNote: 'Real CC0 2K photogrammetry rock scan (Poly Haven) — drop your own Mt. Woodson .glb scan anytime',
    routes: [
      {
        routeId: 'mp-robbins-boulder-robbins-crack-169',
        name: 'Robbins Crack',
        grade: '5.10a',
        type: 'Trad',
        color: '#f59e0b',
        description: 'Classic Mount Woodson finger-to-hand splitter straight up the central granite seam.',
        cameraAngle: [10, 18, 5.2],
        guideDirs: [
          [-0.08, -0.78, 0.95],
          [-0.05, -0.4, 1.0],
          [-0.02, 0.0, 1.0],
          [0.02, 0.42, 0.96],
          [0.04, 0.8, 0.85],
          [0.02, 1.05, 0.45],
        ],
      },
      {
        routeId: 'mp-robbins-boulder-open-project-the-rail-project-166',
        name: 'The Rail Project',
        grade: 'V7',
        type: 'Boulder',
        color: '#10b981',
        description: 'Low sit start into diagonal crimpy granite rail traversing the steep right prow.',
        cameraAngle: [52, 14, 5.1],
        guideDirs: [
          [0.45, -0.82, 0.8],
          [0.62, -0.48, 0.72],
          [0.78, -0.1, 0.65],
          [0.82, 0.28, 0.52],
          [0.72, 0.68, 0.35],
          [0.48, 0.98, 0.15],
        ],
      },
      {
        routeId: 'kml-robbins-boulder-triple-cracks-8-289',
        name: 'Triple Cracks',
        grade: '5.5-',
        type: 'TR',
        color: '#38bdf8',
        description: 'Moderate slabby cracks on the left side of the formation, great warm-up line.',
        cameraAngle: [-42, 22, 5.3],
        guideDirs: [
          [-0.75, -0.78, 0.7],
          [-0.78, -0.4, 0.68],
          [-0.72, 0.05, 0.65],
          [-0.64, 0.48, 0.6],
          [-0.48, 0.88, 0.42],
        ],
      },
    ],
  },
  {
    id: 'goblin-boulder-model',
    areaId: 'the-goblin-boulders',
    areaName: 'The Goblin Boulders',
    title: 'The Goblin Prow',
    preset: 'goblin',
    glbUrl: `${import.meta.env.BASE_URL}models/boulder_01/boulder_01_2k.gltf`,
    heightFt: '15 ft',
    aspectNote: 'North-West overhang • Shaded most of the morning',
    captureNote: 'Real CC0 2K photogrammetry rock scan (Poly Haven) — drop your own Mt. Woodson .glb scan anytime',
    routes: [
      {
        routeId: 'mp-the-goblin-boulders-goblin-the-25',
        name: 'The Goblin',
        grade: 'V2',
        type: 'Boulder',
        color: '#10b981',
        description: 'Iconic overhanging jug-haul to classic rounded granite sloper topout.',
        cameraAngle: [12, 16, 4.9],
        guideDirs: [
          [0.0, -0.75, 0.65],
          [0.02, -0.42, 0.78],
          [0.04, -0.05, 0.96],
          [0.03, 0.35, 1.05],
          [0.02, 0.75, 0.82],
          [0.0, 1.0, 0.35],
        ],
      },
      {
        routeId: 'mp-the-goblin-boulders-goblout-26',
        name: 'Goblout',
        grade: 'V3',
        type: 'Boulder',
        color: '#f59e0b',
        description: 'Steeper left lip variation pulling around the blunt granite bulge.',
        cameraAngle: [-38, 16, 5.0],
        guideDirs: [
          [-0.52, -0.76, 0.62],
          [-0.65, -0.42, 0.72],
          [-0.72, 0.0, 0.8],
          [-0.62, 0.42, 0.78],
          [-0.45, 0.82, 0.55],
          [-0.2, 1.0, 0.25],
        ],
      },
      {
        routeId: 'kml-the-goblin-boulders-overhanging-buckets-to-sloper-topout-368',
        name: 'Overhanging Buckets to Sloper Topout',
        grade: 'V1',
        type: 'Boulder',
        color: '#38bdf8',
        description: 'Fun positive buckets on the right overhang leading to a mantle finish.',
        cameraAngle: [50, 20, 5.0],
        guideDirs: [
          [0.65, -0.75, 0.62],
          [0.72, -0.35, 0.68],
          [0.74, 0.1, 0.66],
          [0.64, 0.52, 0.58],
          [0.42, 0.88, 0.35],
        ],
      },
    ],
  },
  {
    id: 'out-of-sight-model',
    areaId: 'out-of-sight-boulder-area',
    areaName: 'Out of Sight Boulder Area',
    title: 'Out of Sight Fin',
    preset: 'out-of-sight',
    glbUrl: `${import.meta.env.BASE_URL}models/namaqualand_boulder_05/namaqualand_boulder_05_2k.gltf`,
    heightFt: '28 ft',
    aspectNote: 'South-East granite fin • Great winter morning sun',
    captureNote: 'Real CC0 2K photogrammetry rock scan (Poly Haven) — drop your own Mt. Woodson .glb scan anytime',
    routes: [
      {
        routeId: 'mp-out-of-sight-boulder-area-out-of-sight-111',
        name: 'Out of Sight',
        grade: '5.9',
        type: 'Trad',
        color: '#f59e0b',
        description: 'Four-star Mount Woodson classic crack & face line sweeping up the clean granite wall.',
        cameraAngle: [-8, 18, 5.4],
        guideDirs: [
          [-0.18, -0.82, 0.85],
          [-0.12, -0.42, 0.9],
          [-0.06, 0.0, 0.92],
          [0.02, 0.44, 0.88],
          [0.08, 0.85, 0.72],
          [0.05, 1.08, 0.3],
        ],
      },
      {
        routeId: 'mp-out-of-sight-boulder-area-arete-toi-109',
        name: 'Arete-Toi',
        grade: '5.10',
        type: 'TR',
        color: '#38bdf8',
        description: 'Technical balance & crystal-pinching up the sharp right granite arête.',
        cameraAngle: [48, 20, 5.3],
        guideDirs: [
          [0.68, -0.8, 0.68],
          [0.72, -0.4, 0.66],
          [0.74, 0.05, 0.62],
          [0.68, 0.48, 0.56],
          [0.52, 0.88, 0.38],
        ],
      },
      {
        routeId: 'mp-out-of-sight-boulder-area-fake-phantom-crack-110',
        name: 'Fake Phantom Crack',
        grade: '5.8',
        type: 'Trad',
        color: '#10b981',
        description: 'Clean left seam with solid jams and steep slabby footwork.',
        cameraAngle: [-46, 20, 5.3],
        guideDirs: [
          [-0.66, -0.8, 0.65],
          [-0.7, -0.42, 0.66],
          [-0.68, 0.02, 0.64],
          [-0.58, 0.46, 0.58],
          [-0.4, 0.86, 0.4],
        ],
      },
    ],
  },
];

export const HAS_3D_MODEL_AREA_IDS = new Set(ROCK_MODELS.map((m) => m.areaId));

export const HAS_3D_MODEL_ROUTE_IDS = new Set([
  ...ROCK_MODELS.flatMap((m) => m.routes.map((r) => r.routeId)),
  'kml-the-goblin-boulders-the-goblin-204',
]);

export function getRockModelById(modelId: string): RockModelEntry | undefined {
  return ROCK_MODELS.find((m) => m.id === modelId);
}

export function getRockModelForArea(areaId: string): RockModelEntry | undefined {
  return ROCK_MODELS.find((m) => m.areaId === areaId);
}

export function getRockModelForRoute(
  routeId: string,
  areaId: string
): RockModelEntry | undefined {
  const byRoute = ROCK_MODELS.find((m) =>
    m.routes.some((r) => r.routeId === routeId)
  );
  if (byRoute) return byRoute;
  if (routeId === 'kml-the-goblin-boulders-the-goblin-204') {
    return ROCK_MODELS.find((m) => m.areaId === 'the-goblin-boulders');
  }
  return getRockModelForArea(areaId);
}
