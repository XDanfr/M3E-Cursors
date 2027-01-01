// Renders every cursor to PNG frames at every size the macOS, Windows and Linux themes use
// (design/tokens.json "targets"), and exports editable SVG sources.
//
//   node tools/render.mjs [name ...]                        every colour variant
//   M3E_VARIANT=blue node tools/render.mjs [name ...]       one variant
//   node tools/render.mjs --variant tempo,ink [name ...]    selected variants
//   node tools/render.mjs --force [name ...]                bypass render cache
//
// Optimised architecture:
//   - Single shared Chromium browser across all variants (in-process palette injection)
//   - Reusable per-DPI page pool + bounded concurrency pool for vector cursors
//   - SHA-256 content-hash render cache (build/.render-cache.json) to skip unchanged frames
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createCursors } from '../design/cursors.mjs';
import { T, VARIANTS, rgba, renderSizesFor, resolveColors } from '../design/geometry.mjs';
import { ROOT, runPool, launchBrowser, contentHash, filterVariants } from './lib/shared.mjs';

const M3E = join(ROOT, 'node_modules/@m3e/web/dist/all.min.js');
const CACHE_PATH = join(ROOT, 'build/.render-cache.json');
const RIM = T.edge.rimWidth.value;
const HAIR = T.edge.hairlineWidth.value;
const LOADING_MS = T.motion.loadingIndicator.cycleMs;

// Parse CLI args
const rawArgs = process.argv.slice(2);
let force = false;
let concurrency = Math.max(1, Number(process.env.M3E_CONCURRENCY || 6));
const cliVariants = [];
const cursorNames = [];

for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === '--force' || a === '--no-cache') force = true;
  else if (a === '--variant' && rawArgs[i + 1]) cliVariants.push(...rawArgs[++i].split(',').filter(Boolean));
  else if (a.startsWith('--variant=')) cliVariants.push(...a.slice('--variant='.length).split(',').filter(Boolean));
  else if (a === '--concurrency' && rawArgs[i + 1]) concurrency = Math.max(1, Number(rawArgs[++i]));
  else if (a.startsWith('--concurrency=')) concurrency = Math.max(1, Number(a.slice('--concurrency='.length)));
  else if (!a.startsWith('--')) cursorNames.push(a);
}

const envVariants = process.env.M3E_VARIANT ? process.env.M3E_VARIANT.split(',').filter(Boolean) : [];
const targetIds = cliVariants.length ? cliVariants : envVariants;
const targetVariants = filterVariants(VARIANTS, targetIds);
const onlyCursors = new Set(cursorNames);

const page0 = (body, colors) => `<!doctype html><html><head><style>
  html,body{margin:0;background:transparent}
  #c{position:relative;width:32px;height:32px;overflow:hidden}
  #c>svg{position:absolute;inset:0}
  m3e-loading-indicator{position:absolute;border-radius:50%;
    box-shadow:0 0 0 ${RIM}px ${colors.rim},0 0 0 ${RIM + HAIR}px ${rgba(colors.hairline, T.color.hairline.opacity)}}
</style></head><body><div id="c">${body}</div></body></html>`;

function loadingHTML(c, colors) {
  const { container, center: [cx, cy], under } = c.loading;
  const active = (container * 38) / 48; // documented 48 : 38 container : active ratio
  return page0(`${under ? under() : ''}<m3e-loading-indicator variant="contained" style="
    left:${cx - container / 2}px;top:${cy - container / 2}px;
    --m3e-loading-indicator-container-size:${container}px;
    --m3e-loading-indicator-active-indicator-size:${active}px;
    --m3e-loading-indicator-contained-container-color:${colors.primaryContainer};
    --m3e-loading-indicator-contained-active-indicator-color:${colors.onPrimaryContainer};"></m3e-loading-indicator>`, colors);
}

async function seek(page, ms) {
  await page.evaluate((t) => {
    const root = document.querySelector('m3e-loading-indicator').shadowRoot;
    for (const el of root.querySelectorAll('*')) {
      for (const a of el.getAnimations()) { a.pause(); a.currentTime = t; }
    }
  }, ms);
}

function loadCache() {
  if (force || !existsSync(CACHE_PATH)) return {};
  try { return JSON.parse(readFileSync(CACHE_PATH, 'utf8')); } catch { return {}; }
}

function isCacheHit(cache, cacheKey, signature, outDir, sizes, frames) {
  if (force || cache[cacheKey] !== signature) return false;
  for (const px of sizes) {
    const first = join(outDir, String(px), '00.png');
    const last = join(outDir, String(px), `${String(frames - 1).padStart(2, '0')}.png`);
    if (!existsSync(first) || !existsSync(last)) return false;
  }
  return true;
}

const cache = loadCache();
const startTime = Date.now();
let renderedCount = 0;
let cachedCount = 0;

const browser = await launchBrowser(chromium);
// Reusable page pool for static/SVG vector renders keyed by pixel size.
const svgPages = new Map();
async function getSvgPage(px) {
  if (!svgPages.has(px)) {
    const page = await browser.newPage({ deviceScaleFactor: px / 32, viewport: { width: 64, height: 64 } });
    await page.setContent('<!doctype html><html><head><style>html,body{margin:0;background:transparent}#c{position:relative;width:32px;height:32px;overflow:hidden}#c>svg{position:absolute;inset:0}</style></head><body><div id="c"></div></body></html>');
    svgPages.set(px, page);
  }
  return svgPages.get(px);
}

let lastDefinitions = null;

try {
  for (const variant of targetVariants) {
    const colors = resolveColors(variant);
    const { cursors: defs } = createCursors(colors);
    lastDefinitions = defs;
    const list = defs.filter((c) => !onlyCursors.size || onlyCursors.has(c.name));
    if (targetVariants.length > 1) console.log(`== ${variant.name}`);

    // Export editable purple SVG sources.
    if (variant.id === 'purple') {
      for (const c of list) {
        const srcDir = join(ROOT, 'cursors', c.name);
        mkdirSync(srcDir, { recursive: true });
        if (c.svg) writeFileSync(join(srcDir, `${c.name}.svg`), c.svg(0) + '\n');
        if (c.loading?.under) writeFileSync(join(srcDir, `${c.name}-base.svg`), c.loading.under() + '\n');
        if (c.svg && (c.frames ?? 1) > 1) {
          mkdirSync(join(srcDir, 'frames'), { recursive: true });
          for (let i = 0; i < c.frames; i++) {
            writeFileSync(join(srcDir, 'frames', `${String(i).padStart(2, '0')}.svg`), c.svg(i) + '\n');
          }
        }
      }
    }

    // Separate vector cursors (fast reusable-page renders) and loading-indicator cursors.
    const vectorCursors = list.filter((c) => !c.loading);
    const loadingCursors = list.filter((c) => c.loading);

    // 1) Vector cursors: compute SVGs and check cache; render uncached sizes in parallel.
    const sizeBatches = new Map(); // px -> [{ c, outDir, svgs }]
    const pendingUpdates = [];

    for (const c of vectorCursors) {
      const frames = c.frames ?? 1;
      const sizes = renderSizesFor(frames);
      const outDir = join(ROOT, 'build/frames', variant.id, c.name);
      const svgs = Array.from({ length: frames }, (_, i) => c.svg(i));
      const signature = contentHash(JSON.stringify({ sizes, svgs }));
      const cacheKey = `${variant.id}/${c.name}`;

      if (isCacheHit(cache, cacheKey, signature, outDir, sizes, frames)) {
        cachedCount++;
        continue;
      }

      rmSync(outDir, { recursive: true, force: true });
      for (const px of sizes) {
        mkdirSync(join(outDir, String(px)), { recursive: true });
        if (!sizeBatches.has(px)) sizeBatches.set(px, []);
        sizeBatches.get(px).push({ c, outDir, svgs });
      }
      pendingUpdates.push({ cacheKey, signature, name: c.name, frames });
    }

    // Render each distinct DPI size concurrently using its dedicated reusable page.
    await runPool([...sizeBatches.entries()], concurrency, async ([px, jobs]) => {
      const page = await getSvgPage(px);
      for (const { outDir, svgs } of jobs) {
        const dir = join(outDir, String(px));
        for (let i = 0; i < svgs.length; i++) {
          await page.evaluate((markup) => { document.getElementById('c').innerHTML = markup; }, svgs[i]);
          await page.screenshot({
            path: join(dir, `${String(i).padStart(2, '0')}.png`),
            clip: { x: 0, y: 0, width: 32, height: 32 },
            scale: 'device',
            omitBackground: true,
            animations: 'allow',
          });
        }
      }
    });

    for (const u of pendingUpdates) {
      cache[u.cacheKey] = u.signature;
      renderedCount++;
      console.log(`rendered ${variant.id}/${u.name} (${u.frames} frame${u.frames > 1 ? 's' : ''})`);
    }

    // 2) Loading cursors: render each size with bounded concurrency.
    for (const c of loadingCursors) {
      const frames = c.frames ?? 1;
      const sizes = renderSizesFor(frames);
      const outDir = join(ROOT, 'build/frames', variant.id, c.name);
      const html = loadingHTML(c, colors);
      const signature = contentHash(JSON.stringify({ sizes, frames, LOADING_MS, html }));
      const cacheKey = `${variant.id}/${c.name}`;

      if (isCacheHit(cache, cacheKey, signature, outDir, sizes, frames)) {
        cachedCount++;
        continue;
      }

      rmSync(outDir, { recursive: true, force: true });
      await runPool(sizes, concurrency, async (px) => {
        const dir = join(outDir, String(px));
        mkdirSync(dir, { recursive: true });
        const page = await browser.newPage({ deviceScaleFactor: px / 32, viewport: { width: 64, height: 64 } });
        try {
          await page.setContent(html);
          await page.addScriptTag({ path: M3E, type: 'module' });
          await page.waitForFunction(() => document.querySelector('m3e-loading-indicator')?.shadowRoot
            ?.querySelector('.active-indicator')?.getAnimations().length === 1);
          for (let i = 0; i < frames; i++) {
            await seek(page, (i * LOADING_MS) / frames);
            await page.screenshot({
              path: join(dir, `${String(i).padStart(2, '0')}.png`),
              clip: { x: 0, y: 0, width: 32, height: 32 },
              scale: 'device',
              omitBackground: true,
              animations: 'allow',
            });
          }
        } finally {
          await page.close();
        }
      });
      cache[cacheKey] = signature;
      renderedCount++;
      console.log(`rendered ${variant.id}/${c.name} (${frames} frames)`);
    }
  }
} finally {
  for (const page of svgPages.values()) await page.close();
  await browser.close();
}

// Persist manifest and render cache.
mkdirSync(join(ROOT, 'build'), { recursive: true });
writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2) + '\n');

const manifestDefs = lastDefinitions ?? createCursors().cursors;
const manifest = manifestDefs.map((c) => ({
  name: c.name,
  label: c.label,
  group: c.group,
  roles: c.roles,
  hotspot: c.hotspot,
  frames: c.frames ?? 1,
  frameDuration: (c.frames ?? 1) > 1 ? +(c.frameMs / 1000).toFixed(5) : 1,
}));
writeFileSync(join(ROOT, 'build/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
console.log(`done in ${elapsed}s (${renderedCount} rendered, ${cachedCount} cached)`);
