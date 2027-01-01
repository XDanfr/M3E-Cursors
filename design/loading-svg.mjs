// Pure vector SVG generator for the official M3E Contained Loading Indicator (`wait` / `progress`).
// Matches @m3e/web's <m3e-loading-indicator variant="contained"> exact 7-shape morph sequence,
// cubic-bezier(0.34, 0.88, 0.34, 1) segment easing, 0->360° outer + 0->1080° inner rotation,
// and 48:38 container-to-active proportion.
import { T, circle, layer, glyph, svg } from './geometry.mjs';
import { morph } from './m3-shapes.mjs';

export const LOADING_STOPS = [
  { at: 0.00, shape: 'soft-burst', rot: 0 },
  { at: 0.14, shape: '9-sided-cookie', rot: 154 },
  { at: 0.29, shape: 'pentagon', rot: 309 },
  { at: 0.43, shape: 'pill', rot: 463 },
  { at: 0.57, shape: 'sunny', rot: 617 },
  { at: 0.71, shape: '4-sided-cookie', rot: 771 },
  { at: 0.83, shape: 'oval', rot: 926 },
  { at: 1.00, shape: 'soft-burst', rot: 1080 },
];

// Evaluates CSS cubic-bezier(x1, y1, x2, y2) at input progress x in [0, 1].
export function cubicBezier(x, x1, y1, x2, y2) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const u = 1 - t;
    const bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
    const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(bx - x) < 1e-6 || Math.abs(dx) < 1e-6) break;
    t = Math.min(1, Math.max(0, t - (bx - x) / dx));
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

// Computes the exact loading indicator pose for normalized cycle progress p in [0, 1).
export function loadingPose(progress) {
  const p = ((progress % 1) + 1) % 1;
  let idx = 0;
  while (idx < LOADING_STOPS.length - 2 && p >= LOADING_STOPS[idx + 1].at) idx++;
  const a = LOADING_STOPS[idx];
  const b = LOADING_STOPS[idx + 1];
  const localT = (p - a.at) / (b.at - a.at);
  const eased = cubicBezier(localT, 0.34, 0.88, 0.34, 1);
  const outerDeg = p * 360;
  const innerDeg = a.rot + (b.rot - a.rot) * eased;
  return {
    from: a.shape,
    to: b.shape,
    t: eased,
    outerDeg,
    innerDeg,
    totalDeg: outerDeg + innerDeg,
  };
}

// Renders a single frame of a loading cursor (`wait` or `progress`) as standalone vector SVG.
export function loadingCursorSvg(loadingSpec, frameIndex, totalFrames, colors, { underBody = '' } = {}) {
  const { container, center: [cx, cy] } = loadingSpec;
  const progress = totalFrames > 1 ? (frameIndex % totalFrames) / totalFrames : 0;
  const pose = loadingPose(progress);
  // Matches @m3e/web: active-indicator-size = container * 38/48; active-indicator width = size * 0.842.
  const activeSize = container * (38 / 48) * 0.842;
  const containerPart = { d: circle(cx, cy, container / 2) };
  const activePath = morph(pose.from, pose.to, pose.t, cx, cy, activeSize, pose.totalDeg);
  const body = underBody
    + layer([containerPart], colors.primaryContainer, colors)
    + glyph([{ d: activePath }], colors.onPrimaryContainer);
  return svg(body);
}

export const LOADING_CYCLE_MS = T.motion.loadingIndicator.cycleMs;
