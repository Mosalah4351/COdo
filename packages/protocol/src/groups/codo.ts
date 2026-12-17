import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"

/**
 * COdo's own update surface. The package name is a constant on the server, never a value a client sends:
 * a browser can ask whether an update exists and can approve installing it, but it cannot say what to
 * install or where from.
 */
export const UpdateState = Schema.Struct({
  package: Schema.String,
  current: Schema.String,
  latest: Schema.optional(Schema.String),
  notes: Schema.Array(Schema.Struct({ title: Schema.String, body: Schema.String })),
  installable: Schema.Boolean,
  reason: Schema.optional(Schema.String),
  /** Minted with every state read; an install is refused without the value from the read the person saw. */
  approval: Schema.String,
})
export type UpdateState = typeof UpdateState.Type

export const UpdateResult = Schema.Struct({
  started: Schema.Boolean,
  message: Schema.String,
})
export type UpdateResult = typeof UpdateResult.Type

export const InstallPayload = Schema.Struct({
  /** The approval from the state the person was looking at. */
  approval: Schema.String,
})

export const CodoGroup = HttpApiGroup.make("server.codo")
  .add(
    HttpApiEndpoint.get("codo.update.state", "/api/codo/update", {
      success: UpdateState,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "codo.update.state",
        summary: "Read COdo update state",
        description:
          "Whether a newer COdo exists. The package and the version both come from the server, so the answer names the only thing an install would fetch.",
      }),
    ),
  )
  .add(
    HttpApiEndpoint.post("codo.update.install", "/api/codo/update", {
      payload: InstallPayload,
      success: UpdateResult,
    }).annotateMerge(
      OpenApi.annotations({
        identifier: "codo.update.install",
        summary: "Install the update the server offers",
        description:
          "Installs the version the server itself resolved, using the package manager that owns this copy. Refused when the approval does not match the last state read, or when the server has nothing to install.",
      }),
    ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "codo",
      description: "COdo update routes.",
    }),
  )
