import { Effect, Layer } from "effect"

export type Status = { readonly status: "completed" }

export const layer = Layer.empty
export function status() {
  return Effect.succeed({ status: "completed" } as const)
}
export function run() {
  return Effect.succeed({ status: "completed" } as const)
}

export type ExternalImport = {
  readonly status: "ok" | "missing" | "unreadable"
  readonly imported: number
  readonly present: number
  readonly unreadable: ReadonlyArray<{ readonly id: string; readonly reason: string }>
}

export function importExternal() {
  return Effect.succeed({ status: "unreadable", imported: 0, present: 0, unreadable: [] } as const)
}
