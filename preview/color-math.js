// Auto-generated from design/color-core.mjs by tools/playground.mjs — do not edit by hand.
(function (global) {
  'use strict';

  // Single-source-of-truth M3E tonal colour math, WCAG 2.1 contrast utilities,
  // High-Contrast Rim derivation, and browser/CLI CSS cursor snippet builders.
  // Zero external dependencies so this file runs identically in Node ESM and (via
  // tools/playground.mjs IIFE sync) in the zero-bundler browser playground.

  const CURSOR_CSS_FALLBACKS = {
    arrow: 'default',
    pointer: 'pointer',
    text: 'text',
    'text-vertical': 'vertical-text',
    grab: 'grab',
    grabbing: 'grabbing',
    move: 'move',
    help: 'help',
    'context-menu': 'context-menu',
    'not-allowed': 'not-allowed',
    alias: 'alias',
    upload: 'copy',
    wait: 'wait',
    progress: 'progress',
    crosshair: 'crosshair',
    cell: 'cell',
    'zoom-in': 'zoom-in',
    'zoom-out': 'zoom-out',
    pen: 'crosshair',
    'col-resize': 'col-resize',
    'row-resize': 'row-resize',
    'resize-ew': 'ew-resize',
    'resize-ns': 'ns-resize',
    'resize-nwse': 'nwse-resize',
    'resize-nesw': 'nesw-resize',
    'resize-n': 'n-resize',
    'resize-s': 's-resize',
    'resize-e': 'e-resize',
    'resize-w': 'w-resize',
    'resize-ne': 'ne-resize',
    'resize-nw': 'nw-resize',
    'resize-se': 'se-resize',
    'resize-sw': 'sw-resize',
  };

  function tryNormalizeHex(input) {
    if (typeof input !== 'string') return null;
    let s = input.trim();
    if (s.startsWith('#')) s = s.slice(1);
    if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return `#${s.toUpperCase()}`;
  }

  function normalizeHex(input) {
    const norm = tryNormalizeHex(input);
    if (!norm) throw new Error(`Invalid hex colour "${input}" (expected #RRGGBB or #RGB)`);
    return norm;
  }

  function hexToRgb(hex) {
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  }

  function rgbToHex(r, g, b) {
    const ch = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
    return `#${ch(r)}${ch(g)}${ch(b)}`.toUpperCase();
  }

  const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const linToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * (Math.max(0, c) ** (1 / 2.4)) - 0.055);

  // WCAG 2.1 relative luminance and contrast ratio.
  function luminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(srgbToLin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function wcagGrade(ratio) {
    if (ratio >= 7) return 'AAA';
    if (ratio >= 4.5) return 'AA';
    if (ratio >= 3) return 'AA+';
    return 'Low';
  }

  function contrastReportColors(c) {
    return {
      bodyRim: +contrast(c.primary, c.rim || '#FFFFFF').toFixed(2),
      rimHairline: +contrast(c.rim || '#FFFFFF', c.hairline || '#21005D').toFixed(2),
      primaryBadge: +contrast(c.primaryContainer, c.onPrimaryContainer).toFixed(2),
      tertiaryBadge: +contrast(c.tertiaryContainer, c.onTertiaryContainer).toFixed(2),
      errorBadge: +contrast(c.errorContainer || '#F9DEDC', c.onErrorContainer || '#8C1D18').toFixed(2),
    };
  }

  // sRGB <-> OKLab / OKLCH (Björn Ottosson)
  function hexToOklch(hex) {
    const [r, g, b] = hexToRgb(hex).map(srgbToLin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    const C = Math.hypot(A, B);
    const H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
    return { L, C, H };
  }

  function oklchToLinRgb(L, C, H) {
    const rad = (H * Math.PI) / 180;
    const a = C * Math.cos(rad);
    const b = C * Math.sin(rad);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [
      +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ];
  }

  function inGamut(rgb) {
    return rgb[0] >= -1e-4 && rgb[0] <= 1.0001 && rgb[1] >= -1e-4 && rgb[1] <= 1.0001 && rgb[2] >= -1e-4 && rgb[2] <= 1.0001;
  }

  // Gamut-mapped OKLCH tone sampler (maps M3 tone 0..100 onto perceptual L with chroma clamping).
  function toneHex(H, targetC, tone) {
    const L = Math.min(1, Math.max(0, (tone / 100) ** 0.88));
    if (tone <= 0) return '#000000';
    if (tone >= 100) return '#FFFFFF';
    let lo = 0;
    let hi = Math.max(0, targetC);
    if (!inGamut(oklchToLinRgb(L, hi, H))) {
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        if (inGamut(oklchToLinRgb(L, mid, H))) lo = mid;
        else hi = mid;
      }
      hi = lo;
    }
    const [r, g, b] = oklchToLinRgb(L, hi, H).map(linToSrgb);
    return rgbToHex(r, g, b);
  }

  function ensureContrastOklch(colors, minBodyRim = 4.5, minBadge = 4.5) {
    const out = { ...colors };
    const rim = out.rim || '#FFFFFF';
    const rimLight = luminance(rim) > 0.5;
    if (contrast(out.primary, rim) < minBodyRim) {
      const { H, C } = hexToOklch(out.primary);
      let matched = false;
      for (let t = rimLight ? 38 : 82; rimLight ? t >= 2 : t <= 99; t += rimLight ? -3 : 3) {
        const cand = toneHex(H, C, t);
        if (contrast(cand, rim) >= minBodyRim) {
          out.primary = cand;
          out.primary30 = toneHex(H, C, Math.max(0, t - (rimLight ? 10 : 18)));
          matched = true;
          break;
        }
      }
      if (!matched) {
        out.primary = rimLight ? '#000000' : '#FFFFFF';
        out.primary30 = rimLight ? '#000000' : '#D9D9DF';
      }
    }
    for (const [bgKey, fgKey] of [
      ['primaryContainer', 'onPrimaryContainer'],
      ['tertiaryContainer', 'onTertiaryContainer'],
    ]) {
      if (out[bgKey] && out[fgKey] && contrast(out[bgKey], out[fgKey]) < minBadge) {
        const bgLight = luminance(out[bgKey]) > 0.45;
        out[fgKey] = bgLight ? '#000000' : '#FFFFFF';
        if (contrast(out[bgKey], out[fgKey]) < minBadge) {
          const { H, C } = hexToOklch(out[bgKey]);
          for (let t = bgLight ? 72 : 34; bgLight ? t <= 99 : t >= 2; t += bgLight ? 3 : -3) {
            const cand = toneHex(H, C, t);
            if (contrast(cand, out[fgKey]) >= minBadge) {
              out[bgKey] = cand;
              break;
            }
          }
        }
      }
    }
    if (contrast(rim, out.hairline || '#21005D') < 4.5) {
      out.hairline = rimLight ? '#141218' : '#FFFFFF';
    }
    return out;
  }

  // Upgrades any palette to WCAG AAA High-Contrast Rim (21:1 Rim vs Hairline and >= 7:1 Rim vs Body).
  function applyHighContrastRim(colors) {
    const base = { ...colors };
    const rimIsLight = luminance(base.rim || '#FFFFFF') > 0.5;
    base.rim = rimIsLight ? '#FFFFFF' : '#000000';
    base.hairline = rimIsLight ? '#000000' : '#FFFFFF';
    return ensureContrastOklch(base, 7.0, 7.0);
  }

  function deriveCustomVariant(seedHex, style = 'standard', name = 'Custom') {
    const norm = tryNormalizeHex(seedHex) || '#6750A4';
    const { C, H } = hexToOklch(norm);
    const pC = style === 'neutral' ? 0.025 : style === 'vibrant' ? Math.max(C, 0.21) : Math.max(0.06, Math.min(C, 0.20));
    const tH = (H + 60) % 360;
    const tC = style === 'neutral' ? 0.035 : style === 'vibrant' ? 0.14 : 0.095;

    let colors;
    let scheme = 'standard';

    if (style === 'high-contrast-dark') {
      scheme = 'high-contrast-dark';
      colors = {
        primary: toneHex(H, Math.min(C, 0.025), 10),
        primary30: '#000000',
        primaryContainer: '#FEF7FF',
        onPrimaryContainer: '#000000',
        tertiaryContainer: toneHex(tH, Math.min(C, 0.03), 93),
        onTertiaryContainer: '#000000',
        errorContainer: '#F9DEDC',
        onErrorContainer: '#8C1D18',
        rim: '#FFFFFF',
        hairline: '#000000',
      };
    } else if (style === 'high-contrast-light') {
      scheme = 'light';
      colors = {
        primary: '#FFFFFF',
        primary30: toneHex(H, Math.min(C, 0.02), 84),
        primaryContainer: toneHex(H, Math.min(C, 0.025), 10),
        onPrimaryContainer: '#FFFFFF',
        tertiaryContainer: toneHex(tH, Math.min(C, 0.03), 16),
        onTertiaryContainer: '#FFFFFF',
        errorContainer: '#F9DEDC',
        onErrorContainer: '#8C1D18',
        rim: '#000000',
        hairline: '#FFFFFF',
      };
    } else if (style === 'light' || style === 'pale') {
      scheme = 'light';
      const lift = style === 'pale' ? 9 : 0;
      colors = {
        primary: toneHex(H, pC * 0.85, 80 + lift),
        primary30: toneHex(H, pC, 60 + lift),
        primaryContainer: toneHex(H, pC, 28 + lift),
        onPrimaryContainer: toneHex(H, pC * 0.55, 92 + lift * 0.4),
        tertiaryContainer: toneHex(tH, tC, 30 + lift),
        onTertiaryContainer: toneHex(tH, tC * 0.5, 92 + lift * 0.4),
        errorContainer: '#F9DEDC',
        onErrorContainer: '#8C1D18',
        rim: toneHex(H, pC * 0.8, 12 + lift * 0.6),
        hairline: '#FFFFFF',
      };
    } else {
      colors = {
        primary: toneHex(H, pC, 42),
        primary30: toneHex(H, pC, 31),
        primaryContainer: toneHex(H, pC * 0.65, 91),
        onPrimaryContainer: toneHex(H, pC * 0.9, 14),
        tertiaryContainer: toneHex(tH, tC, 91),
        onTertiaryContainer: toneHex(tH, tC, 14),
        errorContainer: '#F9DEDC',
        onErrorContainer: '#8C1D18',
        rim: '#FFFFFF',
        hairline: toneHex(H, pC * 0.9, 14),
      };
    }

    const minCR = style.startsWith('high-contrast') ? 7 : 4.5;
    colors = ensureContrastOklch(colors, minCR, minCR);

    return {
      id: 'custom',
      name,
      slug: name.replace(/\s+/g, '') || 'Custom',
      seed: norm,
      group: 'Custom',
      scheme,
      style,
      colors,
      contrast: contrastReportColors(colors),
    };
  }

  // Computes M3 Expressive UI surface tokens synced to the active cursor palette.
  function uiThemeTokens(variant, darkMode) {
    const c = variant.colors;
    const seedHex = tryNormalizeHex(variant.seed) || c.primary;
    const { H, C } = hexToOklch(seedHex);
    const nC = Math.min(C * 0.16, 0.022);
    const pC = Math.max(0.05, Math.min(C, 0.19));
    const tH = (H + 60) % 360;

    if (darkMode) {
      return {
        surface: toneHex(H, nC, 8),
        surfaceLow: toneHex(H, nC, 12),
        surfaceContainer: toneHex(H, nC, 15),
        surfaceHigh: toneHex(H, nC, 20),
        surfaceHighest: toneHex(H, nC, 25),
        onSurface: toneHex(H, nC * 0.4, 93),
        onSurfaceVariant: toneHex(H, nC * 0.7, 78),
        outline: toneHex(H, nC * 0.9, 58),
        outlineVariant: toneHex(H, nC * 0.8, 30),
        primary: toneHex(H, pC * 0.85, 80),
        onPrimary: toneHex(H, pC, 16),
        primaryContainer: toneHex(H, pC * 0.9, 28),
        onPrimaryContainer: toneHex(H, pC * 0.5, 92),
        tertiaryContainer: toneHex(tH, 0.09, 30),
        onTertiaryContainer: toneHex(tH, 0.05, 92),
      };
    }
    return {
      surface: toneHex(H, nC * 0.8, 98.5),
      surfaceLow: toneHex(H, nC * 0.9, 96),
      surfaceContainer: toneHex(H, nC * 1.0, 93.5),
      surfaceHigh: toneHex(H, nC * 1.1, 90.5),
      surfaceHighest: toneHex(H, nC * 1.1, 87),
      onSurface: toneHex(H, nC * 0.8, 12),
      onSurfaceVariant: toneHex(H, nC * 0.9, 34),
      outline: toneHex(H, nC, 50),
      outlineVariant: toneHex(H, nC, 80),
      primary: variant.scheme === 'light'
        ? toneHex(H, pC, 42)
        : (contrast(c.primary, '#FFFFFF') >= 4.5 ? c.primary : toneHex(H, pC, 42)),
      onPrimary: '#FFFFFF',
      primaryContainer: toneHex(H, pC * 0.65, 91),
      onPrimaryContainer: toneHex(H, pC * 0.9, 15),
      tertiaryContainer: toneHex(tH, 0.09, 91),
      onTertiaryContainer: toneHex(tH, 0.09, 15),
    };
  }

  // Substitutes placeholder tokens inside an SVG template and adjusts output dimensions.
  function renderSvgTemplate(template, colors, { size = 32, badgeTone = 'tertiary', highContrastRim = false } = {}) {
    const effective = highContrastRim ? applyHighContrastRim(colors) : colors;
    const badgeFill = badgeTone === 'primary' ? effective.primaryContainer : effective.tertiaryContainer;
    const badgeOn = badgeTone === 'primary' ? effective.onPrimaryContainer : effective.onTertiaryContainer;
    let out = template
      .replaceAll('__PRIMARY__', effective.primary)
      .replaceAll('__PRIMARY30__', effective.primary30)
      .replaceAll('__PRIMARY_CONTAINER__', effective.primaryContainer)
      .replaceAll('__ON_PRIMARY_CONTAINER__', effective.onPrimaryContainer)
      .replaceAll('__TERTIARY_CONTAINER__', badgeFill)
      .replaceAll('__ON_TERTIARY_CONTAINER__', badgeOn)
      .replaceAll('__ERROR_CONTAINER__', effective.errorContainer || '#F9DEDC')
      .replaceAll('__ON_ERROR_CONTAINER__', effective.onErrorContainer || '#8C1D18')
      .replaceAll('__RIM__', effective.rim || '#FFFFFF')
      .replaceAll('__HAIRLINE__', effective.hairline || '#21005D');

    if (size !== 32) {
      out = out.replace('width="32" height="32"', `width="${size}" height="${size}"`);
    }
    return out;
  }

  function scaleHotspot(hotspot, size, canvas = 32) {
    return [
      Math.max(0, Math.min(size - 1, Math.round((hotspot[0] * size) / canvas))),
      Math.max(0, Math.min(size - 1, Math.round((hotspot[1] * size) / canvas))),
    ];
  }

  function toCursorCss(svgMarkup, hotspot, size = 32, fallback = 'auto') {
    const [hx, hy] = scaleHotspot(hotspot, size);
    return `url("data:image/svg+xml,${encodeURIComponent(svgMarkup)}") ${hx} ${hy}, ${fallback}`;
  }

  // Builds a ready-to-paste single-cursor CSS declaration:
  //   cursor: url("data:image/svg+xml,...") x y, <fallback>;
  function buildCursorCssSnippet(cursor, colors, {
    size = 32,
    badgeTone = 'tertiary',
    highContrastRim = false,
    frameIdx = 0,
    fallback,
    svgMarkup,
  } = {}) {
    const resolvedFallback = fallback || CURSOR_CSS_FALLBACKS[cursor.name] || 'auto';
    let svg = svgMarkup;
    if (!svg) {
      const tmpl = (cursor.animFrames && cursor.animFrames.length)
        ? cursor.animFrames[frameIdx % cursor.animFrames.length]
        : cursor.template;
      svg = renderSvgTemplate(tmpl, colors, { size, badgeTone, highContrastRim });
    } else if (size !== 32) {
      svg = svg.replace('width="32" height="32"', `width="${size}" height="${size}"`);
    }
    return `cursor: ${toCursorCss(svg, cursor.hotspot, size, resolvedFallback)};`;
  }

  // Builds a complete, drop-in web cursor theme stylesheet with CSS custom properties
  // and semantic element bindings (body, links/buttons, text inputs, disabled, grab).
  function buildFullThemeCss(cursorsList, variant, {
    size = 32,
    badgeTone = 'tertiary',
    highContrastRim = false,
    svgResolver,
  } = {}) {
    const rawColors = variant.colors || variant;
    const colors = highContrastRim ? applyHighContrastRim(rawColors) : rawColors;
    const label = variant.name || 'Custom';
    const seed = variant.seed || colors.primary;
    const vars = [];

    for (const c of cursorsList) {
      const fallback = CURSOR_CSS_FALLBACKS[c.name] || 'auto';
      let svg;
      if (svgResolver) {
        svg = svgResolver(c);
        if (size !== 32) svg = svg.replace('width="32" height="32"', `width="${size}" height="${size}"`);
      } else {
        svg = renderSvgTemplate(c.template, colors, { size, badgeTone });
      }
      vars.push(`  --m3e-cur-${c.name}: ${toCursorCss(svg, c.hotspot, size, fallback)};`);
    }

    return [
      `/* M3E-Cursors Web Theme — ${label} (${seed}, ${size}px, badge: ${badgeTone}${highContrastRim ? ', high-contrast-rim' : ''}) */`,
      ':root {',
      `  --m3e-cursor-primary: ${colors.primary};`,
      `  --m3e-cursor-container: ${colors.primaryContainer};`,
      `  --m3e-cursor-accent: ${colors.tertiaryContainer};`,
      `  --m3e-cursor-rim: ${colors.rim || '#FFFFFF'};`,
      `  --m3e-cursor-hairline: ${colors.hairline || '#21005D'};`,
      ...vars,
      '}',
      '',
      'body { cursor: var(--m3e-cur-arrow); }',
      'a, button, summary, [role="button"], select { cursor: var(--m3e-cur-pointer); }',
      'input[type="text"], input[type="search"], input[type="email"], input[type="url"], textarea, [contenteditable="true"] { cursor: var(--m3e-cur-text); }',
      '[disabled], [aria-disabled="true"] { cursor: var(--m3e-cur-not-allowed); }',
      '[draggable="true"] { cursor: var(--m3e-cur-grab); }',
      '[draggable="true"]:active { cursor: var(--m3e-cur-grabbing); }',
      '',
    ].join('\n');
  }

  function buildCliCommand(variant, {
    isCustom = false,
    customStyle = 'standard',
    badgeTone = 'tertiary',
    highContrastRim = false,
    scale = 32,
    outDir = null,
  } = {}) {
    const seedHex = tryNormalizeHex(variant.seed) || variant.colors?.primary || '#6750A4';
    const cliName = isCustom ? (variant.slug || 'MyTheme') : (variant.slug || variant.name || 'MyTheme');
    const parts = [`npm run seed -- --name "${cliName}" --seed "${seedHex}"`];
    if (isCustom && customStyle && customStyle !== 'standard') parts.push(`--style ${customStyle}`);
    else if (!isCustom && variant.scheme === 'light' && variant.id !== 'chalk') parts.push('--style light');
    else if (!isCustom && variant.id === 'ink') parts.push('--style high-contrast-dark');
    else if (!isCustom && variant.id === 'chalk') parts.push('--style high-contrast-light');
    if (badgeTone && badgeTone !== 'tertiary') parts.push(`--badge-tone ${badgeTone}`);
    if (highContrastRim) parts.push('--high-contrast-rim');
    if (scale && scale !== 32) parts.push(`--scale ${scale}`);
    if (outDir) parts.push(`--out "${outDir}"`);
    return parts.join(' ');
  }

  global.M3EColor = {
    CURSOR_CSS_FALLBACKS,
    normalizeHex: tryNormalizeHex,
    normalizeHexStrict: normalizeHex,
    tryNormalizeHex,
    hexToRgb,
    rgbToHex,
    luminance,
    contrast,
    wcagGrade,
    contrastReportColors,
    hexToOklch,
    oklchToLinRgb,
    toneHex,
    ensureContrastOklch,
    applyHighContrastRim,
    deriveCustomVariant,
    uiThemeTokens,
    renderSvgTemplate,
    scaleHotspot,
    toCursorCss,
    buildCursorCssSnippet,
    buildFullThemeCss,
    buildCliCommand,
  };
})(typeof window !== "undefined" ? window : globalThis);
