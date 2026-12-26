import worker from "../worker.js"

function kv(behaviour) {
  const map = new Map()
  return {
    map,
    async put(k, v) { if (behaviour === "fail") throw new Error("KV PUT failed: 429 quota exceeded"); map.set(k, String(v)) },
    async get(k) { if (behaviour === "fail") throw new Error("KV GET failed: 429 quota exceeded"); return map.has(k) ? map.get(k) : null },
    async delete(k) { if (behaviour === "fail") throw new Error("KV DELETE failed"); map.delete(k) },
    async list() { if (behaviour === "fail") throw new Error("KV LIST failed: 429 quota exceeded"); return { keys: [], list_complete: true } },
  }
}
const call = (path, e, init) => worker.fetch(new Request("https://c.test" + path, init), e)
let pass = 0, fail = 0
const check = (n, c, d) => { if (c) { pass++; console.log("ok   " + n) } else { fail++; console.log("FAIL " + n + " -> " + JSON.stringify(d)) } }

const dead = { DATA: kv("fail") }
for (const [label, path, init] of [
  ["/stats", "/stats", { method: "GET" }],
  ["heartbeat", "/v1/event", { method: "POST", body: JSON.stringify({ v: 1, event: "heartbeat", install: "5eed0000-0000-4000-8000-000000000001", version: "3.2.0", channel: "stable", os: "linux", arch: "x64", at: new Date().toISOString() }) }],
]) {
  const response = await call(path, dead, init)
  const body = await response.json()
  check(label + " answers 503, not a crash", response.status === 503, response.status)
  check(label + " says why in plain words", /storage is unavailable/.test(body.error), body)
  check(label + " sends retry-after", response.headers.get("retry-after") === "120", response.headers.get("retry-after"))
}
const page = await call("/", dead, { method: "GET" })
check("the page still loads when storage is dead", page.status === 200 && (await page.text()).includes("No ratings yet"), page.status)

// and a healthy KV still works
const ok = { DATA: kv("ok") }
const live = await call("/stats", ok, { method: "GET" })
check("healthy storage still answers 200", live.status === 200, live.status)
const shape = await live.json()
check("shape unchanged", ["installs", "feedback"].every((k) => k in shape), Object.keys(shape))
console.log(`\n${pass} pass, ${fail} fail`)
if (fail) process.exit(1)
