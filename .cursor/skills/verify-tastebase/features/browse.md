# Find and inspect a library

Check that visitors can read a library entry and return to the same search results and scroll position.

## What to check

- `browse-palette` handles keyboard search, closing and immediate reopening.
- `browse-sheet` opens desktop details, follows related libraries and closes back to the grid.
- `browse-history` restores the list, query and scroll position.

## User steps

- Press Cmd+K on `/about` or choose Browse in the phone tab bar.
- Open a library link on `/browse`, follow a "Try these" link, or open `/browse/ark-ui` directly.
- Return to `/browse?q=react&sort=stars` with browser Back.

## Driving it with pnpm flows

Check that `doctor` passes and Chrome is available. Use a fresh signed-out profile.

- **Search.** Run `tastebase_record search pnpm flows local palette keyboard`. Require `palette` at 390 and 1440, plus `keyboard` at 1440. On desktop, reopening with Cmd+K focuses the command input. Escape returns keyboard focus. On a phone Browse opens the grid.
- **Read details.** Run `tastebase_record browse pnpm flows local sheet-layout sheet-close sheet-inside detail-panels phone-library browse-back`. Require every named flow, including `sheet-layout` at 1440 and 2560. Desktop shows a dialog named Library with a loaded detail page. Close, Escape, the backdrop and Back should restore the list. Check the related link and the direct detail page too.
- **Return.** Require `phone-library @390` and `browse-back` at both 390 and 1440. Capture the selected card and scroll position before opening it, the resulting path, and the restored query, sort and position after Back.

## What can go wrong

The phone opens a page instead of a sheet. The desktop detail is inside an iframe. A changed URL alone does not prove its contents loaded.
