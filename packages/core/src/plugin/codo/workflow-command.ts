export * as WorkflowCommand from "./workflow-command.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import {
  initGsd,
  initGStack,
  initSpecKit,
  readWorkflow,
  saveWorkflow,
  type WorkflowChoice,
} from "./workflow-install.js"

const USAGE = "Usage: /workflow-set <gsd|speckit|gstack|vibe> [local|global]"
const CHOICES = ["gsd", "speckit", "gstack", "vibe"] as const

// Same choices and installs as the TUI's "Select development workflow" picker. The apps open the picker, then send this.
export const Plugin = define({
  id: "codo.workflow-command",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.command.transform((editor) => {
      editor.add({
        name: "workflow-set",
        description: "choose the development workflow: gsd, speckit, gstack or vibe",
        execute: (input) =>
          Effect.gen(function* () {
            const [word, scopeWord] = input.prompt.text.trim().toLowerCase().split(/\s+/)
            const workflow = CHOICES.find((choice) => choice === word)
            if (!workflow) return yield* Effect.fail(new Error(USAGE))
            const scope = scopeWord === "global" ? "global" : "local"
            const session = yield* ctx.session.get({ sessionID: input.sessionID })
            const directory = session.location.directory
            const message = yield* Effect.tryPromise({
              try: async () => {
                await saveWorkflow(workflow, workflow === "gsd" ? scope : undefined)
                if (workflow === "gsd") {
                  const result = await initGsd(scope, directory)
                  return result.installed || result.coreInstalled
                    ? `GSD installed to ${result.path}`
                    : `GSD skills already installed at ${result.path}`
                }
                if (workflow === "gstack") {
                  await initGStack()
                  return "GStack workflow initialized"
                }
                if (workflow === "speckit") {
                  await initSpecKit(directory)
                  return "Spec Kit ready. Restart COdo, then use /speckit.specify"
                }
                return "Vibe mode activated - no workflow constraints"
              },
              catch: (cause) => (cause instanceof Error ? cause : new Error("Failed to initialize workflow")),
            })
            // The chosen workflow is durable twice over: the file covers later sessions on every surface, and the
            // session's metadata carries it to the app, whose composer footer shows it for as long as the session
            // lasts. The apps also confirm the pick with a toast once this resolves.
            yield* ctx.session.update({
              sessionID: input.sessionID,
              metadata: {
                ...(session.metadata ?? {}),
                workflow: { id: workflow, ...(workflow === "gsd" ? { scope } : {}) },
              },
            })
            yield* Effect.logInfo("workflow set", { workflow, scope, message })
          }).pipe(Effect.asVoid),
      })
    })
  }),
})

// A session started after a workflow was chosen still shows it: the file is the default every surface reads, so a
// session with no workflow of its own adopts it on its first prompt.
export const SeedPlugin = define({
  id: "codo.workflow-seed",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.session.hook("prompt", (event) =>
      Effect.gen(function* () {
        const session = yield* ctx.session.get({ sessionID: event.sessionID })
        if (session.metadata?.workflow) return
        const saved = yield* Effect.promise(() => readWorkflow())
        if (!saved) return
        yield* ctx.session.update({
          sessionID: event.sessionID,
          metadata: {
            ...(session.metadata ?? {}),
            workflow: { id: saved.workflow, ...(saved.scope ? { scope: saved.scope } : {}) },
          },
        })
      }).pipe(Effect.catchCause((cause) => Effect.logWarning("failed to seed the session workflow", { cause }))),
    )
  }),
})
