import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { usePreferencesStore } from '@/data/preferencesStore';
import { StatusPill } from '@/design';
import { COLORS } from '@/design/tokens';
import { extractCellNumber, resolvePartInfo, type PartInfo } from '@/features/cells/parts';
import { applyCellVisualState, applyT6ConceptDimming } from '@/three/binding';
import { disposeObject3D, isolateMaterials, loadOptimizedGlb } from '@/three/modelLoader';
import { StudioLighting } from '@/three/StudioLighting';
import { ViewportShell } from '@/three/ViewportShell';

const TOWER_EXPLODE_OFFSETS: Readonly<Record<string, number>> = {
  footplate: -0.06,
  base: 0,
  cell_1: 0.12,
  cell_2: 0.28,
  cell_3: 0.44,
  cell_4: 0.6,
  cell_5: 0.76,
  cell_6: 0.92,
  crown: 1.12,
};

const INITIAL_CAM_POS = new THREE.Vector3(1.15, 1.05, 1.45);
const INITIAL_CAM_TARGET = new THREE.Vector3(0, 0.72, 0);

interface TowerSceneProps {
  isVisible: boolean;
  exploded: boolean;
  lowQuality: boolean;
  resetSignal: number;
  selectedCell: number | null;
  selectedPart: PartInfo | null;
  lastInteractionMsRef: React.MutableRefObject<number>;
  onSelect: (cellNum: number | null, part: PartInfo | null) => void;
}

function TowerScene({
  isVisible,
  exploded,
  lowQuality,
  resetSignal,
  selectedCell,
  selectedPart,
  lastInteractionMsRef,
  onSelect,
}: TowerSceneProps) {
  const { camera, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [modelRoot, setModelRoot] = useState<THREE.Group | null>(null);
  const basePositionsRef = useRef<Map<string, number>>(new Map());
  const explodeProgressRef = useRef<number>(0);
  const [ringY, setRingY] = useState<number | null>(null);

  const nowMs = useNowMs();
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const env = useLiveStore((s) => s.environment);
  const blowerMeasured = useLiveStore((s) => s.system.data?.blower_measured ?? 'unknown');
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: connOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const c1Freshness = evaluateFreshness({
    tsIso: cell01.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cell01.data?.sensor_status,
    invalidPayload: cell01.invalid,
  });

  const c2Freshness = evaluateFreshness({
    tsIso: cell02.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cell02.data?.sensor_status,
    invalidPayload: cell02.invalid,
  });

  const co2Fresh =
    devStatus.online &&
    env.data !== null &&
    !env.invalid &&
    env.data.co2_valid &&
    env.data.co2_ppm !== null &&
    evaluateFreshness({
      tsIso: env.data.ts,
      nowMs,
      deviceOnline: devStatus.online,
      invalidPayload: env.invalid,
    }).state === 'fresh';

  // Load & dispose aeris_m1.glb
  useEffect(() => {
    let active = true;
    let loadedRoot: THREE.Group | null = null;

    void loadOptimizedGlb('/models/aeris_m1.glb').then((scene) => {
      if (!active) {
        disposeObject3D(scene);
        return;
      }
      isolateMaterials(scene);
      applyT6ConceptDimming(scene);

      const map = new Map<string, number>();
      for (const key of Object.keys(TOWER_EXPLODE_OFFSETS)) {
        const node = scene.getObjectByName(key);
        if (node) {
          map.set(key, node.position.y);
        }
      }
      basePositionsRef.current = map;
      loadedRoot = scene;
      setModelRoot(scene);
      invalidate();
    });

    return () => {
      active = false;
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
      }
    };
  }, [invalidate]);

  // Reset camera on double-click / button
  useEffect(() => {
    if (resetSignal === 0) return;
    camera.position.copy(INITIAL_CAM_POS);
    if (controlsRef.current) {
      controlsRef.current.target.copy(INITIAL_CAM_TARGET);
      controlsRef.current.update();
    }
    invalidate();
  }, [resetSignal, camera, invalidate]);

  // Apply cell visual bindings when data changes
  useEffect(() => {
    if (!modelRoot) return;
    applyCellVisualState(modelRoot, 'cell_1', {
      phase: cell01.data?.phase ?? 'unknown',
      temperatureC: cell01.data?.temperature_c ?? null,
      freshness: c1Freshness.state,
      co2LedActive: co2Fresh,
    });
    applyCellVisualState(modelRoot, 'cell_2', {
      phase: cell02.data?.phase ?? 'unknown',
      temperatureC: cell02.data?.temperature_c ?? null,
      freshness: c2Freshness.state,
      co2LedActive: co2Fresh,
    });
    invalidate();
  }, [
    modelRoot,
    cell01.data,
    cell02.data,
    c1Freshness.state,
    c2Freshness.state,
    co2Fresh,
    invalidate,
  ]);

  // Update metallic ring position for selected cell
  useEffect(() => {
    if (!modelRoot || (selectedCell !== 1 && selectedCell !== 2)) {
      setRingY(null);
      return;
    }
    const node = modelRoot.getObjectByName(`cell_${String(selectedCell)}`);
    if (!node) {
      setRingY(null);
      return;
    }
    const box = new THREE.Box3().setFromObject(node);
    const center = box.getCenter(new THREE.Vector3());
    setRingY(center.y);
    invalidate();
  }, [modelRoot, selectedCell, exploded, invalidate]);

  // Kick off invalidation when explode state toggles
  useEffect(() => {
    invalidate();
  }, [exploded, invalidate]);

  // Idle > 8s auto-rotate check (lightweight 1s interval, only invalidates when idle)
  const [autoRotate, setAutoRotate] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      setAutoRotate(false);
      return;
    }
    const id = window.setInterval(() => {
      const idleMs = Date.now() - lastInteractionMsRef.current;
      const shouldRotate = idleMs > 8000;
      setAutoRotate((prev) => {
        if (prev !== shouldRotate && shouldRotate) {
          invalidate();
        }
        return shouldRotate;
      });
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [isVisible, lastInteractionMsRef, invalidate]);

  const hasFault =
    (cell01.data?.phase === 'fault' && c1Freshness.state === 'fresh') ||
    (cell02.data?.phase === 'fault' && c2Freshness.state === 'fresh');

  // Battery-saving animation invalidation: fan <= 24 fps, fault <= 4 fps, autoRotate <= 24 fps
  // Stops completely when !isVisible
  useEffect(() => {
    if (!isVisible) return;
    if (blowerMeasured === 'on' || autoRotate) {
      const id = window.setInterval(() => {
        if (autoRotate && controlsRef.current) {
          controlsRef.current.update();
        }
        invalidate();
      }, 1000 / 24);
      return () => {
        window.clearInterval(id);
      };
    }
    if (hasFault) {
      const id = window.setInterval(() => {
        invalidate();
      }, 250);
      return () => {
        window.clearInterval(id);
      };
    }
    return undefined;
  }, [isVisible, blowerMeasured, hasFault, autoRotate, invalidate]);

  useFrame((state, delta) => {
    if (!isVisible || !modelRoot) return;
    const clampedDelta = Math.min(delta, 0.1);

    // 1. Explode animation (400ms @ 60fps)
    const targetProgress = exploded ? 1 : 0;
    const curProgress = explodeProgressRef.current;
    if (Math.abs(targetProgress - curProgress) > 0.002) {
      const step = Math.min(1, clampedDelta / 0.4);
      const next =
        targetProgress > curProgress
          ? Math.min(1, curProgress + step)
          : Math.max(0, curProgress - step);
      explodeProgressRef.current = next;
      const eased = 1 - Math.pow(1 - next, 3);
      for (const [key, offset] of Object.entries(TOWER_EXPLODE_OFFSETS)) {
        const node = modelRoot.getObjectByName(key);
        const baseY = basePositionsRef.current.get(key);
        if (node && baseY !== undefined) {
          node.position.y = baseY + offset * eased;
        }
      }
      invalidate();
    }

    // 2. Crown fan rotation ONLY when blower_measured === 'on' (invalidated at max 24 fps)
    if (blowerMeasured === 'on') {
      const fan = modelRoot.getObjectByName('crown_fan');
      if (fan) {
        fan.rotation.y += clampedDelta * 6.5;
      }
    }

    // 3. Slow fault pulse (invalidated at max 4 fps unless fan/user interaction)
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
      if (cell02.data?.phase === 'fault' && c2Freshness.state === 'fresh') {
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
    const cellNum = extractCellNumber(hit);
    const part =
      resolvePartInfo(hit.name) ?? (cellNum ? resolvePartInfo(`cell_${String(cellNum)}`) : null);
    onSelect(cellNum, part);
    invalidate();
  };

  const t6Anchor = useMemo(() => {
    if (!modelRoot) return null;
    const c4 = modelRoot.getObjectByName('cell_4');
    return c4 ? new THREE.Vector3(0.24, c4.position.y + 0.85, 0) : new THREE.Vector3(0.24, 1.0, 0);
  }, [modelRoot]);

  return (
    <>
      <color attach="background" args={[COLORS.ink950]} />
      <StudioLighting />

      {modelRoot ? <primitive object={modelRoot} onClick={handlePointerClick} /> : null}

      {/* Metallic highlight ring for selected Cell_01 or Cell_02 */}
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

      {/* Permanent T6 concept label on dimmed cell_3..cell_6 */}
      {t6Anchor ? (
        <Html position={t6Anchor} center distanceFactor={2.2} pointerEvents="none">
          <div className="whitespace-nowrap rounded-sm border border-line bg-ink-900/90 px-2 py-0.5 font-mono text-11 text-text-mid">
            Konsep T6 — tidak terpasang
          </div>
        </Html>
      ) : null}

      {/* Lightweight component label on tap */}
      {selectedPart ? (
        <Html position={[0, 1.65, 0]} center distanceFactor={2.2} pointerEvents="none">
          <div className="whitespace-nowrap rounded-sm border border-violet-500/60 bg-ink-900/95 px-2.5 py-1 text-11 text-text-hi">
            {selectedPart.name}
          </div>
        </Html>
      ) : null}

      {!lowQuality ? (
        <ContactShadows
          position={[0, 0.001, 0]}
          opacity={0.45}
          scale={2.2}
          blur={2.1}
          far={1.8}
          frames={1}
          color="#000000"
        />
      ) : null}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[INITIAL_CAM_TARGET.x, INITIAL_CAM_TARGET.y, INITIAL_CAM_TARGET.z]}
        enablePan={false}
        minDistance={0.65}
        maxDistance={2.8}
        minPolarAngle={0.18}
        maxPolarAngle={Math.PI * 0.48}
        autoRotate={autoRotate}
        autoRotateSpeed={0.45}
        onStart={() => {
          lastInteractionMsRef.current = Date.now();
          setAutoRotate(false);
        }}
        onChange={() => {
          invalidate();
        }}
      />
    </>
  );
}

export interface TowerViewerProps {
  heightClassName?: string;
}

export function TowerViewer({ heightClassName }: TowerViewerProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const nowMs = useNowMs();

  const prefLowQuality = usePreferencesStore((s) => s.lowQuality3D);
  const [exploded, setExploded] = useState(false);
  const [lowQualityOverride, setLowQualityOverride] = useState<boolean | null>(null);
  const lowQuality = lowQualityOverride ?? prefLowQuality;
  const [resetSignal, setResetSignal] = useState(0);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [selectedPart, setSelectedPart] = useState<PartInfo | null>(null);
  const lastInteractionMsRef = useRef<number>(Date.now());

  const devStatus = evaluateDeviceStatus({
    connectionOnline: connOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const handleSelect = useCallback((cellNum: number | null, part: PartInfo | null) => {
    setSelectedCell(cellNum);
    setSelectedPart(part);
  }, []);

  const selectedCellSlot = selectedCell === 1 ? cell01 : selectedCell === 2 ? cell02 : null;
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
        {selectedCell !== null && selectedCell >= 3 ? (
          <>
            <span className="font-mono font-medium text-text-hi">Cell_0{String(selectedCell)}</span>
            <span className="text-text-mid">Konsep T6 — tidak terpasang</span>
          </>
        ) : selectedCellSlot && selectedCellFreshness ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-medium text-violet-300">
                Cell_0{String(selectedCell)}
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

  return (
    <ViewportShell
      demoMode={demoMode}
      freshness={devStatus.freshness}
      ageLabel={devStatus.ageLabel}
      exploded={exploded}
      onToggleExplode={() => {
        setExploded((v) => !v);
      }}
      lowQuality={lowQuality}
      onToggleLowQuality={() => {
        setLowQualityOverride(!lowQuality);
      }}
      onResetCamera={() => {
        setResetSignal((n) => n + 1);
      }}
      overlayBottomLeft={overlay}
      heightClassName={heightClassName}
    >
      {({ isVisible, onUserInteract }) => (
        <Canvas
          frameloop="demand"
          dpr={lowQuality ? 1 : [1, 1.5]}
          camera={{
            position: [INITIAL_CAM_POS.x, INITIAL_CAM_POS.y, INITIAL_CAM_POS.z],
            fov: 38,
            near: 0.05,
            far: 40,
          }}
          onPointerDown={() => {
            lastInteractionMsRef.current = Date.now();
            onUserInteract();
          }}
          onPointerMissed={() => {
            setSelectedCell(null);
            setSelectedPart(null);
          }}
        >
          <TowerScene
            isVisible={isVisible}
            exploded={exploded}
            lowQuality={lowQuality}
            resetSignal={resetSignal}
            selectedCell={selectedCell}
            selectedPart={selectedPart}
            lastInteractionMsRef={lastInteractionMsRef}
            onSelect={handleSelect}
          />
        </Canvas>
      )}
    </ViewportShell>
  );
}
export default TowerViewer;
