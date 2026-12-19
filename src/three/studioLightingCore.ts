import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface StudioLightingOptions {
  exposure: number;
  envMapIntensity: number;
  keyLightIntensity: number;
}

export const DEFAULT_STUDIO_LIGHTING: StudioLightingOptions = {
  exposure: 1.2,
  envMapIntensity: 1.4,
  keyLightIntensity: 2.4,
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

  // Ambient light: mencegah bagian dalam/bawah menjadi hitam pekat
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);

  // Key light: putih hangat lembut dari depan-atas (-Z / sisi AERIS_curved)
  const keyLight = new THREE.DirectionalLight(0xfffcf5, options.keyLightIntensity);
  keyLight.position.set(1.8, 3.6, -3.5);

  // Fill light: putih kebiruan lembut dari depan-kiri (-Z)
  const fillLight = new THREE.DirectionalLight(0xeef4ff, 1.3);
  fillLight.position.set(-2.8, 1.0, -2.2);

  // Rim light: biru muda dari belakang (+Z) untuk edge highlight bodi NAVY & kipas
  const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.6);
  rimLight.position.set(1.2, 2.4, 3.5);

  // Hemisphere fill: atas-bawah agar bodi NAVY gelap tidak pernah hitam pekat
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.2);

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
