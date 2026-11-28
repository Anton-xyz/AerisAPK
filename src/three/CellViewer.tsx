import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { usePreferencesStore } from '@/data/preferencesStore';
import { COLORS } from '@/design/tokens';
import { resolvePartInfo, type PartInfo } from '@/features/cells/parts';
import { applyCellVisualState } from '@/three/binding';
import { disposeObject3D, isolateMaterials, loadOptimizedGlb } from '@/three/modelLoader';
import { StudioLighting } from '@/three/StudioLighting';
import { ViewportShell } from '@/three/ViewportShell';

const CELL_EXPLODE_OFFSETS: ReadonlyArray<{ match: RegExp; y: number; x: number }> = [
  { match: /_iris_top_/, y: 0.16, x: 0 },
  { match: /_iris_bot_/, y: -0.14, x: 0 },
  { match: /_shell$/, y: 0, x: 0.2 },
  { match: /_sleeve$/, y: 0, x: -0.18 },
  { match: /_sorbent$|_monolith$|_carbon$/, y: 0.06, x: 0 },
  { match: /_core$/, y: -0.05, x: 0 },
  { match: /_electrode/, y: 0.11, x: 0 },
];

const CELL_CAM_POS = new THREE.Vector3(0.45, 0.28, 0.52);
const CELL_CAM_TARGET = new THREE.Vector3(0, 0.11, 0);

interface CellSceneProps {
  cellKey: 'cell_01' | 'cell_02';
  isVisible: boolean;
  exploded: boolean;
  lowQuality: boolean;
  resetSignal: number;
  selectedPart: PartInfo | null;
  lastInteractionMsRef: React.MutableRefObject<number>;
  onSelectPart: (part: PartInfo | null) => void;
}

function CellScene({
  cellKey,
  isVisible,
  exploded,
  lowQuality,
  resetSignal,
  selectedPart,
  lastInteractionMsRef,
  onSelectPart,
}: CellSceneProps) {
  const { camera, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [modelRoot, setModelRoot] = useState<THREE.Group | null>(null);
  const basePosRef = useRef<Map<THREE.Object3D, THREE.Vector3>>(new Map());
  const explodeProgressRef = useRef(0);

  const nowMs = useNowMs();
  const cellSlot = useLiveStore((s) => s[cellKey]);
  const env = useLiveStore((s) => s.environment);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: connOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const cellFreshness = evaluateFreshness({
    tsIso: cellSlot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cellSlot.data?.sensor_status,
    invalidPayload: cellSlot.invalid,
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

  useEffect(() => {
    let active = true;
    let loadedRoot: THREE.Group | null = null;

    void loadOptimizedGlb('/models/aeris_c1.glb').then((scene) => {
      if (!active) {
        disposeObject3D(scene);
        return;
      }
      isolateMaterials(scene);

      const baseMap = new Map<THREE.Object3D, THREE.Vector3>();
      scene.traverse((obj) => {
        if (CELL_EXPLODE_OFFSETS.some((rule) => rule.match.test(obj.name))) {
          baseMap.set(obj, obj.position.clone());
        }
      });
      basePosRef.current = baseMap;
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

  useEffect(() => {
    if (resetSignal === 0) return;
    camera.position.copy(CELL_CAM_POS);
    if (controlsRef.current) {
      controlsRef.current.target.copy(CELL_CAM_TARGET);
      controlsRef.current.update();
    }
    invalidate();
  }, [resetSignal, camera, invalidate]);

  useEffect(() => {
    if (!modelRoot) return;
    applyCellVisualState(modelRoot, 'cell_1', {
      phase: cellSlot.data?.phase ?? 'unknown',
      temperatureC: cellSlot.data?.temperature_c ?? null,
      freshness: cellFreshness.state,
      co2LedActive: co2Fresh,
    });
    invalidate();
  }, [modelRoot, cellSlot.data, cellFreshness.state, co2Fresh, invalidate]);

  useEffect(() => {
    invalidate();
  }, [exploded, invalidate]);

  const [autoRotate, setAutoRotate] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      setAutoRotate(false);
      return;
    }
    const id = window.setInterval(() => {
      const shouldRotate = Date.now() - lastInteractionMsRef.current > 8000;
      setAutoRotate((prev) => {
        if (prev !== shouldRotate && shouldRotate) invalidate();
        return shouldRotate;
      });
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [isVisible, lastInteractionMsRef, invalidate]);

  const hasFault = cellSlot.data?.phase === 'fault' && cellFreshness.state === 'fresh';

  // Battery-saving animation invalidation: autoRotate <= 24 fps, fault <= 4 fps
  useEffect(() => {
    if (!isVisible) return;
    if (autoRotate) {
      const id = window.setInterval(() => {
        if (controlsRef.current) {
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
  }, [isVisible, hasFault, autoRotate, invalidate]);

  useFrame((state, delta) => {
    if (!isVisible || !modelRoot) return;
    const clampedDelta = Math.min(delta, 0.1);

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

      for (const [obj, basePos] of basePosRef.current.entries()) {
        const rule = CELL_EXPLODE_OFFSETS.find((r) => r.match.test(obj.name));
        if (rule) {
          obj.position.set(basePos.x + rule.x * eased, basePos.y + rule.y * eased, basePos.z);
        }
      }
      invalidate();
    }

    if (hasFault && cellSlot.data) {
      const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 3.2);
      applyCellVisualState(
        modelRoot,
        'cell_1',
        {
          phase: 'fault',
          temperatureC: cellSlot.data.temperature_c,
          freshness: cellFreshness.state,
          co2LedActive: co2Fresh,
        },
        pulse,
      );
    }
  });

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    lastInteractionMsRef.current = Date.now();
    const info = resolvePartInfo(e.object.name);
    onSelectPart(info);
    invalidate();
  };

  return (
    <>
      <color attach="background" args={[COLORS.ink950]} />
      <StudioLighting />

      {modelRoot ? <primitive object={modelRoot} onClick={handlePointerClick} /> : null}

      {selectedPart ? (
        <Html position={[0, 0.3, 0]} center distanceFactor={1.1} pointerEvents="none">
          <div className="whitespace-nowrap rounded-sm border border-violet-500/60 bg-ink-900/95 px-2.5 py-1 text-11 text-text-hi">
            {selectedPart.name}
          </div>
        </Html>
      ) : null}

      {!lowQuality ? (
        <ContactShadows
          position={[0, -0.01, 0]}
          opacity={0.45}
          scale={0.9}
          blur={2.0}
          far={0.7}
          frames={1}
          color="#000000"
        />
      ) : null}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[CELL_CAM_TARGET.x, CELL_CAM_TARGET.y, CELL_CAM_TARGET.z]}
        enablePan={false}
        minDistance={0.28}
        maxDistance={1.15}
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

export interface CellViewerProps {
  cellKey?: 'cell_01' | 'cell_02';
  heightClassName?: string;
}

export function CellViewer({ cellKey = 'cell_01', heightClassName }: CellViewerProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const nowMs = useNowMs();

  const prefLowQuality = usePreferencesStore((s) => s.lowQuality3D);
  const [exploded, setExploded] = useState(false);
  const [lowQualityOverride, setLowQualityOverride] = useState<boolean | null>(null);
  const lowQuality = lowQualityOverride ?? prefLowQuality;
  const [resetSignal, setResetSignal] = useState(0);
  const [selectedPart, setSelectedPart] = useState<PartInfo | null>(null);
  const lastInteractionMsRef = useRef<number>(Date.now());

  const devStatus = evaluateDeviceStatus({
    connectionOnline: connOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const overlay = selectedPart ? (
    <div className="rounded border border-line bg-ink-900/95 p-3 text-11 flex flex-col gap-1">
      <span className="font-medium text-text-hi">{selectedPart.name}</span>
      <span className="text-text-mid">{selectedPart.description}</span>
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
            position: [CELL_CAM_POS.x, CELL_CAM_POS.y, CELL_CAM_POS.z],
            fov: 38,
            near: 0.01,
            far: 20,
          }}
          onPointerDown={() => {
            lastInteractionMsRef.current = Date.now();
            onUserInteract();
          }}
          onPointerMissed={() => {
            setSelectedPart(null);
          }}
        >
          <CellScene
            cellKey={cellKey}
            isVisible={isVisible}
            exploded={exploded}
            lowQuality={lowQuality}
            resetSignal={resetSignal}
            selectedPart={selectedPart}
            lastInteractionMsRef={lastInteractionMsRef}
            onSelectPart={setSelectedPart}
          />
        </Canvas>
      )}
    </ViewportShell>
  );
}
export default CellViewer;
