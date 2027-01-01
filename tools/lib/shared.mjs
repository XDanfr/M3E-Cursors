// Shared utilities for M3E-Cursors build, render, packaging, and validation tools.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

export function loadManifest(root = ROOT) {
  return JSON.parse(readFileSync(join(root, 'build/manifest.json'), 'utf8'));
}

export function loadManifestMap(root = ROOT) {
  return Object.fromEntries(loadManifest(root).map((c) => [c.name, c]));
}

export function loadPackageJson(root = ROOT) {
  return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
}

export function framePath(variantId, name, px, frameIndex, root = ROOT) {
  return join(root, 'build/frames', variantId, name, String(px), `${String(frameIndex).padStart(2, '0')}.png`);
}

export function readFrame(variantId, name, px, frameIndex, root = ROOT) {
  return readFileSync(framePath(variantId, name, px, frameIndex, root));
}

export function contentHash(input) {
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

// Bounded async concurrency pool: runs at most `limit` promises concurrently while preserving order.
export async function runPool(items, limit, worker) {
  const concurrency = Math.max(1, Math.min(limit, items.length || 1));
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runner() {
    while (true) {
      const i = nextIndex++;
      if (i >= items.length) break;
      results[i] = await worker(items[i], i);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, runner));
  return results;
}

// Launches headless Chrome when available, falling back to Playwright's bundled Chromium.
export async function launchBrowser(chromium) {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    return await chromium.launch();
  }
}

export function filterVariants(allVariants, ids) {
  if (!ids || !ids.length) return allVariants;
  const set = new Set(ids);
  const matched = allVariants.filter((v) => set.has(v.id));
  const unknown = ids.filter((id) => !allVariants.some((v) => v.id === id));
  if (unknown.length) {
    throw new Error(`Unknown variant(s): ${unknown.join(', ')} (available: ${allVariants.map((v) => v.id).join(', ')})`);
  }
  return matched;
}
