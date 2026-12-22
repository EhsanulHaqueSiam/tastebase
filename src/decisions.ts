import type { Framework } from "./registry/schema.ts";

// "no shaders", "without animations or gradients": the words after a negation, up to the next clause.
const NEGATED = /\b(no(?!-)|without|avoid|never|skip|not|rather than|instead of|don'?t (?:want|use|need))\b([^.,;:!?()]*?)(?=[.,;:!?()]|\b(?:but|with|just|only)\b|$)/g;

/** What a brief asks for (`want`) and what it rules out (`not`), both lowercased. */
export function negations(brief: string): { want: string; not: string } {
  const not: string[] = [];
  // "a plain blue background" is a CSS colour, not a background library.
  let want = brief.toLowerCase().replace(/\b(?:plain|solid|flat)\s+(?:[a-z]+\s+){0,2}background\b/g, " colour fill ")
    .replace(/\bone[- ]time (?:password|passcode|code)\b|\b(?:2fa|verification|sms) code\b/g, "otp"); // what kits call it
  // Until nothing changes: the rest of "no motion and no gradients" comes back with its own "no" to read.
  for (let prev = ""; prev !== want; ) {
    prev = want;
    want = want.replace(NEGATED, (_, cue: string, span: string) => {
      // "no animation and charts" rules out animation only; "without animations and gradients" rules out both.
      const [neg = "", rest = ""] = /^(no|not|never)$/.test(cue) ? span.split(/\band\b(.*)/s) : [span];
      not.push(neg);
      return ` ${rest} `;
    });
  }
  return { want, not: not.join(", ") };
}

export const htmlOnly = (text: string) =>
  /\b(?:(?:only|just|pure|native) html5?|html5?(?:\s*(?:and|[+&/])\s*css)?[- ]only|css[- ]only)\b/i.test(text);

const divider = /^(?:a |an )?(?:(?:one|1)[ -]?(?:pixel|px) )?(?:horizontal rule|divider|separator)[.!?]?$/i;

/** Installation constraints apply to the whole plan. “No animation libraries” still permits a kit. */
export function noInstall(brief: string) {
  // A source-only editor can defer installation to a build machine while allowing new dependencies.
  const deferred = /\b(?:install commands?|install later|build machine|install (?:in|on) ci)\b/i.test(brief);
  const constraints = deferred && /\b(?:no installs? (?:here|locally)|imports? (?:are )?allowed|(?:dependencies|packages) (?:can|may) be imported)\b/i.test(brief)
    ? brief.replace(/\bno installs?\b/gi, "")
    : brief;
  return htmlOnly(brief) || divider.test(brief.trim())
    || /\b(?:dependency[- ]free|zero[- ](?:dependencies|deps|packages)|no (?:js|javascript)(?=\s*[.,;!?]|$))\b/i.test(brief)
    || /\b(?:no|without|avoid|skip|never|do not|don['’]?t) (?:(?:add(?:ing)?|us(?:e|ing)|install(?:ing)?) )?(?:(?:any|new|extra|external|additional|third[- ]party|npm|ui) )*(?:dependenc(?:y|ies)|deps?|packages?|librar(?:y|ies)|installs?)\b/i.test(constraints)
    || /\b(?:only|just|native) (?:details and summary|disclosures?|horizontal rule)\b/i.test(brief)
    || /\b(?:kit|design system|components?|component library) only\b/i.test(brief)
    || /\b(?:just|only) (?:(?:the|our|my|project['’]s|existing|own|in[- ]house|current) )+(?:ui )?(?:kit|design system|components?|component library)\b/i.test(brief);
}

export const dateChoice = /\b(?:(?:pick|choos|choose|select)(?:ing|s)? (?:[a-z]+ ){0,3}dates?|date[- ]?(?:picker|selector|input|selection))\b/;
export const matchesSeatMap = (want: string) => /\b(?:seat(?:ing)?[- ]?(?:map|chart|selector|picker|selection|plan)|(?:pick|choos|choose|select|reserv|reserve|book)(?:ing|s)? (?:[a-z]+ ){0,3}seats?)\b/.test(want);

export function decisions(brief: string, framework: Framework, { want, not } = negations(brief), restricted = noInstall(brief)): string[] {
  const native = framework === "react-native";
  const lines = [];
  if (divider.test(brief.trim()))
    return [native ? "Use a View with a hairline border and no accessibility focus." : "Use <hr> for a thematic break, a CSS border for decoration."];
  if (restricted) {
    if (native) lines.push("No installs. Reuse project controls or React Native primitives with accessibility roles and labels.");
    else if (htmlOnly(brief)) lines.push("No installs. Use semantic HTML and CSS with native controls and visible keyboard focus.");
    else lines.push("No installs. Reuse project components and tokens, falling back to semantic HTML and CSS.");
    if (!native && /\b(?:faq|disclosure|accordion|details and summary)\b/.test(want))
      lines.push("Use <details> with a <summary> for each disclosure.");
  }
  if (dateChoice.test(want))
    lines.push(native
      ? "For dates, reuse the project's date control or offer labelled choices with selected and unavailable states."
      : "For a few dates use radios. Otherwise use the kit's Date Picker or a labelled native date input. Check availability.");
  if (matchesSeatMap(want))
    lines.push(native
      ? "Share seat map selection with a screen-reader list. Announce row, seat, availability, wheelchair spaces and total."
      : "Verify keyboard access and wheelchair spaces on the seat map. If the kit falls short, draw the venue in SVG and share selection with a labelled seat list. Announce price changes.");
  if (/\b(?:pay|payments?)\b/.test(want) || (/\bcheckout\b/.test(want) && !/\bpayments?\b/.test(not)))
    lines.push("Keep the payment provider's controls. Preserve choices on failure and focus the error.");
  return lines;
}

// A cue for one element shouldn't choose the type, kit or palette for the entire page.
const style = "(playful|bold|quiet|retro|hand-drawn|editorial|minimal|glassy|brutalist|organic)";
const part = "((?:success |error |empty )?(?:confirmation|message|state|receipt|toast|button|headline|hero|detail))";
const localStyles = [
  new RegExp("\\bonly (?:the )?" + part + " (?:should (?:be|feel|look)|is) " + style + "\\b", "g"),
  new RegExp("\\b(?:make (?:the )?)?" + part + " " + style + " only\\b", "g"),
];
const suffix = new RegExp("\\b" + style + " " + part + " only\\b", "g");
const detail = new RegExp("\\b(?:a single|one) " + style + " " + part + "(?:, like a rubber stamp)?\\b", "g");

const motifs = [
  { cue: /\b(?:theatre|theater|concert) program(?:me)?\b/, look: "editorial-serif", idea: "Set the title like a playbill. Align times and cast names in a narrow second column." },
  { cue: /\b(?:pirate radio|punk|photocopied) (?:flyer|poster)\b/, look: "zine", idea: "Crop the masthead like a photocopy. Keep the schedule and prices on a clean baseline." },
  { cue: /\bscreen[- ]printed (?:gig |concert )?poster\b/, look: "risograph", idea: "Overlap two ink colours on the artwork. Keep small print in one ink." },
  { cue: /\bticket stub\b|\bperforated ticket\b/, look: "skeuomorphism", idea: "Draw a perforated edge on the ticket stub in CSS or SVG. Leave the payment controls intact." },
  { cue: /\brubber stamp\b/, look: "scrapbook", idea: "Angle one ink stamp over the receipt margin. Keep text on the grid and use a static mark under reduced motion." },
];

export function artDirection(want: string) {
  const notes: string[] = [];
  const keep = (target: string, treatment: string) => {
    notes.push(`Keep the ${treatment} treatment on the ${target} alone. Preserve the page's kit and typography.`);
    return target;
  };
  let page = want;
  for (const pattern of localStyles) page = page.replace(pattern, (_, target, treatment) => keep(target, treatment));
  for (const pattern of [suffix, detail]) page = page.replace(pattern, (_, treatment, target) => keep(target, treatment));
  const motif = motifs.find(m => m.cue.test(want));
  if (motif) notes.push(motif.idea);
  return { page, notes, hint: motif?.look };
}
