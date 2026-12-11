import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';

export async function loadOptimizedGlb(url: string): Promise<THREE.Group> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  return gltf.scene;
}

/**
 * Clone materials on every mesh so per-cell emissive/opacity/desaturation
 * adjustments never leak across cells or cached materials.
 */
export function isolateMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m: THREE.Material) => m.clone());
      } else if (obj.material instanceof THREE.Material) {
        obj.material = obj.material.clone();
      }
    }
  });
}

export function applyTextureAnisotropy(
  root: THREE.Object3D,
  renderer: THREE.WebGLRenderer,
): void {
  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  if (maxAniso <= 1) return;

  const texKeys = [
    'map',
    'roughnessMap',
    'metalnessMap',
    'normalMap',
    'emissiveMap',
  ] as const;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (
        mat instanceof THREE.MeshStandardMaterial ||
        mat instanceof THREE.MeshPhysicalMaterial
      ) {
        for (const key of texKeys) {
          const tex = mat[key];
          if (tex && tex.anisotropy !== maxAniso) {
            tex.anisotropy = maxAniso;
            tex.needsUpdate = true;
          }
        }
      }
    }
  });
}

export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeometries = new Set<{ dispose: () => void }>();
  const disposedMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geom: unknown = obj.geometry;
      if (geom instanceof THREE.BufferGeometry && !disposedGeometries.has(geom)) {
        disposedGeometries.add(geom);
        geom.dispose();
      }
      const mats: THREE.Material[] = Array.isArray(obj.material)
        ? (obj.material as THREE.Material[])
        : obj.material instanceof THREE.Material
          ? [obj.material]
          : [];
      for (const mat of mats) {
        if (!disposedMaterials.has(mat)) {
          disposedMaterials.add(mat);
          mat.dispose();
        }
      }
    }
  });
}
