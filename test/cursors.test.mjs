// Automated validation test suite for M3E-Cursors (using Node's built-in node:test runner).
// Verifies hotspot bounds & DPI alignment, palette WCAG contrast & backward compatibility,
// custom seed generation, macOS/Windows/Linux/Hyprcursor role mappings, SVG parse integrity,
// M3E loading indicator animation easing, binary cursor encoders, and the interactive playground.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { inflateRawSync } from 'node:zlib';
import { PNG } from 'pngjs';

import {
  T,
  VARIANTS,
  CANVAS_PT,
  scaleHotspot,
  pixelSizesFor,
  windowsSizesFor,
  linuxSizes,
  renderSizesFor,
} from '../design/geometry.mjs';
import * as colorCore from '../design/color-core.mjs';
import {
  normalizeHex,
  luminance,
  contrast,
  contrastReport,
  wcagGrade,
  applyHighContrastRim,
  buildCursorCssSnippet,
  buildFullThemeCss,
  buildCliCommand,
  warnings,
  deriveFromSeed,
  resolveColors,
  VALID_STYLES,
} from '../design/color-engine.mjs';
import { cursors, createCursors, renderCursorSvg } from '../design/cursors.mjs';
import { loadingPose, LOADING_STOPS, cubicBezier } from '../design/loading-svg.mjs';
import { WINDOWS, LINUX } from '../design/platforms.mjs';
import { SHAPES } from '../design/m3-shapes.mjs';
import { cur, ani } from '../tools/windows.mjs';
import { xcursor } from '../tools/linux.mjs';
import { zip } from '../tools/hyprcursor.mjs';
import { exportSeedPack } from '../tools/seed.mjs';
import { generateColorMathJs } from '../tools/playground.mjs';
import { ROOT, runPool, loadPackageJson } from '../tools/lib/shared.mjs';

function countFilesRecursive(dir) {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) count += countFilesRecursive(join(dir, entry.name));
    else count++;
  }
  return count;
}

// Simple structural XML/SVG validator (balanced tags, valid attributes, no NaN/undefined/Infinity).
function assertValidSvg(markup, context) {
  assert.equal(typeof markup, 'string', `${context}: SVG must be a string`);
  assert.match(markup, /^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*viewBox="0 0 32 32"[^>]*>/, `${context}: invalid <svg> opening tag`);
  assert.match(markup, /<\/svg>$/, `${context}: missing closing </svg>`);
  assert.doesNotMatch(markup, /\b(NaN|undefined|Infinity|null)\b/, `${context}: SVG contains invalid numeric/token value`);
  assert.doesNotMatch(markup, /__[A-Z0-9_]+__/, `${context}: unresolved colour placeholder`);

  // Tag balance check for <svg>, <g>, <path>.
  const stack = [];
  const tagRe = /<(\/?)(svg|g|path|circle|rect)\b([^>]*)>/g;
  let match;
  let pathCount = 0;
  while ((match = tagRe.exec(markup)) !== null) {
    const [, closing, tag, attrs] = match;
    if (tag === 'path') pathCount++;
    const selfClosing = attrs.trimEnd().endsWith('/');
    if (closing) {
      const open = stack.pop();
      assert.equal(open, tag, `${context}: mismatched closing </${tag}> (expected </${open}>)`);
    } else if (!selfClosing) {
      stack.push(tag);
    }
  }
  assert.equal(stack.length, 0, `${context}: unclosed tags ${stack.join(', ')}`);
  assert.ok(pathCount > 0, `${context}: SVG contains no <path> elements`);
}

describe('Material Shapes & Geometry', () => {
  it('loads all 35 official Material Shapes from @m3e/web', () => {
    assert.ok(Object.keys(SHAPES).length >= 35);
    for (const req of ['soft-burst', '9-sided-cookie', 'pentagon', 'pill', 'sunny', '4-sided-cookie', 'oval', '7-sided-cookie', 'bun', 'arch', 'gem', 'flower', '12-sided-cookie']) {
      assert.ok(SHAPES[req], `missing required Material Shape "${req}"`);
    }
  });

  it('every cursor has valid hotspot bounds within 32pt canvas and pixel-aligned at every DPI', () => {
    const dpis = [24, 32, 43, 48, 64, 85, 96, 128, 160, 256, 320];
    assert.equal(cursors.length, 41);
    for (const c of cursors) {
      assert.equal(c.hotspot.length, 2, `${c.name}: hotspot must be [x, y]`);
      const [hx, hy] = c.hotspot;
      assert.ok(Number.isFinite(hx) && Number.isFinite(hy), `${c.name}: non-finite hotspot`);
      assert.ok(hx >= 0 && hx < CANVAS_PT, `${c.name}: hotspot x=${hx} out of [0, ${CANVAS_PT})`);
      assert.ok(hy >= 0 && hy < CANVAS_PT, `${c.name}: hotspot y=${hy} out of [0, ${CANVAS_PT})`);

      for (const px of dpis) {
        const [sx, sy] = scaleHotspot(c.hotspot, px);
        assert.ok(Number.isInteger(sx) && Number.isInteger(sy), `${c.name}@${px}: non-integer scaled hotspot`);
        assert.ok(sx >= 0 && sx < px, `${c.name}@${px}: scaled x=${sx} out of [0, ${px})`);
        assert.ok(sy >= 0 && sy < px, `${c.name}@${px}: scaled y=${sy} out of [0, ${px})`);
      }
    }
  });

  it('computes consistent render sizes for static, short-animated, and long-animated cursors', () => {
    assert.deepEqual(pixelSizesFor(1), [32, 64, 160, 320]);
    assert.deepEqual(pixelSizesFor(24), [32, 64, 160, 320]);
    assert.deepEqual(pixelSizesFor(280), [32, 64, 160]);
    assert.deepEqual(windowsSizesFor(1), [32, 48, 64, 96, 128, 256]);
    assert.deepEqual(windowsSizesFor(280), [32, 48, 64, 96, 128]);
    assert.ok(renderSizesFor(1).includes(320));
    assert.ok(!renderSizesFor(280).includes(320));
    assert.equal(linuxSizes.length, 5);
  });
});

describe('Palettes & Contrast Guarantees', () => {
  const ORIGINAL_10 = {
    purple: { primary: '#6750A4', primaryContainer: '#EADDFF', tertiaryContainer: '#FFD8E4' },
    blue: { primary: '#0856CF', primaryContainer: '#DAE2FF', tertiaryContainer: '#FED7F9' },
    teal: { primary: '#006A6A', primaryContainer: '#A0F0F0', tertiaryContainer: '#D3E4FF' },
    green: { primary: '#386A20', primaryContainer: '#B8F398', tertiaryContainer: '#BBEBEC' },
    orange: { primary: '#8B5000', primaryContainer: '#FFDCBE', tertiaryContainer: '#DCE8B4' },
    red: { primary: '#B4271F', primaryContainer: '#FFDAD5', tertiaryContainer: '#FCDFA6' },
    pink: { primary: '#984061', primaryContainer: '#FFD9E2', tertiaryContainer: '#FFDCC2' },
    graphite: { primary: '#605D64', primaryContainer: '#E6E0E9', tertiaryContainer: '#F9DBE2' },
    lightblue: { primary: '#96CCFF', primaryContainer: '#004A75', rim: '#001D32' },
    paleblue: { primary: '#CEE5FF', primaryContainer: '#00639A', rim: '#003353' },
  };

  it('preserves all 10 original palettes with exact backward-compatible hex tokens', () => {
    for (const [id, expected] of Object.entries(ORIGINAL_10)) {
      const v = VARIANTS.find((x) => x.id === id);
      assert.ok(v, `missing original variant "${id}"`);
      for (const [k, val] of Object.entries(expected)) {
        assert.equal(v.colors[k], val, `${id}.${k} changed from ${val} to ${v.colors[k]}`);
      }
    }
  });

  it('every palette passes WCAG rim/body, rim/hairline, and badge/glyph contrast checks', () => {
    assert.ok(VARIANTS.length >= 20, `expected >= 20 palettes, got ${VARIANTS.length}`);
    const ids = new Set();
    for (const v of VARIANTS) {
      assert.ok(!ids.has(v.id), `duplicate variant id "${v.id}"`);
      ids.add(v.id);
      const warns = warnings(v);
      assert.equal(warns.length, 0, `${v.id} has contrast warnings: ${warns.join('; ')}`);

      const cr = contrastReport(v);
      const min = v.group === 'High Contrast' ? 7.0 : 4.5;
      assert.ok(cr.bodyRim >= min, `${v.id}: body/rim contrast ${cr.bodyRim} < ${min}`);
      assert.ok(cr.rimHairline >= 4.5, `${v.id}: rim/hairline contrast ${cr.rimHairline} < 4.5`);
      assert.ok(cr.primaryBadge >= min, `${v.id}: primary badge contrast ${cr.primaryBadge} < ${min}`);
      assert.ok(cr.tertiaryBadge >= min, `${v.id}: tertiary badge contrast ${cr.tertiaryBadge} < ${min}`);
    }
  });

  it('Custom Seed Generator guarantees crisp contrast even for extreme edge-case hex seeds', () => {
    const edgeSeeds = ['#000000', '#FFFFFF', '#FFFF00', '#00FF00', '#FF00FF', '#808080', '#FF5722', '#0A84FF'];
    const styles = VALID_STYLES.filter((s) => s !== 'baseline');
    for (const seed of edgeSeeds) {
      for (const style of styles) {
        const v = deriveFromSeed(seed, { name: `Test ${seed.slice(1)}`, style });
        const cr = contrastReport(v);
        const min = style.startsWith('high-contrast') ? 7.0 : 4.5;
        assert.ok(cr.bodyRim >= min, `seed ${seed} (${style}): body/rim ${cr.bodyRim} < ${min}`);
        assert.ok(cr.rimHairline >= 4.5, `seed ${seed} (${style}): rim/hairline ${cr.rimHairline} < 4.5`);
        assert.ok(cr.primaryBadge >= min, `seed ${seed} (${style}): badge ${cr.primaryBadge} < ${min}`);
        assert.ok(cr.tertiaryBadge >= min, `seed ${seed} (${style}): accent ${cr.tertiaryBadge} < ${min}`);
      }
    }
  });

  it('exportSeedPack generates a complete 41-cursor SVG + CSS pack from a custom seed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'm3e-seed-test-'));
    try {
      const variant = deriveFromSeed('#E91E63', { name: 'Berry Pulse', style: 'vibrant' });
      const res = exportSeedPack(variant, dir);
      assert.equal(res.cursorCount, 41);
      assert.ok(existsSync(join(dir, 'palette.json')));
      assert.ok(existsSync(join(dir, 'manifest.json')));
      assert.ok(existsSync(join(dir, 'cursors.css')));
      assertValidSvg(readFileSync(join(dir, 'svg/arrow.svg'), 'utf8').trim(), 'seed arrow.svg');
      assertValidSvg(readFileSync(join(dir, 'svg/wait.svg'), 'utf8').trim(), 'seed wait.svg');
      assertValidSvg(readFileSync(join(dir, 'svg/progress.svg'), 'utf8').trim(), 'seed progress.svg');
      assertValidSvg(readFileSync(join(dir, 'svg/frames/upload/12.svg'), 'utf8').trim(), 'seed upload frame 12');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('SVG Geometry & Loading Indicator Easing', () => {
  it('every cursor SVG parses cleanly across all palettes and badge tones', () => {
    for (const v of VARIANTS) {
      const { cursors: defs } = createCursors(v);
      for (const c of defs) {
        const markup = c.svg ? c.svg(0) : c.vectorSvg(0);
        assertValidSvg(markup, `${v.id}/${c.name}`);
      }
    }
    // Check primary badge tone as well.
    for (const name of ['help', 'context-menu', 'alias', 'upload', 'location', 'person']) {
      assertValidSvg(renderCursorSvg(name, VARIANTS[0], 0, { badgeTone: 'primary' }), `primary-badge/${name}`);
    }
  });

  it('all 24 upload animation frames parse cleanly', () => {
    const { byName } = createCursors(VARIANTS[0]);
    for (let i = 0; i < 24; i++) {
      assertValidSvg(byName.upload.svg(i), `upload frame ${i}`);
    }
  });

  it('M3E loading indicator vector animation has smooth monotonic easing & valid SVG frames', () => {
    assert.equal(LOADING_STOPS.length, 8);
    assert.equal(LOADING_STOPS[0].shape, 'soft-burst');
    assert.equal(LOADING_STOPS.at(-1).shape, 'soft-burst');
    assert.equal(cubicBezier(0, 0.34, 0.88, 0.34, 1), 0);
    assert.equal(cubicBezier(1, 0.34, 0.88, 0.34, 1), 1);

    let prevTotalDeg = -1;
    const { byName } = createCursors(VARIANTS.find((v) => v.id === 'tempo'));
    for (let i = 0; i < 280; i += 7) {
      const pose = loadingPose(i / 280);
      assert.ok(pose.totalDeg > prevTotalDeg, `frame ${i}: rotation did not advance monotonically`);
      prevTotalDeg = pose.totalDeg;
      assertValidSvg(byName.wait.vectorSvg(i), `wait vector frame ${i}`);
      assertValidSvg(byName.progress.vectorSvg(i), `progress vector frame ${i}`);
    }
  });
});

describe('Platform Role Mappings (macOS, Windows, Linux / Hyprcursor)', () => {
  const cursorNames = new Set(cursors.map((c) => c.name));

  it('macOS MaCursor role coverage is complete with zero duplicates or unknown roles', () => {
    const KNOWN = ['Arrow', 'IBeam', 'IBeamXOR', 'Alias', 'Copy', 'Move', 'ArrowCtx', 'Wait', 'Empty', 'ArrowS', 'IBeamS']
      .map((s) => 'com.apple.coregraphics.' + s)
      .concat([...Array(44).keys()].filter((n) => n !== 6).map((n) => 'com.apple.cursor.' + n));
    const INTENTIONALLY_UNSET = new Set([
      'com.apple.coregraphics.Empty', 'com.apple.cursor.0', 'com.apple.cursor.1',
      'com.apple.cursor.14', 'com.apple.cursor.15', 'com.apple.cursor.16', 'com.apple.cursor.25',
    ]);
    const seen = new Map();
    for (const c of cursors) {
      for (const r of c.roles) {
        assert.ok(!seen.has(r), `duplicate macOS role ${r} (${seen.get(r)} and ${c.name})`);
        assert.ok(KNOWN.includes(r), `unknown macOS role ${r} on ${c.name}`);
        seen.set(r, c.name);
      }
    }
    const missing = KNOWN.filter((r) => !seen.has(r) && !INTENTIONALLY_UNSET.has(r));
    assert.deepEqual(missing, [], `missing macOS roles: ${missing.join(', ')}`);
    assert.equal(seen.size, 47);
  });

  it('Windows cursor scheme covers all 17 registry roles with defined cursors', () => {
    assert.equal(WINDOWS.length, 17);
    const seenReg = new Set();
    const seenFiles = new Set();
    for (const [reg, name, file] of WINDOWS) {
      assert.ok(cursorNames.has(name), `Windows role ${reg} references unknown cursor "${name}"`);
      assert.ok(!seenReg.has(reg), `duplicate Windows registry role ${reg}`);
      assert.ok(!seenFiles.has(file), `duplicate Windows file ${file}`);
      seenReg.add(reg);
      seenFiles.add(file);
    }
  });

  it('Linux Xcursor & Hyprcursor role map covers all 34 cursors with unique names/aliases', () => {
    const entries = Object.entries(LINUX);
    assert.equal(entries.length, 34);
    const allNames = new Set();
    for (const [cursorName, aliases] of entries) {
      assert.ok(cursorNames.has(cursorName), `Linux map references unknown cursor "${cursorName}"`);
      assert.ok(aliases.length >= 1, `Linux cursor "${cursorName}" has no names`);
      for (const alias of aliases) {
        assert.ok(!allNames.has(alias), `duplicate Linux cursor alias "${alias}"`);
        allNames.add(alias);
      }
    }
  });
});

describe('Binary Encoders & Async Concurrency Pool', () => {
  function samplePng(px) {
    const p = new PNG({ width: px, height: px });
    p.data.fill(255);
    return { png: PNG.sync.write(p), rgba: p.data };
  }

  it('encodes valid Windows .cur and .ani buffers', () => {
    const { png } = samplePng(32);
    const cBuf = cur([{ px: 32, hot: [5, 4], png }]);
    assert.equal(cBuf.readUInt16LE(0), 0);
    assert.equal(cBuf.readUInt16LE(2), 2);
    assert.equal(cBuf.readUInt16LE(4), 1);
    assert.equal(cBuf.readUInt16LE(10), 5);
    assert.equal(cBuf.readUInt16LE(12), 4);

    const aBuf = ani([cBuf, cBuf], [3, 3], 'Test');
    assert.equal(aBuf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(aBuf.toString('ascii', 8, 12), 'ACON');
  });

  it('encodes valid Linux Xcursor and Hyprcursor .hlc zip archives', () => {
    const { rgba } = samplePng(32);
    const xBuf = xcursor([{ nominal: 24, px: 32, hot: [6, 4], delay: 0, rgba }]);
    assert.equal(xBuf.toString('ascii', 0, 4), 'Xcur');
    assert.equal(xBuf.readUInt32LE(12), 1);

    const zBuf = zip([['meta.hl', Buffer.from('hotspot_x = 0.5\n')], ['a.svg', Buffer.from('<svg/>')]]);
    assert.equal(zBuf.readUInt32LE(0), 0x04034b50);
    // Verify EOCD record
    assert.equal(zBuf.readUInt32LE(zBuf.length - 22), 0x06054b50);
    assert.equal(zBuf.readUInt16LE(zBuf.length - 12), 2);
    // Decompress first entry
    const nl = zBuf.readUInt16LE(26);
    const compSize = zBuf.readUInt32LE(18);
    const text = inflateRawSync(zBuf.subarray(30 + nl, 30 + nl + compSize)).toString('utf8');
    assert.equal(text, 'hotspot_x = 0.5\n');
  });

  it('runPool respects concurrency bound and preserves item order', async () => {
    let active = 0;
    let peak = 0;
    const out = await runPool([1, 2, 3, 4, 5, 6, 7, 8], 3, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return n * 10;
    });
    assert.deepEqual(out, [10, 20, 30, 40, 50, 60, 70, 80]);
    assert.ok(peak <= 3, `peak concurrency ${peak} exceeded limit 3`);
  });
});

describe('Interactive Web Playground, CSS Export & CLI E2E', () => {
  it('maintains zero duplicate colour math between color-core.mjs, color-engine.mjs, and preview/color-math.js', () => {
    assert.strictEqual(normalizeHex, colorCore.normalizeHex);
    assert.strictEqual(luminance, colorCore.luminance);
    assert.strictEqual(contrast, colorCore.contrast);
    assert.strictEqual(wcagGrade, colorCore.wcagGrade);
    assert.strictEqual(applyHighContrastRim, colorCore.applyHighContrastRim);
    assert.strictEqual(buildCursorCssSnippet, colorCore.buildCursorCssSnippet);
    assert.strictEqual(buildFullThemeCss, colorCore.buildFullThemeCss);
    assert.strictEqual(buildCliCommand, colorCore.buildCliCommand);

    const diskColorMath = readFileSync(join(ROOT, 'preview/color-math.js'), 'utf8');
    const expectedColorMath = generateColorMathJs();
    assert.equal(diskColorMath, expectedColorMath, 'preview/color-math.js drifted from design/color-core.mjs (run `npm run playground`)');
  });

  it('applyHighContrastRim guarantees WCAG AAA contrast on every built-in palette and edge seed', () => {
    for (const v of VARIANTS) {
      const hc = applyHighContrastRim(resolveColors(v));
      const cr = colorCore.contrastReportColors(hc);
      assert.ok(cr.bodyRim >= 7.0, `${v.id} HC rim bodyRim ${cr.bodyRim} < 7.0`);
      assert.equal(cr.rimHairline, 21, `${v.id} HC rim hairline contrast must be 21:1`);
      assert.ok(cr.primaryBadge >= 7.0, `${v.id} HC rim primaryBadge ${cr.primaryBadge} < 7.0`);
      assert.ok(cr.tertiaryBadge >= 7.0, `${v.id} HC rim tertiaryBadge ${cr.tertiaryBadge} < 7.0`);
    }
    for (const seed of ['#FFFF00', '#00FF00', '#808080', '#FF5722', '#38BDF8']) {
      const custom = colorCore.deriveCustomVariant(seed, 'standard', 'Test');
      const hc = applyHighContrastRim(custom.colors);
      const cr = colorCore.contrastReportColors(hc);
      assert.ok(cr.bodyRim >= 7.0, `seed ${seed} HC rim bodyRim ${cr.bodyRim} < 7.0`);
      assert.equal(cr.rimHairline, 21, `seed ${seed} HC rim hairline contrast must be 21:1`);
    }
  });

  it('generates valid single-cursor and full-theme CSS cursor snippets across scales & options', () => {
    const sandbox = { window: {} };
    vm.runInNewContext(readFileSync(join(ROOT, 'preview/playground-data.js'), 'utf8'), sandbox);
    const data = sandbox.window.M3E_PLAYGROUND_DATA;
    const tempo = data.variants.find((v) => v.id === 'tempo');
    const arrow = data.cursors.find((c) => c.name === 'arrow');
    const help = data.cursors.find((c) => c.name === 'help');

    for (const size of [24, 32, 48, 64]) {
      const snippet = buildCursorCssSnippet(arrow, tempo.colors, { size, highContrastRim: true });
      const [hx, hy] = scaleHotspot(arrow.hotspot, size);
      assert.match(
        snippet,
        new RegExp(`^cursor: url\\("data:image/svg\\+xml,[^"]+"\\) ${hx} ${hy}, default;$`),
        `invalid CSS snippet at ${size}px`,
      );
      const encoded = snippet.match(/data:image\/svg\+xml,([^"]+)/)[1];
      const decodedSvg = decodeURIComponent(encoded);
      assertValidSvg(decodedSvg, `CSS snippet arrow@${size}px`);
      assert.match(decodedSvg, new RegExp(`width="${size}" height="${size}"`));
    }

    const helpPrimary = buildCursorCssSnippet(help, tempo.colors, { size: 32, badgeTone: 'primary' });
    const helpTertiary = buildCursorCssSnippet(help, tempo.colors, { size: 32, badgeTone: 'tertiary' });
    assert.notEqual(helpPrimary, helpTertiary, 'badgeTone primary vs tertiary should produce distinct SVG cursors');

    const fullCss = buildFullThemeCss(data.cursors, tempo, { size: 48, badgeTone: 'primary', highContrastRim: true });
    assert.match(fullCss, /:root \{/);
    assert.match(fullCss, /--m3e-cur-arrow: url\("data:image\/svg\+xml,/);
    assert.match(fullCss, /--m3e-cur-wait: url\("data:image\/svg\+xml,/);
    assert.match(fullCss, /body \{ cursor: var\(--m3e-cur-arrow\); \}/);
    assert.match(fullCss, /\[draggable="true"\] \{ cursor: var\(--m3e-cur-grab\); \}/);

    const cli = buildCliCommand(tempo, {
      isCustom: true,
      customStyle: 'vibrant',
      badgeTone: 'primary',
      highContrastRim: true,
      scale: 48,
    });
    assert.match(cli, /^npm run seed -- --name "Tempo" --seed "#5B4BDB" --style vibrant --badge-tone primary --high-contrast-rim --scale 48$/);
  });

  it('executes tools/seed.mjs CLI end-to-end into a temp directory with WCAG summary & file count', () => {
    const pkg = loadPackageJson();
    assert.equal(pkg.scripts.seed, 'node tools/seed.mjs');
    assert.equal(pkg.scripts.playground, 'node tools/playground.mjs');

    const dir = mkdtempSync(join(tmpdir(), 'm3e-seed-cli-e2e-'));
    try {
      const outDir = join(dir, 'custom-pack');
      const res = spawnSync(
        process.execPath,
        [
          join(ROOT, 'tools/seed.mjs'),
          '--name', 'Ocean Spark',
          '--seed', '#00838F',
          '--badge-tone', 'primary',
          '--high-contrast-rim',
          '--scale', '48',
          '--out', outDir,
        ],
        { encoding: 'utf8', cwd: ROOT },
      );
      assert.equal(res.status, 0, `seed CLI failed: ${res.stderr}`);
      assert.match(res.stdout, /Ocean Spark/);
      assert.match(res.stdout, /124 files/);
      assert.match(res.stdout, /Rim vs Body [\d.]+:1 \[AAA\]/);
      assert.match(res.stdout, /Rim vs Hairline 21\.00:1 \[AAA\]/);

      assert.equal(countFilesRecursive(outDir), 124, 'generated file count on disk should match CLI summary');
      const palette = JSON.parse(readFileSync(join(outDir, 'palette.json'), 'utf8'));
      assert.equal(palette.highContrastRim, true);
      assert.equal(palette.badgeTone, 'primary');
      assert.equal(palette.scale, 48);
      assert.ok(palette.contrast.bodyRim >= 7.0);
      assert.equal(palette.contrast.rimHairline, 21);

      const css = readFileSync(join(outDir, 'cursors.css'), 'utf8');
      assert.match(css, /--m3e-cur-arrow: url\("data:image\/svg\+xml,/);
      assert.match(css, /body \{ cursor: var\(--m3e-cur-arrow\); \}/);
      assertValidSvg(readFileSync(join(outDir, 'svg/arrow.svg'), 'utf8').trim(), 'CLI arrow.svg');
      assertValidSvg(readFileSync(join(outDir, 'svg/frames/wait/00.svg'), 'utf8').trim(), 'CLI wait frame 00');

      // Verify --json + --dry-run output
      const dry = spawnSync(
        process.execPath,
        [join(ROOT, 'tools/seed.mjs'), '--seed', '#7C3AED', '--dry-run', '--json'],
        { encoding: 'utf8', cwd: ROOT },
      );
      assert.equal(dry.status, 0, `seed --dry-run --json failed: ${dry.stderr}`);
      const parsed = JSON.parse(dry.stdout);
      assert.equal(parsed.variant.seed, '#7C3AED');
      assert.ok(parsed.contrast.bodyRim >= 4.5);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preview assets are intact, parse cleanly, and expose all Wave 2 interactive playground features', () => {
    for (const f of ['preview/index.html', 'preview/styles.css', 'preview/app.js', 'preview/color-math.js', 'preview/playground-data.js']) {
      assert.ok(existsSync(join(ROOT, f)), `missing ${f}`);
    }

    // Syntax-check browser JS assets
    new vm.Script(readFileSync(join(ROOT, 'preview/app.js'), 'utf8'), { filename: 'preview/app.js' });
    new vm.Script(readFileSync(join(ROOT, 'preview/color-math.js'), 'utf8'), { filename: 'preview/color-math.js' });

    const html = readFileSync(join(ROOT, 'preview/index.html'), 'utf8');
    for (const reqId of [
      'id="scaleControls"',
      'id="badgeControls"',
      'id="hcRimControls"',
      'id="contrastGrid"',
      'id="copyCssSnippetBtn"',
      'id="copyCliBtn"',
      'id="animScrubber"',
      'id="scrubPrevBtn"',
      'id="scrubNextBtn"',
      'id="installTabs"',
      'data-platform="macos"',
      'data-platform="windows"',
      'data-platform="linux"',
      'data-platform="hyprland"',
    ]) {
      assert.ok(html.includes(reqId), `preview/index.html missing required element ${reqId}`);
    }

    const sandbox = { window: {} };
    vm.runInNewContext(readFileSync(join(ROOT, 'preview/playground-data.js'), 'utf8'), sandbox);
    vm.runInNewContext(readFileSync(join(ROOT, 'preview/color-math.js'), 'utf8'), sandbox);

    const data = sandbox.window.M3E_PLAYGROUND_DATA;
    const Color = sandbox.window.M3EColor;
    assert.equal(data.cursors.length, 41);
    assert.equal(data.variants.length, VARIANTS.length);

    // Verify animated cursor scrubber metadata for wait, progress, and upload
    for (const name of ['wait', 'progress', 'upload']) {
      const c = data.cursors.find((x) => x.name === name);
      assert.ok(c?.animFrames?.length > 1, `${name}: missing animFrames`);
      assert.equal(c.animMeta?.length, c.animFrames.length, `${name}: animMeta length mismatch`);
      assert.ok(c.animMeta[0].from && c.animMeta[0].to, `${name}: missing morph shape names in animMeta`);
    }

    // Verify browser colour engine derives valid contrast-safe custom palettes, HC rim, and CSS snippets
    for (const seed of ['#FF5722', '#000000', '#FFFFFF', '#00E5FF']) {
      const custom = Color.deriveCustomVariant(seed, 'standard', 'Test');
      assert.ok(custom.contrast.bodyRim >= 4.5, `browser custom seed ${seed}: bodyRim ${custom.contrast.bodyRim}`);
      assert.ok(custom.contrast.rimHairline >= 4.5, `browser custom seed ${seed}: rimHairline ${custom.contrast.rimHairline}`);

      const hc = Color.applyHighContrastRim(custom.colors);
      assert.equal(Color.contrastReportColors(hc).rimHairline, 21);

      const arrowSvg = Color.renderSvgTemplate(data.cursors[0].template, custom.colors, { size: 48, highContrastRim: true });
      assert.match(arrowSvg, /width="48" height="48"/);
      assert.doesNotMatch(arrowSvg, /__[A-Z0-9_]+__/);

      const snippet = Color.buildCursorCssSnippet(data.cursors[0], custom.colors, { size: 48 });
      assert.match(snippet, /^cursor: url\("data:image\/svg\+xml,/);
    }
  });
});
