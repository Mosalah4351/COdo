/**
 * COdo's collector, as one Cloudflare Worker.
 *
 * Paste this file into the Workers editor, bind a KV namespace as DATA, deploy. No build step, no dependencies.
 *
 *   POST   /v1/event          a daily heartbeat (also accepts event:"feedback", so the existing client keeps working)
 *   POST   /v1/feedback       a rating and an optional note
 *   DELETE /v1/install/<id>   delete that install ID and everything recorded under it; needs the DELETE_TOKEN secret
 *   GET    /stats             the numbers, as plain JSON
 *
 * What leaves a machine, and so what can arrive here, is decided by COdo before it sends: version, channel, OS, arch,
 * agent and model names, a random install ID, a timestamp, and for feedback the rating and the words the user typed.
 * Nothing else is accepted; a request carrying any other field is refused by name rather than stored.
 */

const EVENT_RETENTION = 180 * 24 * 60 * 60
const INSTALL_RETENTION = 400 * 24 * 60 * 60
const MAX_BODY = 4096
const MAX_TEXT = 2000
const CUSTOM = "unknown"

/**
 * The feedback box's three categorical answers, all optional and all exact-match. A value that is present but not on
 * the list becomes CUSTOM, and a field the user skipped is not stored or counted at all, so "unknown" means "sent
 * something we do not recognise" rather than "declined to answer". The stored token is always one of these literals,
 * so nothing typed can reach a key or a stats page.
 */
const PICKS = [
  { field: "orchestrator", key: "o", values: ["sec-test", "business", "scrape", "compose"] },
  { field: "workflow", key: "w", values: ["gsd", "speckit", "gstack", "vibe"] },
  { field: "specDriven", key: "s", values: [true, false] },
]
const PICK_FIELDS = PICKS.map((pick) => pick.field)

const HEARTBEAT_FIELDS = new Set(["v", "event", "install", "version", "channel", "os", "arch", "agent", "model", "at"])
const FEEDBACK_FIELDS = new Set([...HEARTBEAT_FIELDS, "rating", "text", ...PICK_FIELDS])

/**
 * Names that are already public, matched exactly. A label someone typed can never reach the stats: an agent has to
 * be one of COdo's own, and a model has to be an id in this catalog, spelled the way the catalog spells it. A private
 * or custom id that happens to begin like a public one ("openai/gpt-5-internal-ranker") matches nothing and lands in
 * "unknown". New public models are added here by hand, which is the point: the list is the review.
 */
const AGENTS = new Set(["build", "plan", "compose", "sec-test", "scrape", "business", "sensei", "general"])
const MODELS = new Set([
  "openai/gpt-5",
  "openai/gpt-5-mini",
  "openai/gpt-5-nano",
  "openai/gpt-5.1",
  "openai/gpt-5.2",
  "openai/gpt-4o",
  "openai/gpt-4o-mini",
  "openai/o1",
  "openai/o1-mini",
  "openai/o3",
  "openai/o3-mini",
  "openai/o4-mini",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-haiku-5.5",
  "anthropic/claude-opus-5",
  "anthropic/claude-sonnet-5",
  "google/gemini-3-pro",
  "google/gemini-3-flash",
  "google/gemini-2.5-pro",
  "google/gemini-2.5-flash",
  "deepseek/deepseek-v4",
  "deepseek/deepseek-v3.2",
  "deepseek/deepseek-r2",
  "xai/grok-5",
  "xai/grok-4",
  "meta/llama-4",
  "qwen/qwen3-coder",
  "qwen/qwen3-max",
  "moonshot/kimi-k2",
  "mistralai/mistral-large",
  "mistralai/devstral",
  "cohere/command-a",
  "zhipuai/glm-5",
  "minimax/minimax-m2",
])
const UNKNOWN = "unknown"

function coarseAgent(value) {
  if (typeof value !== "string") return undefined
  const name = value.trim().toLowerCase()
  return AGENTS.has(name) ? name : UNKNOWN
}

function coarseModel(value) {
  if (typeof value !== "string") return undefined
  const name = value.trim().toLowerCase()
  return MODELS.has(name) ? name : UNKNOWN
}

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  })

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, DELETE, GET, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
}

const bad = (error, status = 400) => json(status, { error }, CORS)
const today = () => new Date().toISOString().slice(0, 10)

/** Days back from today, oldest last, as YYYY-MM-DD. */
function days(count) {
  const out = []
  for (let index = 0; index < count; index += 1) out.push(new Date(Date.now() - index * 86400000).toISOString().slice(0, 10))
  return out
}

function readText(value, field, max) {
  if (typeof value !== "string") return { error: `${field} must be a string` }
  const trimmed = value.trim()
  if (trimmed.length === 0) return { error: `${field} must not be empty` }
  if (trimmed.length > max) return { error: `${field} is longer than ${max} characters` }
  if (/[\u0000-\u001f]/.test(trimmed)) return { error: `${field} must not contain control characters` }
  return { value: trimmed }
}

/** The whole whitelist, in one place: returns the event to store, or the reason it is refused. */
function check(body, want) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { error: "body must be a JSON object" }
  const event = body.event
  if (event !== "heartbeat" && event !== "feedback") return { error: "event must be heartbeat or feedback" }
  if (want === "feedback" && event !== "feedback") return { error: "this route takes feedback only" }
  const allowed = event === "feedback" ? FEEDBACK_FIELDS : HEARTBEAT_FIELDS
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) return { error: `unexpected field: ${key}` }
  }
  if (body.v !== 1) return { error: "v must be 1" }

  const out = { event }
  for (const [field, max] of [
    ["install", 64],
    ["version", 32],
    ["channel", 32],
    ["os", 32],
    ["arch", 16],
  ]) {
    const read = readText(body[field], field, max)
    if (read.error) return { error: read.error }
    out[field] = read.value
  }
  if (!/^[0-9a-fA-F-]{8,64}$/.test(out.install)) return { error: "install must be an opaque id" }

  const at = readText(body.at, "at", 40)
  if (at.error) return { error: at.error }
  if (!Number.isFinite(Date.parse(at.value))) return { error: "at must be an ISO timestamp" }
  out.at = at.value

  for (const field of ["agent", "model"]) {
    if (body[field] !== undefined && typeof body[field] !== "string") return { error: `${field} must be a string` }
  }
  const agent = coarseAgent(body.agent)
  if (agent) out.agent = agent
  const model = coarseModel(body.model)
  if (model) out.model = model

  if (event === "feedback") {
    const rating = body.rating
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return { error: "rating must be a whole number from 1 to 5" }
    }
    out.rating = rating
    if (body.text !== undefined) {
      if (typeof body.text !== "string") return { error: "text must be a string" }
      const text = body.text.trim()
      if (text.length > MAX_TEXT) return { error: `text is longer than ${MAX_TEXT} characters` }
      if (text.length > 0) out.text = text
    }
    for (const pick of PICKS) {
      const wanted = body[pick.field]
      if (wanted === undefined) continue
      out[pick.field] = pick.values.includes(wanted) ? wanted : CUSTOM
    }
  }
  return { event: out }
}

/** Compared without an early exit, so a wrong token cannot be guessed a character at a time. */
function sameSecret(given, expected) {
  const left = new TextEncoder().encode(given)
  const right = new TextEncoder().encode(expected)
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index]
  return difference === 0
}

/** KV, or a clear answer when nobody bound one. */
function store(env) {
  const kv = env && env.DATA
  if (!kv || typeof kv.put !== "function") {
    return { error: "collector is not configured: create a KV namespace and bind it to this Worker as DATA" }
  }
  return { kv }
}

async function listKeys(kv, prefix) {
  const names = []
  let cursor
  for (;;) {
    const page = await kv.list({ prefix, cursor })
    for (const key of page.keys) names.push(key.name)
    if (page.list_complete || !page.cursor) return names
    cursor = page.cursor
  }
}

const installOf = (key) => key.split(":")[3]

/**
 * Keys, in one namespace:
 *   ev:d:<date>:<install>:<kind>:<rand>   one event, 180 days
 *   ev:r:<rating>:<date>:<install>:<rand> one feedback, 180 days, so ratings count by prefix
 *   ix:<install>:<rand>                   the keys that belong to one install, so deletion is exact
 *   install:<install>                     the install itself, 400 days, pushed out by every event
 */
async function record(kv, event) {
  const id = crypto.randomUUID().slice(0, 8)
  const date = event.at.slice(0, 10)
  const day = `ev:d:${date}:${event.install}:${event.event}:${id}`
  const writes = [[day, JSON.stringify(event)]]
  if (event.event === "feedback") {
    writes.push([`ev:r:${event.rating}:${date}:${event.install}:${id}`, ""])
    for (const pick of PICKS) {
      if (event[pick.field] === undefined) continue
      writes.push([`ev:${pick.key}:${String(event[pick.field])}:${date}:${event.install}:${id}`, ""])
    }
  }
  const index = `ix:${event.install}:${id}`
  await kv.put(index, JSON.stringify(writes.map(([key]) => key)), { expirationTtl: EVENT_RETENTION })
  for (const [key, value] of writes) await kv.put(key, value, { expirationTtl: EVENT_RETENTION })
  await kv.put(`install:${event.install}`, event.at, { expirationTtl: INSTALL_RETENTION })
}

async function forget(kv, install) {
  let removed = 0
  for (const key of await listKeys(kv, `ix:${install}:`)) {
    const keys = JSON.parse((await kv.get(key)) || "[]")
    for (const name of keys) {
      await kv.delete(name)
      removed += 1
    }
    await kv.delete(key)
  }
  await kv.delete(`install:${install}`)
  return removed
}

async function stats(kv) {
  const todayKey = today()
  const week = new Set(days(7))
  const activeToday = new Set()
  const activeWeek = new Set()

  for (const date of week) {
    for (const key of await listKeys(kv, `ev:d:${date}:`)) {
      const install = installOf(key)
      activeWeek.add(install)
      if (date === todayKey) activeToday.add(install)
    }
  }

  const byPick = {}
  for (const pick of PICKS) {
    byPick[pick.field] = {}
    for (const value of [...pick.values.map(String), CUSTOM]) {
      byPick[pick.field][value] = (await listKeys(kv, `ev:${pick.key}:${value}:`)).length
    }
  }
  const ratings = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let feedback = 0
  for (const rating of [1, 2, 3, 4, 5]) {
    const keys = await listKeys(kv, `ev:r:${rating}:`)
    ratings[rating] = keys.length
    feedback += keys.length
  }
  const sum = [1, 2, 3, 4, 5].reduce((total, rating) => total + rating * ratings[rating], 0)

  return {
    generatedAt: new Date().toISOString(),
    installs: {
      activeToday: activeToday.size,
      activeLast7Days: activeWeek.size,
      total: (await listKeys(kv, "install:")).length,
    },
    feedback: {
      entries: feedback,
      averageRating: feedback === 0 ? null : Math.round((sum / feedback) * 100) / 100,
      byRating: ratings,
      byOrchestrator: byPick.orchestrator,
      byWorkflow: byPick.workflow,
      bySpecDriven: byPick.specDriven,
    },
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const method = request.method.toUpperCase()

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })

    const ready = store(env)
    if (ready.error) return bad(ready.error, 500)
    const kv = ready.kv

    if (method === "GET" && url.pathname === "/stats") return json(200, await stats(kv), CORS)

    if (method === "DELETE") {
      const match = /^\/v1\/install\/([^/]+)$/.exec(url.pathname)
      if (!match) return bad("not found", 404)
      const token = env && env.DELETE_TOKEN
      if (!token) return bad("deletion is not configured: set the DELETE_TOKEN secret on this Worker", 503)
      const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
      if (!sameSecret(given, token)) return bad("unauthorized", 401)
      const removed = await forget(kv, decodeURIComponent(match[1]))
      return json(200, { removed }, CORS)
    }

    if (method === "POST" && (url.pathname === "/v1/event" || url.pathname === "/v1/feedback")) {
      const raw = await request.text()
      if (new TextEncoder().encode(raw).length > MAX_BODY) return bad(`body is larger than ${MAX_BODY} bytes`, 413)
      let body
      try {
        body = JSON.parse(raw)
      } catch {
        return bad("body must be JSON")
      }
      const checked = check(body, url.pathname === "/v1/feedback" ? "feedback" : undefined)
      if (checked.error) return bad(checked.error)
      await record(kv, checked.event)
      return new Response(null, { status: 202, headers: CORS })
    }

    return bad("not found", 404)
  },
}
