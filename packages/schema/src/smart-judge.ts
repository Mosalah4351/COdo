export * as SmartJudge from "./smart-judge.js"

import { Schema } from "effect"
import { Rpc } from "./rpc.js"
import { optional } from "./schema.js"

export const Status = Schema.Literals(["active", "met", "impossible", "released"])
export type Status = typeof Status.Type

/** One judge check: what the judge decided and why (a history line per round). */
export const Round = Schema.Struct({
  attempt: Schema.Number,
  verdict: Schema.Literals(["unmet", "met", "impossible", "released"]),
  reason: Schema.String,
})
export type Round = typeof Round.Type

export interface State extends Schema.Schema.Type<typeof State> {}
export const State = Schema.Struct({
  id: Schema.String,
  condition: Schema.String,
  status: Status,
  /** The judge's latest reason: what is missing, the evidence it found, or why it released. */
  reason: optional(Schema.String),
  /** Every judge check so far, oldest first. */
  rounds: optional(Schema.Array(Round)),
  /** Judge checks so far. */
  attempt: Schema.Number,
  maxAttempts: Schema.Number,
  /** The server process that armed it. */
  boot: Schema.String,
  updatedAt: Schema.Number,
}).annotate({ identifier: "SmartJudge.State" })

/** COdo's smart-judge: a stop condition an independent judge checks before the session may stop. */
export const Definition = Rpc.define({
  id: "codo.smart-judge",
  methods: {
    get: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ sessionID: Schema.String })),
      output: Schema.toStandardSchemaV1(Schema.NullOr(State)),
    },
  },
  events: {
    changed: {
      schema: Schema.toStandardSchemaV1(Schema.Struct({ sessionID: Schema.String, state: Schema.NullOr(State) })),
    },
  },
})
