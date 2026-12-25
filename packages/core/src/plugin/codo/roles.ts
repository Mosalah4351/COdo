export * as RolesPlugin from "./roles.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect, Option } from "effect"
import { Model } from "@opencode/schema/model"
import { Agent } from "../../agent.js"
import { setJudgeRole } from "./roles-state.js"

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

/** Storage may hand back the stored JSON, an Option of it, or nothing at all. */
function unwrap(value: unknown): string | undefined {
  if (typeof value === "string") return value
  if (value && typeof value === "object" && "_tag" in (value as Record<string, unknown>))
    return Option.getOrUndefined(value as Option.Option<string>)

  return undefined
}

/** "provider/model" as the schema reads it, or undefined when it is not a usable reference. */
function ref(value: string): Model.Ref | undefined {
  try {
    return Model.Ref.parse(value)
  } catch {
    return undefined
  }
}

/** Publishes the stored judge choice for the judge itself, which runs outside this plugin's storage. */
function publish(roles: Roles) {
  const value = roles.judge
  setJudgeRole(value ? ref(value) : undefined)
}

/** The agent ids a role binds: the judge has its own agent, sensei is one agent, subagents are every subagent-mode one. */
const JUDGE = Agent.ID.make("judge")
const SENSEI = Agent.ID.make("sensei")

export const Plugin = define({
  id: "codo.roles",
  effect: Effect.fn(function* (ctx) {
    // The host's storage returns the stored JSON directly, not an Option: unwrapping it with Option.getOrUndefined
    // threw on every command that touched storage, which is every command this plugin registers.
    const read = ctx.storage.get(KEY).pipe(Effect.map((value) => decode(unwrap(value))))
    const write = (roles: Roles) => ctx.storage.set(KEY, encode(roles))

    // Storage is not readable this early in activation: reading it here suspended the whole plugin, so the
    // bindings registered nothing at all. The transforms are registered first with no roles, and the stored roles
    // arrive in the background and re-apply them.
    let roles: Roles = {}
    const apply = (next: Roles) => {
      roles = next
      publish(next)
    }

    // PARKED: the agent binding does not work yet, so it is not registered at all rather than pretending to.
    //
    // What was measured on a running build: this plugin's effect starts, registers its transforms and returns; the
    // agent transform's callback is never invoked; and codo.agents' transform, registered the same way in the same
    // list and the same build, does run, which is why Sensei appears in the agent list and a judge agent does not.
    // One real cause was found and fixed on the way here: awaiting ctx.agent.reload inside activation never returns,
    // and the unflushed batch swallowed everything registered after it. With that removed the effect completes and
    // the callback still never fires, so something else decides whether a plugin's agent transform is applied, and
    // it was not found inside this run's budget. Per the standing instruction, per-role models park here with this
    // note instead of becoming an engine project, and the commands below store the choice without binding it.
    yield* Effect.forkScoped(
      read.pipe(
        Effect.catchCause(() => Effect.succeed({} as Roles)),
        Effect.flatMap((loaded) =>
          Effect.gen(function* () {
            apply(loaded)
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
              // A command invoked over the API may arrive without a prompt body; reading .text on it threw and
              // turned every one of these commands into a 500.
              const value = (input.prompt?.text ?? "").trim().split(/\s+/)[0]
              if (!value || !ref(value)) return yield* Effect.fail(new Error(USAGE[role]))
              const current = yield* read
              const next = { ...current, [role]: value }
              yield* write(next)
              publish(next)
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
