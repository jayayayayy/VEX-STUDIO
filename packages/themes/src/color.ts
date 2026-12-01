import { COLOR_PATTERN } from './schema';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const hex2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');

function alphaOf(raw: string | undefined): number {
  if (raw === undefined) return 1;
  return raw.endsWith('%') ? clamp(parseFloat(raw) / 100, 0, 1) : clamp(parseFloat(raw), 0, 1);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;
  if (sat === 0) return [lig * 255, lig * 255, lig * 255];
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const channel = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [channel(hue + 1 / 3) * 255, channel(hue) * 255, channel(hue - 1 / 3) * 255];
}

/**
 * Converts any colour a theme may contain to `#rrggbb` or `#rrggbbaa`,
 * the only forms some consumers (such as the code editor) accept.
 * Returns null for anything that is not a valid theme colour.
 */
export function toHex(color: string): string | null {
  const c = color.trim();
  if (!COLOR_PATTERN.test(c)) return null;
  if (c.startsWith('#')) {
    const h = c.slice(1).toLowerCase();
    return h.length <= 4 ? `#${[...h].map((x) => x + x).join('')}` : `#${h}`;
  }
  const nums = c
    .slice(c.indexOf('(') + 1, -1)
    .split(/[\s,/]+/)
    .filter(Boolean);
  const alpha = alphaOf(nums[3]);
  const rgb = c.startsWith('rgb')
    ? [Number(nums[0]), Number(nums[1]), Number(nums[2])]
    : hslToRgb(parseFloat(nums[0]!), parseFloat(nums[1]!), parseFloat(nums[2]!));
  const out = `#${rgb.map(hex2).join('')}`;
  return alpha < 1 ? out + hex2(alpha * 255) : out;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG contrast ratio between two theme colours (1 to 21), ignoring any
 * transparency. Null if either is not a valid theme colour.
 */
export function contrastRatio(a: string, b: string): number | null {
  const x = toHex(a);
  const y = toHex(b);
  if (!x || !y) return null;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
