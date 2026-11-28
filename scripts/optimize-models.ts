import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Document, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

interface ModelStats {
  file: string;
  beforeBytes: number;
  afterBytes: number;
  beforeVertices: number;
  afterVertices: number;
  skippedReason?: string;
}

const SRC_DIR = path.resolve('assets-src');
const OUT_DIR = path.resolve('public/models');

function countVertices(doc: Document): number {
  let total = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (pos) {
        total += pos.getCount();
      }
    }
  }
  return total;
}

async function sha256File(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function main(): Promise<void> {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  });

  await fs.mkdir(OUT_DIR, { recursive: true });

  const entries = (await fs.readdir(SRC_DIR)).filter((f) => f.endsWith('.glb')).sort();
  if (entries.length === 0) {
    throw new Error(`No .glb files found in ${SRC_DIR}`);
  }

  // Detect duplicate files by SHA-256
  const hashToFiles = new Map<string, string[]>();
  const fileSizes = new Map<string, number>();

  for (const file of entries) {
    const fullPath = path.join(SRC_DIR, file);
    const stat = await fs.stat(fullPath);
    fileSizes.set(file, stat.size);
    const hash = await sha256File(fullPath);
    const list = hashToFiles.get(hash) ?? [];
    list.push(file);
    hashToFiles.set(hash, list);
  }

  console.log('=== Duplicate Detection (assets-src/) ===');
  const skippedDuplicates = new Set<string>();
  for (const [hash, files] of hashToFiles.entries()) {
    if (files.length > 1) {
      // Keep aeris_c1.glb if present, otherwise first alphabetically
      const preferred = files.includes('aeris_c1.glb') ? 'aeris_c1.glb' : (files[0] ?? '');
      const dupes = files.filter((f) => f !== preferred);
      for (const d of dupes) {
        skippedDuplicates.add(d);
      }
      console.log(
        `DUPLICATE SHA-256 (${hash.slice(0, 12)}...): ${files.join(', ')} -> keeping ${preferred}, skipping ${dupes.join(', ')}`,
      );
    }
  }
  if (skippedDuplicates.size === 0) {
    console.log('No duplicate GLB files detected.');
  }

  const stats: ModelStats[] = [];

  for (const file of entries) {
    const srcPath = path.join(SRC_DIR, file);
    const beforeBytes = fileSizes.get(file) ?? 0;

    if (skippedDuplicates.has(file)) {
      const doc = await io.read(srcPath);
      const beforeVertices = countVertices(doc);
      stats.push({
        file,
        beforeBytes,
        afterBytes: 0,
        beforeVertices,
        afterVertices: 0,
        skippedReason: 'Duplicate of aeris_c1.glb',
      });
      continue;
    }

    const doc = await io.read(srcPath);
    const beforeVertices = countVertices(doc);

    await doc.transform(
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE] }),
      prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE, PropertyType.BUFFER] }),
      weld(),
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: 0.7,
        error: 0.001,
        lockBorder: true,
      }),
      quantize(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );

    const outPath = path.join(OUT_DIR, file);
    await io.write(outPath, doc);

    const afterStat = await fs.stat(outPath);
    const verifyDoc = await io.read(outPath);
    const afterVertices = countVertices(verifyDoc);

    stats.push({
      file,
      beforeBytes,
      afterBytes: afterStat.size,
      beforeVertices,
      afterVertices,
    });
  }

  console.log('\n=== Model Optimization Summary ===');
  for (const s of stats) {
    const beforeKB = (s.beforeBytes / 1024).toFixed(1);
    if (s.skippedReason) {
      console.log(
        `${s.file}: ${beforeKB} KB (${String(s.beforeVertices)} verts) -> SKIPPED (${s.skippedReason})`,
      );
    } else {
      const afterKB = (s.afterBytes / 1024).toFixed(1);
      const reduction = (((s.beforeBytes - s.afterBytes) / s.beforeBytes) * 100).toFixed(1);
      console.log(
        `${s.file}: ${beforeKB} KB -> ${afterKB} KB (-${reduction}%) | verts: ${String(s.beforeVertices)} -> ${String(s.afterVertices)}`,
      );
    }
  }
}

main().catch((err: unknown) => {
  console.error('Model optimization failed:', err);
  process.exit(1);
});
