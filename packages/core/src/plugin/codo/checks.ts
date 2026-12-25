export * as ChecksPlugin from "./checks.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"

/**
 * The two checks he used in 2.23.16, `/quality` and `/hygiene`. Both are read-only reviews of what the session is
 * about to ship: the quality check runs the repository's own gates, the hygiene check reads the change set for the
 * things a reviewer would catch by hand. Each posts one instruction into the session, so the work happens where the
 * diff is and the report lands in the transcript instead of in a second surface.
 */
const QUALITY = `Quality check. Work only on what this session changed.

1. Read the change set first: git status and git diff against the base branch. Do not touch files you did not change.
2. Run the repository's own gates, in the order its package scripts define them: typecheck, lint, tests, build. Use the
   scripts that exist; skip a gate the repository does not define and say so.
3. Do not edit, fix, format or commit anything. This is a review, not a repair.

Report one line per gate: pass, fail with the first error line and the file it names, or not available. Then list the
defects the gates do not catch but that matter for this change, ordered by severity, each with file and line. Finish
with the single most important thing to fix. If everything passes, say that plainly and stop.`

const HYGIENE = `Hygiene check. Work only on what this session changed.

Read the change set first (git status, git diff), then look for what should not ship:
- debug leftovers: prints, console logs, temporary instrumentation, commented-out code
- markers added by this change: TODO, FIXME, XXX, HACK
- stray files: build output, caches, editor files, scratch notes, anything not meant to be committed
- secrets: tokens, keys, passwords, connection strings, personal data in fixtures
- merge-conflict markers, and formatting that disagrees with the repository's own configuration

Do not edit, fix or commit anything. Report each finding as file:line with one sentence on why it matters, ordered by
severity. If the change set is clean, say "Hygiene check: clean" and stop.`

export const Plugin = define({
  id: "codo.checks",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.command.transform((editor) => {
      editor.add({
        name: "quality",
        description: "run the repository's own quality gates over this change set and report",
        execute: (input) =>
          ctx.session.prompt({ sessionID: input.sessionID, text: QUALITY, delivery: input.delivery }).pipe(Effect.asVoid),
      })

      editor.add({
        name: "hygiene",
        description: "read this change set for what should not ship and report",
        execute: (input) =>
          ctx.session.prompt({ sessionID: input.sessionID, text: HYGIENE, delivery: input.delivery }).pipe(Effect.asVoid),
      })
    })
  }),
})
