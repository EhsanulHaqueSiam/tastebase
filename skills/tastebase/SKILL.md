---
name: tastebase
description: Use for UI design, components, animation, typography and font choices. Skip copy-only edits, spelling fixes and backend work. Read the project's design and choose what to reuse, install or build. Save explicit library preferences with reasons when the user asks.
---

# tastebase

Skill version 86b1a97.

List what people need to do on the screen. Use the `tastebase` MCP server to find libraries that fit those tasks and the project's look. For wording changes, edit the text directly and skip the tools.

## Design a screen

1. **Choose a reference.** Start with the user's screenshot, app or URL. If they gave none, use the first connected service below.
   - For Mobbin MCP, follow the official `best-practices` skill first and `search` before every search call.
   - For Refero MCP, follow the Refero Skill.
   - Inspo MCP is free.

   If none is connected, use the look's `references` and the free galleries in `get references`. Refero Styles and Devault include real sites' DESIGN.md files. Give the user one line on how to connect a service. Mobbin Pro uses `claude plugin marketplace add mobbin/skills && claude plugin install mobbin@mobbin`. Refero charges for MCP access but offers a free skill via `npx skills add https://github.com/referodesign/refero_skill --skill refero-design`. Install Inspo with `npx -y inspo-mcp install`.

   For motion in a site, app or video, also choose an example from [Prompt Motion](https://prompt-motion.com). Adapt its prompt or skill to the project's motion library and look. For a live reference, use `capture` if available. The local CLI runs it in Chrome. Match the site's colours, fonts, sizes, radii, shadows, spacing and CSS variables with your own content. Name your references and keep the images or videos for review.

2. **Identify the look.** Check the brief, DESIGN.md, package.json, components.json, imports and CSS. Hard edges, heavy type, black outlines and bright accents suggest neo-brutalism. If the user wants a playful confirmation, keep the form's kit and type. Use `get looks` to list look IDs by family and `get <look>` for rules, references and differences from similar looks. If the project and brief name no look, work out who the screen is for and pass `feel` to `plan` with two to four words, such as "gentle, hopeful" for bereaved parents. Tell the user which look it chose. Use the `palette` line it returns in place of the look's own colours, unless the project has some.

3. **Choose the tool.** For a whole page or app, call `plan` once. Include the user's words, such as "like Resend", "3D" or "no animation". Pass `look` only to override detection. Name the existing kit in the brief, even if tastebase doesn't list it. For one part, call `pick` with the job and look. Try "copy button that confirms", "bottom sheet" or "animated price". If no library fits, check whether the answer names a part in the kit. Pass `framework` for projects outside React.

4. **Check coverage.** Compare the plan with every task in the brief. Reuse project controls and native HTML where they fit. Respect dependency limits. A static page may need no installs. For missing behaviour such as notifications, dates or gestures, use the recommended specialist. If the editor is offline, import the packages and give the build machine the install commands. Use the plan's references and examples. Fetch details only for an API you still need. If the plan missed a job, call `pick` once with that action and the project's kit. Explain any custom work.

5. **Verify the install.** Match the package manager to the lockfile. Use pnpm for pnpm-lock.yaml. Check that the command installs the exact part for the project's framework and preset. Initialise a fresh shadcn app once before adding parts. Never reinitialise an existing kit. Check components.json and local triggers before choosing Radix `asChild` or Base UI `render`. Preserve the component's behaviour and apply the project's radius, type, colour and spacing tokens.

6. **Adapt the reference.** Apply one detail to a specific element, such as a perforated edge on a ticket receipt. Keep the rest legible. If the brief leaves the layout open, consider two compositions with different hierarchies or interactions. Choose the one that best supports the task. Draw custom shapes and artwork locally. Share a component when other screens need its states and keyboard behaviour. Start a library only when other teams or screens use it regularly and someone owns accessibility, tokens, releases and docs.

7. **Check each screen.** Compare screenshots at desktop width and around 390px with the references. Fix each problem on the checklist below. The look's rules take precedence except for item 1.

8. **Review the result.** Use the `council` skill with three reviewers on different models if available. Otherwise ask one fresh subagent who didn't build the screen. If neither option is available, review it yourself. Each reviewer scores the work out of 10 and names specific fixes. Apply fixes that serve the brief, capture again and repeat until every score reaches 9.5. Keep the scope unchanged.
   - For screens, send one PNG showing every screen at both widths, the reference images and the checklist.
   - For motion, record each interaction. Send six to eight timed frames per transition or describe what moves, its starting point, duration, easing and exit. Include the reference videos and the `emil-design-eng` skill if available. Otherwise use the motion check below.

## Screen checklist

1. Every requested action works. The first screen shows the main content. Text meets 4.5:1 contrast, headlines fit at 390px without splitting words and the specified fonts load.
2. Give the main task the most space and contrast. Keep one primary button. Use secondary buttons or links for other actions.
3. Space elements in steps of 4 or 8px. Leave more space between groups than between related items.
4. Use one or two fonts and few sizes per card. Establish hierarchy with weight and colour before changing size. Keep lines short and tighten heading tracking slightly.
5. Use tinted neutrals for most of the screen. Reserve one accent for the primary action, focus and links.
6. Use real names, prices and figures. Ask for missing content. Never invent testimonials or statistics.
7. Use one radius scale. Subtract the padding from the outer radius for nested corners. Use subtle 1px borders and soft layered shadows. Align icons with text. Set one size and stroke in the icon library's provider.
8. Start motion where the user acted. Open a menu from its button, stack toasts as they slide in from the edge and let a sheet follow the finger. Use short ease-out transitions. Close faster than you open.
9. Check for empty halves and uneven columns on desktop. On mobile, make every tap target at least 44px, including checkboxes and icon buttons.

## Change an existing screen

Read `get <look>` again. Keep the existing plan. For a new part, call `pick` with the job and the project's kit. Interpret requests like "more premium" or "more playful" within the look's type, colour and motion rules. If the user wants a different direction, name the neighbouring look you chose from `vs`. Repeat the screen checks.

## Find resources and save preferences

For a font question, call `get fonts`. Other categories include `references`, `finds` for individual motion and interface examples, `portfolios`, `colour`, `assets`, `agent-tools` and `directories`. Add a `query` to narrow the results. Call `trending` for recent changes in popularity.

Use `taste` only for explicit preferences that apply across projects. Choose `use` for a favourite library, `depends` for a condition, `hide` for a rejection and `off-look` with a look ID for a clash. Include a short reason without private details. Keep one-off choices and project rules local. Never claim a save without an agent key.

## Rules

- Keep the project's kit, icon set and motion library. Fill only the gaps. Use one component kit per app. Never mix shadcn/ui with Mantine or HeroUI.
- Limit each page to one prominent effect, such as a shader, animated background or text effect.
- Follow the look's `type`, `colour`, `motion` and `avoid` rules. For 3D, motion-led and media-led pages, the `site:` rules take priority on motion.
- Read each `careful:` note before choosing a library. It identifies a poor fit.
- Pause continuous animations, including shaders and particles, offscreen and under `prefers-reduced-motion`.

If the tools are missing, follow https://tastebase.design/llms.txt to set them up.
