export const STOP = new Set(
  "a an and the for of to in on over with my me i we our app ui page that this is it be like need want some use make build look style styled aesthetic vibe feel inspired react native vue svelte solid angular expo vanilla js".split(" "),
);
export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(s|x|z|ch|sh|o)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

export const stems = (text: string) =>
  text.toLowerCase().replace(/bottom sheet/g, "bottomsheet").replace(/progress bar/g, "progressbar").replace(/product page/g, "product page productpage").split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w)).map(stem);

/** Whole lowercase words with plurals folded, padded with spaces. No other stemming, so "weather" is not "weathered". */
export const phrase = (s: string) =>
  ` ${s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)).join(" ")} `;
