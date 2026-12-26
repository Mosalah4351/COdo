<div align="center">

<img src="https://raw.githubusercontent.com/Mosalah4351/COdo/main/assets/codo-agent-logo.png" width="96" alt="COdo logo"/>

# COdo

**Spec in. Code out. Security built in.**

A terminal AI coding agent that plans from your spec, builds with parallel agents, and security-tests every change before you commit. The same agent runs in your browser.

[![npm](https://img.shields.io/npm/v/codo-ai?color=7c3aed)](https://www.npmjs.com/package/codo-ai)
[![downloads](https://img.shields.io/npm/dw/codo-ai?color=22c55e)](https://www.npmjs.com/package/codo-ai)
[![stars](https://img.shields.io/github/stars/Mosalah4351/COdo?style=flat&color=eab308)](https://github.com/Mosalah4351/COdo/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/macOS%20%7C%20Linux%20%7C%20Windows-blue)

```bash
npx codo-ai
```

<img src="docs/demo.gif" alt="COdo terminal walkthrough: Compose agent, command palette, workflow select, questions, Sensei advice, sub-agents, judge" width="780"/>

[Website](https://codo-ai.vercel.app/) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/Mosalah4351/COdo/issues)

</div>

## Install in 10 seconds

```bash
npx codo-ai                      # try it, no install
# or
npm install -g codo-ai
cd your-project && codo
```

Then just type. The default provider is a free one, so the first session runs with no key and no account. Run `/connect` when you want a stronger model or your own provider: any API key works (Anthropic, OpenAI, Google, NVIDIA free tier, OpenRouter, Ollama), or use your Copilot / ChatGPT subscription, or a free [OpenCode Zen](https://opencode.ai/zen) key. Needs Node.js 18 or newer.

## In the terminal

<img src="docs/terminal.png" alt="COdo in a terminal: the logo, the prompt, the status line and the keyboard hints" width="820"/>

Type what you want and press enter. `/` lists the commands, `shift+tab` cycles agents, `ctrl+p` opens the command palette, and the `menu` chip in the corner does the same. `/skills` lists the skills, `/connect` adds a provider.

Once a session starts, the DOCK sits above the prompt: **GOAL** shows the goal and what the judge said, **CHANGES** shows the files the session touched, **TOOLS** shows the MCP servers and the permission switches.

## In the browser

```bash
codo web                          # serve the web UI
codo web --port 4096              # or pick the port
```

It prints the address and a password. Open the address and paste the password, or run `codo pair` for a one-time link instead.

<img src="docs/web.png" alt="COdo in the browser: the session list on the left, the GOAL, CHANGES and TOOLS cards, and the composer" width="820"/>

The same engine and the same sessions as the terminal. The session list on the left belongs to the project directory, the conversation sits in the middle, and the deck under the composer is the terminal's DOCK: GOAL, CHANGES and TOOLS. Start a session in one surface and it is in the other.

## The desktop app

The Electron shell of the same UI lives in `packages/desktop`. It is not part of the npm package: no installer is published, nothing is signed, and it still builds under the upstream app identifier. Until there is a release, the only way to run it is from a checkout:

```bash
bun install
bun run dev:desktop
```

## Why COdo

Most AI coding tools are a chat box. COdo is a working loop: plan, build, secure, ship.

| Feature | What it does |
|---|---|
| **Spec-driven planning** | Pick a workflow (`/workflow`): GSD, spec-first, or vibemode. Plan and progress live in state files, so a context reset never costs you work. |
| **Parallel agents** | `/compose` splits a big task into a DAG and runs planner, builder, security engineer and test engineer in parallel waves. |
| **Sec-Test** | Six security personas threat-model your design before code exists, audit every diff, and hand back findings with ID, severity, evidence and a working fix. |
| **Goals with a judge** | `/smart-judge "coverage > 80%, zero HIGH CVEs"`. A separate judge decides if it is met. The builder never grades its own work. |
| **Sensei** | A senior advisor agent the orchestrator can ask before it commits to a plan. |
| **Beyond code** | 40+ built-in skills: deep research, docx, xlsx, pptx, pdf, even MP4 video. Scraping asks before it fetches, including whether to honor robots.txt. |
| **Any model** | 75+ providers, free to start. Bring your own key or subscription. |

## What a session looks like (example output)

```text
$ codo
> /workflow gsd
> Build the API described in SPEC.md
  planner   -> phases + acceptance checks
  /compose  -> builder, test-engineer, sec-test run in parallel
  sec-test  -> 2 findings (1 HIGH), patches attached
> /smart-judge "all tests pass, no HIGH findings"
  judge     -> judge met
```

## COdo vs. the rest

| | COdo | Typical AI CLI |
|---|---|---|
| Starts from a spec and a plan | Yes | Usually a prompt |
| Security review of every diff | Built in (Sec-Test) | Plugin or none |
| Independent judge for "done" | `/smart-judge` | Self-reported |
| Parallel specialist agents | `/compose` | Single agent |
| Docs, decks, spreadsheets | Built-in skills | No |
| Providers | 75+ | Varies |

## Also included

Themeable TUI (35+ themes), MCP servers, parallel sessions in tabs (`ctrl+tab`), session export and import, a `codo.json` config file, and the same UI in the browser.

## Honest notes

- COdo is a young project. Expect rough edges, and please open an issue when you hit one.
- Sec-Test is an AI review that catches issues early. It does not replace a human security audit.
- The free default is there so you can try it. For real work, bring your own model: a key, a subscription, or a stronger provider.
- The desktop app is a preview built from a checkout, not a shipped release.

## Contributing

PRs welcome on `main`, conventional commits. Good first issues are labeled. Found a vulnerability? Email `mosalah4351@gmail.com` with a proof of concept instead of opening a public issue.

## Credits

COdo started from [OpenCode](https://github.com/anomalyco/opencode) (MIT) and has grown into its own project. Some core engine components are still derived from OpenCode; see [NOTICES.md](NOTICES.md) for the license and attribution.

<div align="center">

**If COdo saves you time, a star helps other developers find it.**

[Star on GitHub](https://github.com/Mosalah4351/COdo) · [Report an issue](https://github.com/Mosalah4351/COdo/issues) · [npm](https://www.npmjs.com/package/codo-ai)

</div>
