import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { ProceduralBoulderPreset } from '../data/sampleRockModels';

// Deterministic pseudo-random hash & 3D smooth noise for granite sculpting
function hash3(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);

  const x00 = c000 + (c100 - c000) * ux;
  const x10 = c010 + (c110 - c010) * ux;
  const x01 = c001 + (c101 - c001) * ux;
  const x11 = c011 + (c111 - c011) * ux;
  const y0 = x00 + (x10 - x00) * uy;
  const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

function fbm3(x: number, y: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (noise3(x * freq, y * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Generates paired Mount Woodson quartz-monzonite granite albedo + bump textures
 * with feldspar/mica grain, desert lichen patches, and subtle chalk marks.
 */
export function createGraniteTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base warm Southern California granite tone
  cCtx.fillStyle = '#9b8f82';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Broad weathering & tonal blotches
  for (let i = 0; i < 180; i++) {
    const x = hash3(i, 1, 2) * size;
    const y = hash3(2, i, 3) * size;
    const r = 14 + hash3(3, 4, i) * 52;
    const isLichen = hash3(i, 7, 9) > 0.84;
    const isDarkStreak = hash3(i, 11, 5) < 0.25;
    if (isLichen) {
      cCtx.fillStyle = 'rgba(130, 146, 98, 0.22)';
    } else if (isDarkStreak) {
      cCtx.fillStyle = 'rgba(58, 52, 47, 0.16)';
    } else {
      cCtx.fillStyle = 'rgba(182, 169, 152, 0.16)';
    }
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const bv = isDarkStreak ? 105 : 155;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.18)`;
    bCtx.beginPath();
    bCtx.arc(x, y, r * 0.8, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine quartz, feldspar, and dark biotite mica crystals
  for (let i = 0; i < 14000; i++) {
    const x = hash3(i, 13, 17) * size;
    const y = hash3(19, i, 23) * size;
    const s = 1 + hash3(i, 29, 31) * 2.1;
    const pick = hash3(37, 41, i);
    if (pick < 0.26) {
      cCtx.fillStyle = 'rgba(42, 38, 35, 0.45)';
      bCtx.fillStyle = 'rgba(70, 70, 70, 0.45)';
    } else if (pick > 0.72) {
      cCtx.fillStyle = 'rgba(226, 217, 204, 0.48)';
      bCtx.fillStyle = 'rgba(215, 215, 215, 0.45)';
    } else {
      cCtx.fillStyle = 'rgba(165, 148, 130, 0.35)';
      bCtx.fillStyle = 'rgba(148, 148, 148, 0.35)';
    }
    cCtx.fillRect(x, y, s, s);
    bCtx.fillRect(x, y, s, s);
  }

  // Subtle climber chalk smudges
  for (let i = 0; i < 18; i++) {
    const x = (0.2 + hash3(i, 53, 59) * 0.6) * size;
    const y = (0.2 + hash3(61, i, 67) * 0.6) * size;
    cCtx.fillStyle = 'rgba(248, 250, 252, 0.12)';
    cCtx.beginPath();
    cCtx.ellipse(x, y, 6 + (i % 8), 3 + (i % 5), i * 0.5, 0, Math.PI * 2);
    cCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

/**
 * Sculpts a detailed ~20k-triangle granite boulder mesh matching one of three
 * iconic Mount Woodson rock profiles, aligned cleanly with its base at y = 0.
 */
export function buildSampleBoulderMesh(
  preset: ProceduralBoulderPreset
): THREE.Mesh {
  const geom = new THREE.IcosahedronGeometry(1.68, 5);
  const pos = geom.attributes.position;
  const seed = preset === 'robbins' ? 11.4 : preset === 'goblin' ? 27.9 : 43.2;

  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();

    // Macro facets + micro granite relief
    const macro = fbm3(dir.x * 1.45 + seed, dir.y * 1.45 + seed, dir.z * 1.45, 4);
    const medium = fbm3(dir.x * 3.8 + seed * 2, dir.y * 3.8, dir.z * 3.8, 3);
    const micro = fbm3(dir.x * 11.0, dir.y * 11.0, dir.z * 11.0, 2);

    let r = 1.65 + macro * 0.34 + medium * 0.1 + micro * 0.028;

    // Preset-specific rock architecture
    if (preset === 'robbins') {
      // Tall blocky granite monolith with central splitter fissure + right rail
      v.copy(dir).multiplyScalar(r);
      v.y *= 1.38;
      v.x *= 1.08;
      v.z *= 0.88;

      // Carve vertical Robbins Crack fissure along front (+Z) face
      if (v.z > 0.35 && Math.abs(v.x) < 0.24) {
        const crackDepth = (1 - Math.abs(v.x) / 0.24) * 0.26;
        v.z -= crackDepth;
      }
      // Sculpt overhanging diagonal rail on right side
      if (v.x > 0.5 && v.y > -0.6 && v.y < 0.9) {
        const railBand = Math.exp(-Math.pow((v.y - (v.x - 0.6) * 1.2) * 3.2, 2));
        v.x += railBand * 0.14;
      }
    } else if (preset === 'goblin') {
      // Bulbous overhanging prow jutting forward (+Z, +Y) with undercut base
      v.copy(dir).multiplyScalar(r);
      v.y *= 1.05;
      v.x *= 1.22;
      v.z *= 1.02;

      if (v.z > 0) {
        // Overhang leans forward as height rises, with deep undercut below y = -0.2
        const overhang = (v.y + 0.45) * 0.44;
        v.z += overhang * (0.4 + 0.6 * Math.max(0, v.z));
      }
      if (v.y < -0.3 && v.z > 0.15) {
        v.z -= (-0.3 - v.y) * 0.48;
      }
    } else {
      // 'out-of-sight': tall angular granite fin with sharp right arête
      v.copy(dir).multiplyScalar(r);
      v.y *= 1.48;
      v.x *= 1.15;
      v.z *= 0.72;

      // Sharpen right arête ridge
      if (v.x > 0.7) {
        v.z *= 0.72;
        v.x += 0.16;
      }
      // Subtle seam on left-center face
      if (v.z > 0.2 && Math.abs(v.x + 0.22) < 0.18) {
        v.z -= (1 - Math.abs(v.x + 0.22) / 0.18) * 0.15;
      }
    }

    // Flatten bottom slightly so rock sits firmly on the ground pedestal
    if (v.y < -1.15) {
      v.y = -1.15 + (v.y + 1.15) * 0.18;
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geom.computeBoundingBox();
  const minY = geom.boundingBox?.min.y ?? -1.3;
  geom.translate(0, -minY, 0);
  geom.computeVertexNormals();

  const { map, bumpMap } = createGraniteTextures();
  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.032,
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export interface SampledRoutePath {
  positions: number[];
  sampledPoints: THREE.Vector3[];
  startPoint: THREE.Vector3;
  topPoint: THREE.Vector3;
  startNormal: THREE.Vector3;
}

export interface BuiltRouteVisual {
  group: THREE.Group;
  selectedGroup: THREE.Group;
  unselectedGroup: THREE.Group;
  sampledPoints: THREE.Vector3[];
  startPoint: THREE.Vector3;
  startNormal: THREE.Vector3;
  lineMaterials: LineMaterial[];
}

function createMarkerSprite(
  fillColor: string,
  outlineColor: string,
  outerDark: boolean,
  sizePx = 64
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d')!;
  const half = sizePx / 2;

  if (outerDark) {
    ctx.beginPath();
    ctx.arc(half, half, half * 0.88, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(half, half, half * (outerDark ? 0.68 : 0.82), 0, Math.PI * 2);
  ctx.fillStyle = outlineColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(half, half, half * (outerDark ? 0.44 : 0.54), 0, Math.PI * 2);
  ctx.fillStyle = fillColor;
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  return new THREE.Sprite(material);
}

function makeLine2Pass(
  positions: number[],
  color: string | number,
  linewidth: number,
  opacity: number,
  resolution: THREE.Vector2,
  renderOrder: number
): { line: Line2; material: LineMaterial } {
  const geom = new LineGeometry();
  geom.setPositions(positions);
  const material = new LineMaterial({
    color: new THREE.Color(color).getHex(),
    linewidth,
    resolution: resolution.clone(),
    transparent: true,
    opacity,
    depthTest: true,
    depthWrite: false,
    worldUnits: false,
  });
  const line = new Line2(geom, material);
  line.renderOrder = renderOrder;
  line.computeLineDistances();
  return { line, material };
}

/**
 * Raycasts guide directions from outside toward the boulder's center once per rock
 * load so route visuals can switch instantly without re-raycasting.
 */
export function sampleRouteSurfaceOnMesh(
  rockObject: THREE.Object3D,
  guideDirs: [number, number, number][]
): SampledRoutePath | null {
  rockObject.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rockObject);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const rayDist = Math.max(size.x, size.y, size.z) * 2.2;

  const raycaster = new THREE.Raycaster();
  const surfacePoints: THREE.Vector3[] = [];
  let startNormal: THREE.Vector3 | null = null;

  for (const [dx, dy, dz] of guideDirs) {
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const origin = center.clone().addScaledVector(dir, rayDist);
    const towardCenter = dir.clone().negate();
    raycaster.set(origin, towardCenter);

    const hits = raycaster.intersectObject(rockObject, true);
    if (hits.length > 0) {
      const hit = hits[0];
      const pt = hit.point.clone().addScaledVector(dir, 0.026);
      surfacePoints.push(pt);
      if (!startNormal) {
        startNormal = dir.clone();
      }
    }
  }

  if (surfacePoints.length < 2 || !startNormal) return null;

  // Sample 16 control points and guard interior segments against protruding ridges
  const baseCurve = new THREE.CatmullRomCurve3(surfacePoints, false, 'centripetal', 0.35);
  const controlPoints = baseCurve.getPoints(15);

  for (let i = 1; i < controlPoints.length - 1; i++) {
    const pt = controlPoints[i];
    const dirFromCenter = pt.clone().sub(center).normalize();
    const origin = center.clone().addScaledVector(dirFromCenter, rayDist);
    raycaster.set(origin, dirFromCenter.clone().negate());
    const hits = raycaster.intersectObject(rockObject, true);
    if (hits.length > 0) {
      const hitDist = hits[0].point.distanceTo(center);
      const ptDist = pt.distanceTo(center);
      if (hitDist > ptDist - 0.026 && hitDist - ptDist < 0.32) {
        controlPoints[i] = hits[0].point.clone().addScaledVector(dirFromCenter, 0.026);
      }
    }
  }

  const smoothCurve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.35);
  const sampledPoints = smoothCurve.getPoints(56);

  const positions: number[] = [];
  for (const p of sampledPoints) {
    positions.push(p.x, p.y, p.z);
  }

  return {
    positions,
    sampledPoints,
    startPoint: sampledPoints[0].clone(),
    topPoint: sampledPoints[sampledPoints.length - 1].clone(),
    startNormal,
  };
}

/**
 * Builds a sampled spline path directly from exact 3D surface coordinates in normalized rock space,
 * matching Draw Mode's centripetal Catmull-Rom curve without radial raycasting.
 */
export function buildPathFromExactPoints(
  points: [number, number, number][],
  cameraAngle: [number, number, number]
): SampledRoutePath | null {
  if (points.length < 2) return null;

  const vecPoints = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecPoints, false, 'centripetal', 0.35);
  const sampleCount = Math.max(32, vecPoints.length * 16);
  const sampledPoints = curve.getPoints(sampleCount);

  const positions: number[] = [];
  for (const p of sampledPoints) {
    positions.push(p.x, p.y, p.z);
  }

  const az = THREE.MathUtils.degToRad(cameraAngle[0]);
  const el = THREE.MathUtils.degToRad(cameraAngle[1]);
  const startNormal = new THREE.Vector3(
    Math.cos(el) * Math.sin(az),
    Math.sin(el),
    Math.cos(el) * Math.cos(az)
  ).normalize();

  return {
    positions,
    sampledPoints,
    startPoint: sampledPoints[0].clone(),
    topPoint: sampledPoints[sampledPoints.length - 1].clone(),
    startNormal,
  };
}

/**
 * Builds pre-cached selected & unselected 2D topo line groups for instant toggling.
 */
export function buildRouteVisualFromPath(
  path: SampledRoutePath,
  colorHex: string,
  resolution: THREE.Vector2
): BuiltRouteVisual {
  const group = new THREE.Group();
  const selectedGroup = new THREE.Group();
  const unselectedGroup = new THREE.Group();
  const lineMaterials: LineMaterial[] = [];

  const buildVariant = (
    targetGroup: THREE.Group,
    isHighlighted: boolean
  ) => {
    const passes = isHighlighted
      ? [
          { color: '#090d16', linewidth: 11, opacity: 0.88, renderOrder: 20 },
          { color: '#ffffff', linewidth: 7.5, opacity: 1.0, renderOrder: 21 },
          { color: colorHex, linewidth: 4.0, opacity: 1.0, renderOrder: 22 },
        ]
      : [
          { color: '#090d16', linewidth: 4.5, opacity: 0.72, renderOrder: 10 },
          { color: colorHex, linewidth: 2.2, opacity: 0.92, renderOrder: 11 },
        ];

    for (const pass of passes) {
      const { line, material } = makeLine2Pass(
        path.positions,
        pass.color,
        pass.linewidth,
        pass.opacity,
        resolution,
        pass.renderOrder
      );
      lineMaterials.push(material);
      targetGroup.add(line);
    }

    const startSprite = createMarkerSprite(colorHex, '#ffffff', isHighlighted);
    startSprite.position.copy(path.startPoint);
    startSprite.scale.setScalar(isHighlighted ? 0.11 : 0.075);
    startSprite.renderOrder = isHighlighted ? 23 : 12;
    targetGroup.add(startSprite);

    const topSprite = createMarkerSprite('#ffffff', colorHex, isHighlighted);
    topSprite.position.copy(path.topPoint);
    topSprite.scale.setScalar(isHighlighted ? 0.085 : 0.055);
    topSprite.renderOrder = isHighlighted ? 23 : 12;
    targetGroup.add(topSprite);
  };

  buildVariant(selectedGroup, true);
  buildVariant(unselectedGroup, false);
  group.add(selectedGroup, unselectedGroup);

  return {
    group,
    selectedGroup,
    unselectedGroup,
    sampledPoints: path.sampledPoints,
    startPoint: path.startPoint,
    startNormal: path.startNormal,
    lineMaterials,
  };
}

/**
 * Renders user-drawn hold markers and an outlined 2D topo line in Draw Mode.
 */
export function buildDrawnLine2(
  points: THREE.Vector3[],
  resolution: THREE.Vector2,
  colorHex = '#22d3ee'
): { group: THREE.Group; lineMaterials: LineMaterial[] } {
  const group = new THREE.Group();
  const lineMaterials: LineMaterial[] = [];

  if (points.length === 0) return { group, lineMaterials };

  if (points.length >= 2) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.35);
    const sampled = curve.getPoints(points.length * 16);
    const positions: number[] = [];
    for (const p of sampled) {
      positions.push(p.x, p.y, p.z);
    }

    const passes = [
      { color: '#090d16', linewidth: 8.5, opacity: 0.88, renderOrder: 30 },
      { color: '#ffffff', linewidth: 6.0, opacity: 1.0, renderOrder: 31 },
      { color: colorHex, linewidth: 3.4, opacity: 1.0, renderOrder: 32 },
    ];
    for (const pass of passes) {
      const { line, material } = makeLine2Pass(
        positions,
        pass.color,
        pass.linewidth,
        pass.opacity,
        resolution,
        pass.renderOrder
      );
      lineMaterials.push(material);
      group.add(line);
    }
  }

  for (let i = 0; i < points.length; i++) {
    const marker = createMarkerSprite(colorHex, '#ffffff', true);
    marker.position.copy(points[i]);
    marker.scale.setScalar(i === 0 ? 0.1 : 0.075);
    marker.renderOrder = 33;
    group.add(marker);
  }

  return { group, lineMaterials };
}

/**
 * Builds a minimal 5'10" climber silhouette and 3x4 ft crashpad at the boulder base
 * scaled proportionally to the boulder's real-world height so scale is immediately clear.
 */
export function buildScaleReference(
  heightFtStr: string,
  rockBox: THREE.Box3
): THREE.Group {
  const group = new THREE.Group();
  const parsedFt = parseFloat(heightFtStr);
  const rockHeightFt = Number.isFinite(parsedFt) && parsedFt > 0 ? parsedFt : 18;
  const rockHeightUnits = Math.max(0.5, rockBox.max.y - rockBox.min.y);
  const unitsPerFoot = rockHeightUnits / rockHeightFt;

  const climberHeight = 5.83 * unitsPerFoot; // 5'10"
  const x = rockBox.min.x - 0.55;
  const z = Math.max(0.4, rockBox.max.z * 0.45);

  const figMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    transparent: true,
    opacity: 0.82,
  });

  // Crashpad (4 ft x 3 ft x 5 in)
  const padH = 0.42 * unitsPerFoot;
  const padMesh = new THREE.Mesh(
    new THREE.BoxGeometry(4 * unitsPerFoot, padH, 3 * unitsPerFoot),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
    })
  );
  padMesh.position.set(x + 2.6 * unitsPerFoot, padH / 2, z);
  padMesh.castShadow = true;
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // Stylized 5'10" climber silhouette standing beside the crashpad
  const headR = climberHeight * 0.095;
  const torsoH = climberHeight * 0.38;
  const legH = climberHeight * 0.44;

  const legGeom = new THREE.CylinderGeometry(
    climberHeight * 0.045,
    climberHeight * 0.038,
    legH,
    10
  );
  const leftLeg = new THREE.Mesh(legGeom, figMat);
  leftLeg.position.set(x - climberHeight * 0.055, legH / 2, z);
  const rightLeg = new THREE.Mesh(legGeom, figMat);
  rightLeg.position.set(x + climberHeight * 0.055, legH / 2, z);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(
      climberHeight * 0.11,
      climberHeight * 0.085,
      torsoH,
      12
    ),
    figMat
  );
  torso.position.set(x, legH + torsoH / 2, z);

  const head = new THREE.Mesh(new THREE.SphereGeometry(headR, 14, 14), figMat);
  head.position.set(x, legH + torsoH + headR * 1.15, z);

  group.add(leftLeg, rightLeg, torso, head);

  // Crisp label sprite above silhouette
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(8, 10, 240, 44, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`5'10" climber • ${rockHeightFt} ft rock`, 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  sprite.position.set(x, climberHeight + 0.28, z);
  sprite.scale.set(1.25, 0.31, 1);
  group.add(sprite);

  return group;
}
