export * as RoleModelPlugin from "./role-model.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { applyEdits, modify, parse } from "jsonc-parser"

/** The global config directory, matching @opencode/util/global-roots without pulling in the service. */
export const configDirectory = () =>
  process.env.OPENCODE_CONFIG_DIR ??
  path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "opencode")

/** Config file names COdo reads, in the order it prefers them. */
const NAMES = ["opencode.json", "opencode.jsonc", "codo.json", "codo.jsonc"]

/** Agents a task dispatch can land on, so `set-subagent <name>` has something to check against. */
export const personas = ["compose", "sec-test", "business", "scrape"] as const

const usage = (role: string) => `Usage: /set-${role} <provider>/<model>, or /set-${role} clear`

/** The config file a role model belongs in: the one that already exists, else a fresh opencode.json. */
export function configFile(directory: string) {
  for (const name of NAMES) {
    const file = path.join(directory, name)
    if (fs.existsSync(file)) return file
  }
  return path.join(directory, "opencode.json")
}

function selection(value: unknown) {
  if (typeof value === "string") return value
  if (value && typeof value === "object" && "providerID" in value && "model" in value)
    return `${String(value.providerID)}/${String(value.model)}`
  return undefined
}

/** The model configured for an agent, in the provider/model form the command prints back. */
export function readModel(file: string, agent: string): string | undefined {
  if (!fs.existsSync(file)) return undefined
  const data = parse(fs.readFileSync(file, "utf8"), [], { allowTrailingComma: true })
  return selection(data?.agents?.[agent]?.model)
}

/** Write (or with undefined, remove) an agent's model without reformatting the rest of the file. */
export function writeModel(file: string, agent: string, value: string | undefined) {
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "{}\n"
  const edits = modify(text, ["agents", agent, "model"], value, {
    formattingOptions: { insertSpaces: true, tabSize: 2 },
  })
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, applyEdits(text, edits))
}

const SELECTION = /^[^/#\s]+\/[^#\s]+(?:#[^#\s]+)?$/

export const Plugin = define({
  id: "codo.role-model",
  effect: Effect.fn(function* (ctx) {
    const run = (role: "judge" | "sensei" | "subagent") =>
      Effect.fnUntraced(function* (input: { readonly prompt: { readonly text?: string } }) {
        const text = String(input.prompt.text ?? "").trim()
        const file = configFile(configDirectory())
        const [first, ...rest] = text.split(/\s+/).filter(Boolean)
        // A subagent command names the agent first, so it is the only one that can take two arguments.
        const agent = role === "subagent" && rest.length > 0 ? first : role
        const value = role === "subagent" && rest.length > 0 ? rest[0] : first

        if (text === "") {
          if (role === "subagent")
            return yield* Effect.fail(
              new Error(
                `subagent models: ${personas.map((id) => `${id} ${readModel(file, id) ?? "session default"}`).join(", ")}\nUsage: /set-subagent <agent> <provider>/<model>`,
              ),
            )
          return yield* Effect.fail(
            new Error(`${role} model: ${readModel(file, role) ?? "session default"}\n${usage(role)}`),
          )
        }
        if (role === "subagent" && rest.length === 0 && !personas.includes(first as never))
          return yield* Effect.fail(
            new Error(`Unknown agent ${first}. Known: ${personas.join(", ")}\nUsage: /set-subagent <agent> <provider>/<model>`),
          )

        if (value?.toLowerCase() === "clear") {
          writeModel(file, agent, undefined)
          return
        }
        if (value === undefined || !SELECTION.test(value))
          return yield* Effect.fail(new Error(`Expected provider/model, got ${value ?? "nothing"}\n${usage(role)}`))
        writeModel(file, agent, value)
        yield* ctx.agent.reload()
      })

    yield* ctx.command.transform((editor) => {
      editor.add({ name: "set-judge", description: "Set judge model", execute: run("judge") })
      editor.add({ name: "set-sensei", description: "Set sensei model", execute: run("sensei") })
      editor.add({ name: "set-subagent", description: "Set subagent model", execute: run("subagent") })
    })
  }),
})
