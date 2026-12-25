/**
 * The COdo collector: what it accepts, how long it keeps it, and how it deletes it.
 *
 * Two rules decide everything here. A request is either entirely inside the whitelist or it is refused - no field is
 * quietly dropped, because a dropped field is a field nobody notices arriving. And every row carries a lifetime from
 * the moment it is written, so nothing depends on an operator remembering to clean up.
 */

export const EVENT_RETENTION_DAYS = 180
export const INSTALL_RETENTION_DAYS = 400
export const REQUEST_LOG_RETENTION_DAYS = 7
export const MAX_BODY_BYTES = 4096
export const MAX_TEXT = 2000

export const SECONDS_PER_DAY = 86_400

export const retention = {
  event: EVENT_RETENTION_DAYS * SECONDS_PER_DAY,
  install: INSTALL_RETENTION_DAYS * SECONDS_PER_DAY,
  requestLog: REQUEST_LOG_RETENTION_DAYS * SECONDS_PER_DAY,
} as const

const LIMITS = {
  version: 32,
  channel: 32,
  os: 32,
  arch: 16,
  agent: 64,
  model: 96,
  install: 64,
  at: 40,
} as const

const HEARTBEAT = new Set(["v", "event", "install", "version", "channel", "os", "arch", "agent", "model", "at"])
const FEEDBACK = new Set([...HEARTBEAT, "rating", "text"])

export type Event = {
  v: 1
  event: "heartbeat" | "feedback"
  install: string
  version: string
  channel: string
  os: string
  arch: string
  agent?: string
  model?: string
  at: string
  rating?: number
  text?: string
}

export type Rejection = { readonly ok: false; readonly status: number; readonly error: string }
export type Accepted = { readonly ok: true; readonly event: Event }
export type Result = Accepted | Rejection

const reject = (status: number, error: string): Rejection => ({ ok: false, status, error })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: unknown, field: string, max: number): string | Rejection {
  if (typeof value !== "string") return reject(400, `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length === 0) return reject(400, `${field} must not be empty`)
  if (trimmed.length > max) return reject(400, `${field} is longer than ${max} characters`)
  if (/[\u0000-\u001f]/.test(trimmed)) return reject(400, `${field} must not contain control characters`)
  return trimmed
}

/**
 * Accepts a parsed JSON body or refuses it with the reason. The body size is checked by the caller, before parsing,
 * so an oversized request never reaches this function.
 */
export function validate(body: unknown): Result {
  if (!isRecord(body)) return reject(400, "body must be a JSON object")
  const event = body.event
  if (event !== "heartbeat" && event !== "feedback") return reject(400, "event must be heartbeat or feedback")
  const allowed = event === "feedback" ? FEEDBACK : HEARTBEAT

  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) return reject(400, `unexpected field: ${key}`)
  }

  if (body.v !== 1) return reject(400, "v must be 1")

  const fields: Record<string, string> = {}
  for (const field of ["install", "version", "channel", "os", "arch"] as const) {
    const value = text(body[field], field, LIMITS[field])
    if (typeof value !== "string") return value
    fields[field] = value
  }

  if (!/^[0-9a-fA-F-]{8,64}$/.test(fields.install)) return reject(400, "install must be an opaque id")

  const at = text(body.at, "at", LIMITS.at)
  if (typeof at !== "string") return at
  if (!Number.isFinite(Date.parse(at))) return reject(400, "at must be an ISO timestamp")

  const result: Event = {
    v: 1,
    event,
    install: fields.install,
    version: fields.version,
    channel: fields.channel,
    os: fields.os,
    arch: fields.arch,
    at,
  }

  for (const field of ["agent", "model"] as const) {
    if (body[field] === undefined) continue
    const value = text(body[field], field, LIMITS[field])
    if (typeof value !== "string") return value
    result[field] = value
  }

  if (event === "feedback") {
    const rating = body.rating
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return reject(400, "rating must be a whole number from 1 to 5")
    }
    result.rating = rating
    if (body.text !== undefined) {
      if (typeof body.text !== "string") return reject(400, "text must be a string")
      const trimmed = body.text.trim()
      if (trimmed.length > MAX_TEXT) return reject(400, `text is longer than ${MAX_TEXT} characters`)
      if (trimmed.length > 0) result.text = trimmed
    }
  }

  return { ok: true, event: result }
}

export const eventKey = (event: Event) => `ev:${event.install}:${event.at}:${crypto.randomUUID().slice(0, 8)}`
export const installKey = (install: string) => `install:${install}`
export const eventPrefix = (install: string) => `ev:${install}:`

export type Stored = { readonly key: string; readonly value: Event; readonly ttl: number }

/** Everything a collector needs from its storage, so the same rules run on Cloudflare, on Vercel, or in a test. */
export type Store = {
  put(key: string, value: string, ttlSeconds: number): Promise<void>
  list(prefix: string): Promise<string[]>
  remove(key: string): Promise<void>
  count(prefix: string): Promise<number>
}

export async function record(store: Store, event: Event): Promise<Stored> {
  const stored = { key: eventKey(event), value: event, ttl: retention.event }
  await store.put(stored.key, JSON.stringify(event), retention.event)
  // The install row is the retention clock for the ID itself: each event pushes it out, and an install that stops
  // sending ages out on its own without anyone deleting it.
  await store.put(installKey(event.install), event.at, retention.install)
  return stored
}

/** Deletes an install ID and every event recorded under it. Safe to call twice. */
export async function forget(store: Store, install: string): Promise<{ removed: number }> {
  const keys = await store.list(eventPrefix(install))
  for (const key of keys) await store.remove(key)
  await store.remove(installKey(install))
  return { removed: keys.length }
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  })
}

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
} as const

export type Outcome =
  | { readonly kind: "accepted"; readonly status: 202 }
  | { readonly kind: "rejected"; readonly status: number; readonly error: string }
  | { readonly kind: "forgotten"; readonly status: 200; readonly removed: number }

/**
 * One request, start to finish: size, JSON, whitelist, storage. Both deploy targets call this and add nothing to it,
 * so what the Worker accepts and what the Vercel function accepts cannot drift apart.
 */
export async function handle(store: Store, request: { method: string; url: string; body: string }): Promise<Outcome> {
  if (request.method === "DELETE") {
    const match = /\/install\/([^/]+)$/.exec(new URL(request.url).pathname)
    if (!match) return { kind: "rejected", status: 404, error: "not found" }
    const install = decodeURIComponent(match[1]!)
    const { removed } = await forget(store, install)
    return { kind: "forgotten", status: 200, removed }
  }
  if (request.method !== "POST") return { kind: "rejected", status: 405, error: "method not allowed" }
  if (new TextEncoder().encode(request.body).length > MAX_BODY_BYTES) {
    return { kind: "rejected", status: 413, error: `body is larger than ${MAX_BODY_BYTES} bytes` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(request.body)
  } catch {
    return { kind: "rejected", status: 400, error: "body must be JSON" }
  }
  const checked = validate(parsed)
  if (!checked.ok) return { kind: "rejected", status: checked.status, error: checked.error }
  await record(store, checked.event)
  return { kind: "accepted", status: 202 }
}

export function response(outcome: Outcome): Response {
  if (outcome.kind === "accepted") return new Response(null, { status: outcome.status, headers: CORS })
  if (outcome.kind === "forgotten") return json(outcome.status, { removed: outcome.removed })
  return json(outcome.status, { error: outcome.error })
}
