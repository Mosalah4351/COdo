import { OpenCode } from "@opencode/client"
import { Service } from "@opencode/client/effect/service"
import { Session } from "@opencode/schema/session"
import { Effect, Option, Schema } from "effect"
import { existsSync } from "node:fs"
import { EOL } from "node:os"
import path from "node:path"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"

// The directory the export was written in, if it names one.
function exportedDirectory(data: Record<string, Schema.Json>): string | undefined {
  const info = data.info
  if (!info || typeof info !== "object" || Array.isArray(info)) return undefined
  const location = (info as Record<string, unknown>).location
  if (!location || typeof location !== "object" || Array.isArray(location)) return undefined
  const directory = (location as Record<string, unknown>).directory
  return typeof directory === "string" && directory.length > 0 ? directory : undefined
}

export default Runtime.handler(
  Commands.commands.session.commands.import,
  Effect.fn("cli.session.import")(function* (input) {
    const text = yield* Effect.tryPromise({
      try: () =>
        input.file.startsWith("http://") || input.file.startsWith("https://")
          ? fetch(input.file).then((response) => {
              if (!response.ok) throw new Error(`Failed to fetch session data: ${response.statusText}`)
              return response.text()
            })
          : Bun.file(input.file).text(),
      catch: (cause) =>
        new Error(`Failed to read session data: ${cause instanceof Error ? cause.message : String(cause)}`),
    })
    // The server validates the transcript, including exports written by earlier releases.
    const data = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(
      text,
    )
    const server = yield* ServerConnection.resolve()
    const client = OpenCode.make({
      baseUrl: server.endpoint.url,
      headers: Service.headers(server.endpoint),
    })
    // The export carries the directory it was written in, and an import onto the same machine should land there
    // rather than wherever the import happened to run. It only falls back to this machine's directory when that path
    // is not here; an explicit --directory still wins.
    const explicit = Option.isSome(input.directory) ? input.directory.value : undefined
    const exported = exportedDirectory(data)
    const directory = explicit ?? (exported && existsSync(exported) ? exported : process.cwd())
    const location = yield* Effect.promise(() =>
      client.location.get({
        location: { directory: path.resolve(directory) },
      }),
    )
    const response = yield* Effect.promise(() =>
      fetch(new URL("/api/experimental/session/import", server.endpoint.url), {
        method: "POST",
        headers: { ...Service.headers(server.endpoint), "content-type": "application/json" },
        body: JSON.stringify({
          ...data,
          location: { directory: location.directory },
        }),
      }),
    )
    if (response.status === 409) {
      process.stderr.write(`Session already exists${EOL}`)
      return
    }
    if (!response.ok) yield* Effect.fail(new Error(`Failed to import session: ${response.statusText}`))
    const imported = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Struct({ data: Session.Info })))(
      yield* Effect.promise(() => response.text()),
    )
    process.stdout.write(`Imported session: ${imported.data.id}${EOL}`)
  }),
)
