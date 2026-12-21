import { Effect } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../../commands"
import { Runtime } from "../../../../framework/runtime"
import { Config } from "../../../../config"
import { describe, makeTelemetry } from "./shared"

export default Runtime.handler(
  Commands.commands.telemetry.commands.status,
  Effect.fn("cli.telemetry.status")(function* () {
    const config = yield* Config.Service
    const info = yield* config.get()
    process.stdout.write(describe(makeTelemetry(info).status()) + EOL)
  }),
)
