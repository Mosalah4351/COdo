<div align="center">

<img src="assets/codo-agent-logo.png" width="112" alt="COdo logo"/>

# COdo

**Spec in. Code out. Security built in.**

The terminal AI coding agent that plans from your spec, builds with a team of parallel agents,
and security-tests every change before you commit.

[![npm](https://img.shields.io/npm/v/codo-ai?color=7c3aed)](https://www.npmjs.com/package/codo-ai)
[![downloads](https://img.shields.io/npm/dw/codo-ai?color=22c55e)](https://www.npmjs.com/package/codo-ai)
[![stars](https://img.shields.io/github/stars/Mosalah4351/COdo?style=flat&color=eab308)](https://github.com/Mosalah4351/COdo/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/macOS%20%7C%20Linux%20%7C%20Windows-blue)

[Website](https://codo-ai.vercel.app/) · [Docs](https://codo-ai.vercel.app/docs) · [Issues](https://github.com/Mosalah4351/COdo/issues)

<img src="docs/demo.gif" alt="COdo terminal walkthrough: Compose agent, drawer palette, workflow select, questions, Sensei advice, sub-agents, judge" width="780"/>

<sub>Scripted walkthrough of the real COdo interface with a mock model (labels and numbers are illustrative).</sub>

</div>

## Try it

```bash
npx codo-ai          # no install
# or
npm install -g codo-ai
cd your-project && codo
```

Then run `/connect` and pick a provider. Any API key works (Anthropic, OpenAI, Google, NVIDIA free tier, OpenRouter, Ollama), or use your Copilot / ChatGPT subscription, or a free [OpenCode Zen](https://opencode.ai/zen) key. Needs Node 18+ or Bun.

## A new interface: DOCK

<table>
<tr>
<td width="50%"><img src="docs/drawer.png" alt="Command palette as a right-side drawer" /></td>
<td width="50%"><img src="docs/dock.png" alt="DOCK panels: goal, changes, tools" /></td>
</tr>
<tr>
<td><sub><b>Drawer palette.</b> <code>ctrl+p</code> or the <code>menu</code> chip in the top-right corner opens a filterable drawer with a detail box.</sub></td>
<td><sub><b>DOCK panels.</b> Goal, changes and tools stay visible while agents work, with the judge verdict on the goal.</sub></td>
</tr>
</table>

<sub>Screens from the scripted walkthrough above (mock model, illustrative output).</sub>

## Why COdo

Most AI coding tools are a chat box. COdo is a working loop: plan, build, secure, ship.

| | |
|---|---|
| **Spec-driven planning** | Pick a workflow (`/workflow`): GSD, spec-first, or vibemode. Plan and progress live in state files, so a context reset never costs you work. |
| **Parallel agents** | `/compose` splits a big task into a DAG and runs planner, builder, security engineer and test engineer in parallel waves. |
| **Sec-Test** | Six security personas threat-model your design before code exists, audit every diff, and hand back findings with ID, severity, evidence and a working fix. |
| **Goals with a judge** | `/goal "coverage > 80%, zero HIGH CVEs"`. A separate judge model decides if it is met. The builder never grades its own work. |
| **Beyond code** | 40+ built-in skills: deep research, docx, xlsx, pptx, pdf, even MP4 video. `/scraper` asks permission first and respects robots.txt. |
| **Any model** | 75+ providers, free to start. Bring your own key or subscription. |

## A 60-second walkthrough (example output)

*Illustrative example of the flow, not a recorded run.*

```text
$ codo
> /workflow gsd
> Build the API described in SPEC.md
  planner   -> phases + acceptance checks
  /compose  -> builder, test-engineer, sec-test run in parallel
  sec-test  -> 2 findings (1 HIGH), patches attached
> /goal "all tests pass, no HIGH findings"
  judge     -> goal met
```

Press `tab` to switch agents, `ctrl+p` for the command palette, `/skills` to see all skills.

## COdo vs. the rest

| | COdo | Typical AI CLI |
|---|---|---|
| Starts from a spec and a plan | Yes | Usually a prompt |
| Security review of every diff | Built in (Sec-Test) | Plugin or none |
| Independent judge for "done" | `/goal` | Self-reported |
| Parallel specialist agents | `/compose` | Single agent |
| Docs, decks, spreadsheets | Built-in skills | No |
| Providers | 75+ | Varies |

## Also included

Themeable TUI (35+ themes), desktop app, VS Code extension, LSP auto-loading, MCP support, parallel sessions, shareable session links.

## Contributing

PRs welcome on `main`, conventional commits. Good first issues are labeled. Found a vulnerability? Email `mosalah4351@gmail.com` with a proof of concept instead of opening a public issue.

## Credits

COdo started from [OpenCode](https://github.com/anomalyco/opencode) (MIT) and has grown into its own project. Some core engine components are still derived from OpenCode; see [NOTICES.md](NOTICES.md) for the license and attribution.

<div align="center">

**If COdo saves you time, a star helps other developers find it.**

</div>
