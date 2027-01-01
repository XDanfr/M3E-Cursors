// Custom Seed Palette Generator CLI for M3E-Cursors.
// Generates a complete Material 3 Expressive tonal cursor pack from ANY custom hex seed colour
// with guaranteed crisp rim/outline contrast on both light and dark wallpapers.
//
// Usage:
//   npm run seed -- --seed "#FF5722"
//   npm run seed -- --name "Sunset" --seed "#FF5722" --style standard
//   npm run seed -- --name "Ice" --seed "#38BDF8" --style light --out ./build/custom/ice
//   npm run seed -- --name "Ink" --seed "#111111" --style high-contrast-dark --dry-run
//   npm run seed -- --name "Crisp" --seed "#00838F" --high-contrast-rim --scale 48
//   npm run seed -- --name "MyTheme" --seed "#7C3AED" --add --build
//
// Options:
//   --seed <hex>          Required. Any #RRGGBB or #RGB hex colour.
//   --name <name>         Optional display name (defaults to "Seed <HEX>").
//   --style <style>       standard (default), vibrant, light, pale, neutral,
//                         high-contrast-dark, high-contrast-light
//   --badge-tone <tone>   tertiary (default) or primary
//   --high-contrast-rim   Force WCAG AAA High-Contrast Rim (21:1 Rim vs Hairline, >= 7:1 Rim vs Body)
//   --scale <px>          CSS cursor scale in pixels (24, 32, 48, 64; default: 32)
//   --out <dir>           Output directory for standalone SVG/CSS cursor pack
//                         (default: build/custom/M3E-<Slug>)
//   --add                 Also add this palette to design/palettes.json and update variants.json
//   --replace             Overwrite an existing palette with the same name when used with --add
//   --build               Implies --add; also builds macOS, Windows, Linux & Hyprcursor packs
//   --dry-run             Print derived M3 tonal roles & WCAG contrast ratios without writing files
//   --json                Emit JSON output (ideal for scripts/CI)
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  deriveFromSeed,
  contrastReport,
  wcagGrade,
  warnings,
  resolveColors,
  applyHighContrastRim,
  buildFullThemeCss,
  VALID_STYLES,
  slugOf,
} from '../design/color-engine.mjs';
import { createCursors } from '../design/cursors.mjs';
import { scaleHotspot } from '../design/geometry.mjs';
import { generate } from './palettes.mjs';
import { ROOT } from './lib/shared.mjs';

const VALID_SCALES = [24, 32, 48, 64];

function printHelp() {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport')[0].replace(/^\/\/ ?/gm, ''));
}

export function parseSeedArgs(argv) {
  const opts = {
    seed: null,
    name: null,
    style: 'standard',
    badgeTone: 'tertiary',
    highContrastRim: false,
    scale: 32,
    out: null,
    add: false,
    replace: false,
    build: false,
    dryRun: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${a}`);
      return argv[++i];
    };
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--seed') opts.seed = next();
    else if (a.startsWith('--seed=')) opts.seed = a.slice(7);
    else if (a === '--name') opts.name = next();
    else if (a.startsWith('--name=')) opts.name = a.slice(7);
    else if (a === '--style') opts.style = next();
    else if (a.startsWith('--style=')) opts.style = a.slice(8);
    else if (a === '--badge-tone') opts.badgeTone = next();
    else if (a.startsWith('--badge-tone=')) opts.badgeTone = a.slice(13);
    else if (a === '--high-contrast-rim') opts.highContrastRim = true;
    else if (a === '--scale') opts.scale = Number(next());
    else if (a.startsWith('--scale=')) opts.scale = Number(a.slice(8));
    else if (a === '--out') opts.out = next();
    else if (a.startsWith('--out=')) opts.out = a.slice(6);
    else if (a === '--add') opts.add = true;
    else if (a === '--replace') opts.replace = true;
    else if (a === '--build') { opts.build = true; opts.add = true; }
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

export function exportSeedPack(variant, outDir, {
  badgeTone = 'tertiary',
  highContrastRim = false,
  scale = 32,
} = {}) {
  const baseColors = resolveColors(variant);
  const colors = highContrastRim ? applyHighContrastRim(baseColors) : baseColors;
  const effectiveVariant = { ...variant, colors };
  const { cursors } = createCursors(colors, { badgeTone });
  const absOut = resolve(outDir);
  rmSync(absOut, { recursive: true, force: true });
  mkdirSync(join(absOut, 'svg'), { recursive: true });

  const svgByName = new Map();
  const manifest = [];
  let frameFileCount = 0;

  for (const c of cursors) {
    const frames = c.frames ?? 1;
    const svg0 = c.svg ? c.svg(0) : c.vectorSvg(0);
    svgByName.set(c.name, svg0);
    writeFileSync(join(absOut, 'svg', `${c.name}.svg`), svg0 + '\n');

    if (frames > 1) {
      const fDir = join(absOut, 'svg', 'frames', c.name);
      mkdirSync(fDir, { recursive: true });
      const sampleStep = frames > 28 ? Math.floor(frames / 28) : 1;
      let idx = 0;
      for (let f = 0; f < frames; f += sampleStep) {
        const frameSvg = c.svg ? c.svg(f) : c.vectorSvg(f);
        writeFileSync(join(fDir, `${String(idx++).padStart(2, '0')}.svg`), frameSvg + '\n');
        frameFileCount++;
      }
    }

    const [hx, hy] = scaleHotspot(c.hotspot, scale);
    manifest.push({
      name: c.name,
      label: c.label,
      group: c.group,
      hotspot: c.hotspot,
      hotspotPx32: scaleHotspot(c.hotspot, 32),
      hotspotPx: [hx, hy],
      scale,
      frames,
      roles: c.roles,
    });
  }

  const cssContent = buildFullThemeCss(cursors, effectiveVariant, {
    size: scale,
    badgeTone,
    highContrastRim: false, // already applied to colors above
    svgResolver: (c) => svgByName.get(c.name),
  });

  const report = contrastReport(effectiveVariant);
  writeFileSync(
    join(absOut, 'palette.json'),
    JSON.stringify({ ...effectiveVariant, badgeTone, highContrastRim, scale, contrast: report }, null, 2) + '\n',
  );
  writeFileSync(join(absOut, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(absOut, 'cursors.css'), cssContent);

  const fileCount = cursors.length + frameFileCount + 3; // static SVGs + anim frame SVGs + palette/manifest/css
  return {
    outDir: absOut,
    cursorCount: cursors.length,
    frameFileCount,
    fileCount,
    scale,
    badgeTone,
    highContrastRim,
    contrast: report,
  };
}

function formatContrastLine(report) {
  return [
    `Rim vs Body ${report.bodyRim.toFixed(2)}:1 [${wcagGrade(report.bodyRim)}]`,
    `Rim vs Hairline ${report.rimHairline.toFixed(2)}:1 [${wcagGrade(report.rimHairline)}]`,
    `Badge ${report.primaryBadge.toFixed(2)}:1 [${wcagGrade(report.primaryBadge)}]`,
    `Accent ${report.tertiaryBadge.toFixed(2)}:1 [${wcagGrade(report.tertiaryBadge)}]`,
  ].join(' · ');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseSeedArgs(process.argv.slice(2));
    if (opts.help || !opts.seed) {
      printHelp();
      process.exit(opts.help ? 0 : 1);
    }
    if (!VALID_STYLES.includes(opts.style)) {
      throw new Error(`Invalid --style "${opts.style}". Valid styles: ${VALID_STYLES.join(', ')}`);
    }
    if (opts.badgeTone !== 'tertiary' && opts.badgeTone !== 'primary') {
      throw new Error(`Invalid --badge-tone "${opts.badgeTone}". Use "tertiary" or "primary".`);
    }
    if (!VALID_SCALES.includes(opts.scale)) {
      throw new Error(`Invalid --scale "${opts.scale}". Valid scales: ${VALID_SCALES.join(', ')}`);
    }

    const variant = deriveFromSeed(opts.seed, {
      name: opts.name,
      style: opts.style,
      highContrastRim: opts.highContrastRim,
    });
    const report = contrastReport(variant);
    const warns = warnings(variant);
    const fullColors = resolveColors(variant);

    if (opts.dryRun) {
      if (opts.json) {
        console.log(JSON.stringify({
          variant,
          colors: fullColors,
          badgeTone: opts.badgeTone,
          highContrastRim: opts.highContrastRim,
          scale: opts.scale,
          contrast: report,
          warnings: warns,
        }, null, 2));
      } else {
        console.log(`\n${variant.name}  (M3E-${variant.slug}, style: ${opts.style}, seed: ${variant.seed}${opts.highContrastRim ? ', high-contrast-rim' : ''})`);
        console.log(`  body ${fullColors.primary}  detail ${fullColors.primary30}  container ${fullColors.primaryContainer}  onContainer ${fullColors.onPrimaryContainer}`);
        console.log(`  accent ${fullColors.tertiaryContainer}  onAccent ${fullColors.onTertiaryContainer}  rim ${fullColors.rim}  hairline ${fullColors.hairline}`);
        console.log(`  WCAG: ${formatContrastLine(report)}`);
        for (const w of warns) console.log(`  warning: ${w}`);
      }
      process.exit(0);
    }

    const outDir = opts.out || join(ROOT, 'build/custom', `M3E-${variant.slug}`);
    const exported = exportSeedPack(variant, outDir, {
      badgeTone: opts.badgeTone,
      highContrastRim: opts.highContrastRim,
      scale: opts.scale,
    });

    if (opts.add) {
      const palFile = join(ROOT, 'design/palettes.json');
      const entries = JSON.parse(readFileSync(palFile, 'utf8'));
      const entry = {
        id: variant.id,
        name: variant.name,
        seed: variant.seed.startsWith('#') ? variant.seed : opts.seed,
        ...(opts.style !== 'standard' ? { style: opts.style } : {}),
        group: 'Custom',
      };
      const idx = entries.findIndex((e) => e.id === entry.id || slugOf(e.name) === slugOf(entry.name));
      if (idx >= 0 && !opts.replace) {
        throw new Error(`Palette "${entry.name}" already exists in design/palettes.json (pass --replace to overwrite)`);
      }
      if (idx >= 0) entries[idx] = entry;
      else entries.push(entry);
      writeFileSync(palFile, '[\n' + entries.map((e) => '  ' + JSON.stringify(e, null, 1).replace(/\n\s*/g, ' ')).join(',\n') + '\n]\n');
      generate();
    }

    if (opts.build) {
      const run = (script, args, env = {}) => {
        const r = spawnSync(process.execPath, [join(ROOT, 'tools', `${script}.mjs`), ...args], {
          stdio: 'inherit',
          env: { ...process.env, ...env },
        });
        if (r.status) process.exit(r.status);
      };
      run('render', [], { M3E_VARIANT: variant.id });
      run('package', [variant.id]);
      run('windows', [variant.id]);
      run('hyprcursor', [variant.id]);
      run('linux', [variant.id]);
      run('validate', [variant.id]);
    }

    if (opts.json) {
      console.log(JSON.stringify({ variant, colors: fullColors, ...exported, warnings: warns }, null, 2));
    } else {
      console.log(`Generated M3E custom seed pack "${variant.name}" (seed ${variant.seed}, style ${opts.style}, ${opts.scale}px${opts.highContrastRim ? ', high-contrast-rim' : ''})`);
      console.log(`  output:   ${exported.outDir}`);
      console.log(`  files:    ${exported.fileCount} files (${exported.cursorCount} SVGs, ${exported.frameFileCount} animation frames, cursors.css, palette.json, manifest.json)`);
      console.log(`  WCAG:     ${formatContrastLine(exported.contrast)}`);
      if (opts.add) console.log(`  added to: design/palettes.json & design/variants.json`);
      for (const w of warns) console.log(`  warning:  ${w}`);
    }
  } catch (err) {
    console.error(`seed: ${err.message}`);
    process.exit(1);
  }
}
