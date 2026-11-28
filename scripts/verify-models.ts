import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const SRC_DIR = path.resolve('assets-src');
const OUT_DIR = path.resolve('public/models');

const REQUIRED_M1_NODES = [
  'base',
  'crown',
  'footplate',
  'crown_fan',
  'ring',
  'vacuum_pump',
  'cell_1',
  'cell_2',
  'cell_3',
  'cell_4',
  'cell_5',
  'cell_6',
  'cell_1_sorbent',
  'cell_2_sorbent',
  'cell_3_sorbent',
  'cell_4_sorbent',
  'cell_5_sorbent',
  'cell_6_sorbent',
  'cell_1_shell',
  'cell_2_shell',
  'cell_3_shell',
  'cell_4_shell',
  'cell_5_shell',
  'cell_6_shell',
  'cell_1_core',
  'cell_2_core',
  'cell_3_core',
  'cell_4_core',
  'cell_5_core',
  'cell_6_core',
  'cell_1_electrodes',
  'cell_2_electrodes',
  'cell_3_electrodes',
  'cell_4_electrodes',
  'cell_5_electrodes',
  'cell_6_electrodes',
  'cell_1_led',
  'cell_1_co2_led',
  'cell_2_led',
  'cell_2_co2_led',
];

const REQUIRED_C1_NODES = [
  'cell_1',
  'cell_1_sorbent',
  'cell_1_shell',
  'cell_1_led',
  'cell_1_co2_led',
];

const BUDGET_BYTES: Record<string, number> = {
  'aeris_m1.glb': 2_500_000,
  'aeris_c1.glb': 400 * 1024,
};

async function verifyModel(
  io: NodeIO,
  filename: string,
  requiredNodes: string[],
): Promise<string[]> {
  const errors: string[] = [];
  const srcPath = path.join(SRC_DIR, filename);
  const outPath = path.join(OUT_DIR, filename);

  let outStat;
  try {
    outStat = await fs.stat(outPath);
  } catch {
    return [`Missing optimized file: ${outPath}`];
  }

  const budget = BUDGET_BYTES[filename];
  if (budget !== undefined && outStat.size > budget) {
    errors.push(
      `${filename} exceeds size budget: ${(outStat.size / 1024).toFixed(1)} KB > ${(budget / 1024).toFixed(1)} KB`,
    );
  }

  const srcDoc = await io.read(srcPath);
  const outDoc = await io.read(outPath);

  const outNodeNames = new Set(
    outDoc
      .getRoot()
      .listNodes()
      .map((n) => n.getName())
      .filter(Boolean),
  );

  for (const nodeName of requiredNodes) {
    if (!outNodeNames.has(nodeName)) {
      errors.push(`${filename}: missing required node "${nodeName}"`);
    }
  }

  const srcWebMaterials = srcDoc
    .getRoot()
    .listMaterials()
    .map((m) => m.getName())
    .filter((name) => name.startsWith('web_'));

  const outMaterialNames = new Set(
    outDoc
      .getRoot()
      .listMaterials()
      .map((m) => m.getName())
      .filter(Boolean),
  );

  for (const matName of srcWebMaterials) {
    if (!outMaterialNames.has(matName)) {
      errors.push(`${filename}: missing material "${matName}"`);
    }
  }

  console.log(
    `[OK] ${filename}: ${(outStat.size / 1024).toFixed(1)} KB, ${String(outNodeNames.size)} named nodes, ${String(srcWebMaterials.length)} web_* materials verified`,
  );

  return errors;
}

async function main(): Promise<void> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
  });

  const allErrors: string[] = [
    ...(await verifyModel(io, 'aeris_m1.glb', REQUIRED_M1_NODES)),
    ...(await verifyModel(io, 'aeris_c1.glb', REQUIRED_C1_NODES)),
  ];

  if (allErrors.length > 0) {
    console.error('\nModel verification FAILED:');
    for (const err of allErrors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('\nAll model checks PASSED.');
}

main().catch((err: unknown) => {
  console.error('Model verification error:', err);
  process.exit(1);
});
