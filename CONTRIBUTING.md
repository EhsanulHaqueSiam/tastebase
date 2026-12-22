# Contributing

[Run tastebase locally](docs/operations/development.md). To report a wrong recommendation, include the exact input, the result and what you expected. For a site bug, include the steps to reproduce it.

## Check a library

Read the publisher's docs. Check the npm package, GitHub activity, licence and pricing. Try the documented API. Run copy-in commands in a disposable project and inspect the files and network requests, even for a dry run.

List a part as paid only if the free tier lacks it. Optional hosting and extra export formats alone do not make a library paid.

Check screenshots for missing images, cookie banners and loading screens. Make sure the logo is visible on black. Check the library page and the answer your agent gets.

Link to external resources without calling their services. Users connect integrations through their own accounts.

## Open a pull request

Use a [Conventional Commits](https://www.conventionalcommits.org/) title such as `feat(registry): add tanstack table`. Apply the `library` label to new entries.

Describe the problem, what changed and how you tested it. Explain any changes in ranking. Attach screenshots for visual changes. If you cannot refresh a stale [evaluation](evals/README.md), name the cases that still need attention.
