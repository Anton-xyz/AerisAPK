import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface StudioLightingOptions {
  exposure: number;
  envMapIntensity: number;
  keyLightIntensity: number;
}

export const DEFAULT_STUDIO_LIGHTING: StudioLightingOptions = {
  exposure: 1.15,
  envMapIntensity: 1.2,
  keyLightIntensity: 2.0,
};

export interface StudioLightingRig {
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  envTarget: THREE.WebGLRenderTarget;
  update: (options: StudioLightingOptions) => void;
  dispose: () => void;
}

export function applyEnvMapIntensity(root: THREE.Object3D, intensity: number): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial
        ) {
          mat.envMapIntensity = intensity;
          mat.needsUpdate = true;
        }
      }
    }
  });
}

export function createStudioLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  options: StudioLightingOptions = DEFAULT_STUDIO_LIGHTING,
): StudioLightingRig {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = options.exposure;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmrem.dispose();

  scene.environment = envTarget.texture;

  // Key light: netral dari depan-atas
  const keyLight = new THREE.DirectionalLight(0xffffff, options.keyLightIntensity);
  keyLight.position.set(2.2, 4.0, 3.0);

  // Fill light: lemah dari samping
  const fillLight = new THREE.DirectionalLight(0xeef0ff, 0.45);
  fillLight.position.set(-3.2, 1.2, 1.4);

  // Rim light: violet-300 (#A9ABFF) lemah dari belakang
  const rimLight = new THREE.DirectionalLight(0xa9abff, 0.7);
  rimLight.position.set(-1.5, 2.4, -3.5);

  // Hemisphere fill: lembut atas-bawah agar lekukan logam gelap tetap berdimensi
  const hemiLight = new THREE.HemisphereLight(0xeef2ff, 0x0a0b0e, 0.35);

  scene.add(keyLight, fillLight, rimLight, hemiLight);

  return {
    keyLight,
    fillLight,
    rimLight,
    hemiLight,
    envTarget,
    update(next: StudioLightingOptions) {
      renderer.toneMappingExposure = next.exposure;
      keyLight.intensity = next.keyLightIntensity;
    },
    dispose() {
      scene.environment = null;
      scene.remove(keyLight, fillLight, rimLight, hemiLight);
      keyLight.dispose();
      fillLight.dispose();
      rimLight.dispose();
      hemiLight.dispose();
      envTarget.dispose();
    },
  };
}
