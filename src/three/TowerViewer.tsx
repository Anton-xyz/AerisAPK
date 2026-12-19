import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { Play } from 'lucide-react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { publishMqttCommand } from '@/data/sources/mqtt';
import { StatusPill } from '@/design';
import { COLORS } from '@/design/tokens';
import { extractCellNumber, resolvePartInfo, type PartInfo } from '@/features/cells/parts';
import { applyCellVisualState, stackActiveCells } from '@/three/binding';
import {
  applyTextureAnisotropy,
  disposeObject3D,
  isolateMaterials,
  loadOptimizedGlb,
} from '@/three/modelLoader';
import { StudioLighting } from '@/three/StudioLighting';
import { applyEnvMapIntensity, DEFAULT_STUDIO_LIGHTING } from '@/three/studioLightingCore';
import { ViewportShell, WebGLErrorBoundary } from '@/three/ViewportShell';
import { isWebGLAvailable } from '@/three/webglSupport';

const STRAY_OBJECT_NAMES = new Set([
  'D200H120S_Bagian_1_kabelA',
  'D200H120S_Bagian_2',
  'D200H120S_Bagian_3',
  'D200H120S_Bagian_4_kabelB',
]);

function hideStrayObjects(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (STRAY_OBJECT_NAMES.has(obj.name)) {
      obj.visible = false;
    }
  });
}

const ALL_STRUCTURAL_KEYS = [
  'footplate',
  'base',
  'cell_1',
  'cell_2',
  'cell_3',
  'cell_4',
  'cell_5',
  'cell_6',
  'crown',
] as const;

const INITIAL_CAM_POS = new THREE.Vector3(0.85, 0.65, 1.05);
const INITIAL_CAM_TARGET = new THREE.Vector3(0, 0.38, 0);
const TOWER_DPR: [number, number] = [1, 1.5];
const TOWER_GL_CONFIG = { antialias: true, powerPreference: 'high-performance' } as const;
const TOWER_CAMERA_CONFIG = {
  position: [INITIAL_CAM_POS.x, INITIAL_CAM_POS.y, INITIAL_CAM_POS.z] as [number, number, number],
  fov: 38,
  near: 0.05,
  far: 40,
};

interface TowerSceneProps {
  isVisible: boolean;
  resetSignal: number;
  selectedCell: number | null;
  selectedPart: PartInfo | null;
  activeCellCount: number;
  lastInteractionMsRef: React.MutableRefObject<number>;
  onSelect: (cellNum: number | null, part: PartInfo | null) => void;
  onClearInvalidSelection: (maxActive: number) => void;
}

const TowerScene = memo(function TowerScene({
  isVisible,
  resetSignal,
  selectedCell,
  selectedPart,
  activeCellCount,
  lastInteractionMsRef,
  onSelect,
  onClearInvalidSelection,
}: TowerSceneProps) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [modelRoot, setModelRoot] = useState<THREE.Group | null>(null);
  const pristineYRef = useRef<Map<string, number>>(new Map());
  const stackedBaseYRef = useRef<Map<string, number>>(new Map());
  const camPosRef = useRef<THREE.Vector3>(INITIAL_CAM_POS.clone());
  const camTargetRef = useRef<THREE.Vector3>(INITIAL_CAM_TARGET.clone());
  const isResettingCamRef = useRef<boolean>(false);
  const [labelTopY, setLabelTopY] = useState<number>(1.0);
  const [ringY, setRingY] = useState<number | null>(null);
  const [camBounds, setCamBounds] = useState<{ min: number; max: number }>({ min: 0.5, max: 500 });

  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const env = useLiveStore((s) => s.environment);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const { c1Freshness, c2Freshness, co2Fresh } = useMemo(() => {
    const evalNowMs = Date.now();
    const dev = evaluateDeviceStatus({
      connectionOnline: connOnline,
      lastUpdateIso: lastUpdate,
      fallbackTsIso: env.data?.ts ?? null,
      nowMs: evalNowMs,
    });
    const c1 = evaluateFreshness({
      tsIso: cell01.data?.ts ?? null,
      nowMs: evalNowMs,
      deviceOnline: dev.online,
      sensorStatus: cell01.data?.sensor_status,
      invalidPayload: cell01.invalid,
    });
    const c2 = evaluateFreshness({
      tsIso: cell02.data?.ts ?? null,
      nowMs: evalNowMs,
      deviceOnline: dev.online,
      sensorStatus: cell02.data?.sensor_status,
      invalidPayload: cell02.invalid,
    });
    const co2 =
      dev.online &&
      env.data !== null &&
      !env.invalid &&
      env.data.co2_valid &&
      env.data.co2_ppm !== null &&
      evaluateFreshness({
        tsIso: env.data.ts,
        nowMs: evalNowMs,
        deviceOnline: dev.online,
        invalidPayload: env.invalid,
      }).state === 'fresh';
    return { c1Freshness: c1, c2Freshness: c2, co2Fresh: co2 };
  }, [connOnline, lastUpdate, env, cell01, cell02]);

  // Load & dispose aeris_m1.glb once
  useEffect(() => {
    let active = true;
    let loadedRoot: THREE.Group | null = null;

    void loadOptimizedGlb('/models/aeris_m1.glb').then((scene) => {
      if (!active) {
        disposeObject3D(scene);
        return;
      }
      hideStrayObjects(scene);
      isolateMaterials(scene);
      applyEnvMapIntensity(scene, DEFAULT_STUDIO_LIGHTING.envMapIntensity);
      applyTextureAnisotropy(scene, gl);

      const pristineMap = new Map<string, number>();
      for (const key of ALL_STRUCTURAL_KEYS) {
        const node = scene.getObjectByName(key);
        if (node) {
          pristineMap.set(key, node.position.y);
        }
      }
      pristineYRef.current = pristineMap;
      loadedRoot = scene;
      setModelRoot(scene);
    });

    return () => {
      active = false;
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
      }
    };
  }, [gl]);

  // Dynamically stack active cells & re-frame camera whenever activeCellCount changes
  useEffect(() => {
    if (!modelRoot) return;
    const { stackedBaseY, compactBox } = stackActiveCells(
      modelRoot,
      pristineYRef.current,
      activeCellCount,
    );
    stackedBaseYRef.current = stackedBaseY;

    if (compactBox.isEmpty()) {
      modelRoot.updateMatrixWorld(true);
      modelRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.visible && !STRAY_OBJECT_NAMES.has(obj.name)) {
          const meshBox = new THREE.Box3().setFromObject(obj);
          if (!meshBox.isEmpty()) {
            const c = meshBox.getCenter(new THREE.Vector3());
            if (Math.abs(c.x) < 500 && Math.abs(c.y) < 500 && Math.abs(c.z) < 500) {
              compactBox.union(meshBox);
            }
          }
        }
      });
    }

    if (!compactBox.isEmpty()) {
      const center = compactBox.getCenter(new THREE.Vector3());
      const size = compactBox.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.1);
      const perspCam = camera as THREE.PerspectiveCamera;
      const fovRad = THREE.MathUtils.degToRad(perspCam.fov || 38);
      const aspect = perspCam.aspect || 1;
      const fitHeightDistance = size.y / (2 * Math.tan(fovRad / 2));
      const fitWidthDistance = size.x / (2 * Math.tan(fovRad / 2)) / aspect;
      const distance = Math.max(fitHeightDistance, fitWidthDistance, maxDim * 0.8) * 1.45;
      const logoNode = modelRoot.getObjectByName('AERIS_curved');
      const frontDir = new THREE.Vector3(0, 0, -1);
      if (logoNode) {
        const logoBox = new THREE.Box3().setFromObject(logoNode);
        if (!logoBox.isEmpty()) {
          const logoCenter = logoBox.getCenter(new THREE.Vector3());
          const dx = logoCenter.x - center.x;
          const dz = logoCenter.z - center.z;
          if (dx * dx + dz * dz > 1e-6) {
            frontDir.set(dx, 0, dz).normalize();
          }
        }
      }
      frontDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(15));
      const dir = new THREE.Vector3(frontDir.x, 0.22, frontDir.z).normalize();
      camTargetRef.current.copy(center);
      camPosRef.current.copy(center).addScaledVector(dir, distance);
      camera.position.copy(camPosRef.current);
      camera.near = Math.max(0.01, distance / 100);
      camera.far = Math.max(100, distance * 20);
      camera.updateProjectionMatrix();
      setCamBounds({ min: maxDim * 0.6, max: maxDim * 5 });
      if (controlsRef.current) {
        controlsRef.current.minDistance = maxDim * 0.6;
        controlsRef.current.maxDistance = maxDim * 5;
        controlsRef.current.target.copy(camTargetRef.current);
        controlsRef.current.update();
      }
      setLabelTopY(compactBox.max.y + maxDim * 0.08);
    }

    onClearInvalidSelection(activeCellCount);
  }, [modelRoot, activeCellCount, camera, onClearInvalidSelection]);

  // Reset camera smoothly on double-click / button
  useEffect(() => {
    if (resetSignal === 0) return;
    isResettingCamRef.current = true;
  }, [resetSignal]);

  // Apply cell visual bindings when data or activeCellCount changes
  useEffect(() => {
    if (!modelRoot) return;
    const c1Valid = cell01.data?.sensor_status === 'valid';
    const c2Valid = cell02.data?.sensor_status === 'valid';

    const slot1 = activeCellCount === 1 && !c1Valid && c2Valid ? cell02 : cell01;
    const fresh1 = activeCellCount === 1 && !c1Valid && c2Valid ? c2Freshness : c1Freshness;

    applyCellVisualState(modelRoot, 'cell_1', {
      phase: slot1.data?.phase ?? 'unknown',
      temperatureC: slot1.data?.temperature_c ?? null,
      freshness: fresh1.state,
      co2LedActive: co2Fresh,
    });

    if (activeCellCount >= 2) {
      applyCellVisualState(modelRoot, 'cell_2', {
        phase: cell02.data?.phase ?? 'unknown',
        temperatureC: cell02.data?.temperature_c ?? null,
        freshness: c2Freshness.state,
        co2LedActive: co2Fresh,
      });
    }
  }, [
    modelRoot,
    activeCellCount,
    cell01,
    cell02,
    c1Freshness,
    c2Freshness,
    co2Fresh,
  ]);

  // Update metallic ring position for selected cell
  useEffect(() => {
    if (!modelRoot || selectedCell === null || selectedCell < 1 || selectedCell > activeCellCount) {
      setRingY(null);
      return;
    }
    const node = modelRoot.getObjectByName(`cell_${String(selectedCell)}`);
    if (!node || !node.visible) {
      setRingY(null);
      return;
    }
    const box = new THREE.Box3().setFromObject(node);
    const center = box.getCenter(new THREE.Vector3());
    setRingY(center.y);
  }, [modelRoot, selectedCell, activeCellCount]);

  // Idle > 8s auto-rotate check
  const [autoRotate, setAutoRotate] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      setAutoRotate(false);
      return;
    }
    const id = window.setInterval(() => {
      const idleMs = Date.now() - lastInteractionMsRef.current;
      setAutoRotate(idleMs > 8000);
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [isVisible, lastInteractionMsRef]);

  const hasFault =
    (cell01.data?.phase === 'fault' && c1Freshness.state === 'fresh') ||
    (cell02.data?.phase === 'fault' && c2Freshness.state === 'fresh');

  useFrame((state, delta) => {
    if (!isVisible) return;
    const clampedDelta = Math.min(delta, 0.1);

    // 0. Smooth camera reset glide
    if (isResettingCamRef.current) {
      const targetPos = camPosRef.current;
      const targetLook = camTargetRef.current;
      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, targetPos.x, 8, clampedDelta),
        THREE.MathUtils.damp(camera.position.y, targetPos.y, 8, clampedDelta),
        THREE.MathUtils.damp(camera.position.z, targetPos.z, 8, clampedDelta),
      );
      if (controlsRef.current) {
        const t = controlsRef.current.target;
        t.set(
          THREE.MathUtils.damp(t.x, targetLook.x, 8, clampedDelta),
          THREE.MathUtils.damp(t.y, targetLook.y, 8, clampedDelta),
          THREE.MathUtils.damp(t.z, targetLook.z, 8, clampedDelta),
        );
        controlsRef.current.update();
        if (
          camera.position.distanceTo(targetPos) < 0.002 &&
          t.distanceTo(targetLook) < 0.002
        ) {
          camera.position.copy(targetPos);
          t.copy(targetLook);
          controlsRef.current.update();
          isResettingCamRef.current = false;
        }
      } else if (camera.position.distanceTo(targetPos) < 0.002) {
        camera.position.copy(targetPos);
        isResettingCamRef.current = false;
      }
    }

    if (!modelRoot) return;

    // 3. Fault pulse
    if (hasFault) {
      const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 3.2);
      if (cell01.data?.phase === 'fault' && c1Freshness.state === 'fresh') {
        applyCellVisualState(
          modelRoot,
          'cell_1',
          {
            phase: 'fault',
            temperatureC: cell01.data.temperature_c,
            freshness: c1Freshness.state,
            co2LedActive: co2Fresh,
          },
          pulse,
        );
      }
      if (activeCellCount >= 2 && cell02.data?.phase === 'fault' && c2Freshness.state === 'fresh') {
        applyCellVisualState(
          modelRoot,
          'cell_2',
          {
            phase: 'fault',
            temperatureC: cell02.data.temperature_c,
            freshness: c2Freshness.state,
            co2LedActive: co2Fresh,
          },
          pulse,
        );
      }
    }
  });

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    lastInteractionMsRef.current = Date.now();
    const hit = e.object;
    if (!hit.visible) return;
    const cellNum = extractCellNumber(hit);
    if (cellNum !== null && cellNum > activeCellCount) return;
    const part =
      resolvePartInfo(hit.name) ?? (cellNum ? resolvePartInfo(`cell_${String(cellNum)}`) : null);
    onSelect(cellNum, part);
  };

  return (
    <>
      <color attach="background" args={[COLORS.ink950]} />
      <StudioLighting />

      {modelRoot ? <primitive object={modelRoot} onClick={handlePointerClick} /> : null}

      {/* Metallic highlight ring for selected cell */}
      {ringY !== null ? (
        <mesh position={[0, ringY, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.215, 0.006, 12, 48]} />
          <meshStandardMaterial
            color={COLORS.violet300}
            emissive={COLORS.violet500}
            emissiveIntensity={1.1}
            metalness={0.85}
            roughness={0.2}
          />
        </mesh>
      ) : null}

      {/* Lightweight component label on tap */}
      {selectedPart ? (
        <Html position={[0, labelTopY, 0]} center distanceFactor={2.2} pointerEvents="none">
          <div className="whitespace-nowrap rounded-sm border border-violet-500/60 bg-ink-900/95 px-2.5 py-1 text-11 text-text-hi">
            {selectedPart.name}
          </div>
        </Html>
      ) : null}

      <ContactShadows
        position={[0, 0.001, 0]}
        opacity={0.45}
        scale={2.2}
        blur={2.1}
        far={1.8}
        frames={1}
        color="#000000"
      />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[INITIAL_CAM_TARGET.x, INITIAL_CAM_TARGET.y, INITIAL_CAM_TARGET.z]}
        enableDamping
        dampingFactor={0.07}
        enablePan={false}
        minDistance={camBounds.min}
        maxDistance={camBounds.max}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI * 0.48}
        autoRotate={autoRotate}
        autoRotateSpeed={0.45}
        onStart={() => {
          lastInteractionMsRef.current = Date.now();
          isResettingCamRef.current = false;
          setAutoRotate(false);
        }}
      />
    </>
  );
});

export interface TowerViewerProps {
  heightClassName?: string;
}

export function TowerViewer({ heightClassName }: TowerViewerProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const dataMode = useLiveStore((s) => s.dataMode);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const phaseDetail = useLiveStore((s) => s.system.data?.phase_detail ?? 'idle');
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const nowMs = useNowMs();

  const [resetSignal, setResetSignal] = useState(0);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [selectedPart, setSelectedPart] = useState<PartInfo | null>(null);
  const [pendingStartLock, setPendingStartLock] = useState(false);
  const startTimerRef = useRef<number | null>(null);
  const lastInteractionMsRef = useRef<number>(Date.now());

  useEffect(() => {
    if (pendingStartLock && phaseDetail === 'absorb') {
      setPendingStartLock(false);
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }
    }
  }, [pendingStartLock, phaseDetail]);

  useEffect(() => {
    return () => {
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current);
      }
    };
  }, []);

  const handleResetCamera = useCallback(() => {
    setResetSignal((n) => n + 1);
  }, []);

  const isLiveOnline = dataMode === 'live' && mqttClientConnected && connOnline;
  const isIdle = phaseDetail === 'idle';
  const canStartCycle = isLiveOnline && isIdle && !pendingStartLock;

  const handleStartCycle = useCallback(() => {
    if (!canStartCycle) return;
    setPendingStartLock(true);
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
    }
    startTimerRef.current = window.setTimeout(() => {
      setPendingStartLock(false);
      startTimerRef.current = null;
    }, 4500);
    void publishMqttCommand('start').catch(() => {
      setPendingStartLock(false);
      if (startTimerRef.current !== null) {
        window.clearTimeout(startTimerRef.current);
        startTimerRef.current = null;
      }
    });
  }, [canStartCycle]);

  const handleCanvasCreated = useCallback(({ gl }: { gl: THREE.WebGLRenderer }) => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = DEFAULT_STUDIO_LIGHTING.exposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.domElement.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
      },
      false,
    );
    gl.domElement.addEventListener(
      'webglcontextrestored',
      () => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = DEFAULT_STUDIO_LIGHTING.exposure;
        gl.outputColorSpace = THREE.SRGBColorSpace;
      },
      false,
    );
  }, []);

  const handlePointerMissed = useCallback(() => {
    setSelectedCell(null);
    setSelectedPart(null);
  }, []);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: connOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const c1Valid = cell01.data?.sensor_status === 'valid';
  const c2Valid = cell02.data?.sensor_status === 'valid';
  const detectedCellCount = (c1Valid ? 1 : 0) + (c2Valid ? 1 : 0);
  const activeCellCount = detectedCellCount > 0 ? detectedCellCount : 2;

  const handleSelect = useCallback((cellNum: number | null, part: PartInfo | null) => {
    setSelectedCell(cellNum);
    setSelectedPart(part);
  }, []);

  const handleClearInvalidSelection = useCallback((maxActive: number) => {
    setSelectedCell((prev) => (prev !== null && prev > maxActive ? null : prev));
  }, []);

  const selectedCellSlot =
    selectedCell === 1
      ? activeCellCount === 1 && !c1Valid && c2Valid
        ? cell02
        : cell01
      : selectedCell === 2
        ? cell02
        : null;
  const selectedCellFreshness = selectedCellSlot
    ? evaluateFreshness({
        tsIso: selectedCellSlot.data?.ts ?? null,
        nowMs,
        deviceOnline: devStatus.online,
        sensorStatus: selectedCellSlot.data?.sensor_status,
        invalidPayload: selectedCellSlot.invalid,
      })
    : null;

  const overlay =
    selectedCell !== null || selectedPart !== null ? (
      <div className="rounded border border-line bg-ink-900/95 p-3 text-11 flex flex-col gap-1.5">
        {selectedCell !== null && selectedCellSlot && selectedCellFreshness ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-medium text-violet-300">
                Unit {String(selectedCell)} (C{String(selectedCell)})
              </span>
              <StatusPill
                status={
                  selectedCellFreshness.state === 'fresh'
                    ? 'ok'
                    : selectedCellFreshness.state === 'stale'
                      ? 'warn'
                      : 'offline'
                }
                label={selectedCellFreshness.state}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono tabular-nums text-text-mid">
              <span>Suhu:</span>
              <span className="text-text-hi">
                {selectedCellSlot.data?.temperature_c !== null &&
                selectedCellSlot.data?.temperature_c !== undefined
                  ? `${selectedCellSlot.data.temperature_c.toFixed(1)} °C`
                  : '—'}
              </span>
              <span>Fase:</span>
              <span className="text-text-hi">{selectedCellSlot.data?.phase ?? '—'}</span>
              <span>Sensor:</span>
              <span className="text-text-hi">{selectedCellSlot.data?.sensor_status ?? '—'}</span>
              <span>Umur:</span>
              <span className="text-text-hi">{selectedCellFreshness.ageLabel ?? '—'}</span>
            </div>
          </>
        ) : selectedPart ? (
          <>
            <span className="font-medium text-text-hi">{selectedPart.name}</span>
            <span className="text-text-mid">{selectedPart.description}</span>
          </>
        ) : null}
      </div>
    ) : null;

  const startButtonTooltip = !isLiveOnline
    ? 'Perangkat offline atau belum terhubung ke MQTT'
    : !isIdle
      ? 'Siklus sedang berjalan'
      : pendingStartLock
        ? 'Mengirim perintah start ke perangkat...'
        : 'Mulai siklus AERIS (Absorb → Regen → Cooling → Harvest → Idle)';

  return (
    <ViewportShell
      demoMode={demoMode}
      freshness={devStatus.freshness}
      ageLabel={devStatus.ageLabel}
      onResetCamera={handleResetCamera}
      overlayBottomLeft={overlay}
      heightClassName={heightClassName}
      toolbarExtra={
        <button
          type="button"
          onClick={handleStartCycle}
          disabled={!canStartCycle}
          title={startButtonTooltip}
          className={[
            'inline-flex items-center gap-1.5 rounded-full border-0 px-3 py-1.5 text-[11px] font-medium backdrop-blur-md transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-emerald-400/40',
            canStartCycle
              ? 'bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35 active:scale-[0.98]'
              : 'cursor-not-allowed bg-black/50 text-white/45',
          ].join(' ')}
        >
          <Play className="h-3 w-3" />
          <span>{pendingStartLock ? 'Memulai...' : isIdle ? 'Start' : 'Siklus Berjalan'}</span>
        </button>
      }
    >
      {({ isVisible, onUserInteract }) =>
        isWebGLAvailable() ? (
          <WebGLErrorBoundary>
            <Canvas
              frameloop={isVisible ? 'always' : 'never'}
              dpr={TOWER_DPR}
              gl={TOWER_GL_CONFIG}
              onCreated={handleCanvasCreated}
              camera={TOWER_CAMERA_CONFIG}
              onPointerDown={() => {
                lastInteractionMsRef.current = Date.now();
                onUserInteract();
              }}
              onPointerMissed={handlePointerMissed}
            >
              <TowerScene
                isVisible={isVisible}
                resetSignal={resetSignal}
                selectedCell={selectedCell}
                selectedPart={selectedPart}
                activeCellCount={activeCellCount}
                lastInteractionMsRef={lastInteractionMsRef}
                onSelect={handleSelect}
                onClearInvalidSelection={handleClearInvalidSelection}
              />
            </Canvas>
          </WebGLErrorBoundary>
        ) : (
          <div className="flex h-full w-full items-center justify-center p-4 text-center text-12 text-on-surface-muted">
            WebGL tidak tersedia pada perangkat atau browser ini.
          </div>
        )
      }
    </ViewportShell>
  );
}
export default TowerViewer;
