import * as THREE from 'three';
import type { Phase } from '@/data/schema';
import type { FreshnessState } from '@/design';
import { COLORS } from '@/design/tokens';

export interface CellVisualInput {
  phase: Phase;
  temperatureC: number | null;
  freshness: FreshnessState;
  co2LedActive: boolean;
}

const VIOLET_500 = new THREE.Color(COLORS.violet500);
const VIOLET_300 = new THREE.Color(COLORS.violet300);
const AMBER_WARN = new THREE.Color(COLORS.warn);
const FAULT_RED = new THREE.Color(COLORS.fault);
const OK_TEAL = new THREE.Color(COLORS.ok);
const BLACK = new THREE.Color(0x000000);
const T6_GHOST_COLOR = new THREE.Color('#1d1e2b');

function setMeshEmissive(obj: THREE.Object3D, color: THREE.Color, intensity: number): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial
        ) {
          mat.emissive.copy(color);
          mat.emissiveIntensity = intensity;
        }
      }
    }
  });
}

function computeRegenIntensity(temperatureC: number | null): number {
  if (temperatureC === null || !Number.isFinite(temperatureC)) return 0.5;
  const normalized = Math.min(1, Math.max(0, (temperatureC - 30) / 60));
  return 0.35 + normalized * 1.85;
}

export function applyCellVisualState(
  root: THREE.Object3D,
  cellPrefix: string,
  input: CellVisualInput,
  faultPulsePhase = 1,
): void {
  const sorbentNode = root.getObjectByName(`${cellPrefix}_sorbent`);
  const ledNode = root.getObjectByName(`${cellPrefix}_led`);
  const co2LedNode = root.getObjectByName(`${cellPrefix}_co2_led`);

  const staleOrOffline = input.freshness === 'stale' || input.freshness === 'offline';

  let emissiveColor = BLACK;
  let emissiveIntensity = 0;

  if (!staleOrOffline) {
    switch (input.phase) {
      case 'capture':
        emissiveColor = VIOLET_500;
        emissiveIntensity = 0.75;
        break;
      case 'regeneration':
        emissiveColor = AMBER_WARN;
        emissiveIntensity = computeRegenIntensity(input.temperatureC);
        break;
      case 'harvest':
        emissiveColor = VIOLET_300;
        emissiveIntensity = 0.95;
        break;
      case 'fault':
        emissiveColor = FAULT_RED;
        emissiveIntensity = 0.35 + 1.15 * faultPulsePhase;
        break;
      case 'idle':
      case 'unknown':
        emissiveColor = BLACK;
        emissiveIntensity = 0;
        break;
    }
  }

  if (sorbentNode) {
    setMeshEmissive(sorbentNode, emissiveColor, emissiveIntensity);
  }
  if (ledNode) {
    setMeshEmissive(ledNode, emissiveColor, emissiveIntensity > 0 ? emissiveIntensity * 1.3 : 0);
  }
  if (co2LedNode) {
    if (input.co2LedActive) {
      setMeshEmissive(co2LedNode, OK_TEAL, 1.3);
    } else {
      setMeshEmissive(co2LedNode, BLACK, 0);
    }
  }
}

export function hideT6ConceptCells(root: THREE.Object3D): void {
  for (const idx of [3, 4, 5, 6] as const) {
    const cellNode = root.getObjectByName(`cell_${String(idx)}`);
    if (cellNode) {
      cellNode.visible = false;
    }
  }
}

export interface StackedTowerResult {
  stackedBaseY: Map<string, number>;
  explodeOffsets: Record<string, number>;
  compactBox: THREE.Box3;
}

/**
 * Dynamically stack `activeCount` cells (1..6) flush on top of `base`,
 * hide unused cells, and lower `crown` flush onto the topmost active cell.
 */
export function stackActiveCells(
  root: THREE.Object3D,
  pristineY: Map<string, number>,
  activeCount: number,
): StackedTowerResult {
  // 1. Reset all structural parts to their pristine GLB Y positions
  for (const [key, y] of pristineY.entries()) {
    const node = root.getObjectByName(key);
    if (node) {
      node.position.y = y;
    }
  }

  // 2. Toggle cell visibility
  for (let i = 1; i <= 6; i++) {
    const cellNode = root.getObjectByName(`cell_${String(i)}`);
    if (cellNode) {
      cellNode.visible = i <= activeCount;
    }
  }

  root.updateMatrixWorld(true);

  const baseNode = root.getObjectByName('base');
  let prevTopY = baseNode ? new THREE.Box3().setFromObject(baseNode).max.y : 0;

  // 3. Stack active cells flush on top of base
  for (let i = 1; i <= activeCount; i++) {
    const cellNode = root.getObjectByName(`cell_${String(i)}`);
    if (!cellNode) continue;
    const cellBox = new THREE.Box3().setFromObject(cellNode);
    const cellHeight = cellBox.max.y - cellBox.min.y;
    const deltaY = prevTopY - cellBox.min.y;
    if (Number.isFinite(deltaY)) {
      cellNode.position.y += deltaY;
    }
    prevTopY += cellHeight;
  }

  // 4. Lower crown flush onto the topmost active cell (or base if 0)
  const crownNode = root.getObjectByName('crown');
  if (crownNode) {
    root.updateMatrixWorld(true);
    const crownBox = new THREE.Box3().setFromObject(crownNode);
    const deltaY = prevTopY - crownBox.min.y;
    if (Number.isFinite(deltaY)) {
      crownNode.position.y += deltaY;
    }
  }

  // 5. Record stacked base Y, dynamic explode offsets, and compact Box3
  root.updateMatrixWorld(true);
  const stackedBaseY = new Map<string, number>();
  const explodeOffsets: Record<string, number> = {
    footplate: -0.06,
    base: 0,
  };
  const compactBox = new THREE.Box3();

  const activeKeys = [
    'footplate',
    'base',
    ...Array.from({ length: activeCount }, (_, idx) => `cell_${String(idx + 1)}`),
    'crown',
  ];

  for (let i = 1; i <= activeCount; i++) {
    explodeOffsets[`cell_${String(i)}`] = 0.14 + (i - 1) * 0.16;
  }
  explodeOffsets['crown'] = 0.14 + activeCount * 0.16 + 0.02;

  for (const key of activeKeys) {
    const node = root.getObjectByName(key);
    if (node && node.visible) {
      stackedBaseY.set(key, node.position.y);
      compactBox.expandByObject(node);
    }
  }

  return { stackedBaseY, explodeOffsets, compactBox };
}

export function applyT6ConceptDimming(root: THREE.Object3D): void {
  for (const idx of [3, 4, 5, 6] as const) {
    const cellNode = root.getObjectByName(`cell_${String(idx)}`);
    if (!cellNode) continue;
    cellNode.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (
            mat instanceof THREE.MeshStandardMaterial ||
            mat instanceof THREE.MeshPhysicalMaterial
          ) {
            mat.color.copy(T6_GHOST_COLOR);
            mat.emissive.copy(BLACK);
            mat.emissiveIntensity = 0;
            mat.transparent = true;
            mat.opacity = 0.16;
            mat.depthWrite = false;
            mat.metalness = 0.2;
            mat.roughness = 0.85;
            mat.envMapIntensity = 0.25;
            mat.needsUpdate = true;
          }
        }
      }
    });
  }
}
