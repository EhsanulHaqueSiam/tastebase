export type Tint = { hue: number; chroma: number };
export type Palette = Record<"bg" | "surface" | "line" | "text" | "muted" | "accent" | "onAccent", string>;

type Lch = { l: number; c: number; h: number };

const toLinear = ({ l, c, h }: Lch) => {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad), b = c * Math.sin(rad);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
};

/** Colours outside sRGB lose chroma, never lightness or hue: clipping a channel would shift both. */
function hex(color: Lch): string {
  let { c } = color;
  let rgb = toLinear(color);
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) rgb = toLinear({ ...color, c: (c = Math.max(0, c - 0.004)) });
  return `#${rgb.map((v) => {
    const u = Math.min(1, Math.max(0, v));
    return Math.round(255 * (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
  }).join("")}`;
}

const luminance = (color: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two #rrggbb colours. */
export const contrast = (a: string, b: string) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Neutrals tinted toward one hue, plus one accent. Text, muted text and the accent all read at 4.5:1 on both grounds. */
export function makePalette({ hue: h, chroma }: Tint, dark: boolean): Palette {
  const tint = Math.min(0.012, chroma / 8);
  // A red or orange tint turns near-white pink, so warm hues sit on cream.
  const ground = h < 65 ? 70 : h;
  const neutral = (l: number, c = tint) => hex({ l, c, h: ground });
  const bg = neutral(dark ? 0.16 : 0.975, tint * (dark ? 1 : 0.7));
  const surface = neutral(dark ? 0.205 : 0.994, tint / (dark ? 1 : 3));
  // Walks away from the ground until it reads on both of them.
  const readable = (from: number, c: number, h: number) => {
    const step = dark ? 0.01 : -0.01;
    let l = from, out = hex({ l, c, h });
    while (l > 0.1 && l < 0.98 && Math.min(contrast(out, bg), contrast(out, surface)) < 4.5) out = hex({ l: (l += step), c, h });
    return out;
  };
  const accent = readable(0.58, chroma, h);
  const inks = [neutral(0.16), neutral(0.985, tint / 3)];
  return {
    bg,
    surface,
    line: neutral(dark ? 0.3 : 0.895),
    text: neutral(dark ? 0.95 : 0.23),
    muted: readable(dark ? 0.7 : 0.5, tint * 1.5, ground),
    accent,
    onAccent: inks.reduce((best, ink) => (contrast(ink, accent) > contrast(best, accent) ? ink : best)),
  };
}
