import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import {
  Box,
  Check,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  RotateCcw,
  RotateCw,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { RockModelEntry, RockRouteOverlay } from '../data/sampleRockModels';
import {
  buildDrawnLine2,
  buildRouteVisualFromPath,
  buildSampleBoulderMesh,
  sampleRouteSurfaceOnMesh,
} from '../utils/proceduralRock';

interface RockViewerModalProps {
  model: RockModelEntry;
  initialRouteId?: string;
  onClose: () => void;
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if (child instanceof THREE.Sprite) {
      child.material.map?.dispose();
      child.material.dispose();
      return;
    }
    if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.aoMap?.dispose();
        std.bumpMap?.dispose();
        m.dispose();
      }
    }
  });
}

function sphericalToCartesian(
  azimuthDeg: number,
  elevationDeg: number,
  distance: number,
  targetY: number
): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  const cosEl = Math.cos(el);
  return new THREE.Vector3(
    distance * cosEl * Math.sin(az),
    targetY + distance * Math.sin(el),
    distance * cosEl * Math.cos(az)
  );
}

function mountNormalizedRock(
  root: THREE.Object3D,
  rockHolder: THREE.Group,
  renderer: THREE.WebGLRenderer
): number {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 3.1 / maxDim;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y;
  root.updateMatrixWorld(true);

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.aoMap]) {
          if (tex) {
            tex.anisotropy = maxAniso;
            tex.needsUpdate = true;
          }
        }
      }
    }
  });

  while (rockHolder.children.length > 0) {
    const old = rockHolder.children[0];
    rockHolder.remove(old);
    disposeObject3D(old);
  }
  rockHolder.add(root);

  const finalBox = new THREE.Box3().setFromObject(root);
  const finalCenter = new THREE.Vector3();
  finalBox.getCenter(finalCenter);
  return finalCenter.y;
}

export function RockViewerModal({
  model,
  initialRouteId,
  onClose,
}: RockViewerModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedRouteId, setSelectedRouteId] = useState<string>(
    initialRouteId && model.routes.some((r) => r.routeId === initialRouteId)
      ? initialRouteId
      : model.routes[0]?.routeId ?? ''
  );
  const [sunHour, setSunHour] = useState<number>(14.5);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [showRoutes, setShowRoutes] = useState<boolean>(true);
  const [drawMode, setDrawMode] = useState<boolean>(false);
  const [drawnPoints, setDrawnPoints] = useState<THREE.Vector3[]>([]);
  const [copiedPoints, setCopiedPoints] = useState<boolean>(false);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [loadingGlb, setLoadingGlb] = useState<boolean>(Boolean(model.glbUrl));
  const [glbError, setGlbError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const [rockMeshVersion, setRockMeshVersion] = useState<number>(0);

  // Refs shared with Three.js scene
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rockHolderRef = useRef<THREE.Group | null>(null);
  const routesHolderRef = useRef<THREE.Group | null>(null);
  const drawnHolderRef = useRef<THREE.Group | null>(null);
  const rockCenterYRef = useRef<number>(1.2);
  const lerpRef = useRef<{ cam: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const routeLineMaterialsRef = useRef<LineMaterial[]>([]);
  const drawnLineMaterialsRef = useRef<LineMaterial[]>([]);
  const routeAnchorsRef = useRef<
    Array<{ routeId: string; startPoint: THREE.Vector3; startNormal: THREE.Vector3 }>
  >([]);
  const routeVisualsRef = useRef<
    Map<string, { selectedGroup: THREE.Group; unselectedGroup: THREE.Group }>
  >(new Map());
  const labelElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());

  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const selectedRouteIdRef = useRef(selectedRouteId);
  selectedRouteIdRef.current = selectedRouteId;

  const selectedRoute: RockRouteOverlay | undefined = useMemo(
    () => model.routes.find((r) => r.routeId === selectedRouteId) ?? model.routes[0],
    [model.routes, selectedRouteId]
  );

  // Focus camera on a route's angle
  const focusCameraOnRoute = (route?: RockRouteOverlay) => {
    const angle = route?.cameraAngle ?? [16, 18, 4.9];
    const targetY = rockCenterYRef.current;
    const camPos = sphericalToCartesian(angle[0], angle[1], angle[2], targetY);
    lerpRef.current = {
      cam: camPos,
      target: new THREE.Vector3(0, targetY, 0),
    };
  };

  // Initialize Three.js WebGL Viewport & Auto-load 2K photogrammetry glTF
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let animId = 0;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d16');
    scene.fog = new THREE.FogExp2('#090d16', 0.042);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      100
    );
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    rendererRef.current = renderer;
    container.appendChild(renderer.domElement);

    // Subtle PBR environment reflections & crevice fill for real normal/roughness maps
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.42;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.8;
    controls.maxDistance = 12.0;
    controls.maxPolarAngle = Math.PI * 0.49;
    controlsRef.current = controls;

    const stopLerp = () => {
      lerpRef.current = null;
    };
    controls.addEventListener('start', stopLerp);

    // Outdoor Mountain Lighting
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x27272a, 0.55);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 0.5;
    sunLight.shadow.camera.far = 25;
    const d = 4.2;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);
    sunLightRef.current = sunLight;

    const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.38);
    fillLight.position.set(-4, 2.5, -5);
    scene.add(fillLight);

    // Ground Pedestal & Subtle Distance Rings
    const groundGeom = new THREE.CircleGeometry(4.2, 64);
    groundGeom.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x161c26,
      roughness: 0.95,
      metalness: 0.04,
    });
    const groundMesh = new THREE.Mesh(groundGeom, groundMat);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const polarGrid = new THREE.PolarGridHelper(4.0, 12, 5, 64, 0x334155, 0x1e293b);
    polarGrid.position.y = 0.004;
    scene.add(polarGrid);

    const rockHolder = new THREE.Group();
    scene.add(rockHolder);
    rockHolderRef.current = rockHolder;

    const routesHolder = new THREE.Group();
    scene.add(routesHolder);
    routesHolderRef.current = routesHolder;

    const drawnHolder = new THREE.Group();
    scene.add(drawnHolder);
    drawnHolderRef.current = drawnHolder;

    const initRoute =
      model.routes.find((r) => r.routeId === selectedRouteId) ?? model.routes[0];
    const initAngle = initRoute?.cameraAngle ?? [16, 18, 5.0];

    const mountFallbackProcedural = () => {
      const boulderMesh = buildSampleBoulderMesh(model.preset);
      const centerY = mountNormalizedRock(boulderMesh, rockHolder, renderer);
      rockCenterYRef.current = centerY;
      camera.position.copy(
        sphericalToCartesian(initAngle[0], initAngle[1], initAngle[2], centerY)
      );
      controls.target.set(0, centerY, 0);
      controls.update();
      setRockMeshVersion((v) => v + 1);
    };

    if (model.glbUrl) {
      setLoadingGlb(true);
      setGlbError(null);
      camera.position.copy(
        sphericalToCartesian(initAngle[0], initAngle[1], initAngle[2], 1.1)
      );
      controls.target.set(0, 1.1, 0);
      controls.update();

      const loader = new GLTFLoader();
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      loader.setDRACOLoader(draco);

      loader
        .loadAsync(model.glbUrl)
        .then((gltf) => {
          draco.dispose();
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          const centerY = mountNormalizedRock(gltf.scene, rockHolder, renderer);
          rockCenterYRef.current = centerY;
          camera.position.copy(
            sphericalToCartesian(initAngle[0], initAngle[1], initAngle[2], centerY)
          );
          controls.target.set(0, centerY, 0);
          controls.update();
          setLoadingGlb(false);
          setRockMeshVersion((v) => v + 1);
        })
        .catch(() => {
          draco.dispose();
          if (disposed) return;
          setLoadingGlb(false);
          mountFallbackProcedural();
        });
    } else {
      setLoadingGlb(false);
      mountFallbackProcedural();
    }

    // Pointer click-to-draw handler (ignores orbit drags >= 6px)
    let downX = 0;
    let downY = 0;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!drawModeRef.current || !rockHolderRef.current) return;
      const moveDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moveDist > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);

      const hits = raycaster.intersectObjects(rockHolderRef.current.children, true);
      if (hits.length > 0) {
        const hit = hits[0];
        const normal = hit.face?.normal
          ? hit.face.normal
              .clone()
              .transformDirection(hit.object.matrixWorld)
              .normalize()
          : hit.point.clone().sub(new THREE.Vector3(0, rockCenterYRef.current, 0)).normalize();
        const pt = hit.point.clone().addScaledVector(normal, 0.04);
        setDrawnPoints((prev) => [...prev, pt]);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      for (const mat of routeLineMaterialsRef.current) {
        mat.resolution.set(w, h);
      }
      for (const mat of drawnLineMaterialsRef.current) {
        mat.resolution.set(w, h);
      }
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    const projVec = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    let prevTime = performance.now();

    const animate = () => {
      if (disposed) return;
      animId = requestAnimationFrame(animate);

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      if (lerpRef.current) {
        const alpha = 1 - Math.exp(-8.5 * dt);
        camera.position.lerp(lerpRef.current.cam, alpha);
        controls.target.lerp(lerpRef.current.target, alpha);
        if (
          camera.position.distanceTo(lerpRef.current.cam) < 0.025 &&
          controls.target.distanceTo(lerpRef.current.target) < 0.025
        ) {
          camera.position.copy(lerpRef.current.cam);
          controls.target.copy(lerpRef.current.target);
          lerpRef.current = null;
        }
      }

      controls.autoRotate = autoRotateRef.current && !drawModeRef.current;
      controls.autoRotateSpeed = 1.4;
      controls.update();
      renderer.render(scene, camera);

      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        for (const anchor of routeAnchorsRef.current) {
          const el = labelElsRef.current.get(anchor.routeId);
          if (!el) continue;

          projVec.copy(anchor.startPoint).project(camera);
          toCam.subVectors(camera.position, anchor.startPoint).normalize();
          const facing = toCam.dot(anchor.startNormal);

          if (projVec.z < -1 || projVec.z > 1 || facing < -0.18) {
            el.style.opacity = '0';
            el.style.pointerEvents = 'none';
            continue;
          }

          const x = (projVec.x * 0.5 + 0.5) * w;
          const y = (-projVec.y * 0.5 + 0.5) * h;
          el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, 8px)`;
          el.style.opacity = facing < 0.05 ? '0.42' : '1';
          el.style.pointerEvents = drawModeRef.current ? 'none' : 'auto';
          el.style.zIndex =
            anchor.routeId === selectedRouteIdRef.current ? '20' : '10';
        }
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.removeEventListener('start', stopLerp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      rendererRef.current = null;
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  // Update sun azimuth & warmth
  useEffect(() => {
    const sun = sunLightRef.current;
    if (!sun) return;
    const t = Math.max(0, Math.min(1, (sunHour - 6) / 13));
    const az = THREE.MathUtils.lerp(-1.9, 1.9, t);
    const el = 0.32 + Math.sin(t * Math.PI) * 0.85;
    const dist = 7.5;
    sun.position.set(
      dist * Math.cos(el) * Math.sin(az),
      dist * Math.sin(el) + 1.5,
      dist * Math.cos(el) * Math.cos(az)
    );
    const warmth = 1 - Math.sin(t * Math.PI);
    sun.color.setRGB(1.0, 0.96 - warmth * 0.22, 0.91 - warmth * 0.38);
    sun.intensity = 1.55 + Math.sin(t * Math.PI) * 1.05;
  }, [sunHour]);

  // Sample and cache both selected & unselected 2D topo visuals once per rock load
  useEffect(() => {
    const holder = routesHolderRef.current;
    const rockHolder = rockHolderRef.current;
    const container = mountRef.current;
    if (!holder || !rockHolder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      holder.remove(child);
      disposeObject3D(child);
    }
    routeLineMaterialsRef.current = [];
    routeAnchorsRef.current = [];
    routeVisualsRef.current.clear();

    if (!showRoutes || customGlbName || rockHolder.children.length === 0) return;

    const resolution = new THREE.Vector2(
      container?.clientWidth || 800,
      Math.max(1, container?.clientHeight || 600)
    );
    const rockObj = rockHolder.children[0];
    for (const r of model.routes) {
      const sampled = sampleRouteSurfaceOnMesh(rockObj, r.guideDirs);
      if (!sampled) continue;
      const built = buildRouteVisualFromPath(sampled, r.color, resolution);
      const isHighlighted = r.routeId === selectedRouteIdRef.current;
      built.selectedGroup.visible = isHighlighted;
      built.unselectedGroup.visible = !isHighlighted;

      holder.add(built.group);
      routeLineMaterialsRef.current.push(...built.lineMaterials);
      routeVisualsRef.current.set(r.routeId, {
        selectedGroup: built.selectedGroup,
        unselectedGroup: built.unselectedGroup,
      });
      routeAnchorsRef.current.push({
        routeId: r.routeId,
        startPoint: built.startPoint,
        startNormal: built.startNormal,
      });
    }
  }, [model, showRoutes, customGlbName, rockMeshVersion]);

  // Toggle selected route outline instantaneously with zero re-raycasting
  useEffect(() => {
    for (const [routeId, visuals] of routeVisualsRef.current.entries()) {
      const isHighlighted = routeId === selectedRouteId;
      visuals.selectedGroup.visible = isHighlighted;
      visuals.unselectedGroup.visible = !isHighlighted;
    }
  }, [selectedRouteId]);

  // Rebuild user-drawn custom route line on 3D surface
  useEffect(() => {
    const holder = drawnHolderRef.current;
    const container = mountRef.current;
    if (!holder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      holder.remove(child);
      disposeObject3D(child);
    }
    drawnLineMaterialsRef.current = [];

    if (drawnPoints.length === 0) return;

    const resolution = new THREE.Vector2(
      container?.clientWidth || 800,
      Math.max(1, container?.clientHeight || 600)
    );
    const { group, lineMaterials } = buildDrawnLine2(drawnPoints, resolution);
    holder.add(group);
    drawnLineMaterialsRef.current = lineMaterials;
  }, [drawnPoints]);

  // Load user-supplied .glb / .gltf photogrammetry scan
  const loadGlbFile = async (file: File) => {
    if (!rockHolderRef.current || !rendererRef.current) return;
    setLoadingGlb(true);
    setGlbError(null);
    const objectUrl = URL.createObjectURL(file);

    try {
      const loader = new GLTFLoader();
      const draco = new DRACOLoader();
      draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
      loader.setDRACOLoader(draco);

      const gltf = await loader.loadAsync(objectUrl);
      draco.dispose();

      const centerY = mountNormalizedRock(
        gltf.scene,
        rockHolderRef.current,
        rendererRef.current
      );
      rockCenterYRef.current = centerY;

      setCustomGlbName(file.name);
      setDrawnPoints([]);
      setRockMeshVersion((v) => v + 1);
      focusCameraOnRoute(undefined);
    } catch (err) {
      setGlbError(
        err instanceof Error ? err.message : 'Could not load .glb file'
      );
    } finally {
      URL.revokeObjectURL(objectUrl);
      setLoadingGlb(false);
    }
  };

  const handleCopyDrawnPoints = async () => {
    const payload = drawnPoints.map((p) => [
      Number(p.x.toFixed(3)),
      Number(p.y.toFixed(3)),
      Number(p.z.toFixed(3)),
    ]);
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload));
      setCopiedPoints(true);
      setTimeout(() => setCopiedPoints(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const formatSunHour = (hr: number) => {
    const whole = Math.floor(hr);
    const mins = Math.round((hr - whole) * 60);
    const ampm = whole >= 12 ? 'PM' : 'AM';
    const h12 = whole > 12 ? whole - 12 : whole === 0 ? 12 : whole;
    return `${h12}:${mins === 0 ? '00' : String(mins).padStart(2, '0')} ${ampm}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md md:p-5">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#090d16] md:h-[88vh] md:max-w-6xl md:flex-row md:rounded-3xl md:border md:border-white/15 md:shadow-2xl">
        {/* Left / Main 3D Rock Viewport */}
        <div
          className="relative flex-1 overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file && /\.(glb|gltf)$/i.test(file.name)) {
              loadGlbFile(file);
            }
          }}
        >
          <div
            ref={mountRef}
            className={`h-full w-full touch-none ${
              drawMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
            }`}
          />

          {/* Projected Bottom-of-Line Route Labels */}
          {showRoutes && !customGlbName && (
            <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
              {model.routes.map((route) => {
                const isSelected = route.routeId === selectedRouteId;
                return (
                  <button
                    key={route.routeId}
                    ref={(el) => {
                      if (el) {
                        labelElsRef.current.set(route.routeId, el);
                      } else {
                        labelElsRef.current.delete(route.routeId);
                      }
                    }}
                    type="button"
                    onClick={() => {
                      setSelectedRouteId(route.routeId);
                      focusCameraOnRoute(route);
                    }}
                    style={{ left: 0, top: 0, opacity: 0 }}
                    className={`absolute left-0 top-0 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border backdrop-blur-md transition-[background-color,border-color] duration-150 ${
                      isSelected
                        ? 'border-white bg-slate-950/92 px-2.5 py-1 text-[11px] font-bold text-white shadow-[0_2px_12px_rgba(0,0,0,0.75),0_0_0_2px_rgba(9,13,22,0.9)]'
                        : 'border-white/25 bg-slate-950/78 px-2 py-0.5 text-[10px] font-semibold text-slate-200 shadow-lg hover:border-white/60 hover:text-white'
                    }`}
                  >
                    <span
                      className={`shrink-0 rounded-full ${
                        isSelected ? 'h-2.5 w-2.5 ring-1 ring-white/80' : 'h-2 w-2'
                      }`}
                      style={{ backgroundColor: route.color }}
                    />
                    <span>{route.name}</span>
                    <span
                      className={
                        isSelected
                          ? 'font-semibold text-amber-300'
                          : 'font-medium text-slate-400'
                      }
                    >
                      {route.grade}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) loadGlbFile(file);
            }}
          />

          {/* Top Floating Bar inside 3D Viewport */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3 safe-pt">
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-white/15 bg-slate-950/82 px-3 py-2 shadow-xl backdrop-blur-xl">
              <Box className="h-4 w-4 shrink-0 text-cyan-400" />
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white md:text-sm">
                  {customGlbName ? customGlbName : model.title}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {customGlbName
                    ? 'Custom .glb photogrammetry scan'
                    : `${model.areaName} • ${model.heightFt}`}
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-2 text-xs font-semibold text-cyan-200 shadow-lg backdrop-blur-xl hover:bg-cyan-500/25"
              >
                <Upload className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Load .glb Scan</span>
                <span className="sm:hidden">.glb</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close 3D Rock Viewer"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-slate-950/85 text-slate-200 shadow-lg backdrop-blur-xl hover:border-white/40 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Floating Viewport Controls (Bottom Left on Desktop, Above Route Pills on Mobile) */}
          <div className="pointer-events-none absolute bottom-20 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 md:bottom-4">
            {/* Sun Light Slider */}
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-white/15 bg-slate-950/82 px-3 py-2 shadow-xl backdrop-blur-xl">
              <Sun className="h-4 w-4 shrink-0 text-amber-400" />
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-3 text-[10px] text-slate-300">
                  <span>Sun Angle</span>
                  <span className="font-semibold text-amber-300">
                    {formatSunHour(sunHour)}
                  </span>
                </div>
                <input
                  type="range"
                  min={6.5}
                  max={18.5}
                  step={0.25}
                  value={sunHour}
                  onChange={(e) => setSunHour(parseFloat(e.target.value))}
                  className="mt-0.5 h-1.5 w-28 cursor-pointer accent-amber-400 sm:w-32"
                />
              </div>
            </div>

            {/* Orbit / Route Lines / Draw Mode Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-white/15 bg-slate-950/82 p-1.5 shadow-xl backdrop-blur-xl">
              <button
                type="button"
                onClick={() => focusCameraOnRoute(selectedRoute)}
                title="Reset Camera"
                className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                title="Toggle Auto-Rotate"
                className={`rounded-xl p-2 transition ${
                  autoRotate
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <RotateCw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowRoutes((v) => !v)}
                title="Toggle Route Lines"
                className={`rounded-xl p-2 transition ${
                  showRoutes
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                {showRoutes ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setDrawMode((v) => !v)}
                title="Draw Route Line on Rock"
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                  drawMode
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-white/5 text-slate-200 hover:bg-white/15'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Draw</span>
              </button>
            </div>
          </div>

          {/* Draw Mode Banner */}
          {drawMode && (
            <div className="pointer-events-auto absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-cyan-400/50 bg-slate-950/92 px-3.5 py-1.5 text-[11px] text-cyan-200 shadow-2xl backdrop-blur-xl">
              <span>Tap rock to add holds ({drawnPoints.length})</span>
              {drawnPoints.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawnPoints((p) => p.slice(0, -1))}
                    title="Undo last point"
                    className="rounded-full bg-white/10 p-1 hover:bg-white/20"
                  >
                    <Undo2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawnPoints([])}
                    title="Clear line"
                    className="rounded-full bg-white/10 p-1 hover:bg-white/20"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyDrawnPoints}
                    className="inline-flex items-center gap-1 rounded-full bg-cyan-500/25 px-2 py-0.5 font-semibold text-cyan-200 hover:bg-cyan-500/35"
                  >
                    {copiedPoints ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedPoints ? 'Copied' : 'JSON'}
                  </button>
                </>
              )}
            </div>
          )}

          {/* Drag & Drop / Loading Overlays */}
          {(dragOver || loadingGlb) && (
            <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm">
              <div className="rounded-2xl border border-cyan-400/50 bg-slate-900 px-6 py-4 text-center text-sm font-bold text-cyan-200 shadow-2xl">
                {loadingGlb
                  ? 'Loading 2K Photogrammetry Boulder Scan...'
                  : 'Drop .glb / .gltf File to Preview'}
              </div>
            </div>
          )}

          {glbError && (
            <div className="absolute left-1/2 top-24 z-30 -translate-x-1/2 rounded-xl border border-rose-500/40 bg-rose-950/90 px-4 py-2 text-xs text-rose-200">
              {glbError}
            </div>
          )}

          {/* Mobile Bottom Route Selector Strip */}
          <div className="md:hidden absolute inset-x-0 bottom-0 z-10 flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-slate-950/90 px-3 py-2.5 backdrop-blur-xl no-scrollbar safe-pb">
            {model.routes.map((route) => {
              const active = route.routeId === selectedRouteId;
              return (
                <button
                  key={route.routeId}
                  type="button"
                  onClick={() => {
                    setSelectedRouteId(route.routeId);
                    focusCameraOnRoute(route);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: route.color }}
                  />
                  <span>{route.name}</span>
                  <span className="text-amber-300">{route.grade}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Right Sidebar */}
        <aside className="hidden md:flex w-[330px] shrink-0 flex-col border-l border-white/10 bg-slate-950/95">
          <div className="border-b border-white/10 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
              3D Rock Replica
            </div>
            <h3 className="mt-0.5 text-base font-bold text-white">{model.title}</h3>
            <p className="mt-1 text-xs text-slate-400">{model.aspectNote}</p>
            <div className="mt-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
              {model.captureNote}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
            <div className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Routes on This Rock ({model.routes.length})
            </div>
            <div className="flex flex-col gap-2">
              {model.routes.map((route) => {
                const active = route.routeId === selectedRouteId;
                return (
                  <button
                    key={route.routeId}
                    type="button"
                    onClick={() => {
                      setSelectedRouteId(route.routeId);
                      focusCameraOnRoute(route);
                    }}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-cyan-400/60 bg-cyan-500/10'
                        : 'border-white/10 bg-slate-900/60 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: route.color }}
                        />
                        <span className="truncate text-sm font-bold text-white">
                          {route.name}
                        </span>
                      </div>
                      <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 text-xs font-bold text-amber-300">
                        {route.grade}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {route.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-white/10 p-3.5 text-[11px] text-slate-400">
            <p>
              <strong className="text-slate-200">Tip:</strong> Drag to orbit 360°, scroll/pinch to zoom into real photographed rock grain, or drop your own Mt. Woodson <code className="text-cyan-300">.glb</code> scan onto the viewport.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default RockViewerModal;
