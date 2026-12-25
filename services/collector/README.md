# COdo collector

The endpoint COdo's anonymous heartbeat and in-app feedback are posted to. It is small on purpose: it accepts one
shape of request, keeps it for a fixed time, and can delete an install on request.

**It ships inert.** `ENDPOINT` in `packages/util/src/telemetry.ts` is empty, and an empty endpoint disables sending
entirely - no request, and no consent question either. Nothing reaches this service until that value is set.

## What it accepts

`POST /v1/event` with a JSON body. Every field is checked, and a request with **any** field outside the whitelist is
refused with `400` naming it - nothing is dropped quietly, so a field that should not be there cannot hide.

| field     | heartbeat | feedback | notes                                   |
| --------- | --------- | -------- | --------------------------------------- |
| `v`       | yes       | yes      | must be `1`                             |
| `event`   | yes       | yes      | `heartbeat` or `feedback`               |
| `install` | yes       | yes      | random UUID, created on first launch    |
| `version` | yes       | yes      | COdo version                            |
| `channel` | yes       | yes      | `local`, `beta`, ...                    |
| `os`      | yes       | yes      | `process.platform`                      |
| `arch`    | yes       | yes      | `process.arch`                          |
| `agent`   | optional  | optional | the agent name in use                   |
| `model`   | optional  | optional | `provider/model` in use                 |
| `at`      | yes       | yes      | ISO timestamp from the machine          |
| `rating`  | no        | yes      | whole number 1-5                        |
| `text`    | no        | optional | the words the user typed, max 2000      |
| `orchestrator` | no   | optional | `sec-test`, `business`, `scrape`, `compose` |
| `specDriven` | no     | optional | `true` or `false`                       |
| `workflow` | no       | optional | `gsd`, `speckit`, `gstack`, `vibe`      |

Refused with `400`: unknown field, wrong type, nested object, control characters, empty required field, rating out of
range or not whole, `text` over 2000. Refused with `413`: body over 4096 bytes, checked before parsing. `405` for
anything but `POST` and `DELETE`. CORS is open because the web UI posts from a browser.

The three categorical answers are matched exactly, and a value that is present but not on its list is stored as
`unknown`; the raw value is never kept and never reaches a key. A field the user skipped is not stored or counted at
all, so `unknown` means "sent something we do not recognise", not "declined to answer".

The collector never reads a prompt, a file, a path, a repository name or a model reply, because the client never sends
them: `heartbeatPayload` and `feedbackPayload` in `packages/util/src/telemetry.ts` are the whole of what leaves a
machine.

## GET / (the dashboard)

The Worker serves a self-contained HTML dashboard at `/`: one file, no CDN, no external assets, dark in COdo's purple
and green, with active today, active 7 days, total installs, the rating distribution and the three breakdowns as
bars. It fetches `/stats` itself and refreshes once a minute, so the page and the JSON can never disagree. It renders
zeros as zeros, so an empty collector still looks deliberate.

The page shows counts only. The free-text notes are deliberately not on it: anyone with the URL can read it, and the
notes live in the KV dashboard. A key-protected notes view is possible but is not built.

## GET /stats

Counts only, no install ids and no per-install rows, so it can be opened in a browser:

```json
{
  "generatedAt": "2026-12-26T00:00:00.000Z",
  "installs": { "activeToday": 2, "activeLast7Days": 5, "total": 9 },
  "feedback": {
    "entries": 4,
    "averageRating": 4.25,
    "byRating": { "1": 0, "2": 0, "3": 1, "4": 1, "5": 2 },
    "byOrchestrator": { "sec-test": 1, "business": 0, "scrape": 0, "compose": 1, "unknown": 0 },
    "byWorkflow": { "gsd": 1, "speckit": 0, "gstack": 0, "vibe": 0, "unknown": 0 },
    "bySpecDriven": { "true": 1, "false": 1, "unknown": 0 }
  }
}
```

Each bucket counts entries that carried that answer, so the buckets can add up to less than `entries` when people
skip. KV list is eventually consistent, so a new event can take about a minute to appear here.

## What it stores, and for how long

| row                        | key                    | lifetime                        |
| -------------------------- | ---------------------- | ------------------------------- |
| one event (heartbeat or feedback) | `ev:<install>:<at>:<id>` | **180 days** (`EVENT_RETENTION_DAYS`) |
| the install ID itself      | `install:<id>`         | **400 days** (`INSTALL_RETENTION_DAYS`), pushed out by every event |

Both lifetimes are set as storage TTLs **when the row is written** (Cloudflare KV `expirationTtl`, Redis `EX`), so
expiry does not depend on a cron job, a purge script, or an operator remembering anything. An install that stops
sending stops refreshing its own row and ages out on its own.

There are **no request logs**. The collector stores no IP address, no user agent, no cookie, no referrer and no header
of any kind; the only counters an operator has are the storage keys themselves. That is why there is no
`REQUEST_LOG_RETENTION_DAYS` row to leak: the shortest-lived thing this service holds is a 180-day event. (The
constant exists in `core.ts` for a deployer who adds aggregate counters, and is documented here rather than used.)

## Deletion

`DELETE /v1/install/<install-id>` deletes that install ID and every event recorded under it, and answers
`{"removed": n}`. It is safe to call twice, and it is **admin-only**: the request must carry
`authorization: Bearer <DELETE_TOKEN>`, where `DELETE_TOKEN` is a secret set on the Worker. With no secret set the
route answers `503` and deletes nothing, so a fresh deploy cannot be wiped by a stranger who guesses an install id.
The single-file Worker in `worker.js` (the Cloudflare dashboard version) enforces the same rule.

To delete one install by hand, on either target, remove the same keys: `install:<id>` and everything under
`ev:<id>:`. On Cloudflare KV that is `wrangler kv key delete --prefix`; on Upstash it is `DEL install:<id>` plus
`SCAN`/`DEL` for `ev:<id>:*`.

## Deploy

Two targets, one set of rules: both call `handle()` in `src/core.ts` and add nothing to it, so what one accepts the
other accepts.

### Cloudflare Worker

1. `wrangler kv namespace create CODO_TELEMETRY` and put the returned id in `wrangler.toml`.
2. `wrangler deploy` in this directory.
3. Endpoint: `https://<worker>.<account>.workers.dev/v1/event`.

### Vercel (a project of its own, not the website)

1. Create an Upstash Redis database (free tier) and take its REST URL and token.
2. In a **new** Vercel project pointed at this repo, root directory `services/collector`, set
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
3. Deploy. Endpoint: `https://<project>.vercel.app/api/v1/event`.

### Wiring, one step

Set the endpoint and rebuild:

```ts
// packages/util/src/telemetry.ts
export const ENDPOINT = "https://<the endpoint above>"
```

`CODO_TELEMETRY_ENDPOINT` overrides it for a single run (that is how the tests and the local collector are used), and
`codo telemetry status` prints which endpoint is in effect and whether it is configured.

### The check that proves a real heartbeat reached it

From a checkout, with consent on and no heartbeat sent yet today:

```bash
export CODO_TELEMETRY_ENDPOINT="https://<the endpoint above>"
codo telemetry on          # consent, without clicking through the dialog
codo telemetry status      # configured: true, enabled: true, last heartbeat: none
codo                       # one launch: the heartbeat goes out on start, TUI or `codo serve` alike
codo telemetry status      # last heartbeat: <timestamp>
```

Then read the storage: one key `ev:<install>:...` with `"event":"heartbeat"` and today's `at`, and one
`install:<id>` row whose value is the same timestamp. A `202` with no key means the write failed, and an empty key
list means the request never left the machine - `codo telemetry status` distinguishes the two.
