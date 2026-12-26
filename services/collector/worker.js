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
const PAGE = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>COdo collector</title>\n<style>\n  :root{\n    --bg:#08080c; --card:#0f0f17; --line:#1e1e2b; --ink:#f2f2f7; --muted:#8b8ba0;\n    --purple:#8b5cf6; --green:#22c55e; --dim:#22222f;\n  }\n  *{box-sizing:border-box}\n  html{background-color:var(--bg);color:var(--ink)}\n  html{\n    background-image:radial-gradient(900px 460px at 22% -10%, rgba(139,92,246,.16), transparent 70%),\n                     radial-gradient(760px 420px at 82% -6%, rgba(34,197,94,.10), transparent 68%);\n    background-repeat:no-repeat;\n    background-attachment:fixed;\n  }\n  body{\n    margin:0;background:transparent;color:var(--ink);\n    font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,Helvetica,Arial,sans-serif;\n    padding:32px 28px 48px; max-width:1120px; margin:0 auto;\n  }\n  header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:26px}\n  .brand{display:flex;align-items:baseline;gap:12px}\n  .mark{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:700;letter-spacing:-.5px}\n  .mark .c{color:var(--purple)} .mark .d{color:var(--green)}\n  .tag{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}\n  .meta{display:flex;align-items:center;gap:14px;font-size:12px;color:var(--muted)}\n  button{\n    background:transparent;color:var(--ink);border:1px solid var(--line);border-radius:9px;\n    padding:7px 13px;font-size:12px;cursor:pointer;font-family:inherit;\n  }\n  button:hover{border-color:var(--purple);color:#fff}\n  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:14px}\n  .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px 22px}\n  .card.hero{position:relative;overflow:hidden}\n  .card.hero::after{content:\"\";position:absolute;inset:0;background:linear-gradient(180deg,rgba(139,92,246,.09),transparent 58%);pointer-events:none}\n  .label{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);margin-bottom:14px}\n  .num{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:56px;line-height:1;font-weight:700;letter-spacing:-2px;font-variant-numeric:tabular-nums}\n  .num.green{color:var(--green)} .num.purple{color:#b79cff}\n  .sub{margin-top:10px;font-size:12px;color:var(--muted)}\n  .split{display:grid;grid-template-columns:340px 1fr;gap:14px;margin-bottom:14px}\n  .rate{display:flex;align-items:baseline;gap:14px}\n  .rate[hidden]{display:none}\n  .empty{font-size:20px;line-height:1.5;color:var(--ink)}\n  .empty span{display:block;margin-top:8px;font-size:13px;color:var(--muted)}\n  .empty[hidden]{display:none}\n  .rate .num{font-size:72px}\n  .stars{color:var(--green);font-size:16px;letter-spacing:3px}\n  .bars{display:flex;flex-direction:column;gap:9px}\n  .bar{display:grid;grid-template-columns:52px 1fr 46px;align-items:center;gap:12px;font-size:12px;color:var(--muted)}\n  .track{height:9px;background:var(--dim);border-radius:99px;overflow:hidden}\n  .fill{height:100%;border-radius:99px;background:linear-gradient(90deg,var(--purple),var(--green));transition:width .35s ease}\n  .fill.zero{background:var(--dim)}\n  .val{font-family:ui-monospace,monospace;color:var(--ink);text-align:right;font-variant-numeric:tabular-nums}\n  .three{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}\n  .three .label{margin-bottom:16px}\n  .three .bar{grid-template-columns:96px 1fr 40px;gap:10px}\n  footer{margin-top:22px;font-size:12px;color:var(--muted);display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}\n  footer a{color:#a78bfa;text-decoration:none}\n  footer a:hover{text-decoration:underline}\n  .err{border-color:#7f1d1d;color:#fca5a5}\n  @media (max-width:820px){\n    .grid,.three{grid-template-columns:1fr}\n    .split{grid-template-columns:1fr}\n    .num{font-size:46px}\n  }\n</style>\n</head>\n<body>\n<header>\n  <div class=\"brand\">\n    <div class=\"mark\"><span class=\"c\">co</span><span class=\"d\">do</span></div>\n    <div class=\"tag\">collector &middot; anonymous usage</div>\n  </div>\n  <div class=\"meta\"><span id=\"stamp\">loading</span><button id=\"refresh\" type=\"button\">Refresh</button></div>\n</header>\n\n<div class=\"grid\">\n  <div class=\"card hero\"><div class=\"label\">Active today</div><div class=\"num green\" id=\"today\">0</div><div class=\"sub\">installs that pinged</div></div>\n  <div class=\"card hero\"><div class=\"label\">Last 7 days</div><div class=\"num\" id=\"week\">0</div><div class=\"sub\">distinct installs</div></div>\n  <div class=\"card hero\"><div class=\"label\">Total installs</div><div class=\"num purple\" id=\"total\">0</div><div class=\"sub\">ever seen</div></div>\n</div>\n\n<div class=\"split\">\n  <div class=\"card\">\n    <div class=\"label\">Feedback</div>\n    <div class=\"rate\" id=\"rate\" hidden><div class=\"num\" id=\"avg\"></div><div><div class=\"stars\" id=\"stars\"></div><div class=\"sub\" id=\"entries\"></div></div></div>\n    <div class=\"empty\" id=\"empty\">No ratings yet.<br><span>The box appears after someone finishes a task.</span></div>\n  </div>\n  <div class=\"card\">\n    <div class=\"label\">Rating distribution</div>\n    <div class=\"bars\" id=\"ratings\"></div>\n  </div>\n</div>\n\n<div class=\"three\">\n  <div class=\"card\"><div class=\"label\">Orchestrator</div><div class=\"bars\" id=\"orchestrator\"></div></div>\n  <div class=\"card\"><div class=\"label\">Workflow</div><div class=\"bars\" id=\"workflow\"></div></div>\n  <div class=\"card\"><div class=\"label\">Spec-driven</div><div class=\"bars\" id=\"spec\"></div></div>\n</div>\n\n<footer>\n  <span>Counts only. No notes, no install ids, nothing typed by anyone.</span>\n  <span><a href=\"/stats\">/stats</a> is the same data as JSON</span>\n</footer>\n\n<script>\n  function bar(row, max) {\n    var width = max > 0 ? Math.round((row.count / max) * 100) : 0;\n    var el = document.createElement(\"div\");\n    el.className = \"bar\";\n    var track = document.createElement(\"div\");\n    track.className = \"track\";\n    var fill = document.createElement(\"div\");\n    fill.className = \"fill\" + (row.count === 0 ? \" zero\" : \"\");\n    fill.style.width = width + \"%\";\n    track.appendChild(fill);\n    var name = document.createElement(\"span\");\n    name.textContent = row.name;\n    var val = document.createElement(\"span\");\n    val.className = \"val\";\n    val.textContent = row.count;\n    el.appendChild(name); el.appendChild(track); el.appendChild(val);\n    return el;\n  }\n\n  function paint(id, rows) {\n    var host = document.getElementById(id);\n    host.textContent = \"\";\n    var max = 0;\n    for (var i = 0; i < rows.length; i++) if (rows[i].count > max) max = rows[i].count;\n    for (var j = 0; j < rows.length; j++) host.appendChild(bar(rows[j], max));\n  }\n\n  function stars(value) {\n    if (value === null) return \"\";\n    var full = Math.round(value);\n    var out = \"\";\n    for (var i = 0; i < 5; i++) out += i < full ? \"\\u2605\" : \"\\u2606\";\n    return out;\n  }\n\n  function load() {\n    document.getElementById(\"stamp\").textContent = \"loading\";\n    fetch(\"/stats\", { cache: \"no-store\" })\n      .then(function (r) { return r.json(); })\n      .then(function (d) {\n        var installs = d.installs || {}, feedback = d.feedback || {};\n        document.getElementById(\"today\").textContent = installs.activeToday || 0;\n        document.getElementById(\"week\").textContent = installs.activeLast7Days || 0;\n        document.getElementById(\"total\").textContent = installs.total || 0;\n\n        var entries = feedback.entries || 0;\n        var avg = feedback.averageRating;\n        document.getElementById(\"rate\").hidden = entries === 0;\n        document.getElementById(\"empty\").hidden = entries !== 0;\n        if (entries > 0) {\n          document.getElementById(\"avg\").textContent = String(avg);\n          document.getElementById(\"stars\").textContent = stars(avg);\n          document.getElementById(\"entries\").textContent = entries + (entries === 1 ? \" rating\" : \" ratings\");\n        }\n\n        var byRating = feedback.byRating || {};\n        var ratings = [];\n        for (var r = 5; r >= 1; r--) ratings.push({ name: r + \" \\u2605\", count: byRating[String(r)] || 0 });\n        paint(\"ratings\", ratings);\n\n        function picks(key, values, label) {\n          var source = feedback[key] || {};\n          var rows = [];\n          for (var i = 0; i < values.length; i++) rows.push({ name: label(values[i]), count: source[values[i]] || 0 });\n          if (source.unknown) rows.push({ name: \"unknown\", count: source.unknown });\n          return rows;\n        }\n\n        paint(\"orchestrator\", picks(\"byOrchestrator\", [\"sec-test\", \"business\", \"scrape\", \"compose\"], function (v) { return v; }));\n        paint(\"workflow\", picks(\"byWorkflow\", [\"gsd\", \"speckit\", \"gstack\", \"vibe\"], function (v) { return v.toUpperCase(); }));\n        paint(\"spec\", picks(\"bySpecDriven\", [\"true\", \"false\"], function (v) { return v === \"true\" ? \"yes\" : \"no\"; }));\n\n        var at = d.generatedAt ? new Date(d.generatedAt) : new Date();\n        document.getElementById(\"stamp\").textContent = \"updated \" + at.toLocaleTimeString();\n      })\n      .catch(function () {\n        document.getElementById(\"stamp\").textContent = \"cannot read /stats\";\n      });\n  }\n\n  document.getElementById(\"refresh\").addEventListener(\"click\", load);\n  load();\n  setInterval(load, 300000);\n</script>\n</body>\n</html>\n"

const CUSTOM = "unknown"

/**
 * The feedback box's three categorical answers, all optional and all exact-match. A value that is present but not on
 * the list becomes CUSTOM, and a field the user skipped is not stored or counted at all, so "unknown" means "sent
 * something we do not recognise" rather than "declined to answer". The stored token is always one of these literals,
 * so nothing typed can reach a key or a stats page.
 */
const PICKS = [
  { field: "orchestrator", bucket: "byOrchestrator", values: ["sec-test", "business", "scrape", "compose"] },
  { field: "workflow", bucket: "byWorkflow", values: ["gsd", "speckit", "gstack", "vibe"] },
  { field: "specDriven", bucket: "bySpecDriven", values: [true, false] },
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

/**
 * Storage, kept to a fixed number of operations per request.
 *
 * The first version answered /stats by listing keys: about twenty-six list requests per page view, and a list request
 * is the scarcest thing on the free tier (1,000 a day). The dashboard polled once a minute, so one open tab could ask
 * for tens of thousands of lists a day. Now every event folds itself into one of eight small aggregate blobs and
 * /stats reads those eight keys. Nothing lists anything, ever.
 *
 *   agg:<0..7>   total installs, the last seven days of install hashes, and the feedback counters
 *   s:<hash>     that this install has been counted, so a returning install is not counted twice
 *
 * The install id is hashed before it is stored, so a dump of the namespace holds no identifier that came off a
 * machine. Eight shards exist because a counter is a read-modify-write and KV allows one write per second per key;
 * sharding keeps simultaneous heartbeats from colliding on the same key.
 */
const SHARDS = 8
const RECENT_DAYS = 7

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  let out = ""
  for (const byte of new Uint8Array(bytes)) out += byte.toString(16).padStart(2, "0")
  return out.slice(0, 32)
}

const shardKey = (n) => `agg:${n}`
const seenKey = (hash) => `s:${hash}`
const shardOf = (hash) => Number.parseInt(hash.slice(0, 4), 16) % SHARDS

function emptyShard() {
  return {
    total: 0,
    recent: {},
    agents: {},
    models: {},
    feedback: { entries: 0, sum: 0, byRating: {}, byOrchestrator: {}, byWorkflow: {}, bySpecDriven: {} },
  }
}

async function readShard(kv, index) {
  const raw = await kv.get(shardKey(index))
  if (!raw) return emptyShard()
  try {
    const value = JSON.parse(raw)
    const base = emptyShard()
    return {
      total: Number.isFinite(value.total) ? value.total : 0,
      recent: value.recent && typeof value.recent === "object" ? value.recent : {},
      agents: value.agents && typeof value.agents === "object" ? value.agents : {},
      models: value.models && typeof value.models === "object" ? value.models : {},
      feedback: { ...base.feedback, ...(value.feedback || {}) },
    }
  } catch {
    return emptyShard()
  }
}

/** Keeps the rolling window honest: anything older than a week stops counting as active. */
function prune(recent, day) {
  const floor = new Date(Date.parse(day + "T00:00:00Z") - (RECENT_DAYS - 1) * 86400000).toISOString().slice(0, 10)
  for (const [hash, date] of Object.entries(recent)) if (date < floor) delete recent[hash]
  const keys = Object.keys(recent)
  if (keys.length > 5000) for (const hash of keys.slice(0, keys.length - 5000)) delete recent[hash]
}

/** One event: two reads and at most two writes, and no listing of any kind. */
async function record(kv, event) {
  const hash = await digest(event.install)
  const index = shardOf(hash)
  const day = today()
  const [seen, shard] = await Promise.all([kv.get(seenKey(hash)), readShard(kv, index)])

  if (seen === null) shard.total += 1
  shard.recent[hash] = day
  prune(shard.recent, day)

  // Only the coarse token is kept: the allowlist value, or "unknown". Nothing typed reaches storage.
  if (event.agent) shard.agents[event.agent] = (shard.agents[event.agent] || 0) + 1
  if (event.model) shard.models[event.model] = (shard.models[event.model] || 0) + 1

  if (event.event === "feedback") {
    const feedback = shard.feedback
    feedback.entries = (feedback.entries || 0) + 1
    feedback.sum = (feedback.sum || 0) + event.rating
    const rating = String(event.rating)
    feedback.byRating[rating] = (feedback.byRating[rating] || 0) + 1
    for (const pick of PICKS) {
      if (event[pick.field] === undefined) continue
      const token = String(event[pick.field])
      const bucket = feedback[pick.bucket]
      bucket[token] = (bucket[token] || 0) + 1
    }
  }

  await kv.put(shardKey(index), JSON.stringify(shard))
  if (seen === null) await kv.put(seenKey(hash), day, { expirationTtl: INSTALL_RETENTION })
}

/**
 * Deletion removes the install from the active window and forgets its marker, so it stops counting from now on. The
 * counters it already contributed to are aggregates and cannot be un-added; the page reports counts, not rows.
 */
async function forget(kv, install) {
  const hash = await digest(install)
  const index = shardOf(hash)
  const shard = await readShard(kv, index)
  const had = shard.recent[hash] !== undefined
  if (had) {
    delete shard.recent[hash]
    await kv.put(shardKey(index), JSON.stringify(shard))
  }
  await kv.delete(seenKey(hash))
  return { removed: had ? 1 : 0 }
}

/** Eight reads, nothing else. */
async function stats(kv) {
  const day = today()
  const shards = await Promise.all(Array.from({ length: SHARDS }, (_, index) => readShard(kv, index)))

  let total = 0
  let activeToday = 0
  let activeWeek = 0
  let entries = 0
  let sum = 0
  const byRating = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  const picks = { orchestrator: {}, workflow: {}, specDriven: {} }
  const agents = {}
  const models = {}

  // A shard is pruned when it is next written, so a stale entry can sit in a shard nobody has touched; the window is
  // applied here as well, which costs nothing and keeps the count honest without a background job.
  const floor = new Date(Date.parse(day + "T00:00:00Z") - (RECENT_DAYS - 1) * 86400000).toISOString().slice(0, 10)

  for (const shard of shards) {
    total += shard.total
    for (const date of Object.values(shard.recent)) {
      if (date < floor) continue
      activeWeek += 1
      if (date === day) activeToday += 1
    }
    for (const [name, count] of Object.entries(shard.agents)) agents[name] = (agents[name] || 0) + count
    for (const [name, count] of Object.entries(shard.models)) models[name] = (models[name] || 0) + count
    const feedback = shard.feedback
    entries += feedback.entries || 0
    sum += feedback.sum || 0
    for (const rating of [1, 2, 3, 4, 5]) byRating[rating] += feedback.byRating[String(rating)] || 0
    for (const pick of PICKS) {
      const source = feedback[pick.bucket] || {}
      const target = picks[pick.field]
      for (const [value, count] of Object.entries(source)) target[value] = (target[value] || 0) + count
    }
  }

  const buckets = (field, values) => {
    const out = {}
    for (const value of values) out[value] = picks[field][value] || 0
    out[CUSTOM] = picks[field][CUSTOM] || 0
    return out
  }

  return {
    generatedAt: new Date().toISOString(),
    installs: { activeToday, activeLast7Days: activeWeek, total },
    feedback: {
      entries,
      averageRating: entries === 0 ? null : Math.round((sum / entries) * 100) / 100,
      byRating,
      byOrchestrator: buckets("orchestrator", ["sec-test", "business", "scrape", "compose"]),
      byWorkflow: buckets("workflow", ["gsd", "speckit", "gstack", "vibe"]),
      bySpecDriven: buckets("specDriven", ["true", "false"]),
    },
    usage: { byAgent: agents, byModel: models },
  }
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env)
    } catch (error) {
      // KV can fail hard: quota exhausted, a 429 from the platform, a bad binding. The page and the clients get a
      // clear answer instead of the runtime's bare 1101, and nothing is logged with anyone's data in it.
      const reason = String((error && error.message) || error || "unknown").slice(0, 140)
      return json(
        503,
        { error: "collector storage is unavailable right now", reason },
        { ...CORS, "retry-after": "120" },
      )
    }
  },
}

async function route(request, env) {
    const url = new URL(request.url)
    const method = request.method.toUpperCase()

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: CORS })

    // The dashboard is a static page; it reads /stats itself, so it works even before DATA is bound.
    if (method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return new Response(PAGE, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
        },
      })
    }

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
  }
