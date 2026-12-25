import { Service } from "@opencode/client/effect/service"
import { Effect, Option, Schema } from "effect"
import { EOL, homedir } from "node:os"
import { existsSync } from "node:fs"
import path from "node:path"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"

// The old shared directory, before COdo kept its own store. A user who upgraded still has their history here.
const CANDIDATES = ["opencode.db", "opencode-latest.db", "opencode-dev.db", "opencode-beta.db", "opencode-next.db"]

function legacyDatabase() {
  const data = process.env.XDG_DATA_HOME || path.join(homedir(), ".local", "share")
  const directory = path.join(data, "opencode")
  for (const name of CANDIDATES) {
    const candidate = path.join(directory, name)
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

export default Runtime.handler(
  Commands.commands.sessions.commands.import,
  Effect.fn("cli.sessions.import")(function* (input) {
    const file = Option.getOrElse(input.path, legacyDatabase)
    if (!file) {
      process.stderr.write(`No OpenCode database found in the old shared directory. Pass --path.${EOL}`)
      return
    }
    if (!existsSync(file)) {
      process.stderr.write(`No database at ${file}${EOL}`)
      return
    }
    const server = yield* ServerConnection.resolve()
    const response = yield* Effect.promise(() =>
      fetch(new URL("/api/experimental/session/import-legacy", server.endpoint.url), {
        method: "POST",
        headers: { ...Service.headers(server.endpoint), "content-type": "application/json" },
        body: JSON.stringify({ path: file }),
      }),
    )
    if (!response.ok) {
      const detail = yield* Effect.promise(() => response.text())
      yield* Effect.fail(new Error(`Import failed: ${detail || response.statusText}`))
    }
    const result = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(
        Schema.Struct({
          data: Schema.Struct({
            imported: Schema.Number,
            present: Schema.Number,
            unreadable: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })),
          }),
        }),
      ),
    )(yield* Effect.promise(() => response.text()))
    const { imported, present, unreadable } = result.data
    process.stdout.write(
      `Imported ${imported} session${imported === 1 ? "" : "s"} from ${file}, ${present} already present.${EOL}`,
    )
    for (const item of unreadable) process.stdout.write(`Could not read ${item.id}: ${item.reason}${EOL}`)
  }),
)
