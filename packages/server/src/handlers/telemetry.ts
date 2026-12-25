import { Global } from "@opencode/util/global"
import { Telemetry, settingFromFile } from "@opencode/util/telemetry"
import { Effect, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { ServerInfo } from "../server-info"

/**
 * The web UI's anonymous usage surface. It builds the same Telemetry the terminal builds, over the same state
 * directory, so a machine has one install ID and one answer however people reach COdo.
 *
 * The app's name, version and channel are read per request rather than while the group is built: a server that boots
 * without a ServerInfo layer must still serve its other routes.
 */
export const TelemetryHandler = HttpApiBuilder.group(Api, "server.telemetry", (handlers) =>
  Effect.gen(function* () {
    const telemetry = Effect.gen(function* () {
      const info = yield* Effect.serviceOption(ServerInfo.Service)
      const app = Option.isSome(info) ? info.value.app : {}
      return new Telemetry({
        state: Global.Path.state,
        setting: () => settingFromFile(Global.Path.config),
        version: app.version ?? "0.0.0",
        channel: app.channel ?? "local",
      })
    })

    const status = telemetry.pipe(
      Effect.map((current) => {
        const value = current.status()
        return { enabled: value.enabled, decided: value.decided, configured: value.configured }
      }),
    )

    return handlers
      .handle("telemetry.status", () => status)
      .handle("telemetry.consent", (request) =>
        Effect.gen(function* () {
          const current = yield* telemetry
          current.setConsent(request.payload.enabled)
          // Saying yes is the first moment a ping is allowed, so send the day's ping now. A machine that already
          // pinged from the terminal is rate-limited inside heartbeat(), so this cannot double count.
          if (request.payload.enabled) yield* Effect.promise(() => current.heartbeat())
          return yield* status
        }),
      )
      .handle("telemetry.task", () =>
        telemetry.pipe(
          Effect.flatMap((current) =>
            Effect.gen(function* () {
              const result = current.recordTask()
              // A web-only machine has no terminal start to carry its daily ping, so a finished task carries it.
              yield* Effect.promise(() => current.heartbeat())
              return { ask: result.ask }
            }),
          ),
        ),
      )
      .handle("telemetry.decline", () =>
        telemetry.pipe(
          Effect.flatMap((current) =>
            Effect.sync(() => {
              current.decline()
              return { ok: true }
            }),
          ),
        ),
      )
      .handle("telemetry.feedback", (request) =>
        telemetry.pipe(
          Effect.flatMap((current) =>
            Effect.promise(() =>
              current.feedback({
                rating: request.payload.rating,
                text: request.payload.text,
                agent: request.payload.agent,
                model: request.payload.model,
                orchestrator: request.payload.orchestrator,
                specDriven: request.payload.specDriven,
                workflow: request.payload.workflow,
              }),
            ),
          ),
          Effect.map((sent) => ({ sent })),
        ),
      )
  }),
)
