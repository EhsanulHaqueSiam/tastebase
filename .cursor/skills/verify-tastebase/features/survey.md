# Build a collection of hearts

Signed-out visitors can choose libraries from the taste survey or save one directly. Account-only actions should prompt them to sign in.

## Sub-features

- `survey-deck` accepts buttons, arrows and swipes.
- `survey-save` keeps liked libraries in the current browser.
- `card-save` saves one library and gates private actions.

## How to get to it (user POV)

- Start the survey on `/#taste`.
- Use Save on a `/browse` card. Open the related cards on `/browse/ark-ui` for folder and hide actions.

## Driving it with pnpm flows

Preconditions:

- Doctor passes. Use a fresh signed-out browser with an unfinished survey.

- **Choose.** Run `tastebase_record hearts pnpm flows local survey card-buttons`. Require both flow names at 390 and 1440. The survey starts at `#taste [data-start]`. Like, Skip, arrow keys and dragging should each advance “Cards done” by one.
- **Save.** Select “Save to my hearts” after finishing. Verify a nonempty `tastebase:saved` list through a read-only browser inspection. For a card, compare its `/browse/` id with the saved id. Capture the heart before and after, then reload the same profile and check that it persists.
- **Try private actions.** Choose the button whose name ends with “to a folder”, then Hide. Each opens a Sign in dialog that closes on Escape. Capture the dialog without entering credentials.

## Gotchas

The automated checks read browser storage before the tab closes. A reload proof needs the same browser profile. A missing survey or a previously completed deck fails the precondition. Never clear the user's browser data to make it appear.
