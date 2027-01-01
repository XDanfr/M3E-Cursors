// Generates design/variants.json (and the README colour table) from design/palettes.json.
//   node tools/palettes.mjs
// To add a colour, use tools/new-colour.mjs (or tools/seed.mjs) rather than editing palettes.json by hand.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { roles, slugOf, variantOf, contrast, warnings, deriveFromSeed, contrastReport } from '../design/color-engine.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export { roles, slugOf, variantOf, contrast, warnings, deriveFromSeed, contrastReport };

export function generate() {
  const entries = JSON.parse(readFileSync(join(ROOT, 'design/palettes.json')));
  const variants = entries.map(variantOf);
  writeFileSync(join(ROOT, 'design/variants.json'), JSON.stringify(variants, null, 2) + '\n');
  // README colour table between the markers.
  const readme = join(ROOT, 'README.md');
  const md = readFileSync(readme, 'utf8');
  const [a, b] = ['<!-- colours:start -->', '<!-- colours:end -->'];
  if (md.includes(a) && md.includes(b)) {
    const table = [
      '| Variant | Body | Container | Accent badge | Accent glyph |',
      '|---|---|---|---|---|',
      ...variants.map((v) => `| ${v.name} | \`${v.colors.primary}\` | \`${v.colors.primaryContainer}\` | \`${v.colors.tertiaryContainer}\` | \`${v.colors.onTertiaryContainer}\` |`),
    ].join('\n');
    writeFileSync(readme, md.slice(0, md.indexOf(a) + a.length) + '\n' + table + '\n' + md.slice(md.indexOf(b)));
  }
  return variants;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const v of generate()) {
    const cr = contrastReport(v);
    console.log(
      v.id.padEnd(12),
      Object.values(v.colors).slice(0, 4).join(' '),
      ` | CR body/rim ${cr.bodyRim}:1, badge ${cr.primaryBadge}:1`,
    );
  }
}
