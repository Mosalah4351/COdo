import { Effect } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../../commands"
import { Runtime } from "../../../../framework/runtime"
import { Config } from "../../../../config"
import { describe, makeTelemetry } from "./shared"

export default Runtime.handler(
  Commands.commands.telemetry.commands.on,
  Effect.fn("cli.telemetry.on")(function* () {
    const config = yield* Config.Service
    const info = yield* config.update((draft) => {
      draft.telemetry = { ...draft.telemetry, enabled: true }
    })
    const telemetry = makeTelemetry(info)
    process.stdout.write(describe(telemetry.status()) + EOL)
  }),
)
