import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Html, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { COLORS } from '@/design/tokens';
import { resolvePartInfo, type PartInfo } from '@/features/cells/parts';
import { applyCellVisualState } from '@/three/binding';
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
const CELL_DPR: [number, number] = [1, 1.5];
const CELL_GL_CONFIG = { antialias: true, powerPreference: 'high-performance' } as const;
const CELL_CAMERA_CONFIG = {
  position: [CELL_CAM_POS.x, CELL_CAM_POS.y, CELL_CAM_POS.z] as [number, number, number],
  fov: 38,
  near: 0.01,
  far: 20,
};

interface CellSceneProps {
  cellKey: 'cell_01' | 'cell_02';
  isVisible: boolean;
  exploded: boolean;
  resetSignal: number;
  selectedPart: PartInfo | null;
  lastInteractionMsRef: React.MutableRefObject<number>;
  fpsRef: React.RefObject<HTMLSpanElement>;
  onSelectPart: (part: PartInfo | null) => void;
}

const CellScene = memo(function CellScene({
  cellKey,
  isVisible,
  exploded,
  resetSignal,
  selectedPart,
  lastInteractionMsRef,
  fpsRef,
  onSelectPart,
}: CellSceneProps) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [modelRoot, setModelRoot] = useState<THREE.Group | null>(null);
  const basePosRef = useRef<Map<THREE.Object3D, THREE.Vector3>>(new Map());
  const explodeProgressRef = useRef(0);
  const fpsFramesRef = useRef(0);
  const fpsLastMsRef = useRef(performance.now());
  const isResettingCamRef = useRef(false);

  const cellSlot = useLiveStore((s) => s[cellKey]);
  const env = useLiveStore((s) => s.environment);
  const connOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const { cellFreshness, co2Fresh } = useMemo(() => {
    const evalNowMs = Date.now();
    const dev = evaluateDeviceStatus({
      connectionOnline: connOnline,
      lastUpdateIso: lastUpdate,
      fallbackTsIso: env.data?.ts ?? null,
      nowMs: evalNowMs,
    });
    const cellFresh = evaluateFreshness({
      tsIso: cellSlot.data?.ts ?? null,
      nowMs: evalNowMs,
      deviceOnline: dev.online,
      sensorStatus: cellSlot.data?.sensor_status,
      invalidPayload: cellSlot.invalid,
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
    return { cellFreshness: cellFresh, co2Fresh: co2 };
  }, [connOnline, lastUpdate, env, cellSlot]);

  useEffect(() => {
    let active = true;
    let loadedRoot: THREE.Group | null = null;

    void loadOptimizedGlb('/models/aeris_c1.glb').then((scene) => {
      if (!active) {
        disposeObject3D(scene);
        return;
      }
      isolateMaterials(scene);
      applyEnvMapIntensity(scene, DEFAULT_STUDIO_LIGHTING.envMapIntensity);
      applyTextureAnisotropy(scene, gl);

      const baseMap = new Map<THREE.Object3D, THREE.Vector3>();
      scene.traverse((obj) => {
        if (CELL_EXPLODE_OFFSETS.some((rule) => rule.match.test(obj.name))) {
          baseMap.set(obj, obj.position.clone());
        }
      });
      basePosRef.current = baseMap;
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

  useEffect(() => {
    if (resetSignal === 0) return;
    isResettingCamRef.current = true;
  }, [resetSignal]);

  useEffect(() => {
    if (!modelRoot) return;
    applyCellVisualState(modelRoot, 'cell_1', {
      phase: cellSlot.data?.phase ?? 'unknown',
      temperatureC: cellSlot.data?.temperature_c ?? null,
      freshness: cellFreshness.state,
      co2LedActive: co2Fresh,
    });
  }, [modelRoot, cellSlot.data, cellFreshness.state, co2Fresh]);

  const [autoRotate, setAutoRotate] = useState(false);
  useEffect(() => {
    if (!isVisible) {
      setAutoRotate(false);
      return;
    }
    const id = window.setInterval(() => {
      setAutoRotate(Date.now() - lastInteractionMsRef.current > 8000);
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [isVisible, lastInteractionMsRef]);

  const hasFault = cellSlot.data?.phase === 'fault' && cellFreshness.state === 'fresh';

  useFrame((state, delta) => {
    if (!isVisible) return;
    const clampedDelta = Math.min(delta, 0.1);

    if (isResettingCamRef.current) {
      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, CELL_CAM_POS.x, 8, clampedDelta),
        THREE.MathUtils.damp(camera.position.y, CELL_CAM_POS.y, 8, clampedDelta),
        THREE.MathUtils.damp(camera.position.z, CELL_CAM_POS.z, 8, clampedDelta),
      );
      if (controlsRef.current) {
        const t = controlsRef.current.target;
        t.set(
          THREE.MathUtils.damp(t.x, CELL_CAM_TARGET.x, 8, clampedDelta),
          THREE.MathUtils.damp(t.y, CELL_CAM_TARGET.y, 8, clampedDelta),
          THREE.MathUtils.damp(t.z, CELL_CAM_TARGET.z, 8, clampedDelta),
        );
        controlsRef.current.update();
        if (
          camera.position.distanceTo(CELL_CAM_POS) < 0.002 &&
          t.distanceTo(CELL_CAM_TARGET) < 0.002
        ) {
          camera.position.copy(CELL_CAM_POS);
          t.copy(CELL_CAM_TARGET);
          controlsRef.current.update();
          isResettingCamRef.current = false;
        }
      } else if (camera.position.distanceTo(CELL_CAM_POS) < 0.002) {
        camera.position.copy(CELL_CAM_POS);
        isResettingCamRef.current = false;
      }
    }

    fpsFramesRef.current += 1;
    const nowPerf = performance.now();
    const elapsedMs = nowPerf - fpsLastMsRef.current;
    if (elapsedMs >= 500) {
      const fps = Math.round((fpsFramesRef.current * 1000) / elapsedMs);
      if (fpsRef.current) {
        fpsRef.current.textContent = `${String(fps)} FPS`;
      }
      fpsFramesRef.current = 0;
      fpsLastMsRef.current = nowPerf;
    }

    if (!modelRoot) return;

    const targetProgress = exploded ? 1 : 0;
    const prevProgress = explodeProgressRef.current;
    if (Math.abs(targetProgress - prevProgress) > 0.0005) {
      const next = THREE.MathUtils.damp(prevProgress, targetProgress, 10, clampedDelta);
      explodeProgressRef.current = Math.abs(targetProgress - next) < 0.0005 ? targetProgress : next;
      const eased = 1 - Math.pow(1 - explodeProgressRef.current, 3);

      for (const [obj, basePos] of basePosRef.current.entries()) {
        const rule = CELL_EXPLODE_OFFSETS.find((r) => r.match.test(obj.name));
        if (rule) {
          obj.position.set(basePos.x + rule.x * eased, basePos.y + rule.y * eased, basePos.z);
        }
      }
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

      <ContactShadows
        position={[0, -0.01, 0]}
        opacity={0.45}
        scale={0.9}
        blur={2.0}
        far={0.7}
        frames={1}
        color="#000000"
      />

      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={[CELL_CAM_TARGET.x, CELL_CAM_TARGET.y, CELL_CAM_TARGET.z]}
        enableDamping
        dampingFactor={0.07}
        enablePan={false}
        minDistance={0.28}
        maxDistance={1.15}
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

  const [exploded, setExploded] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [selectedPart, setSelectedPart] = useState<PartInfo | null>(null);
  const lastInteractionMsRef = useRef<number>(Date.now());

  const handleToggleExplode = useCallback(() => {
    setExploded((v) => !v);
  }, []);

  const handleResetCamera = useCallback(() => {
    setResetSignal((n) => n + 1);
  }, []);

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
    setSelectedPart(null);
  }, []);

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
      onToggleExplode={handleToggleExplode}
      onResetCamera={handleResetCamera}
      overlayBottomLeft={overlay}
      heightClassName={heightClassName}
    >
      {({ isVisible, onUserInteract, fpsRef }) =>
        isWebGLAvailable() ? (
          <WebGLErrorBoundary>
            <Canvas
              frameloop={isVisible ? 'always' : 'never'}
              dpr={CELL_DPR}
              gl={CELL_GL_CONFIG}
              onCreated={handleCanvasCreated}
              camera={CELL_CAMERA_CONFIG}
              onPointerDown={() => {
                lastInteractionMsRef.current = Date.now();
                onUserInteract();
              }}
              onPointerMissed={handlePointerMissed}
            >
              <CellScene
                cellKey={cellKey}
                isVisible={isVisible}
                exploded={exploded}
                resetSignal={resetSignal}
                selectedPart={selectedPart}
                lastInteractionMsRef={lastInteractionMsRef}
                fpsRef={fpsRef}
                onSelectPart={setSelectedPart}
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
export default CellViewer;
