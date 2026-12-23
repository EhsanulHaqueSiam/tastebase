# Teach a connected agent a library preference

A signed-in user can exclude a library, choose it again with a reason, and see the agent's request in Activity.

## What to check

- `reviews-stack` changes what the connected agent recommends.
- `reviews-reason` persists a condition and returns it with the next answer.
- `reviews-history` shows requests and supports Back between tabs.

## User steps

- Open `/account`, expand Sheets and choose a verdict on Vaul.
- Ask the connected agent for a bottom sheet.
- Open Activity and Reviews from the Account navigation.

## Driving it with pnpm flows

Check that `doctor` passes on a fresh launch. Local Tester uses React and minimal, has Activity enabled, and sees Vaul first for Sheets. No other tool may change this account during the flow.

- **Exclude.** Run `tastebase_record reviews pnpm flows local dashboard`. Require `dashboard @1440` and `dashboard @390`. In the Sheets row choose Never in "Verdict on Vaul". Vaul should disappear from the row and from a new keyed MCP pick.
- **Restore.** Enter `slow` in "Reason for Vaul" and press Enter. The flow checks the review through a separate account read. Choose Use and verify the next bottom-sheet pick leads with Vaul and the saved reason. Press Use again and confirm removal through another account read.
- **Read history.** Activity must contain "bottom sheet". Reviews must expose "Find a library to review". Back returns to Activity. Record the tab sequence and the saved review at both widths.

Run `tastebase_record account pnpm flows local signed-in` to check the Base UI card on the Ark UI page. The test saves the library, creates a folder, hides the library and uses a new agent key for an MCP request. It checks the account after each change.

## What can go wrong

Only the literal `local` target supplies the disposable cookie and agent key. The test signs in with them and operates the dashboard controls. It does not exercise OAuth. The seed has a retro-only Vaul exclusion. A global review replaces that exclusion, so clearing the review does not restore the original fixture. Discard this instance after the flow. Never use a personal account.
