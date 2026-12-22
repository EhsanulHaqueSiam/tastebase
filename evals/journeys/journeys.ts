// What a task costs the agent that asks tastebase: the calls it makes, the tokens it reads, and whether the answer it
// stops at has what it needs. Each journey is a call sequence real agents made (evals/*/baseline.json) or a person
// would cause, replayed without a model. journeys.test.ts holds each to its budget; `pnpm agent` times them.
export type Call = [tool: "plan" | "pick" | "get" | "trending" | "taste", args: Record<string, unknown>];
export type Ask = (call: Call) => Promise<string>;
export type Journey = {
  name: string;
  /** The calls, in order. The last answer is the one the agent builds from. */
  calls: Call[];
  /** What the last answer must say, or the agent installs the wrong thing or has to ask again. */
  says: RegExp[];
  /** What it must not say. */
  never?: RegExp;
  /** The most tokens all its answers may add to the agent's context. */
  tokens: number;
};

/** ~4 characters per token for English and code, as src/budget.test.ts counts. */
export const tokens = (s: string) => Math.ceil(s.length / 4);

export const journeys: Journey[] = [
  // One part inside existing UI: one call, and the first line is the answer.
  { name: "a toast in a React app", calls: [["pick", { need: "toast notification after form submit", framework: "react" }]], says: [/^sonner: .*npm i(nstall)? sonner/], tokens: 230 },
  { name: "a command palette in a Vue app", calls: [["pick", { need: "command palette with cmd+k shortcut, searchable command list", framework: "vue" }]], says: [/nuxt-ui \(Command Palette\)/], never: /^cmdk:/m, tokens: 60 },
  { name: "a bottom sheet on Expo", calls: [["pick", { need: "bottom sheet", framework: "react-native" }]], says: [/Kits that ship it: .*Bottom ?Sheet/], never: /^vaul:/m, tokens: 60 },
  { name: "a part the project's kit ships", calls: [["pick", { need: "date picker, we use shadcn" }]], says: [/^Your kit ships it: shadcn-ui/], tokens: 260 },
  { name: "a job nothing curated covers", calls: [["pick", { need: "video player for an mp4" }]], says: [/^None curated/], tokens: 60 },
  { name: "a copy button, in a named look", calls: [["pick", { need: "copy button that confirms", look: "minimal" }]], says: [/^torph:/], tokens: 150 },

  // A whole page: one plan, and nothing has to be looked up after it.
  { name: "a dev-tool landing page", calls: [["plan", { brief: "Landing page for Acme Mail, an email API for developers. Dev-tool look like Resend, with a shader background behind the hero. React + Vite + Tailwind" }]], says: [/^look: Technical/, /^component-kit.* -> shadcn-ui/m, /^background .*-> \S+: .*(npm i|npx)/m], tokens: 850 },
  { name: "a page on the project's own kit", calls: [["plan", { brief: "Billing page with plan picker and invoices table, Vite + React 19 + Mantine 8 + Tailwind 4" }]], says: [/-> mantine/], never: /-> shadcn-ui|shadcn@latest add/, tokens: 960 },
  { name: "an analytics dashboard", calls: [["plan", { brief: "analytics dashboard with charts, a data table, toasts and a command menu, Next.js" }]], says: [/^charts .*-> \S+:/m, /^tables .*-> \S+:/m, /^feedback .*-> sonner:/m, /^command .*-> cmdk:/m], tokens: 1200 },
  { name: "an iOS-feel phone app", calls: [["plan", { brief: "iOS-feel habit tracker with a bottom sheet and animated stats" }]], says: [/^look: Apple/, /^interaction .*-> vaul:/m, /^text-effects .*-> number-flow:/m], tokens: 1000 },
  { name: "a page with two things ruled out", calls: [["plan", { brief: "minimal pricing page, no animation, no shaders" }]], says: [/^left out \(brief said no\): .*motion/m], never: /^(motion|background) .*->/m, tokens: 720 },

  { name: "static content needs no install", calls: [["plan", { brief: "Plain HTML and CSS only. Static privacy policy, no JavaScript." }]], says: [/HTML|native/i], never: /npx |npm i|pnpm add|run its install/, tokens: 620 },
  { name: "native disclosure", calls: [["pick", { need: "FAQ using native details and summary, no new packages" }]], says: [/details/i], never: /npx |npm i|pnpm add/, tokens: 130 },
  { name: "ticket checkout", calls: [["plan", { brief: "Let people pick a date, choose seats on a map, and pay. Playful music festival." }]], says: [/seat/i, /date/i, /payment/i, /keyboard/i], tokens: 1000 },
  { name: "keyboard seat picker", calls: [["pick", { need: "a seat map with keyboard navigation in React" }]], says: [/^kokonut-ui: .*@kokonutui\/seat-map/, /keyboard/i], never: /hold-button|ag-grid/, tokens: 190 },
  { name: "existing shadcn configuration", calls: [["plan", { brief: "We use shadcn/ui with Radix and Maia. Add a date picker to settings." }]], says: [/calendar/, /popover/, /asChild/], never: /shadcn@latest init|add .*date-picker/, tokens: 850 },

  // Looking things up.
  { name: "how to use a library it knows", calls: [["get", { id: "sonner" }]], says: [/^install: /m, /^usage:/m, /^avoid when: /m], tokens: 620 },
  { name: "the choice between two libraries", calls: [["get", { id: "motion" }], ["get", { id: "gsap" }]], says: [/^use for: /m, /^avoid when: /m], tokens: 1300 },
  { name: "a mistyped library id", calls: [["get", { id: "soner" }], ["get", { id: "sonner" }]], says: [/^Sonner \(sonner\)/], tokens: 700 },
  { name: "a font for the look", calls: [["get", { id: "fonts", query: "serif editorial" }]], says: [/serif/i], tokens: 220 },
  { name: "what is trending in charts", calls: [["trending", { kind: "charts" }]], says: [/\+\d+★ this week/], tokens: 420 },

  // Changing its mind.
  { name: "a page restyled into another look", calls: [["get", { id: "neo-brutalism" }]], says: [/^type: /m, /^colour: /m, /^motion: /m], tokens: 560 },
  { name: "a library the user rejects", calls: [["taste", { id: "sonner", action: "hide" }], ["pick", { need: "toast" }]], says: [/\S/], never: /^sonner:/m, tokens: 280 },

  // A brand passed as the look id, as agents do (page-plans-first in evals/mcp-tool-use). Refused, it cost a second plan.
  { name: "a look named by its brand", calls: [["plan", { brief: "landing page for an email API", look: "resend" }]], says: [/^look: Technical/m], tokens: 800 },
];

export type Cost = { name: string; calls: number; tokens: number; problems: string[] };

/** Replays one journey and says what it cost and what is wrong with it. */
export async function replay(j: Journey, ask: Ask): Promise<Cost> {
  const answers: string[] = [];
  for (const call of j.calls) answers.push(await ask(call));
  const last = answers.at(-1) ?? "", used = answers.reduce((n, a) => n + tokens(a), 0);
  return {
    name: j.name,
    calls: j.calls.length,
    tokens: used,
    problems: [
      ...j.says.filter((re) => !re.test(last)).map((re) => `the answer lacks ${re}`),
      ...(j.never?.test(last) ? [`the answer has ${j.never}`] : []),
      ...(used > j.tokens ? [`${used} tokens, over its budget of ${j.tokens}`] : []),
    ],
  };
}
