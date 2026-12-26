import worker from "../worker.js"

function countingKV() {
  const map = new Map(), ttls = new Map()
  const ops = { get: 0, put: 0, delete: 0, list: 0 }
  const kv = {
    map, ttls, ops,
    async put(k, v, o) { ops.put++; map.set(k, String(v)); ttls.set(k, o?.expirationTtl) },
    async get(k) { ops.get++; return map.has(k) ? map.get(k) : null },
    async delete(k) { ops.delete++; map.delete(k) },
    async list() { ops.list++; return { keys: [], list_complete: true } },
    reset() { ops.get = ops.put = ops.delete = ops.list = 0 },
  }
  return kv
}
const env = (kv) => ({ DATA: kv, DELETE_TOKEN: "t" })
const post = (p, b, e) => worker.fetch(new Request("https://c.test" + p, { method: "POST", body: JSON.stringify(b) }), e)
const get = (p, e) => worker.fetch(new Request("https://c.test" + p), e)
const iso = (d = 0) => new Date(Date.now() - d * 86400000).toISOString()
const install = (n) => "5eed0000-0000-4000-8000-0000000000" + String(n).padStart(2, "0")
const hb = (n, extra = {}) => ({ v: 1, event: "heartbeat", install: install(n), version: "3.2.0", channel: "stable", os: "linux", arch: "x64", at: iso(), ...extra })
const fb = (n, rating, extra = {}) => ({ ...hb(n), event: "feedback", rating, ...extra })

let pass = 0, fail = 0
const check = (n, c, d) => { if (c) { pass++; console.log("ok   " + n) } else { fail++; console.log("FAIL " + n + " -> " + JSON.stringify(d)) } }

// operation cost
{
  const kv = countingKV()
  kv.reset(); await post("/v1/event", hb(1), env(kv))
  check("new heartbeat: 2 reads, 2 writes, 0 lists", kv.ops.get === 2 && kv.ops.put === 2 && kv.ops.list === 0, kv.ops)

  kv.reset(); await post("/v1/event", hb(1), env(kv))
  check("returning heartbeat: 2 reads, 1 write, 0 lists", kv.ops.get === 2 && kv.ops.put === 1 && kv.ops.list === 0, kv.ops)

  kv.reset(); await post("/v1/feedback", fb(1, 5, { orchestrator: "compose", workflow: "gsd", specDriven: true }), env(kv))
  check("feedback: 2 reads, 1 write, 0 lists", kv.ops.get === 2 && kv.ops.put === 1 && kv.ops.list === 0, kv.ops)

  kv.reset(); await get("/stats", env(kv))
  check("stats: 8 reads, 0 writes, 0 lists", kv.ops.get === 8 && kv.ops.put === 0 && kv.ops.list === 0, kv.ops)

  kv.reset(); await get("/", env(kv))
  check("dashboard: no storage operations at all", kv.ops.get + kv.ops.put + kv.ops.list + kv.ops.delete === 0, kv.ops)
}

// numbers
{
  const kv = countingKV()
  for (let n = 1; n <= 19; n++) await post("/v1/event", hb(n), env(kv))
  await post("/v1/feedback", fb(1, 1), env(kv))
  await post("/v1/feedback", fb(2, 5, { orchestrator: "business", workflow: "gsd", specDriven: true }), env(kv))
  for (let n = 3; n <= 7; n++) await post("/v1/feedback", fb(n, 5), env(kv))
  const s = await (await get("/stats", env(kv))).json()
  check("19 installs", s.installs.total === 19 && s.installs.activeToday === 19 && s.installs.activeLast7Days === 19, s.installs)
  check("7 entries, average 4.43", s.feedback.entries === 7 && s.feedback.averageRating === 4.43, s.feedback)
  check("rating buckets", JSON.stringify(s.feedback.byRating) === JSON.stringify({ 1: 1, 2: 0, 3: 0, 4: 0, 5: 6 }), s.feedback.byRating)
  check("orchestrator bucket", s.feedback.byOrchestrator.business === 1 && s.feedback.byOrchestrator["sec-test"] === 0, s.feedback.byOrchestrator)
  check("workflow bucket", s.feedback.byWorkflow.gsd === 1, s.feedback.byWorkflow)
  check("specDriven bucket", s.feedback.bySpecDriven.true === 1 && s.feedback.bySpecDriven.false === 0, s.feedback.bySpecDriven)
}

// dedup and the rolling window
{
  const kv = countingKV()
  await post("/v1/event", hb(1), env(kv))
  await post("/v1/event", hb(1), env(kv))
  await post("/v1/event", hb(1), env(kv))
  const s = await (await get("/stats", env(kv))).json()
  check("same install three times is one install", s.installs.total === 1 && s.installs.activeToday === 1, s.installs)

  const old = countingKV()
  await post("/v1/event", hb(2), env(old))
  // age the shard by ten days, then let one new event prune it
  for (const [key, value] of old.map.entries()) {
    if (!key.startsWith("agg:")) continue
    const shard = JSON.parse(value)
    for (const hash of Object.keys(shard.recent)) shard.recent[hash] = iso(10).slice(0, 10)
    old.map.set(key, JSON.stringify(shard))
  }
  await post("/v1/event", hb(3), env(old))
  const aged = await (await get("/stats", env(old))).json()
  check("an install quiet for ten days drops out of the week", aged.installs.activeLast7Days === 1 && aged.installs.activeToday === 1, aged.installs)
  check("but it stays in the total", aged.installs.total === 2, aged.installs)
}

// no install id is stored anywhere
{
  const kv = countingKV()
  await post("/v1/event", hb(1), env(kv))
  const dump = JSON.stringify([...kv.map.entries()])
  check("raw install id is nowhere in storage", !dump.includes(install(1)), dump.slice(0, 120))
}

// deletion
{
  const kv = countingKV()
  await post("/v1/event", hb(1), env(kv))
  await post("/v1/event", hb(2), env(kv))
  kv.reset()
  const response = await worker.fetch(new Request("https://c.test/v1/install/" + install(1), { method: "DELETE", headers: { authorization: "Bearer t" } }), env(kv))
  check("delete: 1 read, 1 write, 1 delete, 0 lists", kv.ops.get === 1 && kv.ops.put === 1 && kv.ops.delete === 1 && kv.ops.list === 0, kv.ops)
  check("delete answers", response.status === 200, response.status)
  const s = await (await get("/stats", env(kv))).json()
  check("deleted install leaves the active count", s.installs.activeToday === 1, s.installs)
}

console.log(`\n${pass} pass, ${fail} fail`)
if (fail) process.exit(1)
