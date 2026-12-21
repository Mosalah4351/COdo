import { Global } from "@opencode/util/global"
import { Telemetry, settingFromFile } from "@opencode/util/telemetry"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { ServerInfo } from "../server-info"

/**
 * The web UI's anonymous usage surface. It builds the same Telemetry the terminal builds, over the same state
 * directory, so a machine has one install ID and one answer however people reach COdo.
 */
export const TelemetryHandler = HttpApiBuilder.group(Api, "server.telemetry", (handlers) =>
  Effect.gen(function* () {
    const info = yield* ServerInfo.Service

    const telemetry = () =>
      new Telemetry({
        state: Global.Path.state,
        setting: () => settingFromFile(Global.Path.config),
        version: info.app.version ?? "0.0.0",
        channel: info.app.channel ?? "local",
      })

    const status = Effect.fn("server.telemetry.status")(function* () {
      const current = telemetry().status()
      return { enabled: current.enabled, decided: current.decided, configured: current.configured }
    })

    return handlers
      .handle("telemetry.status", () => status())
      .handle("telemetry.consent", (request) =>
        Effect.sync(() => {
          telemetry().setConsent(request.payload.enabled)
        }).pipe(Effect.zipRight(status())),
      )
      .handle("telemetry.task", () =>
        Effect.sync(() => {
          const result = telemetry().recordTask()
          return { ask: result.ask }
        }),
      )
      .handle("telemetry.feedback", (request) =>
        Effect.promise(() =>
          telemetry().feedback({
            rating: request.payload.rating,
            text: request.payload.text,
            agent: request.payload.agent,
            model: request.payload.model,
          }),
        ).pipe(Effect.map((sent) => ({ sent }))),
      )
  }),
)
