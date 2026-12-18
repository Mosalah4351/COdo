import { EOL } from "os"
import { Effect, FileSystem, Option } from "effect"
import { Service } from "@opencode/client/effect/service"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServiceConfig } from "../../../services/service-config"
import { OPENCODE_VERSION } from "../../../version"

export default Runtime.handler(
  Commands.commands.service.commands.status,
  Effect.fn("cli.service.status")(function* () {
    const file = yield* ServiceConfig.registrationFile()
    const found = yield* Service.discover({ file })
    // Which version is serving, not only where: two addresses are only distinguishable if the answer says so, and
    // an older one is what keeps a stale interface alive after an update.
    const fs = yield* FileSystem.FileSystem
    const text = yield* fs.readFileString(file).pipe(Effect.option)
    const version = Option.isSome(text) ? (JSON.parse(text.value) as { version?: string }).version : undefined
    const serving = found === undefined ? "stopped" : `${found.url} (v${version ?? "unknown"}, this build is v${OPENCODE_VERSION})`
    process.stdout.write(serving + EOL)
  }),
)
