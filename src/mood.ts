import { makePalette, type Palette, type Tint } from "./palette.ts";
import { phrase } from "./words.ts";

/** What a subject or a feeling leans to when nobody names a look. `look` is a look ID, `tint` the hue its palette is built on. */
type Lean = { look: string; tint: Tint; dark?: true; words: string[] };

// Leave out words that are also UI or code terms (library, memory, stars, record, archive, space): they say nothing about feeling.
export const leans: Lean[] = [
  { look: "organic", tint: { hue: 155, chroma: 0.06 }, words: ["grief", "grieving", "bereaved", "bereavement", "memorial", "funeral", "hospice", "mourning", "miscarriage", "stillbirth", "remembrance", "lost a child", "lost a parent", "lost a baby", "lost someone", "loved one"] },
  { look: "organic", tint: { hue: 195, chroma: 0.07 }, words: ["sleep", "breathing", "breathwork", "mindfulness", "mindful", "anxiety", "yoga", "spa", "self care", "recovery", "sobriety"] },
  { look: "soft-pastel", tint: { hue: 350, chroma: 0.09 }, words: ["baby", "newborn", "pregnancy", "nursery", "motherhood", "parenting", "tender", "dreamy", "skincare", "makeup", "beauty salon"] },
  { look: "earthy", tint: { hue: 45, chroma: 0.11 }, words: ["cosy", "homely", "rustic", "rainy", "autumn", "autumnal", "fireside", "knitting", "pottery", "ceramics", "woodworking", "handmade", "artisan", "coffee", "cafe", "bakery", "bread", "winery", "vineyard", "brewery", "tea house", "desert"] },
  { look: "earthy", tint: { hue: 140, chroma: 0.09 }, words: ["forest", "garden", "gardening", "plant", "houseplant", "farm", "farming", "hiking", "camping", "outdoor", "wildlife", "birdwatching", "national park", "woodland", "herbal"] },
  { look: "organic", tint: { hue: 150, chroma: 0.12 }, words: ["climate", "sustainable", "sustainability", "eco friendly", "renewable", "recycling", "solar", "conservation", "vegan"] },
  { look: "scandinavian", tint: { hue: 235, chroma: 0.08 }, words: ["ocean", "sea", "seaside", "coastal", "sailing", "surfing", "marine", "lighthouse", "beach", "winter", "snow", "alpine", "skiing", "airy", "fresh"] },
  { look: "scandinavian", tint: { hue: 60, chroma: 0.1 }, words: ["charity", "nonprofit", "non profit", "volunteer", "volunteering", "community garden", "neighbourhood", "neighborhood", "fundraising", "shelter", "food bank", "hopeful", "welcoming"] },
  { look: "quiet-luxury", tint: { hue: 15, chroma: 0.1 }, words: ["wedding", "bridal", "romantic", "romance", "anniversary", "valentine", "florist", "elegant", "graceful", "poetic", "poetry", "poem", "tasting menu"] },
  { look: "editorial-serif", tint: { hue: 40, chroma: 0.12 }, words: ["journaling", "novelist", "author", "bookshop", "bookstore", "book club", "essay", "recipe", "cookbook", "restaurant", "bistro", "trattoria", "nostalgic", "heartfelt", "thoughtful"] },
  { look: "dark-academia", tint: { hue: 30, chroma: 0.11 }, dark: true, words: ["medieval", "castle", "falconry", "heraldry", "heritage", "ancestry", "genealogy", "museum", "historical", "history", "antique", "whisky", "gothic", "haunted", "ghost story", "mystery", "chess"] },
  { look: "dark-minimal", tint: { hue: 295, chroma: 0.15 }, dark: true, words: ["tarot", "astrology", "horoscope", "zodiac", "occult", "mysterious", "mystical", "moon phase", "night sky", "astronomy", "stargazing", "telescope", "podcast", "cinema", "film festival"] },
  { look: "swiss", tint: { hue: 27, chroma: 0.19 }, words: ["photographer", "photography", "architect", "architecture", "art gallery", "exhibition", "design studio", "creative agency", "typographer", "confident", "precise"] },
  { look: "oversized-type", tint: { hue: 40, chroma: 0.2 }, words: ["gym", "boxing", "martial arts", "marathon", "running club", "football", "basketball", "athletic", "streetwear", "sneaker", "skateboarding", "energetic", "powerful", "fearless", "rebellious"] },
  { look: "kinetic-typography", tint: { hue: 340, chroma: 0.2 }, dark: true, words: ["music festival", "concert", "nightclub", "record label", "record store", "dj", "indie band", "dance", "club night"] },
  { look: "playful", tint: { hue: 290, chroma: 0.18 }, words: ["birthday", "party", "toddler", "preschool", "classroom", "cheerful", "joyful", "happy", "silly", "ice cream", "candy", "toy", "carnival", "celebration", "trivia"] },
  { look: "playful", tint: { hue: 55, chroma: 0.16 }, words: ["puppy", "dog", "cat", "pet", "dog walking", "dog walker", "pet sitting", "veterinary", "summer", "sunny", "tropical", "lemonade", "citrus"] },
  { look: "corporate", tint: { hue: 255, chroma: 0.14 }, words: ["insurance", "trustworthy", "reassuring", "legal", "notary", "accountant", "compliance", "logistics", "warehouse", "freight", "recruiting", "human resources", "procurement"] },
  { look: "technical", tint: { hue: 190, chroma: 0.12 }, dark: true, words: ["laboratory", "chemistry", "physics", "robotics", "engineering", "telemetry", "submarine", "satellite", "spacecraft", "rocket", "observability", "semiconductor", "drone"] },
  // Feelings that fit many subjects go last, since a subject wins a tie.
  { look: "organic", tint: { hue: 195, chroma: 0.07 }, words: ["calm", "calming", "gentle", "soothing", "peaceful", "serene", "tranquil", "warm"] },
];

const tints: [string, Tint][] = [
  ["burgundy", { hue: 15, chroma: 0.12 }], ["maroon", { hue: 20, chroma: 0.12 }], ["crimson", { hue: 20, chroma: 0.2 }], ["red", { hue: 27, chroma: 0.2 }],
  ["terracotta", { hue: 42, chroma: 0.13 }], ["rust", { hue: 42, chroma: 0.14 }], ["orange", { hue: 50, chroma: 0.18 }], ["brown", { hue: 55, chroma: 0.08 }],
  ["amber", { hue: 72, chroma: 0.15 }], ["gold", { hue: 82, chroma: 0.12 }], ["mustard", { hue: 88, chroma: 0.13 }], ["yellow", { hue: 95, chroma: 0.16 }],
  ["olive", { hue: 115, chroma: 0.09 }], ["lime", { hue: 128, chroma: 0.2 }], ["sage", { hue: 145, chroma: 0.05 }], ["forest green", { hue: 150, chroma: 0.1 }],
  ["green", { hue: 148, chroma: 0.15 }], ["emerald", { hue: 163, chroma: 0.14 }], ["mint", { hue: 168, chroma: 0.1 }], ["teal", { hue: 190, chroma: 0.1 }],
  ["turquoise", { hue: 195, chroma: 0.12 }], ["cyan", { hue: 210, chroma: 0.13 }], ["sky blue", { hue: 235, chroma: 0.13 }], ["navy", { hue: 260, chroma: 0.11 }],
  ["blue", { hue: 260, chroma: 0.18 }], ["indigo", { hue: 277, chroma: 0.18 }], ["lavender", { hue: 300, chroma: 0.1 }], ["violet", { hue: 293, chroma: 0.2 }],
  ["purple", { hue: 303, chroma: 0.19 }], ["magenta", { hue: 335, chroma: 0.22 }], ["pink", { hue: 355, chroma: 0.17 }], ["coral", { hue: 32, chroma: 0.16 }],
];

export type Mood = {
  look?: string;
  /** The words it was read from, as said. */
  from: string[];
  /** The colour the user named, if any. */
  tinted?: string;
  tint?: Tint;
  palette?: Palette;
};

// Normalised once, at startup: a request has 10 ms of CPU and startup has a second.
type Heard = { word: string; as: string };
const heard = (words: string[]): Heard[] => words.map((word) => ({ word, as: phrase(word) }));
const leansHeard = leans.map((lean) => ({ lean, words: heard(lean.words) }));
const tintsHeard = tints.map(([name, tint]) => ({ name, as: phrase(name), tint }));
/** The colour a text names. The longest name wins ("sky blue" over "blue"), then the first said. */
const tintIn = (text: string) =>
  tintsHeard.filter(({ as }) => text.includes(as)).sort((a, b) => b.name.length - a.name.length || text.indexOf(a.as) - text.indexOf(b.as))[0];

const leansIn = (text: string) =>
  leansHeard.flatMap(({ lean, words }) => {
    const said = words.filter(({ as }) => text.includes(as));
    return said.length ? [{ lean, words: said.map((w) => w.word), size: said.reduce((n, w) => n + w.word.split(" ").length, 0), at: Math.min(...said.map((w) => text.indexOf(w.as))) }] : [];
  });
/** From what the user wrote, the most specific: "record store" says more than "coffee". */
const subject = (text: string) => leansIn(text).sort((a, b) => b.size - a.size)[0];
/** From the agent's feeling words, the first: it leads with the one that matters most. */
const feeling = (text: string) => leansIn(text).sort((a, b) => a.at - b.at)[0];

/** Reads a mood from what the user wrote and, first, from what the agent inferred about the audience (`feel`).
 *  A colour the user names always sets the palette's hue. */
export function readMood(brief: string, feel = "", ground?: "dark" | "light"): Mood {
  const text = phrase(brief), inferred = phrase(feel);
  const lean = feeling(inferred) ?? subject(text);
  const tint = tintIn(text) ?? tintIn(inferred);
  const from = [...(lean?.words ?? []), ...(tint ? [tint.name] : [])];
  const chosen = tint?.tint ?? lean?.lean.tint;
  const both = `${text}${inferred}`;
  const dark = / dark /.test(both) || ((ground ? ground === "dark" : !!lean?.lean.dark) && !/ (light|white|bright|airy) /.test(both));
  return { look: lean?.lean.look, from, tinted: tint?.name, tint: chosen, palette: chosen && makePalette(chosen, dark) };
}
