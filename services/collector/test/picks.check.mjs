import worker from "../worker.js"

function fakeKV(pageSize = 1000) {
  const map = new Map(), ttls = new Map()
  return {
    map, ttls,
    async put(k, v, o) { map.set(k, String(v)); ttls.set(k, o?.expirationTtl) },
    async get(k) { return map.has(k) ? map.get(k) : null },
    async delete(k) { map.delete(k) },
    async list({ prefix = "", cursor } = {}) {
      const names = [...map.keys()].filter((k) => k.startsWith(prefix)).sort()
      const start = cursor ? Number(cursor) : 0
      return { keys: names.slice(start, start + pageSize).map((name) => ({ name })), list_complete: start + pageSize >= names.length, cursor: String(start + pageSize) }
    },
  }
}
const env = (kv) => ({ DATA: kv, DELETE_TOKEN: "t" })
const post = (path, body, e) => worker.fetch(new Request("https://c.test" + path, { method: "POST", body: JSON.stringify(body) }), e)
const get = (p, e) => worker.fetch(new Request("https://c.test" + p), e)
const iso = () => new Date().toISOString()
const base = (extra) => ({ v: 1, event: "feedback", install: "3f0c2b1e-9a44-4f77-9d20-2c9c8b7f1a55", version: "3.1.9", channel: "local", os: "linux", arch: "x64", at: iso(), rating: 4, ...extra })
let pass = 0, fail = 0
const check = (n, c, d) => { if (c) { pass++; console.log("ok   " + n) } else { fail++; console.log("FAIL " + n + " -> " + JSON.stringify(d)) } }

// every allowed value, each field
{
  const kv = fakeKV()
  for (const value of ["sec-test", "business", "scrape", "compose"]) await post("/v1/feedback", base({ orchestrator: value }), env(kv))
  for (const value of ["gsd", "speckit", "gstack", "vibe"]) await post("/v1/feedback", base({ workflow: value }), env(kv))
  for (const value of [true, false]) await post("/v1/feedback", base({ specDriven: value }), env(kv))
  const s = (await (await get("/stats", env(kv))).json()).feedback
  check("orchestrator counts", JSON.stringify(s.byOrchestrator) === JSON.stringify({ "sec-test": 1, business: 1, scrape: 1, compose: 1, unknown: 0 }), s.byOrchestrator)
  check("workflow counts", JSON.stringify(s.byWorkflow) === JSON.stringify({ gsd: 1, speckit: 1, gstack: 1, vibe: 1, unknown: 0 }), s.byWorkflow)
  check("specDriven counts", JSON.stringify(s.bySpecDriven) === JSON.stringify({ true: 1, false: 1, unknown: 0 }), s.bySpecDriven)
  check("entries = 10", s.entries === 10, s.entries)
  check("rating untouched", s.byRating["4"] === 10, s.byRating)
}

// a skip: omitted, so it is not stored and not counted
{
  const kv = fakeKV()
  await post("/v1/feedback", base({}), env(kv))
  const s = (await (await get("/stats", env(kv))).json()).feedback
  check("skip: no bucket grows", s.byOrchestrator.unknown === 0 && s.byWorkflow.unknown === 0 && s.bySpecDriven.unknown === 0, s)
  check("skip: entry still counted", s.entries === 1, s.entries)
  const keys = [...kv.map.keys()].filter((k) => k.startsWith("ev:o:") || k.startsWith("ev:w:") || k.startsWith("ev:s:"))
  check("skip: no key written", keys.length === 0, keys)
}

// a bad value for each field
{
  const kv = fakeKV()
  await post("/v1/feedback", base({ orchestrator: "plan" }), env(kv))
  await post("/v1/feedback", base({ workflow: "GSD; drop table" }), env(kv))
  await post("/v1/feedback", base({ specDriven: "yes" }), env(kv))
  const s = (await (await get("/stats", env(kv))).json()).feedback
  check("bad orchestrator -> unknown", s.byOrchestrator.unknown === 1, s.byOrchestrator)
  check("bad workflow -> unknown", s.byWorkflow.unknown === 1, s.byWorkflow)
  check("bad specDriven -> unknown", s.bySpecDriven.unknown === 1, s.bySpecDriven)
  const raw = JSON.stringify([...kv.map.entries()])
  check("no raw value anywhere", !/plan|drop table|"yes"/.test(raw.replace(/"event":"feedback"/g, "")), raw.slice(0, 300))
}

// wrong types are bucketed, never stored raw and never 500
{
  const kv = fakeKV()
  const object = await post("/v1/feedback", base({ orchestrator: { name: "build" } }), env(kv))
  check("object orchestrator accepted and bucketed", object.status === 202, object.status)
  const number = await post("/v1/feedback", base({ specDriven: 1 }), env(kv))
  check("number specDriven accepted and bucketed", number.status === 202, number.status)
  const s = (await (await get("/stats", env(kv))).json()).feedback
  check("both landed in unknown", s.byOrchestrator.unknown === 1 && s.bySpecDriven.unknown === 1, s)
}

// all three together, plus text, and deletion covers every key
{
  const kv = fakeKV()
  await post("/v1/feedback", base({ orchestrator: "compose", workflow: "gsd", specDriven: true, text: "good" }), env(kv))
  const keys = [...kv.map.keys()]
  const eventKeys = keys.filter((k) => k.startsWith("ev:"))
  check("five event keys for one entry", eventKeys.length === 5, eventKeys)
  check("no raw text in a key", keys.every((k) => !k.includes("good")), keys)
  const del = await worker.fetch(new Request("https://c.test/v1/install/3f0c2b1e-9a44-4f77-9d20-2c9c8b7f1a55", { method: "DELETE", headers: { authorization: "Bearer t" } }), env(kv))
  check("deletion removes all five", (await del.json()).removed === 5, "removed")
  const s = (await (await get("/stats", env(kv))).json()).feedback
  check("stats return to zero", s.byOrchestrator.compose === 0 && s.byWorkflow.gsd === 0 && s.bySpecDriven.true === 0, s)
}

// the fields are feedback-only, and the caps still hold
{
  const kv = fakeKV()
  const hb = await post("/v1/event", { v: 1, event: "heartbeat", install: "3f0c2b1e-9a44-4f77-9d20-2c9c8b7f1a55", version: "3.1.9", channel: "local", os: "linux", arch: "x64", at: iso(), workflow: "gsd" }, env(kv))
  check("heartbeat refuses workflow", hb.status === 400, hb.status)
  const extra = await post("/v1/feedback", base({ orchestrator: "compose", prompt: "secret" }), env(kv))
  check("unknown field still refused by name", extra.status === 400 && (await extra.json()).error === "unexpected field: prompt")
  const big = await post("/v1/feedback", base({ text: "x".repeat(5000) }), env(kv))
  check("oversize still 413", big.status === 413, big.status)
  const rating = await post("/v1/feedback", base({ rating: 9 }), env(kv))
  check("rating bounds unchanged", rating.status === 400, rating.status)
}

console.log(`\n${pass} pass, ${fail} fail`)
if (fail) process.exit(1)
