import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

/**
 * The web UI's half of anonymous usage and feedback. It is the same install ID, the same consent and the same
 * collector the terminal uses; the browser never holds any of them, so the server decides what leaves the machine.
 */
export const TelemetryStatus = Schema.Struct({
  /** Whether this machine sends anything right now. */
  enabled: Schema.Boolean,
  /** Whether the person has answered anywhere: terminal, web or config file. */
  decided: Schema.Boolean,
  /** Whether a collector is configured. With none, the question is never asked. */
  configured: Schema.Boolean,
})
export type TelemetryStatus = typeof TelemetryStatus.Type

export const ConsentPayload = Schema.Struct({
  enabled: Schema.Boolean,
})

export const FeedbackPayload = Schema.Struct({
  rating: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 5 })),
  text: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
  agent: Schema.optional(Schema.String),
  model: Schema.optional(Schema.String),
  /** The orchestrator the person says works best for them; absent when they skipped the question. */
  orchestrator: Schema.optional(Schema.Literals(["sec-test", "business", "scrape", "compose"])),
  /** Whether the person used spec-driven development; absent when they skipped the question. */
  specDriven: Schema.optional(Schema.Boolean),
  /** The workflow they used, from the same list the workflow picker offers; absent when they skipped it. */
  workflow: Schema.optional(Schema.Literals(["gsd", "speckit", "gstack", "vibe"])),
})

export const FeedbackResult = Schema.Struct({
  sent: Schema.Boolean,
})

export const TaskResult = Schema.Struct({
  /** Whether this is the moment to offer the feedback question. */
  ask: Schema.Boolean,
})

export const TelemetryGroup = HttpApiGroup.make("server.telemetry")
  .add(
    HttpApiEndpoint.get("telemetry.status", "/api/telemetry", {
      success: TelemetryStatus,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "telemetry.status",
        summary: "Read anonymous usage status",
        description: "Whether this machine sends a daily anonymous ping, whether the person answered, and whether a collector exists.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("telemetry.consent", "/api/telemetry/consent", {
      payload: ConsentPayload,
      success: TelemetryStatus,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "telemetry.consent",
        summary: "Answer the anonymous usage question",
        description: "Records the answer for every surface on this machine. The setting in the config file still wins.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("telemetry.task", "/api/telemetry/task", {
      success: TaskResult,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "telemetry.task",
        summary: "Record one finished task",
        description: "Counts a finished task and answers whether to offer the feedback question now.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("telemetry.decline", "/api/telemetry/decline", {
      success: Schema.Struct({ ok: Schema.Boolean }),
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "telemetry.decline",
        summary: "Answer not now",
        description: "Quiets the feedback question for a month, the same way the terminal's Not now does.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("telemetry.feedback", "/api/telemetry/feedback", {
      payload: FeedbackPayload,
      success: FeedbackResult,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "telemetry.feedback",
        summary: "Send one rating",
        description: "Sends the rating and note the person typed, with the version, OS, agent and model names. Nothing else.",
      }),
    ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "telemetry",
      description: "Anonymous usage and feedback routes for the web UI.",
    }),
  )
