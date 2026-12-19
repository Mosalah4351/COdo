export * as RolesPlugin from "./roles.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect, Option } from "effect"
import { Model } from "@opencode/schema/model"
import { Agent } from "../../agent.js"

/**
 * Per-role models, the four settings he used in 2.23.16: set-judge, set-sensei, set-subagent and set-hygienecheck.
 * Each takes a model as provider/model and is stored durably here; the bindings are applied to the agents that run
 * those roles, so a role changes what the role actually runs on rather than what a list prints.
 */
const KEY = "codo.roles.v1"

const ROLES = ["judge", "sensei", "subagent", "hygiene"] as const
type Role = (typeof ROLES)[number]

type Roles = Partial<Record<Role, string>>

const USAGE: Record<Role, string> = {
  judge: "Usage: /set-judge <provider/model>",
  sensei: "Usage: /set-sensei <provider/model>",
  subagent: "Usage: /set-subagent <provider/model>",
  hygiene: "Usage: /set-hygienecheck <provider/model>",
}

const DESCRIPTIONS: Record<Role, string> = {
  judge: "the model the goal judge runs on",
  sensei: "the model the Sensei advisor runs on",
  subagent: "the model COdo's sub-agents run on",
  hygiene: "the model the hygiene check runs on",
}

function decode(raw: string | undefined): Roles {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const roles: Roles = {}
    for (const role of ROLES) {
      const value = parsed[role]
      if (typeof value === "string" && value.length > 0) roles[role] = value
    }
    return roles
  } catch {
    return {}
  }
}

const encode = (roles: Roles) => JSON.stringify(roles)

/** The agent ids a role binds: the judge has its own agent, sensei is one agent, subagents are every subagent-mode one. */
const JUDGE = Agent.ID.make("judge")
const SENSEI = Agent.ID.make("sensei")

export const Plugin = define({
  id: "codo.roles",
  effect: Effect.fn(function* (ctx) {
    const read = ctx.storage.get(KEY).pipe(Effect.map((value) => decode(Option.getOrUndefined(value))))
    const write = (roles: Roles) => ctx.storage.set(KEY, encode(roles))

    // Storage is not readable this early in activation: reading it here suspended the whole plugin, so the
    // bindings registered nothing at all. The transforms are registered first with no roles, and the stored roles
    // arrive in the background and re-apply them.
    let roles: Roles = {}
    const apply = (next: Roles) => {
      roles = next
    }

    yield* ctx.agent.transform((editor) => {
      const judge = ref(roles.judge)
      const sensei = ref(roles.sensei)
      const subagent = ref(roles.subagent)

      editor.update(JUDGE, (item) => {
        item.name = Agent.Name.make("Judge")
        item.description = "COdo's goal judge. Decides whether a session's stop condition is met."
        item.mode = "subagent"
        if (judge) item.model = judge
      })
      if (sensei) editor.update(SENSEI, (item) => void (item.model = sensei))
      if (subagent)
        for (const [name, config] of editor.list()) {
          if (config.mode !== "subagent") continue
          if (name === "sensei" || name === "judge") continue
          editor.update(name, (item) => void (item.model = subagent))
        }
    })

    // Registering a transform after the agent state was first computed leaves it unapplied until something reloads.
    yield* ctx.agent.reload
    yield* Effect.fork(
      read.pipe(
        Effect.catchAllCause(() => Effect.succeed({} as Roles)),
        Effect.flatMap((loaded) =>
          Effect.gen(function* () {
            apply(loaded)
            yield* ctx.agent.reload
          }),
        ),
      ),
    )
    yield* ctx.command.transform((editor) => {
      for (const role of ROLES) {
        editor.add({
          name: `set-${role === "hygiene" ? "hygienecheck" : role}`,
          description: `choose ${DESCRIPTIONS[role]}: provider/model`,
          execute: (input) =>
            Effect.gen(function* () {
              const value = input.prompt.text.trim().split(/\s+/)[0]
              if (!value || !ref(value)) return yield* Effect.fail(new Error(USAGE[role]))
              const current = yield* read
              yield* write({ ...current, [role]: value })
              yield* Effect.logInfo(`role set: ${role}`, { model: value })
            }),
        })
      }

      editor.add({
        name: "roles",
        description: "show the model each COdo role runs on",
        execute: () =>
          Effect.gen(function* () {
            const current = yield* read
            const lines = ROLES.map((role) => `${role}: ${current[role] ?? "(session model)"}`)
            yield* Effect.logInfo("roles", { roles: lines.join(", ") })
          }),
      })
    })
  }),
})
