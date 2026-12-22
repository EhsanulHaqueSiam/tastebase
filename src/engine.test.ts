import assert from "node:assert/strict";
import { test } from "node:test";
import { detectLooks, kitParts, offKit, pick, plan } from "./engine.ts";
import { formatPlan, install } from "./format.ts";
import { aesthetics, libraries } from "./registry/index.ts";
import type { AestheticId, Framework, Kind } from "./registry/schema.ts";

const picks = (brief: string, framework?: Framework, look?: string) =>
  Object.fromEntries(plan(libraries, aesthetics, brief, { framework, look }).items.map((i) => [i.kind, i.pick?.lib.id]));
const top = (need: string) => pick(libraries, need)[0]?.lib.id;
const families = (brief: string) => detectLooks(aesthetics, brief).map((a) => a.family ?? a.id);

test("a look named in the brief drives the stack", () => {
  const p = picks("iOS-feel habit tracker with a bottom sheet and animated stats");
  assert.equal(p["component-kit"], "shadcn-ui");
  assert.equal(p.interaction, "vaul");
  assert.equal(p["text-effects"], "number-flow");
  assert.equal(p.glass, undefined);
  assert.equal(p.icons, "lucide");
});

test("looks and needs match whole words, not fragments of them", () => {
  for (const [brief, wrong] of [
    ["software for accountants", "organic"],
    ["client portal for a law firm", "technical"],
    ["booking site for photo studios", "apple"],
    ["settings drawer for a notes app", "brutalist"],
    ["rapid prototyping tool", "technical"],
    ["notable quotes collection", "corporate"],
    ["fundraising page for a charity", "playful"],
  ] as const) assert.ok(!families(brief).includes(wrong), `${brief} -> ${wrong}`);
  assert.equal(picks("typography heavy blog").charts, undefined);
  assert.ok(families("dev-tool landing page").includes("technical"));
  const minimal = aesthetics.find((a) => a.id === "minimal")!;
  assert.equal(detectLooks([minimal, { ...minimal, id: "test-style", family: "minimal" }], "a minimal app")[0]!.id, "test-style");
});

test("a named style or family beats domain words", () => {
  const first = (brief: string) => detectLooks(aesthetics, brief)[0]?.id;
  assert.equal(first("native ios habit tracker with a bottom sheet"), "ios-native");
  assert.equal(first("minimal saas dashboard"), "minimal");
  assert.equal(first("playful fintech app"), "playful");
  assert.equal(first("fintech banking app"), "fintech");
  assert.equal(first("dark mode analytics for devs, like Vercel"), "minimal");
  assert.equal(first("kids reading app with chunky buttons and bright colours"), "playful");
  assert.equal(first("website for a law firm, serious and trustworthy"), "corporate");
  assert.equal(first("a portfolio that looks like an old Mac"), "mac-classic");
  assert.equal(first("glassmorphism weather app with charts, bottom sheet and toasts"), "glassmorphism");
  assert.equal(first("retro windows 98 style personal homepage"), "retro-os");
  assert.equal(first("material design 3 settings screen"), "material-you");
  for (const a of aesthetics)
    for (const n of [a.id, a.name]) for (const brief of [`landing page in the ${n} look`, `landing page, look: ${n}`]) assert.equal(first(brief), a.id, brief);
});

test("negations rule a kind out", () => {
  const p = picks("landing page without animations or gradients");
  assert.equal(p.motion, undefined);
  assert.equal(p.background, undefined);
  assert.equal(picks("dashboard with no animation").motion, undefined);
  assert.equal(picks("portfolio site, no shaders").background, undefined);
  assert.equal(picks("iOS-style settings, no motion").motion, undefined);
  assert.ok(picks("minimal dashboard with no animation and charts").charts);
  assert.equal(picks("dashboard without animations and charts").charts, undefined);
});

test("plans add what the brief and the look call for, and the defaults every page gets", () => {
  for (const brief of ["chat app", "registration form", "product page for a shoe store"]) {
    const p = picks(brief, undefined, "minimal");
    assert.ok(!p.background && p.motion === "motion", brief);
  }
  assert.equal(picks("admin dashboard", undefined, "corporate").motion, undefined);
  assert.equal(picks("habit tracker for phones").interaction, undefined);
  for (const brief of ["marketing site", "landing page", "crypto portfolio tracker"]) assert.equal(picks(brief).background, undefined, brief);
  assert.equal(picks("landing page like stripe").background, "paper-shaders");
  assert.equal(picks("landing page in the Aurora look").background, "paper-shaders");
  const hero3d = picks("glassmorphism landing page with a 3d hero");
  assert.deepEqual([hero3d.background, picks("landing page with a 3d hero")["3d"]], [undefined, "r3f"]);
  assert.equal(picks("brutalist portfolio").background, undefined);
  assert.equal(picks("swiss style portfolio").background, undefined);
  assert.equal(picks("landing page", undefined, "memphis").background, undefined);
  assert.equal(picks("neo-brutalism landing page").background, undefined);
});

test("existing dependencies are enough for both a single job and a page", () => {
  for (const constraint of [
    "use only what is already installed", "only use what we already have installed",
    "without pulling in new libraries", "avoid bringing in another package",
    "stick to the existing stack", "don’t add any more packages", "use our existing dependencies only",
    "only use packages already installed", "use what we have installed", "avoid bringing in any new libraries",
  ]) {
    const need = "A bottom sheet, " + constraint;
    assert.equal(pick(libraries, need).length, 0, need);
    const p = plan(libraries, aesthetics, need);
    assert.equal(p.items.length, 0, need);
    assert.ok(p.decisions.length, need);
  }
  for (const constraint of [
    "no new icon libraries", "no new packages for icons", "don't pull in an icon library",
    "without another CSS framework", "we already have Tailwind installed", "it must work with our existing stack",
    "do not limit it to the existing stack", "no installs here, imports allowed on the build machine",
  ]) {
    const need = "A bottom sheet, " + constraint;
    assert.equal(top(need), "vaul", need);
    assert.equal(picks(need).interaction, "vaul", need);
  }
});

test("an explicit install restriction leaves useful guidance and no packages", () => {
  for (const brief of [
    "A plain static privacy policy with only headings and paragraphs. No icons, no animation, no new dependencies.",
    "A static restaurant menu with dish names, prices and dietary notes. Use plain HTML and CSS only. No new dependencies.",
    "A personal reading list with titles and links. No new packages. No icons or motion.",
    "A one-page event program. HTML and CSS only. A heading, a schedule and an address. No JavaScript.",
    "A password reset form with an email input and a submit button. We use our own in-house component library. No new dependencies.",
    "An FAQ made with native details and summary elements. No new dependencies.",
    "A date picker. Do not install anything.",
    "Imports allowed for existing controls. No new dependencies.",
    "An onboarding form. Use only our design system.",
    "Use our existing component library only",
    "A data table using just the existing components.",
    "a one pixel horizontal rule",
    "A dependency-free command menu",
    "Expo app with a seat map, without adding any libraries",
  ]) {
    const p = plan(libraries, aesthetics, brief);
    assert.equal(p.items.length, 0, brief);
    assert.ok(p.decisions.length, brief);
  }
  assert.equal(plan(libraries, aesthetics, "HTML and CSS only", { prefer: { framework: "react-native" } }).framework, "vanilla");
  for (const brief of ["A React app, no installs here, give install commands to the build team.", "A React settings page, no installs here, imports allowed with install commands for the build machine.", "A site with no animation", "A landing page without paid libraries", "A dashboard with no new charts", "A dashboard with a horizontal rule"])
    assert.ok(plan(libraries, aesthetics, brief).items.length, brief);
});

test("checkout tasks survive the look and the wording of the brief", () => {
  for (const direction of [
    "Traditional, restrained, like a printed theatre programme.",
    "Playful, like a screen-printed gig poster.",
    "Surprise me. Make it feel like a ticket stub torn at the door.",
    "Hand-drawn, with ink and paper.",
    "Minimal and quiet like Linear.",
    "Editorial, with asymmetric type.",
    "Weird, experimental and fun, like a pirate radio flyer.",
    "A Swiss grid with a single playful detail, like a rubber stamp.",
  ]) {
    for (const jobs of ["Let people pick a date, choose seats on a map, and pay.", "A date picker, an interactive seat map and a pay button."]) {
      const brief = `A music festival ticket checkout. ${jobs} ${direction}`;
      const advice = plan(libraries, aesthetics, brief).decisions.join("\n");
      assert.match(advice, /date/i, brief);
      assert.match(advice, /seat/i, brief);
      assert.match(advice, /keyboard/i, brief);
      assert.match(advice, /payment/i, brief);
    }
    const p = picks(`A music festival ticket checkout with a toast, a bottom sheet and a command menu. ${direction}`);
    assert.ok(p.feedback && p.interaction && p.command, direction);
  }
  const advice = (brief: string) => plan(libraries, aesthetics, brief).decisions.join("\n");
  assert.doesNotMatch(advice("A poster without a seat map or date picker or payment button"), /seat|date|payment/i);
  assert.doesNotMatch(advice("Ticket checkout without payment"), /payment/i);
  assert.equal(picks("A theatre seating chart").charts, undefined);
  assert.ok(picks("A theatre seating chart and a sales chart").charts);
  const native = advice("Expo app with a seating chart and date selector. No new dependencies.");
  assert.match(native, /seat/i);
  assert.match(native, /date/i);
  assert.doesNotMatch(native, /<input|<svg|HTML|CSS/i);
  assert.match(advice("A booking form for selecting a departure date and reserving a seat"), /seat/i);
  assert.match(advice("A booking form for selecting a departure date and reserving a seat"), /date/i);
});

test("a local style cue changes the detail and preserves the page", () => {
  const bank = "A restrained corporate bank transfer form.";
  const original = plan(libraries, aesthetics, bank);
  for (const local of ["Only the success confirmation should feel playful.", "Make the success message playful only.", "A playful confirmation only."]) {
    const p = plan(libraries, aesthetics, bank + " " + local);
    assert.equal(p.look.id, "corporate");
    assert.deepEqual(p.items.map(i => i.pick?.lib.id), original.items.map(i => i.pick?.lib.id));
    assert.match(p.decisions.join(" "), /playful/i);
  }
  const swiss = plan(libraries, aesthetics, "A Swiss grid with a single playful detail, like a rubber stamp.");
  assert.equal(swiss.look.id, "swiss");
  assert.match(swiss.decisions.join(" "), /stamp/);
  assert.equal(plan(libraries, aesthetics, "A playful transfer form").look.id, "playful");
  assert.equal(plan(libraries, aesthetics, "An experimental pirate radio flyer").look.id, "zine");
  assert.equal(plan(libraries, aesthetics, "A printed theatre programme").look.id, "editorial-serif");
  assert.equal(plan(libraries, aesthetics, "A printed theatre programme", {look: "swiss"}).look.id, "swiss");
  assert.doesNotMatch(plan(libraries, aesthetics, "No rubber stamp or ticket stub").decisions.join(" "), /stamp|stub/i);
});

test("a style's own kit wins the base layer over its family's", () => {
  assert.equal(picks("8-bit game site")["component-kit"], "8bitcn");
  assert.equal(picks("neo-brutalism portfolio")["component-kit"], "neobrutalism-components");
  assert.equal(picks("windows 95 style fan site")["component-kit"], "98-css");
  assert.equal(picks("8-bit game site, we use mantine")["component-kit"], "mantine");
  assert.equal(picks("Mac OS 9 Platinum desktop").primitives, "base-ui");
  for (const brief of ["US government benefits application form", "federal benefits application form"]) assert.equal(picks(brief)["component-kit"], "uswds", brief);
  for (const brief of ["UK council parking permit application", "government benefits application form"]) assert.equal(picks(brief)["component-kit"], "govuk-frontend", brief);
});

test("effects kits and mostly paid kits never become the base layer", () => {
  assert.equal(picks("dev-tool landing page like Resend with a shader hero")["component-kit"], "shadcn-ui");
  const base = plan(libraries, aesthetics, "landing page with animations").items[0]!;
  assert.equal(base.pick?.lib.id, "shadcn-ui");
  assert.match(base.pick?.caution ?? "", /magic-ui/);
  assert.ok([base, ...plan(libraries, aesthetics, "product that should feel crafted like Linear").items.slice(0, 1)].every((i) => i.pick?.lib.id !== "kobra"));
});

test("one coherent stack: a named kit is the base and the rest fits it", () => {
  const m = picks("admin panel, we use mantine, with charts and toasts");
  assert.equal(m["component-kit"], "mantine");
  assert.equal(m.feedback, "mantine");
  assert.equal(picks("playful app using Mantine with confetti on completion").feedback, "canvas-confetti");
  const bootstrap = plan(libraries, aesthetics, "we use bootstrap, admin dashboard with animations");
  assert.deepEqual([bootstrap.uncurated, bootstrap.items[0]!.pick], ["bootstrap", undefined]);
  assert.match(formatPlan(bootstrap), /bootstrap is not curated; keep the project's kit/);
  assert.ok(bootstrap.items.every((i) => !i.pick?.lib.install.includes("shadcn@")));
  assert.equal(picks("we use chakra, admin dashboard")["component-kit"], "chakra-ui");
  assert.equal(picks("brutalist portfolio on shadcn")["component-kit"], "shadcn-ui");
  const [base, ...rest] = plan(libraries, aesthetics, "AI chat app like Claude with tool calls").items.map((i) => i.pick!.lib);
  assert.deepEqual(rest.filter((l) => offKit(l, base!)).map((l) => l.id), []);
  assert.deepEqual([base!.id, rest.find((l) => l.kind === "agent-ui")!.id], ["shadcn-ui", "ai-elements"]);
});

test("raw looks build on primitives, and the framework is read from the brief", () => {
  assert.equal(picks("luxury fashion store, editorial, smooth scroll").primitives, "base-ui");
  const vue = plan(libraries, aesthetics, "nuxt marketing site with liquid glass cards");
  assert.equal(vue.framework, "vue");
  assert.ok(vue.items.every((i) => !i.pick || i.pick.lib.frameworks.includes("vue")));
  for (const [brief, fw] of [
    ["React dashboard, not Angular, with charts", "react"],
    ["Next.js app with a solid color background", "react"],
    ["SolidJS dashboard", "solid"],
    ["solid start app", "solid"],
  ] as const) assert.equal(plan(libraries, aesthetics, brief).framework, fw, brief);
});

test("choose a compatible part, preserve a configured base and never install a different example", () => {
  const commands = (need: string) => pick(libraries, need).map(s => s.lib.install).join(" ");
  assert.doesNotMatch(commands("a date picker, we use shadcn"), /kanban|@intentui\/button|shadcn@latest init/);
  assert.equal(commands("seat map in a Mantine app"), "");
  assert.equal(commands("seat map, no Kokonut UI"), "");
  assert.equal(commands("a one pixel horizontal rule"), "");
  assert.match(commands("seat map with wheelchair spaces"), /@kokonutui\/seat-map/);
  const answer = (brief: string) => formatPlan(plan(libraries, aesthetics, brief));
  assert.match(answer("New shadcn/ui app with Radix and Maia"), /init -b radix -p maia/);
  assert.match(answer("We use shadcn/ui and Base UI. Add a dialog."), /Use render/);
  assert.match(answer("We use Mantine. Pick a date."), /@mantine\/dates dayjs/);
  assert.doesNotMatch(answer("A Vue app with a seat map"), /kokonutui/);
});

test("installs match the plan's framework and base kit", () => {
  const bn = formatPlan(plan(libraries, aesthetics, "React Notion-like block editor on shadcn"));
  assert.match(bn, /@blocknote\/shadcn/);
  assert.doesNotMatch(bn, /@blocknote\/mantine|@mantine/);
  const ids = new Set(libraries.map((l) => l.id));
  assert.deepEqual(libraries.flatMap((l) => Object.keys(l.installWith ?? {}).filter((k) => !ids.has(k))), []);
  const expo = formatPlan(plan(libraries, aesthetics, "Expo habit tracker with animated stats and a bottom sheet"));
  assert.doesNotMatch(expo, /@react-spring\/web|lucide-react(?!-native)|plain CSS/);
  assert.doesNotMatch(formatPlan(plan(libraries, aesthetics, "vue dashboard with charts and icons")), /lucide-react/);
  assert.match(formatPlan(plan(libraries, aesthetics, "vue admin app with toasts")), /npm i vue-sonner/);
  const lib = (id: string) => libraries.find((l) => l.id === id)!;
  assert.equal(install(lib("lucide"), "vue"), "npm i @lucide/vue");
  assert.match(install(lib("blocknote"), "react", lib("shadcn-ui")), /@blocknote\/shadcn/);
});

type Job = [need: string, top: string | null, never?: string[], part?: string | null];
const JOBS: Job[] = [
  ["typewriter headline", "gsap-splittext|use-scramble", ["rough-notation", "torph"]],
  ["typewriter effect on the hero title", "gsap-splittext|use-scramble", ["rough-notation"]],
  ["text that types itself out letter by letter", "use-scramble|gsap-splittext", ["rough-notation"]],
  ["copy button that confirms", "torph"],
  ["button label that changes from Copy to Copied", "torph"],
  ["animated price", "number-flow"],
  ["pricing toggle that animates the price", "number-flow"],
  ["live crypto prices ticker", "number-flow", ["lightweight-charts"]],
  ["stock price ticker", "number-flow"],
  ["hand-drawn underline on a headline word", "rough-notation"],
  ["decrypt text effect on hover", "use-scramble"],
  ["headline that reveals line by line", "gsap-splittext"],
  ["scroll-triggered animations", "motion|gsap", ["tw-animate-css"]],
  ["animate cards as they scroll into view", "motion|gsap", ["tw-animate-css"]],
  ["fade in elements on scroll", "motion|gsap", ["lenis", "tw-animate-css"]],
  ["reveal sections on scroll", "gsap|motion", ["tw-animate-css"]],
  ["dialog that animates out before it unmounts", "motion"],
  ["pinned section that scrubs as you scroll", "gsap"],
  ["list items that animate when added or removed", "motion|auto-animate"],
  ["toast after save", "sonner", ["mantine"]],
  ["toast after saving settings, no component kit", "sonner", ["mantine"]],
  ["Show a toast when the settings form in src/App.tsx saves. React 19, TypeScript, Vite 7, Tailwind CSS 4, native form controls, no component kit.", "sonner", ["sakuga-vfx"]],
  ["success notification", "sonner", ["bencho"]],
  ["undo toast after deleting items", "sonner"],
  ["upload progress toast", "sonner|ding"],
  ["progress bar", null, ["sonner", "ding", "amicro", "nes-css", "xp-css", "motion"], "Progress"],
  ["file upload page with a progress bar", null, ["sonner", "ding", "amicro"], "Progress"],
  ["skeleton loader", "skullet", ["dot-matrix"]],
  ["loading skeleton for a profile card", "skullet"],
  ["confetti when a payment completes", "canvas-confetti"],
  ["loading spinner", "amicro|dot-matrix"],
  ["bottom sheet", "vaul"],
  ["mobile bottom sheet with snap points", "vaul"],
  ["kanban drag and drop", "dnd-kit"],
  ["image carousel", "embla-carousel"],
  ["pinch to zoom an image", "use-gesture"],
  ["React map with draggable markers", null, ["vaul", "use-gesture", "rare-ui"], null],
  ["map with draggable pins", null, ["vaul", "use-gesture"]],
  ["drag and drop file upload", null, ["dnd-kit", "vaul"]],
  ["gantt chart", "kibo-ui", ["lightweight-charts", "recharts", "echarts"]],
  ["project timeline gantt", "kibo-ui", ["lightweight-charts"]],
  ["org chart", "echarts", ["lightweight-charts", "recharts"]],
  ["company org chart", "echarts", ["lightweight-charts"]],
  ["candlestick chart for a trading app", "lightweight-charts"],
  ["line chart in a React dashboard", "recharts"],
  ["revenue chart", "recharts|echarts", ["lightweight-charts"]],
  ["infinite scroll list", null, ["lenis", "scrollama"]],
  ["infinite scrolling feed", null, ["lenis", "scrollama"]],
  ["smooth scroll", "lenis"],
  ["scroll progress bar", "motion", ["lenis"]],
  ["date picker", "react-aria", ["mui", "uswds"]],
  ["date range picker", "react-aria", ["mui", "uswds"]],
  ["tabs", null, [], "Tabs"],
  ["file upload dropzone", null],
  ["accessible combobox", null, [], "Combobox"],
  ["React app with a text editor for Python code", null, ["tiptap", "blocknote"]],
  ["Python code editor", null, ["tiptap", "blocknote"]],
  ["code editor with syntax highlighting", null, ["tiptap", "blocknote"]],
  ["rich text editor", "tiptap"],
  ["notion-like block editor", "blocknote"],
  ["data table with sorting and filters", "tanstack-table"],
  ["command palette", "cmdk"],
  ["hero shader background", "paper-shaders"],
  ["3d product viewer", "model-viewer"],
  ["chat interface with streaming messages", "ai-elements|assistant-ui|prompt-kit"],
  ["pricing tabs", null, [], "Tabs"],
  ["profile avatar", null, [], "Avatar"],
  ["settings switch", null, [], "Switch"],
  ["ingredients checklist checkbox", null, [], "Checkbox"],
  ["masonry grid", null, [], null],
  ["infinite scroll list", null, [], null],
  ["Python source editor", null, ["playcanvas", "tiptap"]],
  ["stream a video player", null, ["assistant-ui", "ai-elements", "prompt-kit"]],
  ["animated typing headline", "gsap-splittext|use-scramble"],
  ["tiny sparkline showing the last 7 days of Bitcoin price", "recharts|bklit-ui"],
  ["drag to resize split panes", null, ["formkit-drag-and-drop", "dnd-kit", "pragmatic-drag-and-drop"]],
  ["flowchart editor with connecting nodes", "xyflow", ["babylonjs"]],
  ["node graph editor", "xyflow", ["unovis", "echarts", "visx"]],
  ["drag nodes and connect them with edges", "xyflow"],
  ["drag to reorder list items", "dnd-kit"],
  ["hero background, no shaders, subtle", "react-bits|kokonut-ui|tsparticles|cult-ui", ["paper-shaders", "shadergradient", "canvas-ui", "r3f"]],
  ["resizable split panes", null, [], "Resizable"],
  ["tabs, we use shadcn", "animate-ui", [], "Tabs"],
  ["headline with a typing animation", "gsap-splittext|use-scramble"],
  ["drag the divider to resize two panes", null, ["formkit-drag-and-drop", "dnd-kit", "pragmatic-drag-and-drop"]],
  ["a graph editor to link workflow nodes", "xyflow", ["echarts", "unovis", "visx"]],
  ["one-time password input", "base-ui|kobra|rare-ui", ["prompt-kit", "gsap-splittext"]],
];

test("a hearted library wins a close call, never a clear one", () => {
  const like = (need: string, id: string) => pick(libraries, need, { like: new Set([id]) })[0]?.lib.id;
  assert.equal(like("toast", "react-hot-toast"), "react-hot-toast");
  assert.equal(like("charts", "recharts"), "recharts");
  assert.equal(like("bottom sheet", "rare-ui"), "vaul");
  assert.equal(like("carousel", "swiper"), "embla-carousel");
});

test("what a user says to use leads the jobs it fits, and gives way to the brief", () => {
  const use = (...ids: string[]) => new Set(ids);
  const with_ = (brief: string, ids: string[], look?: string) => Object.fromEntries(plan(libraries, aesthetics, brief, { use: use(...ids), look }).items.map((i) => [i.kind, i.pick?.lib.id]));
  assert.equal(pick(libraries, "charts", { use: use("visx") })[0]!.lib.id, "visx");
  assert.equal(with_("dashboard with charts", ["visx"]).charts, "visx");
  assert.equal(with_("dashboard with charts", ["phosphor"]).icons, "phosphor");
  assert.equal(with_("dashboard with charts", ["mantine"])["component-kit"], "mantine");
  assert.equal(with_("AI chat app with tool calls", ["shadcn-ui"])["agent-ui"], "ai-elements");
  assert.equal(with_("playful quiz with confetti", ["sonner"]).feedback, "canvas-confetti");
  assert.equal(pick(libraries, "toast", { use: use("visx") })[0]!.lib.id, "sonner");
  assert.equal(with_("dashboard with charts, we use recharts", ["visx"]).charts, "recharts");
  assert.equal(with_("admin panel, we use mantine", ["shadcn-ui"])["component-kit"], "mantine");
  assert.equal(with_("windows 95 style fan site", ["shadcn-ui"])["component-kit"], "98-css");
  assert.equal(plan(libraries, aesthetics, "nuxt dashboard with charts", { use: use("visx", "shadcn-ui") }).items.every((i) => !i.pick || i.pick.lib.frameworks.includes("vue")), true);
});

test("single jobs land on the specialist, or on nothing", () => {
  for (const [need, best, never = [], part] of JOBS) {
    const ids = pick(libraries, need).map((s) => s.lib.id);
    if (best) assert.ok(best.split("|").includes(ids[0]!), `${need}: got ${ids.join(", ") || "nothing"}`);
    else assert.deepEqual(ids, [], need);
    assert.deepEqual(ids.filter((id) => never.includes(id)), [], `${need}: shown`);
    const parts = kitParts(libraries, need).map((k) => k.part);
    if (part) assert.ok(parts.includes(part), `${need}: parts ${parts.join(", ")}`);
    if (part === null) assert.deepEqual(parts, [], `${need}: parts`);
  }
  assert.equal(pick(libraries, "kanban drag and drop")[0]?.caution, undefined);
  assert.ok(kitParts(libraries, "tabs").some((k) => k.lib.id === "shadcn-ui" && k.part === "Tabs"));
  assert.ok(kitParts(libraries, "rich text editor").some((k) => k.lib.id === "mantine"));
});

test("reasons come from the brief or the look, never a stray word", () => {
  const why = (brief: string, kind: Kind) => plan(libraries, aesthetics, brief).items.find((i) => i.kind === kind)?.pick?.why ?? "";
  assert.doesNotMatch(why("luxury fashion ecommerce store", "icons"), /Material/);
  assert.doesNotMatch(why("react native habit tracker with animations", "motion"), /three-fiber/);
  assert.doesNotMatch(why("liquid glass music player", "background"), /liquid-metal/);
});

type Golden = [brief: string, look: string, base: string, slots: string, must?: Partial<Record<Kind, string | null>>, never?: string[]];
const GOLDEN: Golden[] = [
  ["a smooth checkout flow", "?", "shadcn-ui", "component-kit motion icons", {}, ["glisse"]],
  ["bottom sheet for filters", "?", "shadcn-ui", "component-kit motion interaction icons", { interaction: "vaul" }],
  ["weather app", "?", "shadcn-ui", "component-kit motion icons"],
  ["glassmorphism weather app with charts, bottom sheet and toasts", "glassmorphism", "shadcn-ui", "component-kit motion interaction feedback glass background charts icons", { glass: null, interaction: "vaul", feedback: "sonner" }, ["glisse", "liquid-glass-react"]],
  ["glassmorphism dashboard", "glassmorphism", "shadcn-ui", "component-kit motion glass background charts icons", { glass: null }],
  ["liquid glass music player", "liquid-glass", "shadcn-ui", "component-kit motion glass background icons", { glass: "glisse" }, ["7-css"]],
  ["iOS-feel habit tracker with a bottom sheet and animated stats", "apple", "shadcn-ui", "component-kit motion text-effects interaction icons", { interaction: "vaul", "text-effects": "number-flow" }],
  ["native ios habit tracker with a bottom sheet", "ios-native", "konsta", "component-kit motion interaction icons", { interaction: "vaul" }],
  ["landing page in the Fluent look", "fluent", "fluent-ui", "component-kit icons", { icons: "fluent-icons" }, ["98-css", "xp-css"]],
  ["landing page in the Memphis look", "memphis", "heroui", "component-kit motion icons"],
  ["landing page in the Aurora look", "aurora", "shadcn-ui", "component-kit motion background icons", { background: "paper-shaders" }],
  ["retro windows 98 style personal homepage", "retro-os", "98-css", "component-kit motion icons", {}, ["paper-shaders"]],
  ["Windows XP desktop", "retro-os", "xp-css", "component-kit motion icons"],
  ["web1 personal homepage with a guestbook", "web1", "base-ui", "primitives motion icons", {}, ["paper-shaders"]],
  ["retro terminal portfolio", "terminal", "webtui", "component-kit motion icons"],
  ["coding agent CLI in Ink", "terminal", "termcn", "component-kit motion agent-ui icons"],
  ["8-bit game site", "pixel-art", "8bitcn", "component-kit motion icons", { icons: "pixelarticons" }],
  ["neo-brutalism portfolio", "neo-brutalism", "neobrutalism-components", "component-kit motion icons"],
  ["claymorphism kids app with progress and confetti", "claymorphism", "heroui", "component-kit motion feedback icons", { feedback: "canvas-confetti" }, ["nes-css"]],
  ["playful fintech app with animated balances", "playful", "heroui", "component-kit motion text-effects icons", { "text-effects": "number-flow" }],
  ["minimal dashboard with no animation and charts", "minimal", "shadcn-ui", "component-kit charts icons", { charts: "recharts" }],
  ["landing page without animations or gradients", "?", "shadcn-ui", "component-kit icons"],
  ["kanban board for a team", "?", "shadcn-ui", "component-kit component-kit motion interaction icons", { interaction: "dnd-kit" }, ["blocknote"]],
  ["animated number counter", "?", "shadcn-ui", "component-kit motion text-effects icons", { "text-effects": "number-flow" }, ["rough-notation"]],
  ["drag and drop file upload", "?", "shadcn-ui", "component-kit component-kit motion interaction icons", { interaction: null }, ["blocknote", "vaul"]],
  ["Python code editor", "?", "shadcn-ui", "component-kit motion editor icons", { editor: null }, ["tiptap", "blocknote"]],
  ["editor app", "?", "shadcn-ui", "component-kit motion editor icons", { editor: "tiptap" }],
  ["notes app", "document", "shadcn-ui", "component-kit motion editor icons", { editor: "blocknote" }],
  ["docs editor", "document", "shadcn-ui", "component-kit motion editor icons"],
  ["notion style block editor", "document", "shadcn-ui", "component-kit motion editor icons", { editor: "blocknote" }, ["shadergradient"]],
  ["React Notion-like block editor on shadcn", "document", "shadcn-ui", "component-kit motion editor icons", { editor: "blocknote" }],
  ["data journalism site", "?", "shadcn-ui", "component-kit motion charts icons", {}, ["pele"]],
  ["data story about rents", "scrollytelling", "base-ui", "primitives motion charts scroll icons", { scroll: "scrollama" }],
  ["luxury fashion ecommerce store", "luxury", "base-ui", "primitives motion icons", {}, ["material-symbols"]],
  ["dev-tool landing page like Resend with a shader hero", "technical", "shadcn-ui", "component-kit motion background icons", { background: "paper-shaders" }],
  ["dev-tool landing page like Linear with a shader hero", "dark-minimal", "shadcn-ui", "component-kit motion background icons", { background: "paper-shaders" }],
  ["admin panel, we use mantine, with charts and toasts", "corporate", "mantine", "component-kit feedback charts icons", { feedback: "mantine" }],
  ["bloomberg terminal style trading dashboard", "data-dense", "mantine", "component-kit motion charts tables icons", { tables: "ag-grid" }],
  ["government benefits application form", "civic", "govuk-frontend", "component-kit icons"],
  ["material design 3 settings screen", "material-you", "*", "component-kit motion icons", { icons: "material-symbols" }],
  ["nuxt marketing site with liquid glass cards", "liquid-glass", "nuxt-ui", "component-kit motion glass icons", {}, ["wired-elements"]],
  ["vue admin app with toasts", "corporate", "shadcn-vue", "component-kit feedback icons", { feedback: "sonner" }, ["canvas-confetti", "skullet", "ding"]],
  ["svelte app with toasts", "?", "shadcn-svelte", "component-kit motion feedback icons", { feedback: "sonner" }],
  ["playful app using Mantine with confetti on completion", "playful", "mantine", "component-kit motion feedback icons", { feedback: "canvas-confetti" }],
  ["landing page with animations", "?", "shadcn-ui", "component-kit motion icons", { motion: "motion" }, ["kobra", "paper-shaders"]],
  ["we use bootstrap, admin dashboard", "corporate", "-", "component-kit charts icons", {}, ["mantine", "shadcn-ui"]],
  ["Mac OS 9 Platinum desktop", "mac-classic", "base-ui", "primitives motion icons", {}, ["system-css"]],
  ["US government benefits application form", "civic", "uswds", "component-kit icons", {}, ["govuk-frontend"]],
  ["landing page with a 3d hero", "?", "shadcn-ui", "component-kit motion 3d icons", { "3d": "r3f", motion: "gsap" }, ["paper-shaders"]],
  ["crypto portfolio tracker", "fintech", "shadcn-ui", "component-kit text-effects icons", { "text-effects": "number-flow" }, ["paper-shaders"]],
  ["Home screen for Nest, our savings app for people in their twenties: this month savings goal, round-ups, one big button to move money in. Friendly and trustworthy.", "fintech", "shadcn-ui", "*", { "text-effects": "number-flow" }],
  ["Landing page for Slow Batch, a subscription. Feel like a risograph printed zine, two inks, grainy, a little off-register.", "risograph", "*", "*"],
  ["Svelte page where our podcast creators schedule a new episode: date and time, a switch for paid subscribers only, tag the guests. Calm and modern.", "*", "shadcn-svelte", "*"],
  ["React dashboard, not Angular, with charts", "corporate", "shadcn-ui", "component-kit charts icons", { charts: "recharts" }],
  ["Next.js app with a solid color background", "?", "shadcn-ui", "component-kit motion icons"],
  ["landing page like stripe", "mesh-gradient", "shadcn-ui", "component-kit motion background icons", { background: "paper-shaders" }],
  ["file upload page with a progress bar", "?", "shadcn-ui", "component-kit motion icons", {}, ["sonner", "ding", "amicro"]],
  ["React map with draggable markers", "?", "shadcn-ui", "component-kit motion interaction icons", { interaction: null }, ["vaul", "use-gesture", "rare-ui"]],
  ["React app with a text editor for Python code", "?", "shadcn-ui", "component-kit motion editor icons", { editor: null }, ["tiptap", "blocknote"]],
  ["project management app with a gantt chart", "?", "shadcn-ui", "component-kit component-kit motion charts icons", { charts: "kibo-ui" }, ["recharts", "lightweight-charts"]],
  ["svelte admin with a data table", "corporate", "shadcn-svelte", "component-kit tables icons", { tables: "tanstack-table" }, ["skullet", "govuk-frontend"]],
  ["svelte landing page with smooth scroll", "?", "shadcn-svelte", "component-kit motion scroll icons", { scroll: "lenis" }],
  ["Expo habit tracker with animated stats and a bottom sheet", "?", "*", "component-kit motion text-effects interaction icons", {}, ["glisse", "vaul"]],
  ["Expo meditation app with a bottom sheet", "organic", "panelui", "component-kit interaction icons", { interaction: "panelui" }],
  ["angular admin dashboard with a data table and toasts", "corporate", "spartan-ng", "component-kit feedback charts tables icons", {}, ["skullet"]],
  ["plain html government service page", "civic", "govuk-frontend", "component-kit icons"],
  ["vanilla js landing page with a shader hero", "?", "*", "component-kit motion background icons", { background: "paper-shaders" }],
  ["Notes app on mobile with a Notion-like editor, minimal. Vite + React + Tailwind.", "document", "shadcn-ui", "component-kit motion editor icons", { editor: "blocknote" }],
  ["admin panel with no tailwind, charts and toasts", "corporate", "mantine", "component-kit feedback charts icons"],
  ["Budgeting app home screen for a neobank: balance, spending by category, recent transactions.", "fintech", "shadcn-ui", "component-kit text-effects charts icons", { charts: "recharts", "text-effects": "number-flow" }],
  ["pricing page with a plan breakdown", "?", "shadcn-ui", "component-kit motion icons"],
  ["meditation app, calm, soft gradients, no shaders", "*", "*", "*", {}, ["paper-shaders", "shadergradient"]],
  ["habit tracker for kids, streak celebration", "playful", "*", "*", { feedback: "canvas-confetti" }],
  ["React site rather than Angular with charts", "*", "shadcn-ui", "*", { charts: "recharts" }, ["spartan-ng", "angular-material"]],
  ["Vue dashboard with a plain blue background", "*", "shadcn-vue", "component-kit charts icons", {}, ["ogl", "paper-shaders"]],
  ["React page, no motion and no gradients", "*", "*", "*", {}, ["paper-shaders", "shadergradient", "motion"]],
  ["We use Mantine and Tabler Icons. Settings page with toasts", "*", "mantine", "*", { icons: "tabler-icons" }],
  ["Workflow automation builder: a flowchart of triggers and actions, dark, technical.", "*", "*", "*", { editor: "xyflow" }],
  ["Vue flowchart editor with connecting nodes", "*", "shadcn-vue", "*", { editor: null }, ["tiptap"]],
  ["Pricing page for Tally, an invoicing tool for freelancers: three plans and an FAQ. Quiet and clean, like Linear.", "dark-minimal", "shadcn-ui", "component-kit motion icons", {  }],
  ["Home screen for Stride, a habit tracker: today's habits, a weekly streak, and a bottom sheet to add a habit. It should feel like a native iOS app.", "ios-native", "konsta", "component-kit motion text-effects interaction icons", { motion: "motion", "text-effects": "number-flow", interaction: "vaul" }],
  ["Now-playing screen for a music player in the visionOS style: frosted, translucent panels over the album art.", "spatial", "shadcn-ui", "component-kit motion glass icons", { glass: null }],
  ["Lesson-complete screen for a kids' spelling game: the stars earned, the streak, and a button to start the next lesson.", "playful", "heroui", "component-kit motion text-effects feedback icons", { motion: "motion", "text-effects": "number-flow", feedback: "canvas-confetti" }],
  ["Landing page for a type foundry's new typeface. Brutalist: raw, heavy type, hard edges.", "brutalist", "base-ui", "primitives motion icons", {  }],
  ["Article page for a long read about post-war housing in an online architecture magazine.", "editorial", "base-ui", "primitives motion icons", {  }],
  ["Leaderboard for a pixel-art arcade game.", "pixel-art", "8bitcn", "component-kit motion icons", {  }],
  ["Landing page for a cyberpunk racing game.", "cyberpunk", "base-ui", "primitives motion background icons", { background: "paper-shaders" }],
  ["Admin dashboard for a logistics company: a KPI row, a shipments table and one chart.", "corporate", "mantine", "component-kit charts tables icons", { charts: "recharts", tables: "tanstack-table" }],
  ["Landing page for Relay, an email API for developers, with a code sample.", "technical", "shadcn-ui", "component-kit motion code icons", { code: "shiki" }],
  ["Product page for a fine jewellery house's new ring collection, with a size guide that opens in a drawer.", "luxury", "base-ui", "primitives motion interaction interaction icons", { motion: "gsap", interaction: "embla-carousel" }],
  ["Home screen for a meditation app with a breathing exercise.", "organic", "shadcn-ui", "component-kit motion icons", { motion: "motion" }],
  ["Stats page for a podcast host: downloads over time as a chart, the top episodes, a command menu on cmd+k to jump between shows, and a toast when a report is exported.", "?", "shadcn-ui", "component-kit motion text-effects feedback command charts icons", { "text-effects": "number-flow", feedback: "sonner", command: "cmdk", charts: "recharts" }],
  ["Support chat for a bank's app: an assistant that streams its answers, suggested first questions, and a thumbs up or down on each answer.", "?", "shadcn-ui", "component-kit motion agent-ui icons", { "agent-ui": "prompt-kit" }],
];

test("golden briefs get what a senior design engineer would pick", () => {
  for (const [brief, look, base, slots, must = {}, never = []] of GOLDEN) {
    const p = plan(libraries, aesthetics, brief);
    if (look !== "*") assert.equal(p.lookGuessed ? "?" : p.look.id, look, `${brief}: look`);
    if (base !== "*") assert.equal(p.items[0]?.pick?.lib.id ?? "-", base, `${brief}: base`);
    if (slots !== "*") assert.deepEqual(p.items.map((i) => i.kind), slots.split(" "), `${brief}: slots`);
    for (const [kind, id] of Object.entries(must)) assert.equal(p.items.find((i) => i.kind === kind)?.pick?.lib.id ?? null, id, `${brief}: ${kind}`);
    const shown = p.items.flatMap((i) => [i.pick, ...i.alternatives]).flatMap((s) => (s ? [s.lib] : []));
    const lookPicks = new Set(Object.values(p.look.picks).flat());
    assert.deepEqual(shown.filter((l) => never.includes(l.id) || (l.themed && !lookPicks.has(l.id)) || !l.frameworks.includes(p.framework)).map((l) => l.id), [], `${brief}: shown`);
  }
});

test("a kind holds a pick for each job the brief names in it", () => {
  for (const [brief, kind, ids] of [
    ["Product page for a ring collection: a photo carousel and a size guide in a bottom sheet.", "interaction", "embla-carousel vaul"],
    ["Kanban board with drag and drop cards and a drawer for card details", "interaction", "dnd-kit vaul"],
    ["Habit app with confetti when a goal is done and a toast when a habit is saved", "feedback", "sonner canvas-confetti"],
    ["Landing page with a typewriter headline and animated price counters", "text-effects", "number-flow use-scramble"],
    ["a command menu on cmd+k to jump between shows", "command", "cmdk"],
    ["product page with a photo carousel and a size guide drawer, without vaul", "interaction", "embla-carousel"],
    ["product page with a photo carousel and a size guide drawer, we use Swiper and Vaul", "interaction", "vaul swiper"],
    ["Lesson-complete screen for a kids' spelling game: the stars earned, the streak, and a button to start the next lesson.", "feedback", "canvas-confetti"],
  ] as const) {
    const items = plan(libraries, aesthetics, brief).items.filter((i) => i.kind === kind);
    assert.deepEqual(items.map((i) => i.pick?.lib.id), ids.split(" "), brief);
    assert.ok(items.every((i) => i.asked), `${brief}: each says what it answers`);
  }
});

test("a whole page gets a library for every part, and the kit parts for its sections", () => {
  for (const [brief, stack, parts] of [
    ["Landing page for Pulse, a fitness app: an animated hero, a feature grid, pricing with a monthly and yearly toggle, a testimonials carousel, an FAQ, and a signup form that shows a toast.", "component-kit:shadcn-ui motion:motion text-effects:number-flow interaction:embla-carousel feedback:sonner icons:lucide", "Button, Accordion, Card, Badge, Input, Label, Avatar, Toggle"],
    ["Trip planner for a travel app on phones: a swipeable carousel of destinations, a bottom sheet with trip details, a map-free itinerary list you can reorder by drag, and confetti when a trip is booked.", "component-kit:shadcn-ui motion:motion interaction:embla-carousel interaction:vaul interaction:dnd-kit feedback:canvas-confetti icons:lucide", "Button"],
    ["Onboarding flow for a meditation app on phones: three swipeable intro slides, a progress indicator, a sign-up form, and a toast when the account is created.", "component-kit:shadcn-ui motion:motion interaction:embla-carousel feedback:sonner icons:lucide", "Button, Input, Label, Progress"],
    ["Docs site for an open-source CLI: a sidebar, a search with cmd+k, code examples with copy buttons, and a dark mode toggle.", "component-kit:shadcn-ui motion:tw-animate-css text-effects:torph command:cmdk code:shiki icons:lucide", "Button, Input, Sidebar, Toggle"],
    ["Kanban board for a design team: drag cards between columns, a card detail drawer, avatars of assignees, and a toast when a card moves.", "component-kit:shadcn-ui component-kit:kibo-ui motion:motion interaction:dnd-kit interaction:vaul feedback:sonner icons:lucide", "Button, Avatar, Card"],
    ["Restaurant landing page, warm and organic: a hero with a slow gradient background, a menu with tabs, a photo gallery carousel, and a reservation form.", "component-kit:shadcn-ui motion:motion interaction:embla-carousel background:paper-shaders icons:lucide", "Button, Input, Label, Tabs"],
    ["Crypto wallet home screen: a balance that rolls when it changes, a price chart, a recent transactions table, and a send sheet.", "component-kit:shadcn-ui text-effects:number-flow interaction:vaul charts:recharts tables:tanstack-table icons:lucide", "Button, Table, Card"],
    ["Portfolio for a motion designer: a kinetic headline, scroll-driven project reveals with smooth scroll, and a 3D hero object.", "component-kit:shadcn-ui motion:gsap text-effects:gsap-splittext 3d:r3f scroll:lenis icons:lucide", "Button"],
    ["Crypto wallet home screen: animated rolling balance number, price chart, recent transactions table, send sheet. Vite + React + Tailwind project.", "*", "*"],
  ] as const) {
    const p = plan(libraries, aesthetics, brief);
    if (stack !== "*") assert.equal(p.items.map((i) => `${i.kind}:${i.pick?.lib.id ?? "-"}`).join(" "), stack, brief);
    else assert.equal(p.items[0]!.pick?.lib.id, "shadcn-ui", brief);
    if (parts !== "*") assert.equal(p.items[0]!.components?.join(", "), parts, brief);
  }
  assert.match(formatPlan(plan(libraries, aesthetics, "Pricing page with three plans and an FAQ")), /npx shadcn@latest add button accordion card badge/);
  assert.match(formatPlan(plan(libraries, aesthetics, "pricing page with an FAQ, we use fluid functionalism")), /add @fluid\/button @fluid\/accordion @fluid\/card @fluid\/badge --overwrite/);
  const motionWhy = (brief: string) => plan(libraries, aesthetics, brief).items.find((i) => i.kind === "motion")?.pick?.why;
  assert.equal(motionWhy("Motion.dev portfolio with scroll-driven animations"), "named in the brief");
  for (const brief of ["portfolio in motion graphics with smooth scroll", "portfolio for a motion designer", "Portfolio for a motion designer with motionless hero and scroll-driven project reveals", "Portfolio for a studio working with motion designers, featuring scroll-driven project reveals"]) assert.notEqual(motionWhy(brief), "named in the brief", brief);
});

test("a plan shows each specialist's usage, written for the package it installs", () => {
  const technical = formatPlan(plan(libraries, aesthetics, "Landing page for Relay, an email API for developers, with a code sample."));
  assert.match(technical, /^code \(code sample\) -> shiki: .*\n {2}import .*\n {2}import \{ codeToHtml \} from 'shiki\/bundle\/web'/m);
  assert.match(technical, /^icons \(.*\) -> lucide: .*\n {2}import \{ LucideProvider/m);
  assert.doesNotMatch(formatPlan(plan(libraries, aesthetics, "vue admin app with toasts")), /from 'sonner'/);
  assert.match(formatPlan(plan(libraries, aesthetics, "Landing page for a cyberpunk racing game.")), /^background \(the Cyberpunk look needs it\) -> paper-shaders/m);
});

const sites: { brief: string; site: string | undefined; has?: Partial<Record<Kind, string>>; lacks?: Kind[] }[] = [
  { brief: "immersive 3D product landing page with three.js", site: "3d-site", has: { "3d": "r3f", motion: "gsap" }, lacks: ["background"] },
  { brief: "svelte 3d configurator", site: "3d-site", has: { "3d": "three" } },
  { brief: "awwwards style agency site with scroll animations", site: "motion-site", has: { motion: "gsap", scroll: "lenis", "text-effects": "gsap-splittext" } },
  { brief: "cinematic video hero landing page for a film studio", site: "media-site", lacks: ["background"] },
  { brief: "luxury watch boutique with full-bleed photography", site: "media-site", lacks: ["charts", "background"] },
  { brief: "video call app", site: undefined },
];
for (const r of sites)
  test(`site: ${r.brief}`, () => {
    const p = plan(libraries, aesthetics, r.brief);
    const got = Object.fromEntries(p.items.map((i) => [i.kind, i.pick?.lib.id]));
    assert.equal(p.site?.id, r.site);
    for (const [kind, id] of Object.entries(r.has ?? {})) assert.equal(got[kind], id, kind);
    for (const kind of r.lacks ?? []) assert.ok(!(kind in got), `${kind} is not needed`);
  });

type Brief = { brief: string; look: AestheticId | "default"; framework?: Framework; has?: Partial<Record<Kind, string>>; lacks?: Kind[]; miss?: string };
const briefs: Brief[] = [
  { brief: "like Linear but for invoices", look: "minimal" },
  { brief: "clean quiet settings page", look: "default" },
  { brief: "I want it to feel like iOS", look: "apple", has: { interaction: "vaul" }, lacks: ["glass"] },
  { brief: "admin dashboard with tables and charts", look: "corporate", has: { "component-kit": "mantine", charts: "recharts" } },
  { brief: "internal CRM for sales team", look: "corporate" },
  { brief: "docs site for an open source CLI", look: "technical" },
  { brief: "landing page for my API product, like Resend", look: "technical", lacks: ["background"] },
  { brief: "magazine style longform article page", look: "editorial", has: { primitives: "base-ui", scroll: "lenis" } },
  { brief: "pixel art game leaderboard", look: "retro", has: { icons: "pixelarticons" } },
  { brief: "wedding invitation site, elegant", look: "luxury", miss: "'elegant' is an everyday word that never names a look alone, and 'wedding' is no signal" },
  { brief: "onboarding flow for a duolingo style language app", look: "playful" },
  { brief: "visionOS style music player with frosted panels", look: "glass" },
  { brief: "meditation app with breathing exercise", look: "organic" },
  { brief: "simple brutalist portfolio", look: "brutalist" },
  { brief: "todo app", look: "default" },
  { brief: "AI chat assistant with streaming answers", look: "default", has: { "agent-ui": "ai-elements" } },
  { brief: "e-commerce product page with image carousel", look: "default", has: { interaction: "embla-carousel" } },
  { brief: "svelte kanban board with drag and drop", look: "default", framework: "svelte", has: { "component-kit": "shadcn-svelte" } },
  { brief: "vue admin dashboard with charts", look: "corporate", framework: "vue", has: { "component-kit": "shadcn-vue", charts: "echarts" } },
  { brief: "luxury watch store with smooth scroll", look: "luxury" },
  { brief: "apple pie recipe blog", look: "editorial", miss: "apple the fruit reads as the Apple look" },
  { brief: "crypto trading terminal with live prices", look: "technical" },
  { brief: "not minimal at all, loud and playful kids quiz game", look: "playful" },
  { brief: "real estate agent listing site", look: "default", lacks: ["agent-ui", "text-effects"], miss: "'agent' reads as agent UI" },
  { brief: "water intake tracker, count glasses per day", look: "default" },
  { brief: "article page for an online architecture magazine", look: "editorial" },
  { brief: "yoga studios booking app", look: "default" },
  { brief: "software licence manager", look: "default" },
  { brief: "client portal for a law firm", look: "corporate" },
  { brief: "timesheet app for contractors", look: "default", lacks: ["interaction"] },
  { brief: "portfolio for a photographer", look: "default", lacks: ["charts"] },
];

const needs: { need: string; top: string | null; miss?: string; sways?: string }[] = [
  { need: "add a toast", top: "sonner", sways: "ties with react-hot-toast on fit" },
  { need: "sheet that slides up from the bottom", top: "vaul" },
  { need: "search menu opened with cmd k", top: "cmdk" },
  { need: "number that counts up", top: "number-flow" },
  { need: "swipeable image gallery", top: "embla-carousel" },
  { need: "blurred glass navbar", top: "glisse", sways: "liquid-glass-react is within a point" },
  { need: "accessible dropdown menu", top: "radix-ui" },
  { need: "line chart", top: "recharts", sways: "evilcharts is within a point" },
  { need: "smooth scrolling", top: "lenis" },
  { need: "show a notification", top: "sonner", sways: "ties with react-hot-toast on fit" },
  { need: "copy to clipboard button", top: "torph", miss: "kits with a copy button part rank above torph" },
  { need: "rich text editor", top: "tiptap" },
  { need: "video player", top: null },
];

const expectMiss = (miss: string | undefined, check: () => void) =>
  miss ? assert.throws(check, `this now passes (was: ${miss}); delete its miss`) : check();

for (const r of briefs)
  test(`${r.miss ? "known miss" : "brief"}: ${r.brief}`, () =>
    expectMiss(r.miss, () => {
      const p = plan(libraries, aesthetics, r.brief);
      const got = Object.fromEntries(p.items.map((i) => [i.kind, i.pick?.lib.id]));
      assert.equal(p.lookGuessed ? "default" : (p.look.family ?? p.look.id), r.look);
      if (r.framework) assert.equal(p.framework, r.framework);
      for (const [kind, id] of Object.entries(r.has ?? {})) assert.equal(got[kind], id, kind);
      for (const kind of r.lacks ?? []) assert.ok(!(kind in got), `${kind} is not needed`);
    }));

for (const r of needs)
  test(`${r.miss ? "known miss" : "need"}: ${r.need}`, () => expectMiss(r.miss, () => assert.equal(top(r.need) ?? null, r.top)));

for (const { need, top: id, miss, sways } of needs)
  if (id && !miss)
    test(`${sways ? "known sway" : "holds while rivals trend"}: ${need}`, () =>
      expectMiss(sways, () => assert.equal(pick(libraries.map((l) => (l.id === id ? l : { ...l, stats: { starsWeek: 600 } })), need)[0]?.lib.id, id)));

const looks: { look: AestheticId; brief: string; miss?: string }[] = [
  { look: "corporate", brief: "invoicing tool settings page" },
  { look: "minimal", brief: "pricing page, clean and quiet" },
  { look: "apple", brief: "habit tracker that feels like iOS" },
  { look: "apple", brief: "native-feel notes app", miss: "'notes app' names the document style, which ties with 'native feel' and wins as a style" },
  { look: "glass", brief: "music player with frosted glass panels" },
  { look: "glass", brief: "visionOS style weather app" },
  { look: "playful", brief: "kids spelling game, playful" },
  { look: "playful", brief: "fun colourful quiz app for teens" },
  { look: "brutalist", brief: "brutalist portfolio for a type designer" },
  { look: "brutalist", brief: "raw zine-style event site" },
  { look: "editorial", brief: "longform blog for an architect" },
  { look: "retro", brief: "pixel art game leaderboard" },
  { look: "retro", brief: "terminal-style personal site" },
  { look: "neon", brief: "cyberpunk racing game landing page" },
  { look: "neon", brief: "neon crypto wallet", miss: "the look's kits are all effects kits, so the base falls to shadcn-ui" },
  { look: "corporate", brief: "admin dashboard with tables and charts" },
  { look: "corporate", brief: "internal CRM for sales" },
  { look: "technical", brief: "docs site for an open source CLI" },
  { look: "technical", brief: "landing page for an email API, like Resend" },
  { look: "luxury", brief: "luxury watch boutique product page" },
  { look: "luxury", brief: "high-end hotel booking site" },
  { look: "organic", brief: "meditation app, calm and warm" },
  { look: "organic", brief: "wellness journal with soft colours" },
];

for (const r of looks)
  test(`${r.miss ? "known miss" : "look"}: ${r.brief}`, () =>
    expectMiss(r.miss, () => {
      const p = plan(libraries, aesthetics, r.brief);
      assert.equal(p.look.family ?? p.look.id, r.look);
      const own = p.look.picks;
      assert.deepEqual(p.items.filter((i) => i.pick && own[i.kind]?.length && !own[i.kind]!.includes(i.pick.lib.id) && !i.pick.why.startsWith("pairs with")).map((i) => `${i.kind}: ${i.pick!.lib.id}`), []);
    }));

test("picks only move on purpose", (t) => {
  t.assert.snapshot([
    ...[...briefs, ...looks].map(({ brief }) => {
      const p = plan(libraries, aesthetics, brief);
      return `${brief} => ${p.lookGuessed ? "default" : p.look.id}, ${p.framework} | ${p.items.map((i) => `${i.kind}:${i.pick?.lib.id ?? "none"}`).join(" ")}`;
    }),
    ...needs.map(({ need }) => `${need} => ${pick(libraries, need).map((s) => s.lib.id).join(", ") || "none"}`),
  ]);
});
