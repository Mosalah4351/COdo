import { Effect } from "effect"
import { EOL } from "node:os"
import { Commands } from "../../../commands"
import { Runtime } from "../../../../framework/runtime"
import { Config } from "../../../../config"
import { describe, makeTelemetry } from "./shared"

export default Runtime.handler(
  Commands.commands.telemetry.commands.off,
  Effect.fn("cli.telemetry.off")(function* () {
    const config = yield* Config.Service
    const info = yield* config.update((draft) => {
      draft.telemetry = { ...draft.telemetry, enabled: false }
    })
    process.stdout.write(describe(makeTelemetry(info).status()) + EOL)
  }),
)
