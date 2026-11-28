import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import {
  applyEnvMapIntensity,
  createStudioLighting,
  DEFAULT_STUDIO_LIGHTING,
  type StudioLightingRig,
} from '@/three/studioLightingCore';

type ModelKey = 'aeris_c1.glb' | 'aeris_m1.glb';

interface SceneStats {
  triangles: number;
  meshes: number;
}

interface ViewportHandle {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  root: THREE.Group | null;
  lighting: StudioLightingRig;
}

function measureScene(root: THREE.Object3D): SceneStats {
  let triangles = 0;
  let meshes = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
      meshes += 1;
      const geom = obj.geometry;
      if (geom.index) {
        triangles += Math.floor(geom.index.count / 3);
      } else {
        const posAttr: unknown = geom.getAttribute('position');
        if (
          posAttr instanceof THREE.BufferAttribute ||
          posAttr instanceof THREE.InterleavedBufferAttribute
        ) {
          triangles += Math.floor(posAttr.count / 3);
        }
      }
    }
  });
  return { triangles, meshes };
}

function fitCameraToObject(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  targetObj: THREE.Object3D,
  padding = 1.6,
): void {
  const box = new THREE.Box3().setFromObject(targetObj);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.02);
  const dist = maxDim * padding;

  controls.target.copy(center);
  camera.position.set(center.x + dist * 0.8, center.y + dist * 0.45, center.z + dist * 0.8);
  camera.near = Math.max(0.001, dist * 0.01);
  camera.far = Math.max(50, dist * 50);
  camera.updateProjectionMatrix();
  controls.update();
}

function findMatchingNodes(root: THREE.Object3D, keywords: string[]): THREE.Object3D[] {
  const matches: THREE.Object3D[] = [];
  root.traverse((obj) => {
    const name = obj.name.toLowerCase();
    if (keywords.some((kw) => name.includes(kw))) {
      matches.push(obj);
    }
  });
  return matches;
}

export default function DevModelsPage() {
  const [model, setModel] = useState<ModelKey>('aeris_c1.glb');
  const [wireframe, setWireframe] = useState(false);
  const [status, setStatus] = useState('Memuat model...');
  const [origStats, setOrigStats] = useState<SceneStats | null>(null);
  const [optStats, setOptStats] = useState<SceneStats | null>(null);

  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);

  const handlesRef = useRef<{ left: ViewportHandle | null; right: ViewportHandle | null }>({
    left: null,
    right: null,
  });

  useEffect(() => {
    const leftEl = leftRef.current;
    const rightEl = rightRef.current;
    if (!leftEl || !rightEl) return;

    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;
    setStatus(`Memuat ${model}...`);
    setOrigStats(null);
    setOptStats(null);

    const setupViewport = (container: HTMLDivElement) => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#050507');

      const width = container.clientWidth || 400;
      const height = container.clientHeight || 400;
      const camera = new THREE.PerspectiveCamera(40, width / height, 0.005, 100);
      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(width, height);

      const lighting = createStudioLighting(scene, renderer, DEFAULT_STUDIO_LIGHTING);

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;

      const grid = new THREE.GridHelper(2, 20, 0x22222e, 0x13131b);
      scene.add(grid);

      return { scene, camera, renderer, controls, lighting };
    };

    const left = setupViewport(leftEl);
    const right = setupViewport(rightEl);
    handlesRef.current = {
      left: { camera: left.camera, controls: left.controls, root: null, lighting: left.lighting },
      right: {
        camera: right.camera,
        controls: right.controls,
        root: null,
        lighting: right.lighting,
      },
    };

    let syncing = false;
    const syncCameras = (
      srcCam: THREE.PerspectiveCamera,
      srcCtrl: OrbitControls,
      dstCam: THREE.PerspectiveCamera,
      dstCtrl: OrbitControls,
    ) => {
      if (syncing) return;
      syncing = true;
      dstCam.position.copy(srcCam.position);
      dstCam.near = srcCam.near;
      dstCam.far = srcCam.far;
      dstCam.updateProjectionMatrix();
      dstCtrl.target.copy(srcCtrl.target);
      dstCtrl.update();
      syncing = false;
    };

    const onLeftChange = () => {
      syncCameras(left.camera, left.controls, right.camera, right.controls);
    };
    const onRightChange = () => {
      syncCameras(right.camera, right.controls, left.camera, left.controls);
    };

    left.controls.addEventListener('change', onLeftChange);
    right.controls.addEventListener('change', onRightChange);

    const onResize = () => {
      for (const [el, vp] of [
        [leftEl, left],
        [rightEl, right],
      ] as const) {
        const w = el.clientWidth || 400;
        const h = el.clientHeight || 400;
        vp.camera.aspect = w / h;
        vp.camera.updateProjectionMatrix();
        vp.renderer.setSize(w, h);
      }
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = () => {
      if (isAborted()) return;
      left.controls.update();
      right.controls.update();
      left.renderer.render(left.scene, left.camera);
      right.renderer.render(right.scene, right.camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    void (async () => {
      await MeshoptDecoder.ready;
      if (isAborted()) return;

      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const [origGltf, optGltf] = await Promise.all([
        loader.loadAsync(`/__dev_src_models/${model}`),
        loader.loadAsync(`/models/${model}`),
      ]);
      if (isAborted()) return;

      applyEnvMapIntensity(origGltf.scene, DEFAULT_STUDIO_LIGHTING.envMapIntensity);
      applyEnvMapIntensity(optGltf.scene, DEFAULT_STUDIO_LIGHTING.envMapIntensity);

      left.scene.add(origGltf.scene);
      right.scene.add(optGltf.scene);
      if (handlesRef.current.left) handlesRef.current.left.root = origGltf.scene;
      if (handlesRef.current.right) handlesRef.current.right.root = optGltf.scene;

      setOrigStats(measureScene(origGltf.scene));
      setOptStats(measureScene(optGltf.scene));

      fitCameraToObject(left.camera, left.controls, origGltf.scene);
      fitCameraToObject(right.camera, right.controls, optGltf.scene);
      setStatus(`Siap: ${model} (kamera tersinkronisasi)`);
    })().catch((err: unknown) => {
      if (!isAborted()) {
        setStatus(`Gagal memuat model: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    return () => {
      controller.abort();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      left.controls.removeEventListener('change', onLeftChange);
      right.controls.removeEventListener('change', onRightChange);
      left.controls.dispose();
      right.controls.dispose();
      left.lighting.dispose();
      right.lighting.dispose();
      left.renderer.dispose();
      right.renderer.dispose();
    };
  }, [model]);

  useEffect(() => {
    for (const vp of [handlesRef.current.left, handlesRef.current.right]) {
      vp?.root?.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (
              m instanceof THREE.MeshStandardMaterial ||
              m instanceof THREE.MeshPhysicalMaterial
            ) {
              m.wireframe = wireframe;
            }
          }
        }
      });
    }
  }, [wireframe]);

  const focusPart = (keywords: string[] | null) => {
    const left = handlesRef.current.left;
    const right = handlesRef.current.right;
    if (!left?.root || !right?.root) return;

    if (!keywords) {
      fitCameraToObject(left.camera, left.controls, left.root);
      fitCameraToObject(right.camera, right.controls, right.root);
      return;
    }

    const matchesLeft = findMatchingNodes(left.root, keywords);
    const matchesRight = findMatchingNodes(right.root, keywords);
    if (matchesLeft[0] && matchesRight[0]) {
      fitCameraToObject(left.camera, left.controls, matchesLeft[0], 2.4);
      fitCameraToObject(right.camera, right.controls, matchesRight[0], 2.4);
      setStatus(`Fokus ke node: ${matchesLeft[0].name} (${String(matchesLeft.length)} cocok)`);
    } else {
      setStatus(`Node tidak ditemukan untuk: ${keywords.join(', ')}`);
    }
  };

  return (
    <div className="min-h-screen bg-ink-950 text-text-hi flex flex-col">
      <header className="border-b border-line bg-ink-900 px-4 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3 justify-between">
          <div className="flex items-center gap-3">
            <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
              DEV / MODELS COMPARE
            </span>
            <span className="text-13 text-text-mid">{status}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-13">
            {(['aeris_c1.glb', 'aeris_m1.glb'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setModel(m);
                }}
                className={`px-3 py-1 rounded border ${
                  model === m
                    ? 'border-violet-500 bg-ink-800 text-text-hi'
                    : 'border-line bg-ink-950 text-text-mid'
                }`}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setWireframe((w) => !w);
              }}
              className={`px-3 py-1 rounded border ${
                wireframe
                  ? 'border-violet-500 bg-ink-800 text-text-hi'
                  : 'border-line bg-ink-950 text-text-mid'
              }`}
            >
              Wireframe
            </button>
            <button
              type="button"
              onClick={() => {
                focusPart(null);
              }}
              className="px-3 py-1 rounded border border-line bg-ink-950 text-text-mid hover:text-text-hi"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                focusPart(['o_ring', 'oring', 'o-ring']);
              }}
              className="px-3 py-1 rounded border border-line bg-ink-950 text-text-mid hover:text-text-hi"
            >
              O-Ring
            </button>
            <button
              type="button"
              onClick={() => {
                focusPart(['iris', 'blade']);
              }}
              className="px-3 py-1 rounded border border-line bg-ink-950 text-text-mid hover:text-text-hi"
            >
              Iris Blades
            </button>
            <button
              type="button"
              onClick={() => {
                focusPart(['pogo', 'spigot']);
              }}
              className="px-3 py-1 rounded border border-line bg-ink-950 text-text-mid hover:text-text-hi"
            >
              Pogo Pin
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-px bg-line">
        <div className="flex flex-col bg-ink-950">
          <div className="px-4 py-2 border-b border-line bg-ink-900 flex justify-between text-13">
            <span className="font-mono text-text-hi">ASLI (assets-src/{model})</span>
            <span className="font-mono text-text-lo tabular-nums">
              {origStats
                ? `${origStats.triangles.toLocaleString('id-ID')} tris · ${String(origStats.meshes)} mesh`
                : '—'}
            </span>
          </div>
          <div ref={leftRef} className="flex-1 min-h-[420px]" />
        </div>

        <div className="flex flex-col bg-ink-950">
          <div className="px-4 py-2 border-b border-line bg-ink-900 flex justify-between text-13">
            <span className="font-mono text-violet-300">OPTIMASI (public/models/{model})</span>
            <span className="font-mono text-text-lo tabular-nums">
              {optStats
                ? `${optStats.triangles.toLocaleString('id-ID')} tris · ${String(optStats.meshes)} mesh`
                : '—'}
            </span>
          </div>
          <div ref={rightRef} className="flex-1 min-h-[420px]" />
        </div>
      </div>
    </div>
  );
}
