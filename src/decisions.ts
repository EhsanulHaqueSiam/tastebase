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
  return htmlOnly(brief) || divider.test(brief.trim())
    || /\b(?:dependency[- ]free|zero[- ](?:dependencies|deps|packages)|no (?:js|javascript)(?=\s*[.,;!?]|$))\b/i.test(brief)
    || /\b(?:no|without|avoid|skip|never|do not|don['’]?t) (?:(?:add(?:ing)?|us(?:e|ing)|install(?:ing)?) )?(?:(?:any|new|extra|external|additional|third[- ]party|npm|ui) )*(?:dependenc(?:y|ies)|deps?|packages?|librar(?:y|ies)|installs?)\b/i.test(brief)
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
