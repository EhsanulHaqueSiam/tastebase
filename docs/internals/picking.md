# How picking works

`pick(need)` scores every library for one job; `plan(brief)` chooses a base kit, then runs `pick` once per need, and again for each further job the brief names in a kind.

## Constraints and choices

A plan can have no installs. Check `decisions` even when `items` is empty. Explicit installation restrictions
skip package ranking but keep the applicable design rules and advice for actions like picking seats.
`src/decisions.ts` also separates local cues from page style. A playful confirmation on a bank form
keeps its own instruction without choosing a playful kit for the whole app.

`src/parts.ts` resolves project-specific choices. A shadcn date picker combines Calendar and Popover.
Keep an existing components.json and match the installed trigger API. Check copy-in parts against their
own registry entry before recommending a command. The default example for a kit can install another part.

## Matching

- Jobs match on whole stemmed words (`terms`, `words` in `engine.ts`), so "software" is not "soft", "client" is not
  "cli" and "dev-tool" equals "dev tool". Plurals fold onto the singular ("files" = "file", "glasses" = "glass").
  "Bottom sheet" and "progress bar" are one word each: a progress bar is a kit part, not progress in general. The
  `NEEDS` regexes start at a word boundary for the same reason ("typography" is not "graph"), and skip phrases that
  look like a kind but are not one: "progress" alone is no toast, "infinite scroll" is a list, "solid colour
  background" is CSS. Framework names and look words ("react", "style", "look") are stop words: the framework filter
  handles the first, and "in the Aurora look" is not a job.
- Look signals match unstemmed (`plain`: plurals folded, nothing else), so "weather app" is not "weathered".
- Negations are cut out of the brief before anything matches; the kinds they name are left out and reported as
  `left out`. "no X and Y" rules out X only; "without X and Y" both. A library whose best use case or tagline names
  a ruled-out word loses 3 ("no animation and charts": recharts, not the animated charts).

## Momentum

The cron keeps fourteen prior daily star counts per repository. A weekly gain needs two observations
seven days apart. A trend needs a third, fourteen days back. Rising and fading refer to the change in
weekly gains. A shift must reach both five stars and a quarter of the prior gain in magnitude. Smaller
changes count as steady. Failed reads preserve the last successful date. After two days the engine
stops using the old gain for ranking. Popularity cannot make an incompatible part eligible.

## Score

- `useFor`: the closest use case counts ×3 per matching term; every other matching term across the remaining use
  cases adds 1. The best line is returned as `why`.
- name/tagline overlap ×2, `note` overlap ×0.5.
- **Kind match**: +4 when the library's primary kind is the job; +1.5 when it only `alsoCovers` it.
- **Look bonus**: +8/+6/+4 for the look's own picks (rank 0/1/2 among those that run on the framework), else up to +2
  for listing the look's family in `aesthetic`.
- Maturity: established +1, stable +0.6. Momentum: up to +1.5 for weekly star gain; it breaks ties, never
  overrides fit.

Terms are expanded with a small synonym table (`SYN`: notification→toast, sheet→drawer, ...). Add synonyms there
before adding scoring rules. Scores count terms; the fit and avoid decisions below count job words (`matched`): a word
counts once however many synonyms match, and never through two hops ("hero" → background ← "gradient").

## A real fit or nothing

A library is offered only when it is named, is the look's pick, or the job's words appear in one of its use cases or
its tagline and it does the job's kind (two shared words when the job names no kind). Junk alternatives come from
skipping this, so it holds inside plan slots too. On top of it:

- **Its own `avoidWhen` wins**: only the situation before the colon counts. Sharing 2+ words with the job and more
  than its best use case: the library is out, and so is anything that fits the job less. When the library does the
  job's own kind, anything that fits only as well goes too ("gantt chart": recharts says no, and only Kibo UI
  names gantt, so Kibo UI alone), except what the line sends the job to ("revenue chart": lightweight-charts says recharts).
  As close as its best use case: −3 and `careful`. In a plan slot, where the brief is a whole page, an avoid line is
  matched on the brief's own words (no synonyms), and only a library of the slot's kind rules out the rest: a kit's
  "forms, tables, menus" line, or bencho's "form controls (slider)" via carousel → slider, is about another part of a
  restaurant page, not its photo carousel.
- **Use cases are read without what they rule out** ("projects that avoid Tailwind entirely" does not fit a Tailwind
  brief; "blocks, not one rich text field" does not fit a rich text editor).
- **Everyday names** (`EVERYDAY`): "a motion designer" does not name Motion; "framer motion" or "with motion" does.
- **Whole kits are bases, not answers.** A kit installed whole (Mantine, MUI, Vuetify) never answers one job and never
  fills a slot under another base: a date picker is the project kit's part, or React Aria, not MUI.
- **The thing asked for.** In a single `pick`, when a library of the job's kind names what asked for the kind
  ("typewriter", "confetti"), the rest of that kind are dropped: a typewriter headline is not a hand-drawn underline.
  The look's own words ("aurora") do not count as the ask. Plan slots keep their alternatives and lead with the one
  that names it instead.
- **Inside a slot**, words that asked for another slot are no reason ("a data table and toasts" does not make a
  skeleton loader fit the toasts). The slot's own kind word ranks but is fit only when the brief asked for the kind.
- **Kits that are a look** (`themed`: everything in `data/themed.ts`, plus entries flagged in other files) appear
  only when the look picks them or the brief names them; outside a plan, when the job describes them and names their
  theme, the tagline before its colon ("windows 95 dialog" is 98.css; "progress bar" is not NES.css).
- **Stay in the look**: when something tagged for the look's family or picked by it fits and names what was asked,
  libraries from other families are dropped ("animated number counter": number-flow and torph, not rough-notation).
  One that only shares the slot's kind word does not hold others out (a playful bottom sheet is vaul, not bencho).
- Nothing fits: `kitParts` names the kits whose `parts` cover the job ("progress bar" → Progress), by its last word
  when the job names no kind ("accessible combobox" → Combobox; a gantt chart is not a kit's Chart, and "rich text
  editor" never matches a part called Text).

## Looks

`detectLooks` scores each look's matched phrases by word count. Naming a look outright is +2: a family's id or name
bare, a style's when it is two words or more ("neo-brutalism"), and any look's name or signal followed by a qualifier
("in the Fluent look", "windows 98 style", "look: memphis"). A phrase inside a longer one that another look matched
belongs to that look ("material design 3" is Material You, not Material Design). Everyday and component words
(`WEAK`: smooth, clean, sheet, table...) count 0.5 and never pick a look alone: "a smooth checkout flow" and
"bottom sheet for filters" stay on the default `minimal`, flagged as defaulted. A style adds its family's score when
it matched itself, and wins ties.

A look id an agent made up (`resend`, `frosted-ios`) is read as the look its words name, and the answer says so; refusing
it cost a second call. One that names no look gets the closest ids. The `taste` tool still refuses: it saves.

## Plan

1. **Base kit first.** A kit or primitives library the brief names ("we use mantine", "on shadcn", "antd" through
   `ELSEWHERE`'s short names) wins. A popular kit the registry does not curate (`ELSEWHERE`: Bootstrap, Bulma,
   Quasar...) is kept: the plan says so, has no base pick, and adds no shadcn registry items. Else a style's own `component-kit` or `primitives` pick (one that
   differs from its family's, since the registry index merges family picks into styles), minus any whose own
   `avoidWhen` fits the brief better than its use cases ("Mac OS 9 Platinum" is not 1-bit system.css), with any whose
   avoid line fits as well put behind the rest ("federal benefits form": govuk-frontend says uswds). Of several, the
   one the brief names by id ("Windows XP" → xp-css), else one whose use cases it clearly describes, else the first.
   Else the best ranked foundation kit, `primitives` for raw families (brutalist, editorial, luxury, retro). Effects
   kits (component kits that also cover motion, background or text-effects, like Aceternity) never rank as the base,
   nor do mostly paid kits (`paywalled`: Kobra). An experimental kit (boardui) goes behind proven ones unless the look
   picks it, and stays an alternative. A base kit whose avoid line sends the job to an effects kit stays the base with
   that line as `careful` (shadcn/ui for a motion-first landing page, with Magic UI on top).
   **Its parts** (`kitComponents`): a Button, then the parts each section of the brief calls for (`SECTIONS`: an FAQ
   is an Accordion, pricing is Card and Badge, a leaderboard is 8bitcn's Leaderboard or a Table), and any part the
   brief names outright, in the kit's own names, minus what a specialist in the plan does instead (no kit Carousel
   next to embla-carousel). A shadcn-style install adds them by name; an npm kit's line lists them. Builders skipped a
   kit whose line named no parts ("the page is one file").
2. **Needs**: kinds the brief names, icons, motion where the look has a motion library (presses, gestures, menus and
   entrances move on every page; corporate and civic looks have none, so CSS), and the look's `needs` (data: apple adds motion and sheets, glass adds
   glass and a backdrop, aurora and mesh gradient a backdrop, document an editor; a style's list replaces its
   family's). A page gets no shader for being a landing page: that is the AI look. Kinds the look's `avoid` list names
   bare ("gradients and glass") are never added unasked. A 3D scene is the page's one showpiece, so a backdrop the
   look adds is dropped when the brief asks for 3D. A kind the look added is filled only by its picks, in its order,
   and dropped when none run on the framework (glass on React Native).
   **Site type** (`sites.ts`: 3D, motion-led, media-led) is detected from its signals as whole words, at most one.
   It adds its `needs` whatever the look's motion rule and removes its `drops` from what the look added (a shader
   behind a 3D scene or a video); a kind the brief itself asks for stays. In its kinds its picks lead whatever the
   look, and score as the look's own so they are among the candidates: the look is how the page looks, the site
   type what it is built from.
3. **Empty pick lists are decisions**: `picks.background: []` means the look uses no library for it (web1, retro-os,
   flat design...), so plans neither add nor fill it; glassmorphism's `glass: []` prints "plain CSS". A brief that asks
   for the kind in words other than the look's own ("like Linear with a shader hero") still gets one.
4. **One stack.** Each slot ranks with the base kit in mind: +2 for pairing with it (`pairsWith` either way), −6
   for another kit's ecosystem (a `shadcn@` registry install under Mantine). Libraries built for the slot lead unless
   they are off-kit; among them, one whose tagline names what the brief asked for ("confetti") leads the look's
   general pick. When the base kit `alsoCovers` the slot, ships the thing asked for (its tagline, use cases or parts
   name it) and no specialist pairs with it, the base kit takes it (Mantine's notifications for toasts, not Sonner;
   canvas-confetti for confetti). When nothing curated of the kind runs on the framework, the base kit's part is named
   (panelui's BottomSheet on React Native); when something does but none fits the job, nothing is. Unforced, the top
   three ranked kits each get a full plan and the highest total wins, so a chat app gets shadcn/ui with AI Elements,
   not Astryx's built-in chat.
5. **Several jobs in one kind.** Each phrase that asked for a kind ("carousel", "bottom sheet") belongs to the slot's
   pick when the pick names it, else to the first library of the kind that names it (`pick` on the phrase alone, under
   the same look and base), which gets its own line: a product page with a size-guide drawer gets embla-carousel and
   vaul, a typewriter headline beside rolling prices use-scramble and number-flow. A phrase nothing names stays with
   the slot's pick, so one job is never split. Extra jobs do not count toward choosing the base kit.
6. **Framework** is read from the brief with its negations cut out ("React, not Angular" is React), else React,
   flagged as assumed. "Solid" names SolidJS only as `solidjs`, `solid-js` or `solid start`. Installs come from
   `installWith[base kit]` (BlockNote on shadcn/ui), then `installFor[framework]` (vue-sonner), then `install`;
   `install` in `format.ts` is the one resolver the MCP answer and the site's plan both use.

Plan lines give the use case a library was picked for in place of its tagline (`get` has the rest), and a price only
for mostly paid libraries. Each slot says why it is there: the brief's words it answers (`interaction (drawer) ->
vaul`), or the look or site type that needs it (`background (the Cyberpunk look needs it)`); builders skipped a
look's shader hero listed with no reason.
Every specialist (not the base kit or a default slot: icons, motion) carries its `usage`, unindented, when its
install is the default one: in the design eval, builders that got only an install command hand-wrote the part, and
those that read the usage installed it. The plan opens with "build with every line" and answers the reasons builders
gave for skipping (shadcn init "rewrites my config", a `<details>` "is enough for one accordion"), and closes the
picks with "done when every package above is imported where its part is". A judge-free hill climb (builds only, about
1¢ each) took the share of picks builders used from 46% to 98% on the design briefs, and 96% on six briefs it was
not tuned on.

Registry text is parsed once per Worker (`parsed` cache), at startup (`src/warm.ts`), so no request pays for it.

`src/engine.test.ts` pins the picks that matter: golden briefs across looks and frameworks, single jobs for `pick`,
site types, the rows the engine still gets wrong (`miss`), and a snapshot of every pick. When a change moves one, say
which and why in the PR.

## What the user said

`use` (from a user's reviews) puts a library first for its own kind, among real fits only: Sonner does not answer
"confetti", whoever uses it. A base kit is used as the base, never for a part a specialist does (shadcn/ui is not the chat
UI). It beats the look's own pick and the library's own note that it does not suit the base kit, and yields to a library,
kit or named look in the brief ("windows 95" is 98.css), and to a base kit whose ecosystem it would not install into.

## Known limits

Momentum is meant to break ties, but two libraries within 1.5 points are a tie in practice: a few pinned picks
flip when a rival trends. Those rows carry `sways` in the test.
