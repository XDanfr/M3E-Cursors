// Generates preview/playground-data.js and syncs preview/color-math.js from the canonical
// design/color-core.mjs, cursor geometry, Material Shapes, platform mappings, and palette
// variants so the standalone Interactive Playground runs with zero bundler over file:// & HTTP.
//   node tools/playground.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VARIANTS } from '../design/geometry.mjs';
import { resolveColors, contrastReport } from '../design/color-engine.mjs';
import { createCursors } from '../design/cursors.mjs';
import { loadingPose } from '../design/loading-svg.mjs';
import { WINDOWS, LINUX } from '../design/platforms.mjs';
import { ROOT } from './lib/shared.mjs';

// Distinct sentinel tokens injected into SVG templates so the browser playground can recolour
// every cursor instantaneously for any built-in palette OR custom hex seed (and swap badge tone
// or high-contrast rim without duplicating templates).
export const SVG_TOKENS = {
  primary: '__PRIMARY__',
  primary30: '__PRIMARY30__',
  primaryContainer: '__PRIMARY_CONTAINER__',
  onPrimaryContainer: '__ON_PRIMARY_CONTAINER__',
  tertiaryContainer: '__TERTIARY_CONTAINER__',
  onTertiaryContainer: '__ON_TERTIARY_CONTAINER__',
  errorContainer: '__ERROR_CONTAINER__',
  onErrorContainer: '__ON_ERROR_CONTAINER__',
  rim: '__RIM__',
  hairline: '__HAIRLINE__',
};

const LOADING_PREVIEW_FRAMES = 28; // 4 smooth frames per 7-shape M3E morph transition

// Trims excessive decimal digits inside dense morph polygons while preserving sub-pixel fidelity.
const compactSvg = (markup) => markup.replace(/(\d+\.\d)\d+/g, '$1');

// Generates preview/color-math.js directly from design/color-core.mjs (zero duplicated code).
export function generateColorMathJs() {
  const src = readFileSync(join(ROOT, 'design/color-core.mjs'), 'utf8')
    .replace(/^export /gm, '')
    .trim();

  const indented = src.split('\n').map((line) => (line ? `  ${line}` : '')).join('\n');

  return [
    '// Auto-generated from design/color-core.mjs by tools/playground.mjs — do not edit by hand.',
    '(function (global) {',
    "  'use strict';",
    '',
    indented,
    '',
    '  global.M3EColor = {',
    '    CURSOR_CSS_FALLBACKS,',
    '    normalizeHex: tryNormalizeHex,',
    '    normalizeHexStrict: normalizeHex,',
    '    tryNormalizeHex,',
    '    hexToRgb,',
    '    rgbToHex,',
    '    luminance,',
    '    contrast,',
    '    wcagGrade,',
    '    contrastReportColors,',
    '    hexToOklch,',
    '    oklchToLinRgb,',
    '    toneHex,',
    '    ensureContrastOklch,',
    '    applyHighContrastRim,',
    '    deriveCustomVariant,',
    '    uiThemeTokens,',
    '    renderSvgTemplate,',
    '    scaleHotspot,',
    '    toCursorCss,',
    '    buildCursorCssSnippet,',
    '    buildFullThemeCss,',
    '    buildCliCommand,',
    '  };',
    '})(typeof window !== "undefined" ? window : globalThis);',
    '',
  ].join('\n');
}

export function buildPlaygroundData() {
  const { cursors: defs } = createCursors(SVG_TOKENS, { badgeTone: 'tertiary' });

  const windowsByCursor = new Map();
  for (const [reg, cursorName, file, label] of WINDOWS) {
    if (!windowsByCursor.has(cursorName)) windowsByCursor.set(cursorName, []);
    windowsByCursor.get(cursorName).push({ role: reg, file, label });
  }

  const variants = VARIANTS.map((v) => ({
    id: v.id,
    name: v.name,
    slug: v.slug,
    seed: v.seed,
    group: v.group || (v.scheme === 'light' ? 'Light & Pale' : 'Classic'),
    scheme: v.scheme || 'standard',
    colors: resolveColors(v),
    contrast: contrastReport(v),
  }));

  const cursors = defs.map((c) => {
    const frames = c.frames ?? 1;
    const render = (i) => (c.svg ? c.svg(i) : c.vectorSvg(i));
    const template = frames > 1 ? compactSvg(render(0)) : render(0);
    const cycleMs = frames > 1 ? Math.round(frames * c.frameMs) : null;

    let animFrames = null;
    let animFrameMs = null;
    let animMeta = null;

    if (frames > 1) {
      if (c.loading) {
        const count = LOADING_PREVIEW_FRAMES;
        animFrameMs = Math.round((c.frames * c.frameMs) / count);
        animFrames = [];
        animMeta = [];
        for (let idx = 0; idx < count; idx++) {
          const srcIdx = Math.round((idx * c.frames) / count) % c.frames;
          const progress = srcIdx / c.frames;
          const pose = loadingPose(progress);
          animFrames.push(compactSvg(render(srcIdx)));
          animMeta.push({
            frame: idx + 1,
            totalFrames: count,
            sourceFrame: srcIdx,
            totalSourceFrames: c.frames,
            timeMs: Math.round(progress * cycleMs),
            from: pose.from,
            to: pose.to,
            totalDeg: Math.round(pose.totalDeg),
          });
        }
      } else {
        animFrameMs = Math.round(c.frameMs);
        animFrames = [];
        animMeta = [];
        for (let idx = 0; idx < frames; idx++) {
          animFrames.push(compactSvg(render(idx)));
          animMeta.push({
            frame: idx + 1,
            totalFrames: frames,
            sourceFrame: idx,
            totalSourceFrames: frames,
            timeMs: Math.round(idx * c.frameMs),
            from: idx < frames / 2 ? 'sunny' : 'soft-burst',
            to: idx < frames / 2 ? 'soft-burst' : 'sunny',
            phase: idx < frames / 2 ? 'morph + lift' : 'spring settle',
          });
        }
      }
    }

    return {
      name: c.name,
      label: c.label,
      group: c.group,
      hotspot: c.hotspot,
      frames,
      frameMs: c.frameMs ? +c.frameMs.toFixed(2) : null,
      cycleMs,
      isLoading: Boolean(c.loading),
      macosRoles: c.roles.map((r) => r.replace(/^com\.apple\./, '')),
      windowsRoles: windowsByCursor.get(c.name) || [],
      linuxNames: LINUX[c.name] || [],
      template,
      ...(animFrames ? { animFrames, animFrameMs, animMeta } : {}),
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    tokens: SVG_TOKENS,
    variants,
    cursors,
  };
}

export function writePlaygroundData(
  outPath = join(ROOT, 'preview/playground-data.js'),
  colorMathPath = join(ROOT, 'preview/color-math.js'),
) {
  const data = buildPlaygroundData();
  mkdirSync(join(ROOT, 'preview'), { recursive: true });
  const js = `// Auto-generated by tools/playground.mjs — do not edit by hand.\n`
    + `window.M3E_PLAYGROUND_DATA = ${JSON.stringify(data)};\n`;
  writeFileSync(outPath, js);

  const colorMathJs = generateColorMathJs();
  writeFileSync(colorMathPath, colorMathJs);

  return {
    outPath,
    colorMathPath,
    bytes: js.length,
    colorMathBytes: colorMathJs.length,
    variants: data.variants.length,
    cursors: data.cursors.length,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const res = writePlaygroundData();
  console.log(
    `wrote preview/playground-data.js (${res.variants} variants, ${res.cursors} cursors, ${(res.bytes / 1024).toFixed(1)} KB)`
    + ` & synced preview/color-math.js (${(res.colorMathBytes / 1024).toFixed(1)} KB)`,
  );
}
