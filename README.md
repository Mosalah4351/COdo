<div align="center">

<img src="assets/codo-agent-logo.png" width="96" alt="COdo logo"/>

# COdo

### Give it a spec. Get tested, security-reviewed code.

A terminal AI coding agent that plans from your spec, builds with parallel agents, and security-tests every change before you commit.

[![npm](https://img.shields.io/npm/v/codo-ai?color=7c3aed)](https://www.npmjs.com/package/codo-ai)
[![downloads](https://img.shields.io/npm/dw/codo-ai?color=22c55e)](https://www.npmjs.com/package/codo-ai)
[![stars](https://img.shields.io/github/stars/Mosalah4351/COdo?style=flat&color=eab308)](https://github.com/Mosalah4351/COdo/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/macOS%20%7C%20Linux%20%7C%20Windows-blue)

```bash
npx codo-ai
```

<img src="docs/demo.gif" alt="COdo terminal walkthrough: Compose agent, command palette, workflow select, questions, Sensei advice, sub-agents, judge" width="780"/>

<sub>Scripted walkthrough of the real COdo interface with a mock model (labels and numbers are illustrative).</sub>

[Website](https://codo-ai.vercel.app/) · [Docs](https://codo-ai.vercel.app/docs) · [Issues](https://github.com/Mosalah4351/COdo/issues)

</div>

## Install in 10 seconds

```bash
npx codo-ai                      # try it, no install
# or
npm install -g codo-ai
cd your-project && codo
```

Then run `/connect` and pick a provider. Any API key works (Anthropic, OpenAI, Google, NVIDIA free tier, OpenRouter, Ollama), or use your Copilot / ChatGPT subscription, or a free [OpenCode Zen](https://opencode.ai/zen) key. Needs Node 18+ or Bun.

## Web UI

The same engine with a full graphical interface. Sessions, parallel agents, the composer, providers, themes, extensions and preferences all live in the browser view.

<img src="docs/web/home.png" alt="COdo web UI home screen with the session list and the COdo wordmark" width="780"/>

<img src="docs/web/preferences.jpg" alt="COdo web UI preferences: interface layout, language, default environment, permissions" width="780"/>

Both screenshots are of the current build, not mockups. Run it yourself with `bun run dev:web` in the repo.

## Desktop apps

The Electron build of that same interface. Each platform is packaged by CI into an installer:

| Platform | Format | Artifact name |
|---|---|---|
| Windows x64 | NSIS installer | `codo-desktop-win-x64.exe` |
| macOS Apple Silicon | dmg (arm64) | `codo-desktop-mac-arm64.dmg` |
| Linux x64 | AppImage and deb | `codo-desktop-linux-x86_64.AppImage`, `codo-desktop-linux-amd64.deb` |

**Where they are today:** they are CI build artifacts, not a release. There is no download page and no signed build yet, and nothing is auto-updated. If you want one, open an issue and we will hand you the current build for your platform.

**They are unsigned, so your OS will warn you:**

- **macOS, Sequoia 15 and later:** the build is not signed with an Apple Developer ID and not notarized, so Gatekeeper blocks the first launch. Try to open the app once, then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**, and confirm. macOS saves the app as an exception, so later launches work normally. This is the route Apple documents today: [Safely open apps on your Mac](https://support.apple.com/en-us/102445).
- **macOS, older releases:** right-click (or Control-click) the app, choose **Open**, then confirm.
- **Windows:** SmartScreen says "Windows protected your PC". Choose More info, then Run anyway.
- **Linux:** `chmod +x COdo-*.AppImage && ./COdo-*.AppImage`, or `sudo dpkg -i codo-desktop-linux-amd64.deb`.

Only override these warnings for software you trust. Neither Apple nor Microsoft has checked an unsigned build, and an unsigned build can be altered without any signature breaking. As a last resort on macOS, if Gatekeeper still refuses after Open Anyway: `xattr -d com.apple.quarantine /Applications/COdo.app`. Apple does not document that command, so try the System Settings route first.

You can also build it yourself: `bun run dev:desktop` to run it, `bun run --cwd packages/desktop build` to produce the app.

## Code signing policy

Free code signing provided by SignPath.io, certificate by SignPath Foundation.

Windows builds of the COdo desktop app are signed through SignPath Foundation. The signed installer is the one published on the release page; CI artifacts built from a branch stay unsigned. The first signed release is the first published release, so until that release exists the artifacts above are unsigned.

**Team roles and members**

- Committers and reviewers: Mohamed Salah, [repository owner](https://github.com/Mosalah4351)
- Approvers: Mohamed Salah, [repository owner](https://github.com/Mosalah4351)

COdo is maintained by one person, so the same person holds both roles. Changes from anyone else arrive as pull requests and are reviewed before merge, and every signing request is approved by the owner.

**Privacy**

See [PRIVACY.md](PRIVACY.md). This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

## Why COdo

Most AI coding tools are a chat box. COdo is a working loop: plan, build, secure, ship.

| Feature | What it does |
|---|---|
| **Spec-driven planning** | Pick a workflow (`/workflow`): GSD, spec-first, or vibemode. Plan and progress live in state files, so a context reset never costs you work. |
| **Parallel agents** | `/compose` splits a big task into a DAG and runs planner, builder, security engineer and test engineer in parallel waves. |
| **Sec-Test** | Six security personas threat-model your design before code exists, audit every diff, and hand back findings with ID, severity, evidence and a working fix. |
| **Goals with a judge** | `/smart-judge "coverage > 80%, zero HIGH CVEs"`. A separate judge decides if it is met. The builder never grades its own work. |
| **Sensei** | A senior advisor agent the orchestrator can ask before it commits to a plan. |
| **Beyond code** | 40+ built-in skills: deep research, docx, xlsx, pptx, pdf, even MP4 video. `/scraper` asks permission first and respects robots.txt. |
| **Any model** | 75+ providers, free to start. Bring your own key or subscription. |

## What a session looks like (example output)

*Illustrative example of the flow, not a recorded run.*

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

Press `tab` to switch agents, `ctrl+p` for the command palette (or click the `menu` chip, top right), `/skills` to see all skills.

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

Themeable TUI (35+ themes), desktop app, VS Code extension, LSP auto-loading, MCP support, parallel sessions, shareable session links.

## Honest notes

- COdo is a young project. Expect rough edges, and please open an issue when you hit one.
- Sec-Test is an AI review that catches issues early. It does not replace a human security audit.
- You bring the model: COdo needs a provider key, a subscription, or a free tier.

## Contributing

PRs welcome on `main`, conventional commits. Good first issues are labeled. Found a vulnerability? Email `mosalah4351@gmail.com` with a proof of concept instead of opening a public issue.

## Credits

COdo started from [OpenCode](https://github.com/anomalyco/opencode) (MIT) and has grown into its own project. Some core engine components are still derived from OpenCode; see [NOTICES.md](NOTICES.md) for the license and attribution.

<div align="center">

**If COdo saves you time, a star helps other developers find it.**

[Star on GitHub](https://github.com/Mosalah4351/COdo) · [Report an issue](https://github.com/Mosalah4351/COdo/issues) · [npm](https://www.npmjs.com/package/codo-ai)

</div>
