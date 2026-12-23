# tastebase

[tastebase](https://tastebase.design) helps you and your coding agent choose UI libraries. Each entry explains when to use the library, when to skip it and which looks it suits.

## Connect your agent

Paste this request into Claude Code, Codex or Cursor.

```text
Set up tastebase from https://tastebase.design/llms.txt
```

Your agent follows the [setup instructions](https://tastebase.design/llms.txt) for its client. All three clients can use the hosted MCP server. Claude Code and Codex also install the skill.

Describe the page or component you need. Include your framework, existing kit and any limits on new dependencies. The agent can reuse project or native controls, install missing parts and explain what you need to build yourself.

| Tool | What to ask for | What you get | Typical cost |
| --- | --- | --- | --- |
| `plan` | A page, such as an iOS-style habit tracker with charts | Design rules, a recommendation for each task and any install commands | ~820 tokens |
| `pick` | One task, such as a copy button that confirms the action | Up to three choices with reasons and caveats | ~160 tokens |
| `get` | A library ID like `vaul` or a look ID like `apple` | Library usage, adoption and alternatives, or design rules for a look | ~400 tokens |
| `trending` | Optional filters for category, framework or trend | Weekly GitHub star gains and whether growth is rising, steady or fading | ~250 tokens |
| `taste` | A preference for a library like `sonner` or a part like `kokonut-ui/pull-cord` | Your connected agent saves the choice to your account | ~30 tokens |

Use `use`, `depends` or `like` for a library. To exclude a library or part, choose `hide` everywhere or `off-look` for one look. Use `undo` to clear your choice.

The libraries belong to their authors. We write the recommendations.

## Contribute

[Set up a local checkout](docs/operations/development.md) and read the [contribution guide](CONTRIBUTING.md). See how to [test recommendations](evals/README.md) and [deploy a release](docs/operations/deploy.md).
