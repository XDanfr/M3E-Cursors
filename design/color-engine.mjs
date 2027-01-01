// Pure Material 3 Expressive colour derivation & contrast utilities shared by palettes,
// custom seed generation, geometry rendering, and automated validation tests.
import { TonalPalette, argbFromHex, hexFromArgb, Hct } from '@material/material-color-utilities';
import { readFileSync } from 'node:fs';
import {
  tryNormalizeHex,
  normalizeHex,
  luminance,
  contrast,
  wcagGrade,
  contrastReportColors,
  applyHighContrastRim,
  scaleHotspot,
  toCursorCss,
  buildCursorCssSnippet,
  buildFullThemeCss,
  buildCliCommand,
  CURSOR_CSS_FALLBACKS,
} from './color-core.mjs';

export {
  tryNormalizeHex,
  normalizeHex,
  luminance,
  contrast,
  wcagGrade,
  contrastReportColors,
  applyHighContrastRim,
  scaleHotspot,
  toCursorCss,
  buildCursorCssSnippet,
  buildFullThemeCss,
  buildCliCommand,
  CURSOR_CSS_FALLBACKS,
};

const tokens = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url)));

export const BASE_COLORS = Object.fromEntries(
  Object.entries(tokens.color).map(([k, v]) => [k, v.value]),
);

export const VALID_STYLES = [
  'baseline',
  'standard',
  'vibrant',
  'light',
  'pale',
  'neutral',
  'high-contrast-dark',
  'high-contrast-light',
];

const hex = (argb) => hexFromArgb(argb).toUpperCase();
const hct = (h) => Hct.fromInt(argbFromHex(h));

export const slugOf = (name) => name.trim().replace(/\s+/g, '');
export const idOf = (name) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');

export const rgba = (hexColor, alpha) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(hexColor.slice(i, i + 2), 16)).join(',')},${alpha})`;

// Tertiary (the expressive accent on shape badges and cursor centres) follows M3's tonal-spot
// scheme: the primary hue + 60 degrees at chroma 24 (less for near-neutral colours).
const tertiaryOf = (p, chroma = 24) =>
  TonalPalette.fromHueAndChroma((p.hue + 60) % 360, Math.min(chroma, 24));

const standardRoles = (p, t = tertiaryOf(p)) => ({
  primary: hex(p.tone(40)),
  primary30: hex(p.tone(30)),
  primaryContainer: hex(p.tone(90)),
  onPrimaryContainer: hex(p.tone(10)),
  hairline: hex(p.tone(10)),
  tertiaryContainer: hex(t.tone(90)),
  onTertiaryContainer: hex(t.tone(10)),
});

const vibrantRoles = (seedHct) => {
  const p = TonalPalette.fromHueAndChroma(seedHct.hue, Math.max(seedHct.chroma, 52));
  const t = TonalPalette.fromHueAndChroma((seedHct.hue + 60) % 360, 32);
  return {
    primary: hex(p.tone(40)),
    primary30: hex(p.tone(28)),
    primaryContainer: hex(p.tone(90)),
    onPrimaryContainer: hex(p.tone(10)),
    hairline: hex(p.tone(10)),
    tertiaryContainer: hex(t.tone(90)),
    onTertiaryContainer: hex(t.tone(10)),
  };
};

const lightRoles = (p, lift, t = tertiaryOf(p)) => ({
  primary: hex(p.tone(80 + lift)),
  primary30: hex(p.tone(60 + lift)),
  primaryContainer: hex(p.tone(30 + lift)),
  onPrimaryContainer: hex(p.tone(90 + lift / 2)),
  tertiaryContainer: hex(t.tone(30 + lift)),
  onTertiaryContainer: hex(t.tone(90 + lift / 2)),
  rim: hex(p.tone(10 + lift)),
  hairline: '#FFFFFF',
});

// High-contrast accessibility variants (WCAG AAA >= 7:1 on body/rim, badge/glyph, and rim/hairline).
const highContrastDarkRoles = (seedHex) => {
  const s = seedHex ? hct(normalizeHex(seedHex)) : Hct.from(265, 4, 10);
  const chroma = Math.min(s.chroma, 8);
  const p = TonalPalette.fromHueAndChroma(s.hue, chroma);
  const t = TonalPalette.fromHueAndChroma((s.hue + 60) % 360, Math.min(chroma * 1.5, 10));
  return {
    primary: hex(p.tone(8)),
    primary30: '#000000',
    primaryContainer: hex(p.tone(98)),
    onPrimaryContainer: '#000000',
    tertiaryContainer: hex(t.tone(92)),
    onTertiaryContainer: '#000000',
    rim: '#FFFFFF',
    hairline: '#000000',
  };
};

const highContrastLightRoles = (seedHex) => {
  const s = seedHex ? hct(normalizeHex(seedHex)) : Hct.from(265, 4, 95);
  const chroma = Math.min(s.chroma, 8);
  const p = TonalPalette.fromHueAndChroma(s.hue, chroma);
  const t = TonalPalette.fromHueAndChroma((s.hue + 60) % 360, Math.min(chroma * 1.5, 10));
  return {
    primary: '#FFFFFF',
    primary30: hex(p.tone(84)),
    primaryContainer: hex(p.tone(8)),
    onPrimaryContainer: '#FFFFFF',
    tertiaryContainer: hex(t.tone(14)),
    onTertiaryContainer: '#FFFFFF',
    rim: '#000000',
    hairline: '#FFFFFF',
  };
};

// Explicit body / badge / glyph. The detail colour and edge follow the body: a light body
// (tone >= 60) gets the reversed dark-rim edge, a darker one the standard white rim.
function explicitRoles({ body, badge, glyph }) {
  const nb = normalizeHex(body);
  const nBadge = normalizeHex(badge);
  const nGlyph = normalizeHex(glyph);
  const b = hct(nb);
  const p = TonalPalette.fromHueAndChroma(b.hue, Math.min(b.chroma, 48));
  const isLight = b.tone >= 60;
  const t = tertiaryOf(TonalPalette.fromHueAndChroma(b.hue, b.chroma));
  return {
    primary: nb,
    primary30: hex(Hct.from(b.hue, b.chroma, Math.max(5, b.tone - (isLight ? 20 : 10))).toInt()),
    primaryContainer: nBadge,
    onPrimaryContainer: nGlyph,
    tertiaryContainer: hex(t.tone(isLight ? 30 : 90)),
    onTertiaryContainer: hex(t.tone(isLight ? 90 : 10)),
    ...(isLight ? { rim: hex(p.tone(10)), hairline: '#FFFFFF' } : { hairline: hex(p.tone(10)) }),
  };
}

// Guarantees crisp rim/body, rim/hairline, and container/glyph contrast for custom seeds.
export function ensureCrispContrast(colors, { minBodyRim = 4.5, minBadge = 4.5, minEdge = 4.5 } = {}) {
  const out = { ...colors };
  const rim = out.rim ?? BASE_COLORS.rim;

  if (contrast(out.primary, rim) < minBodyRim) {
    const pHct = hct(out.primary);
    const rimIsLight = luminance(rim) > 0.5;
    let tone = pHct.tone;
    for (let step = 0; step < 30 && contrast(out.primary, rim) < minBodyRim; step++) {
      tone = rimIsLight ? Math.max(5, tone - 3) : Math.min(98, tone + 3);
      out.primary = hex(Hct.from(pHct.hue, pHct.chroma, tone).toInt());
    }
    out.primary30 = hex(Hct.from(pHct.hue, pHct.chroma, Math.max(0, tone - (rimIsLight ? 10 : 18))).toInt());
  }

  for (const [bgKey, fgKey] of [
    ['primaryContainer', 'onPrimaryContainer'],
    ['tertiaryContainer', 'onTertiaryContainer'],
  ]) {
    if (out[bgKey] && out[fgKey] && contrast(out[bgKey], out[fgKey]) < minBadge) {
      const bgLum = luminance(out[bgKey]);
      const fgHct = hct(out[fgKey]);
      let tone = bgLum > 0.45 ? 10 : 95;
      while (contrast(out[bgKey], hex(Hct.from(fgHct.hue, fgHct.chroma, tone).toInt())) < minBadge) {
        if (bgLum > 0.45) {
          tone = Math.max(0, tone - 4);
          if (tone === 0) break;
        } else {
          tone = Math.min(100, tone + 4);
          if (tone === 100) break;
        }
      }
      out[fgKey] = hex(Hct.from(fgHct.hue, fgHct.chroma, tone).toInt());
    }
  }

  if (contrast(rim, out.hairline) < minEdge) {
    out.hairline = luminance(rim) > 0.5 ? '#141218' : '#FFFFFF';
  }
  return out;
}

export function roles(entry) {
  if (entry.colors) {
    return {
      scheme: hct(normalizeHex(entry.colors.body)).tone >= 60 ? 'light' : undefined,
      colors: explicitRoles(entry.colors),
    };
  }
  if (entry.style === 'baseline') {
    return {
      colors: Object.fromEntries(
        ['primary', 'primary30', 'primaryContainer', 'onPrimaryContainer', 'hairline', 'tertiaryContainer', 'onTertiaryContainer']
          .map((k) => [k, BASE_COLORS[k]]),
      ),
    };
  }
  if (entry.style === 'high-contrast-dark') {
    return {
      scheme: 'high-contrast-dark',
      seedLabel: entry.seed ? `${normalizeHex(entry.seed)} (high-contrast dark)` : 'monochrome ink',
      colors: highContrastDarkRoles(entry.seed),
    };
  }
  if (entry.style === 'high-contrast-light') {
    return {
      scheme: 'light',
      seedLabel: entry.seed ? `${normalizeHex(entry.seed)} (high-contrast light)` : 'monochrome chalk',
      colors: highContrastLightRoles(entry.seed),
    };
  }
  if (entry.chroma != null || entry.style === 'neutral') {
    const chroma = entry.chroma ?? 6;
    const seedHct = hct(normalizeHex(entry.seed));
    const p = TonalPalette.fromHueAndChroma(seedHct.hue, chroma);
    return {
      seedLabel: `hue ${Math.round(seedHct.hue)}, chroma ${chroma}`,
      colors: standardRoles(p, tertiaryOf(p, chroma * 2)),
    };
  }
  const normSeed = normalizeHex(entry.seed);
  if (entry.style === 'vibrant') {
    return { colors: vibrantRoles(hct(normSeed)) };
  }
  const p = TonalPalette.fromInt(argbFromHex(normSeed));
  if (entry.style === 'light') return { scheme: 'light', colors: lightRoles(p, 0) };
  if (entry.style === 'pale') return { scheme: 'light', colors: lightRoles(p, 10) };
  return { colors: standardRoles(p) };
}

export function variantOf(entry) {
  const { scheme, seedLabel, colors } = roles(entry);
  return {
    id: entry.id,
    name: entry.name,
    slug: slugOf(entry.name),
    seed: seedLabel ?? (entry.seed ? normalizeHex(entry.seed) : 'explicit'),
    ...(entry.group ? { group: entry.group } : {}),
    ...(scheme ? { scheme } : {}),
    colors,
  };
}

// High-level custom seed generator with guaranteed crisp rim/outline contrast for ANY hex seed.
export function deriveFromSeed(seedHex, { name, id, style = 'standard', chroma, group, highContrastRim = false } = {}) {
  const normSeed = normalizeHex(seedHex);
  const resolvedName = name?.trim() || `Seed ${normSeed.slice(1)}`;
  const resolvedId = id?.trim() || idOf(resolvedName);
  const entry = {
    id: resolvedId,
    name: resolvedName,
    seed: normSeed,
    ...(style && style !== 'standard' ? { style } : {}),
    ...(chroma != null ? { chroma } : {}),
    ...(group ? { group } : {}),
  };
  const v = variantOf(entry);
  v.colors = ensureCrispContrast(v.colors, {
    minBodyRim: style === 'high-contrast-dark' || style === 'high-contrast-light' ? 7 : 4.5,
    minBadge: style === 'high-contrast-dark' || style === 'high-contrast-light' ? 7 : 4.5,
    minEdge: 4.5,
  });
  if (highContrastRim) {
    v.colors = applyHighContrastRim({ ...BASE_COLORS, ...v.colors });
  }
  return v;
}

// Merge variant overrides on top of the base token colour roles.
export function resolveColors(variantOrColors) {
  if (!variantOrColors) return { ...BASE_COLORS };
  const overrides = variantOrColors.colors ?? variantOrColors;
  return { ...BASE_COLORS, ...overrides };
}

export function contrastReport(variant) {
  return contrastReportColors(resolveColors(variant));
}

export function warnings(variant) {
  const c = resolveColors(variant);
  const out = [];
  if (contrast(c.primaryContainer, c.onPrimaryContainer) < 3) {
    out.push(`badge ${c.primaryContainer} and glyph ${c.onPrimaryContainer} contrast is ${contrast(c.primaryContainer, c.onPrimaryContainer).toFixed(1)}:1 (aim for 3:1)`);
  }
  if (c.tertiaryContainer && contrast(c.tertiaryContainer, c.onTertiaryContainer) < 3) {
    out.push(`tertiary badge ${c.tertiaryContainer} and glyph ${c.onTertiaryContainer} contrast is ${contrast(c.tertiaryContainer, c.onTertiaryContainer).toFixed(1)}:1 (aim for 3:1)`);
  }
  if (contrast(c.primary, c.rim) < 3) {
    out.push(`body ${c.primary} and rim ${c.rim} contrast is ${contrast(c.primary, c.rim).toFixed(1)}:1 (aim for 3:1)`);
  }
  if (contrast(c.rim, c.hairline) < 3) {
    out.push(`rim ${c.rim} and hairline ${c.hairline} contrast is ${contrast(c.rim, c.hairline).toFixed(1)}:1 (aim for 3:1)`);
  }
  return out;
}
