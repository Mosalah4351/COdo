export * as WorkflowCommand from "./workflow-command.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import { initGsd, initGStack, initSpecKit, saveWorkflow, type WorkflowChoice } from "./workflow-install.js"

const USAGE = "Usage: /workflow-set <gsd|speckit|gstack|vibe> [local|global]"
const CHOICES = ["gsd", "speckit", "gstack", "vibe"] as const
const NAMES: Record<WorkflowChoice, string> = { gsd: "GSD", speckit: "Spec Kit", gstack: "GStack", vibe: "Vibe Mode" }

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
                await saveWorkflow(workflow)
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
            yield* ctx.session.synthetic({
              sessionID: input.sessionID,
              text: `The development workflow is now ${NAMES[workflow]}. ${message}.`,
              description: `Workflow: ${NAMES[workflow]}. ${message}`,
              resume: false,
            })
          }).pipe(Effect.asVoid),
      })
    })
  }),
})
