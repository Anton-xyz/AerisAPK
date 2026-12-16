import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface StudioLightingOptions {
  exposure: number;
  envMapIntensity: number;
  keyLightIntensity: number;
}

export const DEFAULT_STUDIO_LIGHTING: StudioLightingOptions = {
  exposure: 1.2,
  envMapIntensity: 1.35,
  keyLightIntensity: 2.1,
};

export interface StudioLightingRig {
  ambientLight: THREE.AmbientLight;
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
          if (mat.metalness > 0.75) {
            mat.metalness = 0.65;
          }
          if (mat.roughness < 0.25) {
            mat.roughness = 0.25;
          }
          mat.envMapIntensity = Math.max(intensity, 1.4);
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

  // Ambient light: mencegah bagian dalam/bawah menjadi hitam pekat saat mode Urai
  const ambientLight = new THREE.AmbientLight(0xf0f4ff, 0.45);

  // Key light: netral dari depan-atas
  const keyLight = new THREE.DirectionalLight(0xffffff, options.keyLightIntensity);
  keyLight.position.set(2.2, 4.0, 3.0);

  // Fill light: menerangi sisi berlawanan dan komponen interior saat terurai
  const fillLight = new THREE.DirectionalLight(0xeef0ff, 0.85);
  fillLight.position.set(-3.2, 0.8, 2.2);

  // Rim light: aksen halus dari belakang
  const rimLight = new THREE.DirectionalLight(0xa9abff, 0.75);
  rimLight.position.set(-1.5, 2.4, -3.5);

  // Hemisphere fill: atas-bawah agar sisi bawah komponen yang terurai tetap terang
  const hemiLight = new THREE.HemisphereLight(0xeef2ff, 0x2a3040, 0.6);

  scene.add(ambientLight, keyLight, fillLight, rimLight, hemiLight);

  return {
    ambientLight,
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
      scene.remove(ambientLight, keyLight, fillLight, rimLight, hemiLight);
      ambientLight.dispose();
      keyLight.dispose();
      fillLight.dispose();
      rimLight.dispose();
      hemiLight.dispose();
      envTarget.dispose();
    },
  };
}
