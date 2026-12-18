# Changelog

Release notes for COdo, newest first. COdo is a terminal AI coding agent: you give it a spec, it plans, builds
with parallel agents, and security-tests the change before you commit. It is built on the OpenCode V2 codebase
(MIT); see NOTICES.md.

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
