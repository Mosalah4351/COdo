import worker from "../worker.js"

const DAY = 86400
const TOKEN = "s3cret-admin-token"

/** A KV stand-in with the same surface the Worker uses, paged small so the list loop is exercised. */
function fakeKV(pageSize = 3) {
  const map = new Map()
  const ttls = new Map()
  return {
    map,
    ttls,
    async put(key, value, options) {
      map.set(key, String(value))
      ttls.set(key, options?.expirationTtl)
    },
    async get(key) {
      return map.has(key) ? map.get(key) : null
    },
    async delete(key) {
      map.delete(key)
      ttls.delete(key)
    },
    async list({ prefix = "", cursor } = {}) {
      const names = [...map.keys()].filter((key) => key.startsWith(prefix)).sort()
      const start = cursor ? Number(cursor) : 0
      const page = names.slice(start, start + pageSize)
      const next = start + pageSize
      return { keys: page.map((name) => ({ name })), list_complete: next >= names.length, cursor: String(next) }
    },
  }
}

const env = (kv, extra = {}) => ({ DATA: kv, ...extra })
const post = (path, body, e) =>
  worker.fetch(
    new Request(`https://collector.test${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }),
    e,
  )
const get = (path, e) => worker.fetch(new Request(`https://collector.test${path}`, { method: "GET" }), e)
const del = (path, e, token) =>
  worker.fetch(
    new Request(`https://collector.test${path}`, {
      method: "DELETE",
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    }),
    e,
  )

const iso = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86400000).toISOString()
const install = (n) => `3f0c2b1e-9a44-4f77-9d20-2c9c8b7f1a5${n}`

const heartbeat = (extra = {}) => ({
  v: 1,
  event: "heartbeat",
  install: install(5),
  version: "3.1.9",
  channel: "local",
  os: "linux",
  arch: "x64",
  at: iso(),
  ...extra,
})
const feedback = (extra = {}) => ({ ...heartbeat(), event: "feedback", rating: 4, ...extra })

let pass = 0
let fail = 0
function check(name, condition, detail) {
  if (condition) {
    pass += 1
    console.log(`ok   ${name}`)
  } else {
    fail += 1
    console.log(`FAIL ${name}${detail === undefined ? "" : ` -> ${JSON.stringify(detail)}`}`)
  }
}

const stored = (kv) => JSON.parse(kv.map.get([...kv.map.keys()].find((key) => key.startsWith("ev:d:"))))

// 1. a heartbeat is accepted and stored
{
  const kv = fakeKV()
  const response = await post("/v1/event", heartbeat(), env(kv))
  check("heartbeat accepted 202", response.status === 202, response.status)
  const event = [...kv.map.keys()].find((key) => key.startsWith("ev:d:"))
  check("one event row", [...kv.map.keys()].filter((key) => key.startsWith("ev:d:")).length === 1)
  check("install row written", kv.map.has(`install:${install(5)}`))
  check("event TTL 180 days", kv.ttls.get(event) === 180 * DAY, kv.ttls.get(event))
  check("install TTL 400 days", kv.ttls.get(`install:${install(5)}`) === 400 * DAY, kv.ttls.get(`install:${install(5)}`))
}

// 2. agent and model are exact catalog matches, everything else is "unknown"
{
  const kept = fakeKV()
  await post("/v1/event", heartbeat({ agent: "build", model: "openai/gpt-5.2" }), env(kept))
  check("public agent kept", stored(kept).agent === "build", stored(kept).agent)
  check("public model kept", stored(kept).model === "openai/gpt-5.2", stored(kept).model)

  const cases = [
    ["openai/gpt-5-internal-ranker", "custom id that starts like a public family"],
    ["openai/acme-internal-ranker", "private name on a public provider"],
    ["corp-gateway/secret-ranker-v3", "private provider"],
    ["anthropic/claude-sonnet-5.5-preview-acme", "preview suffix on a public id"],
    ["openai/gpt-5.2 ", "trailing space is trimmed, then matched exactly"],
  ]
  for (const [model, label] of cases) {
    const kv = fakeKV()
    await post("/v1/event", heartbeat({ model }), env(kv))
    const value = stored(kv).model
    const expected = model.trim() === "openai/gpt-5.2" ? "openai/gpt-5.2" : "unknown"
    check(`model bucket: ${label}`, value === expected, { model, value })
    check(`raw id not stored: ${label}`, !JSON.stringify([...kv.map.entries()]).includes(model.trim()) || expected !== "unknown")
  }

  const agent = fakeKV()
  await post("/v1/event", heartbeat({ agent: "acme-internal-orchestrator" }), env(agent))
  check("private agent bucketed to unknown", stored(agent).agent === "unknown", stored(agent).agent)

  const known = fakeKV()
  await post("/v1/event", heartbeat({ model: "anthropic/claude-sonnet-5.5" }), env(known))
  check("a catalog id is kept", stored(known).model === "anthropic/claude-sonnet-5.5", stored(known).model)
}

// 3. whitelist
{
  const kv = fakeKV()
  const response = await post("/v1/event", heartbeat({ prompt: "secret" }), env(kv))
  const body = await response.json()
  check("extra field refused by name", response.status === 400 && body.error === "unexpected field: prompt", body)
  check("nothing stored on refusal", kv.map.size === 0)

  const nested = await post("/v1/event", heartbeat({ agent: { name: "build" } }), env(kv))
  check("nested value refused", nested.status === 400, nested.status)
}

// 4. size cap
{
  const kv = fakeKV()
  const response = await post("/v1/event", heartbeat({ model: "m".repeat(5000) }), env(kv))
  check("oversize 413", response.status === 413, response.status)
}

// 5. feedback
{
  const kv = fakeKV()
  const ok = await post("/v1/feedback", feedback({ text: "the judge is quick now" }), env(kv))
  check("feedback accepted", ok.status === 202, ok.status)
  check("rating row written", [...kv.map.keys()].some((key) => key.startsWith("ev:r:4:")))
  const bad = await post("/v1/feedback", feedback({ rating: 6 }), env(kv))
  check("rating 6 refused", bad.status === 400)
  const wrong = await post("/v1/feedback", heartbeat(), env(kv))
  check("/v1/feedback refuses a heartbeat", wrong.status === 400)
  const viaEvent = await post("/v1/event", feedback({ rating: 5 }), env(kv))
  check("/v1/event still takes feedback", viaEvent.status === 202)
}

// 6. stats
{
  const kv = fakeKV()
  await post("/v1/event", heartbeat({ install: install(1), at: iso(0) }), env(kv))
  await post("/v1/event", heartbeat({ install: install(2), at: iso(0) }), env(kv))
  await post("/v1/event", heartbeat({ install: install(3), at: iso(2) }), env(kv))
  await post("/v1/event", heartbeat({ install: install(4), at: iso(30) }), env(kv))
  await post("/v1/feedback", feedback({ install: install(1), rating: 5 }), env(kv))
  await post("/v1/feedback", feedback({ install: install(2), rating: 3 }), env(kv))

  const response = await get("/stats", env(kv))
  const body = await response.json()
  check("stats 200", response.status === 200)
  check("active today = 2", body.installs.activeToday === 2, body.installs)
  check("active last 7 days = 3", body.installs.activeLast7Days === 3, body.installs)
  check("total installs = 4", body.installs.total === 4, body.installs)
  check("feedback entries = 2", body.feedback.entries === 2, body.feedback)
  check("average = 4", body.feedback.averageRating === 4, body.feedback)
  check("by rating", body.feedback.byRating["5"] === 1 && body.feedback.byRating["3"] === 1, body.feedback.byRating)
  check("no install ids in stats", !JSON.stringify(body).includes(install(1)))
}

// 7. deletion is admin-only
{
  const kv = fakeKV()
  await post("/v1/event", heartbeat({ install: install(1) }), env(kv))
  await post("/v1/event", heartbeat({ install: install(1) }), env(kv))
  await post("/v1/event", heartbeat({ install: install(2) }), env(kv))

  const noSecret = await del(`/v1/install/${install(1)}`, env(kv), TOKEN)
  const noSecretBody = await noSecret.json()
  check("no DELETE_TOKEN set: 503 and a reason", noSecret.status === 503 && /DELETE_TOKEN/.test(noSecretBody.error), noSecretBody)
  check("nothing removed without the secret", kv.map.has(`install:${install(1)}`))

  const withSecret = env(kv, { DELETE_TOKEN: TOKEN })
  const anonymous = await del(`/v1/install/${install(1)}`, withSecret)
  check("anonymous delete: 401", anonymous.status === 401, anonymous.status)
  const wrongToken = await del(`/v1/install/${install(1)}`, withSecret, "not-the-token")
  check("wrong token: 401", wrongToken.status === 401, wrongToken.status)
  const empty = await del(`/v1/install/${install(1)}`, withSecret, "")
  check("empty token: 401", empty.status === 401, empty.status)
  check("still nothing removed", kv.map.has(`install:${install(1)}`))

  const response = await del(`/v1/install/${install(1)}`, withSecret, TOKEN)
  const body = await response.json()
  check("right token: 200", response.status === 200, response.status)
  check("delete removed that install's rows", body.removed === 2, body)
  check("other install survives", kv.map.has(`install:${install(2)}`))
  check("deleted install gone", !kv.map.has(`install:${install(1)}`))
  check("no rows left for it", [...kv.map.keys()].every((key) => !key.includes(install(1))))
}

// 8. unbound DATA
{
  const response = await post("/v1/event", heartbeat(), {})
  const body = await response.json()
  check("unbound DATA answers 500 with a reason", response.status === 500 && /bind/i.test(body.error), body)
  const stats = await get("/stats", {})
  check("stats also explains itself", stats.status === 500)
}

// 9. pagination across many keys
{
  const kv = fakeKV(2)
  for (let index = 0; index < 7; index += 1) await post("/v1/event", heartbeat({ install: install(index) }), env(kv))
  const body = await (await get("/stats", env(kv))).json()
  check("list loop reads every page", body.installs.total === 7, body.installs)
}

console.log(`\n${pass} pass, ${fail} fail`)
if (fail > 0) process.exit(1)
