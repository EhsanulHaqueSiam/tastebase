# Tastebase verification map

Run [the suite](../SKILL.md) with `pnpm verify`. For individual checks, follow the manual launch and recorder instructions first. These recipes assume the default verification ports, a fresh account and a fresh browser profile. Start a new run after changing account state. Never point `local` at a preview or production.

| Feature | User paths | Expected proof |
| --- | --- | --- |
| [Advice](advice.md) | Signed-out HTTP MCP, stdio CLI and JSON API | The CLI, HTTP and JSON agree on the React pick and the plan with no new dependencies |
| [Library details and trends](catalog.md) | Agent lookup, filtered weekly gains and the public stats feed | Correct library identity, framework and dated chart results |
| Published content | Run `tastebase_record published "$VERIFY" published` | The served skill matches the file and discovery digest. Setup commands and article metadata match the build. |
| [Browse and search](browse.md) | Desktop grid and sheet, phone detail page, search palette | Navigation, scroll and keyboard focus survive closing |
| [Survey and hearts](survey.md) | Home taste deck, directory cards and detail recommendations | Progress, local persistence and sign-in boundaries |
| [Stack and reviews](reviews.md) | Account tabs and a connected agent | A saved choice affects the next recommendation and appears in Activity |

Run every listed path before reporting full coverage. For a narrower check, name the paths you tested. Read the corresponding `.out`, `.err` and `.exit` files. Check every expected flow name and width. Report missing output, skipped checks, sign-in failures and missing test data separately. Capture UI evidence alongside the transcript. Update this index and its four-section recipes when routes, fixtures or controls change.
