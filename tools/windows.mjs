// Builds Windows cursor schemes: dist/windows/M3E-<Colour>/ with .cur / .ani files and install.inf.
//   node tools/windows.mjs [variant ...]
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VARIANTS, windowsSizesFor, scaleHotspot } from '../design/geometry.mjs';
import { WINDOWS } from '../design/platforms.mjs';
import { ROOT, loadManifestMap, readFrame, filterVariants } from './lib/shared.mjs';

export function cur(images) { // images: [{ px, hot: [x, y], png }]
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(2, 2); head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ px, hot, png }, k) => {
    const e = 6 + 16 * k;
    head.writeUInt8(px >= 256 ? 0 : px, e); head.writeUInt8(px >= 256 ? 0 : px, e + 1);
    head.writeUInt16LE(hot[0], e + 4); head.writeUInt16LE(hot[1], e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.png)]);
}

const chunk = (id, data) => {
  const h = Buffer.alloc(8); h.write(id, 0, 'ascii'); h.writeUInt32LE(data.length, 4);
  return Buffer.concat([h, data, Buffer.alloc(data.length % 2)]);
};
const list = (type, chunks) => chunk('LIST', Buffer.concat([Buffer.from(type, 'ascii'), ...chunks]));
const zstr = (s) => Buffer.from(s + '\0', 'utf8');

export function ani(frames, jiffies, title) {
  const anih = Buffer.alloc(36);
  [36, frames.length, frames.length, 0, 0, 0, 0, jiffies[0], 1 /* AF_ICON */].forEach((v, k) => anih.writeUInt32LE(v, k * 4));
  const rate = Buffer.alloc(4 * jiffies.length);
  jiffies.forEach((j, k) => rate.writeUInt32LE(j, k * 4));
  const body = Buffer.concat([
    Buffer.from('ACON', 'ascii'),
    list('INFO', [chunk('INAM', zstr(title)), chunk('IART', zstr('M3E Cursors'))]),
    chunk('anih', anih), chunk('rate', rate),
    list('fram', frames.map((f) => chunk('icon', f))),
  ]);
  return chunk('RIFF', body).subarray(0, 8 + body.length);
}

const imagesFor = (v, c, i) => windowsSizesFor(c.frames).map((px) => ({
  px,
  png: readFrame(v, c.name, px, i),
  hot: scaleHotspot(c.hotspot, px),
}));

function inf(v, dir) {
  const files = WINDOWS.map(([, , file]) => file);
  const path = (file) => `%10%\\%CUR_DIR%\\${file}`;
  const lines = [
    `; M3E Cursors - ${v.name}`,
    '; Right-click this file and choose Install (on Windows 11: Show more options > Install).',
    '; Then open Settings > Bluetooth & devices > Mouse > Additional mouse settings > Pointers,',
    `; pick "${dir}" from the Scheme list and click Apply.`,
    '',
    '[Version]',
    'signature="$CHICAGO$"',
    '',
    '[DefaultInstall]',
    'CopyFiles = Scheme.Cur',
    'AddReg    = Scheme.Reg, Wreg',
    '',
    '[DestinationDirs]',
    'Scheme.Cur = 10,"%CUR_DIR%"',
    '',
    '[Scheme.Reg]',
    `HKCU,"Control Panel\\Cursors\\Schemes","%SCHEME_NAME%",,"${files.map(path).join(',')}"`,
    '',
    '[Wreg]',
    'HKCU,"Control Panel\\Cursors",,0x00020000,"%SCHEME_NAME%"',
    ...WINDOWS.map(([role, , file]) => `HKCU,"Control Panel\\Cursors",${role},0x00020000,"${path(file)}"`),
    '',
    '[Scheme.Cur]',
    ...files,
    '',
    '[Strings]',
    `CUR_DIR     = "Cursors\\${dir}"`,
    `SCHEME_NAME = "${dir}"`,
    '',
  ];
  return lines.join('\r\n');
}

export function buildWindows(v, manifestMap = loadManifestMap()) {
  const dir = `M3E ${v.name}`;
  const out = join(ROOT, 'dist/windows', `M3E-${v.slug}`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const [, name, file] of WINDOWS) {
    const c = manifestMap[name];
    let data;
    if (file.endsWith('.ani')) {
      const frames = [...Array(c.frames).keys()].map((i) => cur(imagesFor(v.id, c, i)));
      const at = (n) => Math.round(n * c.frameDuration * 60);
      data = ani(frames, frames.map((_, i) => Math.max(1, at(i + 1) - at(i))), `${dir} ${c.label}`);
    } else {
      data = cur(imagesFor(v.id, c, 0));
    }
    writeFileSync(join(out, file), data);
    bytes += data.length;
  }
  writeFileSync(join(out, 'install.inf'), inf(v, dir));
  console.log(`wrote dist/windows/M3E-${v.slug}/  (${WINDOWS.length} cursors, ${(bytes / 1e6).toFixed(1)} MB)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const manifestMap = loadManifestMap();
  for (const v of filterVariants(VARIANTS, only)) buildWindows(v, manifestMap);
}
