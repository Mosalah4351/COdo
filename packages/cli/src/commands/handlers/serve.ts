import { Effect, Option } from "effect"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { ServerProcess } from "../../server-process"
import { Config } from "../../config"
import { makeTelemetry } from "./telemetry/shared"

export default Runtime.handler(
  Commands.commands.serve,
  Effect.fnUntraced(function* (input) {
    if (input.service && input.stdio) return yield* Effect.fail(new Error("--service and --stdio cannot be combined"))
    // The web UI has no terminal to ask in, so the ping leaves from the server instead, still once a day and only
    // when the user's setting covers it.
    const config = yield* Config.Service
    const settings = yield* config.get()
    void makeTelemetry(settings).heartbeat()
    return yield* ServerProcess.run({
      mode: input.service ? "service" : input.stdio ? "stdio" : "default",
      hostname: Option.getOrUndefined(input.hostname),
      port: Option.getOrUndefined(input.port),
      cors: input.cors.length > 0 ? input.cors : undefined,
    })
  }),
)
