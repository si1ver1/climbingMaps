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
  /** Exact 3D surface coordinates in normalized rock space (used by Draw & Save to bypass radial raycasting) */
  points?: [number, number, number][];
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
    title: 'Robbins Crack Boulder',
    preset: 'robbins',
    glbUrl: `${import.meta.env.BASE_URL}models/robbins_crack.glb`,
    heightFt: '24 ft',
    aspectNote: 'West / South-West granite faces • Afternoon sun',
    captureNote: 'Real Mount Woodson photogrammetry scan (Robbins Boulder) — use Draw mode to plot or refine route lines',
    routes: [
      {
        routeId: 'mp-robbins-boulder-robbins-crack-169',
        name: 'Robbins Crack',
        grade: '5.10a',
        type: 'Trad',
        color: '#a855f7',
        description: 'Classic Mount Woodson finger-to-hand splitter straight up the central granite seam.',
        cameraAngle: [-72, 5, 5.1],
        guideDirs: [],
        points: [
          [0.136, 1.168, 0.601],
          [0.113, 1.958, 0.674],
          [0.041, 2.582, 0.605],
        ],
      },
    ],
  },
  {
    id: 'robbins-triple-cracks-model',
    areaId: 'robbins-boulder',
    areaName: 'Robbins Boulder',
    title: 'Triple Cracks Boulder',
    preset: 'robbins',
    glbUrl: `${import.meta.env.BASE_URL}models/robbins_triple_cracks.glb`,
    heightFt: '18 ft',
    aspectNote: 'Robbins Boulder Area • Slabby roadside crack section',
    captureNote: 'Real Mount Woodson photogrammetry scan (Triple Cracks) — use Draw mode to plot or refine route lines',
    routes: [
      {
        routeId: 'kml-robbins-boulder-triple-cracks-8-289',
        name: 'Triple Cracks 8',
        grade: '5.5-',
        type: 'Trad',
        color: '#a855f7',
        description: 'Moderate slabby cracks directly off the road in the Robbins Boulder area, great warm-up line.',
        cameraAngle: [0, 12, 4.9],
        guideDirs: [],
        points: [
          [-0.179, 0.158, -0.038],
          [-0.146, 0.664, -0.007],
          [-0.057, 1.217, 0.033],
          [-0.03, 1.908, -0.11],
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
        color: '#a855f7',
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
  {
    id: 'practice-boulder-model',
    areaId: 'practice-boulder',
    areaName: 'Practice Boulder',
    title: 'Practice Boulder',
    preset: 'robbins',
    glbUrl: `${import.meta.env.BASE_URL}models/practice_boulder.glb`,
    heightFt: '12 ft',
    aspectNote: 'Roadside warm-up boulder • Easy approach off the main road',
    captureNote: 'Real Mount Woodson photogrammetry scan (Practice Boulder) — click Trace Line to plot routes',
    routes: [
      {
        routeId: 'mp-practice-boulder-boulder-one-mantle-148',
        name: 'Boulder One Mantle',
        grade: 'V0',
        type: 'Boulder',
        color: '#10b981',
        description: 'Classic warm-up mantle problem on the roadside Practice Boulder.',
        cameraAngle: [12, 18, 5.0],
        guideDirs: [],
      },
      {
        routeId: 'mp-practice-boulder-problem-a-151',
        name: 'Problem A',
        grade: 'V0',
        type: 'Boulder',
        color: '#10b981',
        description: 'Easy warm-up boulder problem on positive granite features.',
        cameraAngle: [8, 2, 5],
        guideDirs: [],
        points: [
          [0.113, 0.265, 0.622],
          [-0.002, 0.624, 0.503],
          [0.029, 0.992, 0.311],
          [0.355, 0.948, 0.335],
          [0.477, 1.473, 0.171],
          [0.248, 1.847, 0.08],
        ],
      },
      {
        routeId: 'mp-practice-boulder-problem-b-152',
        name: 'Problem B',
        grade: 'V0',
        type: 'Boulder',
        color: '#10b981',
        description: 'Moderate warm-up problem adjacent to Problem A.',
        cameraAngle: [0, 20, 5.0],
        guideDirs: [],
      },
      {
        routeId: 'mp-practice-boulder-problem-c-153',
        name: 'Problem C',
        grade: 'V1',
        type: 'Boulder',
        color: '#10b981',
        description: 'Steeper V1 warm-up line on the Practice Boulder.',
        cameraAngle: [32, 18, 5.0],
        guideDirs: [],
      },
      {
        routeId: 'mp-practice-boulder-wide-crack-155',
        name: 'Wide Crack',
        grade: '5.7',
        type: 'TR',
        color: '#38bdf8',
        description: 'Top-rope crack on the roadside boulder formation.',
        cameraAngle: [-42, 20, 5.1],
        guideDirs: [],
      },
    ],
  },
  {
    id: 'lizard-corner-model',
    areaId: 'seminar-wall-area',
    areaName: 'Seminar Wall Area',
    title: 'Lizard Corner Boulder',
    preset: 'out-of-sight',
    glbUrl: `${import.meta.env.BASE_URL}models/lizard_corner.glb`,
    heightFt: '14 ft',
    aspectNote: 'Seminar Wall Area • South arête boulder',
    captureNote: 'Real Mount Woodson photogrammetry scan (Lizard Corner) — click Trace Line to plot routes',
    routes: [
      {
        routeId: 'mp-seminar-wall-area-lizard-corner-190',
        name: 'Lizard Corner',
        grade: 'V3',
        type: 'Boulder',
        color: '#10b981',
        description: 'Follow edges up and left to a knob and a mantle on the South arête of the Seminar Wall Area boulder.',
        cameraAngle: [-40, 17, 3.7],
        guideDirs: [],
        points: [
          [0.196, 0.903, 0.513],
          [-0.044, 1.128, 0.654],
          [-0.164, 1.325, 0.657],
          [-0.283, 1.435, 0.62],
          [-0.452, 1.596, 0.584],
          [-0.392, 1.945, 0.267],
        ],
      },
    ],
  },
  {
    id: 'elephant-boulder-model',
    areaId: 'elephant-boulder',
    areaName: 'Elephant Boulder',
    title: 'Elephant Boulder',
    preset: 'robbins',
    glbUrl: `${import.meta.env.BASE_URL}models/elephant_boulder.glb`,
    heightFt: '16 ft',
    aspectNote: 'Near Water Tank • Roadside granite boulder',
    captureNote: 'Real Mount Woodson photogrammetry scan (Elephant Boulder) — click Trace Line to plot routes',
    routes: [
      {
        routeId: 'mp-masters-of-the-universe-elephant-s-trunk-82',
        name: "Elephant's Trunk",
        grade: '5.10a',
        type: 'Boulder',
        color: '#10b981',
        description: 'Roadside hand crack & sit start near the Water Tank on the right side of the road.',
        cameraAngle: [-62, 2, 5.1],
        guideDirs: [],
        points: [
          [-0.797, 0.39, 0.119],
          [-0.925, 0.744, 0.309],
          [-1.06, 1.27, 0.302],
          [-0.954, 1.859, 0.23],
          [-0.886, 2.071, 0.169],
        ],
      },
      {
        routeId: 'mp-masters-of-the-universe-elephant-s-face-81',
        name: "Elephant's Face",
        grade: '5.10a',
        type: 'Boulder',
        color: '#10b981',
        description: "Decent edges into a juggy top out to the left of Elephant's Trunk on the same boulder.",
        cameraAngle: [-130, 18, 5.1],
        guideDirs: [
          [-0.655, -0.626, -0.423],
          [-0.779, 0.255, -0.572],
          [-0.628, 0.598, -0.497],
        ],
      },
      {
        routeId: 'kml-elephant-boulder-face-201',
        name: '5.6 Face',
        grade: '5.6',
        type: 'TR',
        color: '#38bdf8',
        description: 'Featured moderate face climb on Elephant Boulder.',
        cameraAngle: [33, 2, 5.1],
        guideDirs: [
          [0.61, -0.735, 0.298],
          [0.715, -0.476, 0.512],
          [0.723, 0.678, -0.131],
          [0.172, 0.978, -0.12],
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

export function getRockModelsForArea(areaId: string): RockModelEntry[] {
  return ROCK_MODELS.filter((m) => m.areaId === areaId);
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
