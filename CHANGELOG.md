# Changelog

Release notes for COdo, newest first. COdo is a terminal AI coding agent: you give it a spec, it plans, builds
with parallel agents, and security-tests the change before you commit. It is built on the OpenCode V2 codebase
(MIT); see NOTICES.md.

## v3.2.0 — 2026-12-26

### COdo can now hear you

- **A question, once, on first run.** COdo asks whether it may send one anonymous ping a day: the version, your OS, and the agent and model names in use. Never your prompts, your code, file paths or repository names. Answer once and every surface remembers it; `codo telemetry off` turns it off at any time.
- **Feedback where you are working.** After five finished tasks, and then at most once every three days you actually use COdo, it offers one small question: a rating, one line on what would make COdo better, which orchestrator works best for you (sec-test, business, scrape or compose), and whether you used spec-driven development and which workflow. Every question after the rating is optional, and "Not now" keeps it quiet for a month.
- **It says what happened.** Both the terminal and the web confirm with "Thanks for your feedback", and say plainly when it could not be sent.

### `codo web` is one word now

- Typing **`codo web`** starts the server and opens the browser on the app, already connected. No address to copy, no password to type. (`CODO_NO_OPEN=1` keeps the old behaviour, and it stays quiet when there is no browser.)

### Two new commands

- **`/quality`** runs your repository's own gates over what this session changed: typecheck, lint, tests, build, in the order your package scripts define them. It reports pass, fail with the first error, or not available, then names the defects the gates do not catch. It never edits anything.
- **`/hygiene`** reads the same change set for what should not ship: debug prints, TODO markers this change added, stray files, secrets, conflict markers, formatting drift.

### The deck

- **The GOAL card opens the goal.** Click it to set, replace or clear the goal, and it writes the same goal the `/goal` command does. The judge row still opens its history.
- **Changed files open where you expect.** A file in the CHANGES card opens that file in the review panel.

### Bringing your history across

- **`codo sessions import`** brings another install's sessions into this one, with counts and reasons, keeping the directory each session was written in.

### Custom providers, fixed and proven

- Adding a custom OpenAI-compatible provider now saves the key it is given, adds models one at a time as removable rows, and the saved provider survives a restart. A rejected key shows the provider's own message ("invalid api key") instead of a generic failure, and the right key works immediately.

### The web, closer to the terminal

- **@ files in the composer**: type @, pick a file, and the model reads it.
- **Sessions started in the terminal show up in `codo web`** in the same directory, with their prompts and replies.
- **A session link to a server this window does not have** now says so with a way home, instead of a crash page.
- **Notices sit where they belong**: the update notice is out of the conversation and off the composer, and a group of restart notices shows its lines instead of a bare "Updates" heading.
- **The free provider reads OpenCode**, not COdo, everywhere it is named.

### Layout and terminal polish

- Chat keeps a readable width; the sessions pane gives way first, then the chat shrinks, then the review pane goes under its measured floor.
- The session tab strip ends titles on an ellipsis, never shrinks a tab below a readable width, and shows how many tabs it could not fit.
- The dock cards fit their measured width, the sidebar prints the directory once, and the key hints print once.

## v3.1.5 — 2026-12-18

### Highlights

- **`codo` runs without install scripts**: The command is now a small launcher that finds the platform binary at run time and starts it, so an install that skips install scripts gives a working `codo` instead of a placeholder. Nothing has to be allowed to run for it to work.
- **One caret per section**: SESSION, CONTEXT, MCP, TODO and CHANGES each drew two carets side by side. Each has one now, and collapsing SESSION hides the session under it rather than leaving its title behind.
- **/update says what actually happened**: When you are already on the latest version it says so and that nothing was installed, instead of "Update successful"; a failed check or a failed install says it failed.
- **Release notes show up**: What's new reads the GitHub release for the version, with the changelog that ships beside the binary as the fallback.

## v3.1.4 — 2026-12-18

### Highlights

- **The agents load again**: Every published build showed `codo.agents` as failed in the plugins panel, because the plugin went looking for its prompt files inside the binary. Compose, Sec-Test, Business and Scrape are back, and so are the security and research personas they dispatch.
- **Install checked from scratch**: A clean `npm install -g codo-ai` on stock npm, with install scripts left on, replaces the placeholder with the real binary and `codo --version` answers.
- **A clear message when scripts are off**: With install scripts disabled the placeholder still prints that the postinstall did not run and what to do about it, instead of failing silently.

## v3.1.3 — 2026-12-18

### Highlights

- **The name you read says COdo**: Help descriptions, error messages, permission prompts, the update screen and the sign-in result page no longer carry the upstream product name.
- **Pairing shows the real command**: The remote-pairing warning used to print a command that does not exist here. It now says `codo pair`.
- **What's New is ours**: The What's New dialog and the changelog the app reads now come from this file, so release notes describe COdo rather than the project we started from.
- **Clearer failures**: When the background service, the API or a machine worker is not ready, the message says what is unavailable and what to update instead of naming another product.
- **Sign-in tells you what happened**: The page you land on after connecting a provider now says whether COdo connected, failed, and what to do next.

### Also

- The Claude harness runtime line and its three error messages name COdo, so the model quotes the right product back to you.
- Developer-only storybook text still carries the upstream name; no user reaches it.
- Provider names that are real third-party services (OpenCode Go and OpenCode Console) are unchanged: they are not our copy.

## v3.1.2 — 2026-12-18

### Highlights

- **A real npm listing**: The package page had no description and no keywords, so npm showed an HTML tag where the description goes. It now carries the product line and eighteen tags.
- **A logo that loads**: The README's logo used a repository-relative path, which npm cannot resolve. It points at an absolute URL now.

## v3.1.1 — 2026-12-18

### Highlights

- **The README ships**: The npm package was assembled without a README, so the package page was blank. The wrapper now carries it.

## v3.1.0 — 2026-12-18

### Highlights

- **COdo on npm**: `npm install -g codo-ai` installs the launcher, which resolves one of twelve platform packages for macOS, Linux and Windows, on arm64 and x64, glibc and musl.
- **The launch screen is COdo**: The block wordmark, the line "spec in, code out", and the version in the corner.
- **Skills travel with the binary**: 120 skills, 17 of them business skills, are embedded in the CLI and served from the running install.
- **Update copy is ours**: The updater's user-facing text says COdo throughout.
