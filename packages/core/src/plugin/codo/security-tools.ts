import { AGENT_TEXTS } from "../../../codo-agents/index"
export * as CodoSecurityTools from "./security-tools.js"

import { Effect, Schema } from "effect"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import type { Context } from "@opencode/plugin/effect/plugin"
import { Location } from "../../location.js"
import { Permission } from "../../permission.js"
import { evaluateGate, type GateBlockReason } from "./security/scope-gate.js"
import { FindingInput, fingerprintFinding } from "./security/finding.js"
import { loadBaseline } from "./security/baseline.js"
import { safeFs } from "./security/fs.js"
declare const OPENCODE_CHANNEL: string | undefined

const PROBE_DESCRIPTION = AGENT_TEXTS["sec_probe-tool"]!
const FINDING_DESCRIPTION = AGENT_TEXTS["sec_finding-tool"]!

/** Response bodies are evidence, not content to consume. Keep them small. */
const MAX_BODY_BYTES = 8 * 1024
const EVIDENCE_BODY_CHARS = 2 * 1024
const REQUEST_TIMEOUT = 20 * 1000

/** Per-dispatch budget. A pentest confirms a hypothesis; it does not sweep. */
const MAX_REQUESTS_PER_SESSION = 100
const MIN_INTERVAL_MS = 100 // <= 10 req/s

/** Headers that must never be echoed into a findings document. */
const REDACTED_HEADERS = new Set(["authorization", "proxy-authorization", "cookie", "set-cookie"])

const PASSIVE_METHODS = new Set(["GET", "HEAD"])

const ProbeInput = Schema.Struct({
  url: Schema.String.annotate({ description: "Absolute http(s) URL. Must be inside the scope file's targets." }),
  method: Schema.optional(Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "OPTIONS", "DELETE"])).annotate({
    description: "HTTP method. Defaults to GET. DELETE is always refused.",
  }),
  headers: Schema.optional(Schema.Record(Schema.String, Schema.String)).annotate({
    description: "Extra request headers.",
  }),
  body: Schema.optional(Schema.String).annotate({
    description: "Request body. Requires allow_active_scan in the scope file.",
  }),
  note: Schema.optional(Schema.String).annotate({
    description: "One line on what this request is meant to prove.",
  }),
})

/**
 * Reason codes returned to the model. The scope gate's own vocabulary is
 * reused verbatim so a persona can relay it without translation, plus the
 * modes this tool enforces on top of the gate.
 */
export type BlockReason =
  | GateBlockReason
  | "destructive-method"
  | "active-scan-required"
  | "budget-exhausted"
  | "bad-url"

const FindingsInput = Schema.Struct({
  findings: Schema.Array(FindingInput).annotate({
    description: "One entry per finding. id and fingerprint are assigned by the runtime.",
  }),
  rescan: Schema.optional(Schema.Boolean).annotate({
    description:
      "Set true only when a scanner actually re-ran. Required to transition a previously `fixed` finding back to `open`.",
  }),
})


// Findings live in <project>/.codo/security/findings.json (COdo's old build used a database table).
type Row = { id: string; fingerprint: string; status: string; severity: string; time_created: number; time_status_changed: number | null } & Record<string, any>
const storeFile = (dir: string) => path.join(dir, ".codo", "security", "findings.json")
const readStore = (dir: string): Row[] => {
  try {
    return JSON.parse(fs.readFileSync(storeFile(dir), "utf8"))
  } catch {
    return []
  }
}
const writeStore = (dir: string, rows: Row[]) => {
  fs.mkdirSync(path.dirname(storeFile(dir)), { recursive: true })
  fs.writeFileSync(storeFile(dir), JSON.stringify(rows, null, 2))
}
const newId = () => "fnd_" + Date.now().toString(36).padStart(9, "0") + Math.random().toString(36).slice(2, 10)

const Output = Schema.Struct({ blocked: Schema.optional(Schema.Boolean), reason: Schema.optional(Schema.String) })

export const Plugin = {
  id: "codo.tool.security",
  effect: Effect.fn("CodoSecurityTools.Plugin")(function* (ctx: Context) {
    const permission = yield* Permission.Service
    const location = yield* Location.Service
    // Request budget, per session. Lives here because a budget the model can ignore is not a budget.
    const budget = new Map<string, { count: number; last: number }>()

    yield* ctx.tool.transform((editor) => {
      // Release builds leave the active probe out of the binary entirely. The condition is written
      // inline so the bundle's channel define folds it to `false` and drops this whole block; a
      // value read from another module would only be checked at runtime. See ./channel.ts.
      if (
        typeof OPENCODE_CHANNEL === "undefined"
          ? process.env.OPENCODE_CHANNEL !== "prod"
          : OPENCODE_CHANNEL !== "prod"
      )
        editor.add({
        name: "sec_probe",
        description: PROBE_DESCRIPTION,
        input: ProbeInput,
        output: Output,
        options: { codemode: false },
        execute: (params: Schema.Schema.Type<typeof ProbeInput>, context: any) =>
          Effect.gen(function* () {
            const run = Effect.gen(function* () {
          const method = params.method ?? "GET"
              const blocked = (reason: BlockReason, detail: string, recommendation: string): Tool.ExecuteResult => ({
                title: `sec_probe blocked (${reason})`,
                metadata: { blocked: true, reason },
                output: [
                  `## SEC-RESULT skill=sec-test:scope-gate status=blocked reason=${reason}`,
                  ``,
                  `Target: ${params.url}`,
                  `Detail: ${detail}`,
                  `Recommendation: ${recommendation}`,
                  ``,
                  `No request was sent. Relay this reason to the user verbatim and stop.`,
                ].join("\n"),
              })
    
              if (!/^https?:\/\//i.test(params.url)) {
                return blocked("bad-url", `'${params.url}' is not an absolute http(s) URL`, "Pass a full URL including scheme.")
              }
              if (method === "DELETE") {
                return blocked(
                  "destructive-method",
                  "DELETE is refused regardless of scope",
                  "Confirm the authorization weakness with a read-only request instead; never exercise the destructive path.",
                )
              }
    
              const gate = yield* evaluateGate({ projectDir: location.directory, fs: safeFs, target: params.url })
              if (!gate.ok) {
                return blocked(
                  gate.reason,
                  gate.detail,
                  gate.reason === "missing"
                    ? "Create .codo/security-scope.json via the sec-test:scope skill, then retry."
                    : gate.reason === "expired"
                      ? "Refresh the scope file's `expires` after re-confirming authorization."
                      : gate.reason === "target-not-in-scope"
                        ? "Add the target to scope.targets only with explicit user authorization."
                        : "Fix the scope file so it satisfies the schema.",
                )
              }
    
              const active = gate.scope.allow_active_scan === true
              if (!active && !PASSIVE_METHODS.has(method)) {
                return blocked(
                  "active-scan-required",
                  `method ${method} needs allow_active_scan, which is false`,
                  "Ask the user to authorize active scanning, or confirm the finding passively.",
                )
              }
              if (!active && params.body !== undefined) {
                return blocked(
                  "active-scan-required",
                  "a request body needs allow_active_scan, which is false",
                  "Ask the user to authorize active scanning, or drop the body.",
                )
              }
    
              const seen = budget.get(context.sessionID) ?? { count: 0, last: 0 }
              if (seen.count >= MAX_REQUESTS_PER_SESSION) {
                return blocked(
                  "budget-exhausted",
                  `this session has already issued ${seen.count} probes (cap ${MAX_REQUESTS_PER_SESSION})`,
                  "Report what you have. Start a new dispatch if genuinely more coverage is authorized.",
                )
              }
    
              yield* permission.assert({
                action: "sec_probe",
                resources: [params.url],
                // Deliberately NOT ["*"]: an "always allow" on this tool would let a
                // later in-scope approval silently cover a different host.
                save: [params.url],
                metadata: { url: params.url, method, note: params.note, active_scan: active },
                ...Permission.invocation(context),
              })
    
              const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - seen.last))
              if (wait > 0) yield* Effect.sleep(wait)
              budget.set(context.sessionID, { count: seen.count + 1, last: Date.now() })
    
              // Redirects are NOT followed: a redirect could leave the authorized scope. The Location header is
              // returned as evidence and the agent must probe the new URL through the gate.
              const attempt = yield* Effect.tryPromise({
                try: async () => {
                  const response = await fetch(params.url, {
                    method,
                    headers: { "User-Agent": "COdo-sec-pentest (authorized scope-gated probe)", ...(params.headers ?? {}) },
                    body: params.body,
                    redirect: "manual",
                    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
                  })
                  const buffer = await response.arrayBuffer()
                  const headers: Record<string, string> = {}
                  response.headers.forEach((v, k) => (headers[k] = v))
                  return { response: { status: response.status, headers }, buffer }
                },
                catch: (error) => error,
              }).pipe(
                Effect.map((success) => ({ _tag: "Success" as const, success })),
                Effect.catch((failure) => Effect.succeed({ _tag: "Failure" as const, failure })),
              )
    
              if (attempt._tag === "Failure") {
                return {
                  title: `${method} ${params.url} → transport error`,
                  metadata: { method, url: params.url, transport_error: true },
                  output: [
                    `## SEC-RESULT skill=sec-test:pentest status=partial reason=transport-error`,
                    ``,
                    `Target: ${params.url}`,
                    `The request was authorized and sent, but the transport failed:`,
                    "```",
                    String(attempt.failure),
                    "```",
                    ``,
                    `This is an observation, not a vulnerability. Confirm the host is reachable`,
                    `and the port/scheme are right before treating it as a finding.`,
                  ].join("\n"),
                }
              }
    
              const response = attempt.success.response
              const buffer = attempt.success.buffer
              const truncatedTransport = buffer.byteLength > MAX_BODY_BYTES
              const text = Buffer.from(buffer.slice(0, MAX_BODY_BYTES)).toString("utf8")
              const evidence = text.length > EVIDENCE_BODY_CHARS ? text.slice(0, EVIDENCE_BODY_CHARS) : text
    
              const headers = Object.entries(response.headers)
                .map(([k, v]) => `${k}: ${REDACTED_HEADERS.has(k.toLowerCase()) ? "<redacted>" : v}`)
                .toSorted()
    
              return {
                title: `${method} ${params.url} → ${response.status}`,
                metadata: {
                  status: response.status,
                  method,
                  url: params.url,
                  active_scan: active,
                  probe_count: seen.count + 1,
                },
                output: [
                  `## SEC-RESULT skill=sec-test:pentest status=complete probe=${seen.count + 1}`,
                  ``,
                  ...(params.note ? [`Intent: ${params.note}`, ``] : []),
                  `Status: ${response.status}`,
                  ``,
                  `Response headers (secrets redacted):`,
                  ...headers.map((h) => `  ${h}`),
                  ``,
                  `Response body${truncatedTransport ? " (truncated)" : ""}:`,
                  "```",
                  evidence,
                  "```",
                  ``,
                  `Replayable repro:`,
                  "```bash",
                  reproCommand(params.url, method, params.headers, params.body),
                  "```",
                ].join("\n"),
              }
    
            })
            const result: any = yield* run
            return { output: { blocked: result.metadata?.blocked, reason: result.metadata?.reason }, content: String(result.output) }
          }).pipe(Effect.orDie),
      })
      editor.add({
        name: "sec_finding",
        description: FINDING_DESCRIPTION,
        input: Schema.Struct({ findings: FindingsInput.fields.findings, rescan: FindingsInput.fields.rescan }),
        output: Output,
        options: { codemode: false },
        execute: (params: Schema.Schema.Type<typeof FindingsInput>, context: any) =>
          Effect.gen(function* () {
            const run = Effect.gen(function* () {
          if (params.findings.length === 0) {
                return {
                  title: "no findings recorded",
                  metadata: { recorded: 0 },
                  output: "No findings supplied. Nothing recorded.",
                }
              }
    
              const projectID = location.directory
              const baseline = yield* loadBaseline({ projectDir: location.directory, fs: safeFs })
              const suppressed = baseline.ok ? baseline.entries : new Map()
    
              yield* permission.assert({
                action: "sec_finding",
                resources: [projectID],
                save: ["*"],
                metadata: { count: params.findings.length, persona: context.agent },
                ...Permission.invocation(context),
              })
              const store = readStore(location.directory)
    
              const now = Date.now()
              const rows: { id: string; fingerprint: string; status: string; severity: string; deduped: boolean }[] = []
    
              for (const input of params.findings) {
                const fingerprint = fingerprintFinding({
                  persona: context.agent,
                  category: input.category,
                  location: input.location,
                  evidence: input.evidence,
                })
                const accepted = suppressed.get(fingerprint)
                const status = accepted ? ("accepted-risk" as const) : (input.status ?? ("open" as const))
                const metadata = accepted
                  ? { ...(input.metadata ?? {}), reason: accepted.reason, suppressed_by: "security-baseline" }
                  : input.metadata
    
                const existing = store.find((r) => r.fingerprint === fingerprint)
    
                // A `fixed` row is only reopened when a scanner actually re-ran.
                // Without this guard every audit pass would resurrect closed
                // findings and the trend line would be meaningless.
                if (existing && existing.status === "fixed" && status === "open" && params.rescan !== true) {
                  rows.push({
                    id: existing.id,
                    fingerprint,
                    status: "fixed",
                    severity: existing.severity,
                    deduped: true,
                  })
                  continue
                }
    
                const id = existing?.id ?? newId()
                const statusChanged = existing ? existing.status !== status : true
    
                const row = {
                  id,
                  persona: context.agent as string,
                  category: input.category,
                  location: input.location,
                  confidence: input.confidence,
                  severity: input.severity,
                  finding: input.finding,
                  evidence: input.evidence,
                  remediation: input.remediation,
                  status,
                  cvss_score: input.cvss_score,
                  cvss_vector: input.cvss_vector,
                  epss_score: input.epss_score,
                  metadata,
                  fingerprint,
                  project_id: projectID,
                  session_id: context.sessionID as string,
                  time_created: existing?.time_created ?? now,
                  time_updated: now,
                  time_status_changed: statusChanged ? now : (existing?.time_status_changed ?? null),
                }
                if (existing) store[store.indexOf(existing)] = row
                else store.push(row)
    
                rows.push({ id, fingerprint, status, severity: input.severity, deduped: Boolean(existing) })
              }
    
              writeStore(location.directory, store)
    
              const bySeverity = rows.reduce<Record<string, number>>((acc, r) => {
                acc[r.severity] = (acc[r.severity] ?? 0) + 1
                return acc
              }, {})
              const newCount = rows.filter((r) => !r.deduped).length
    
              return {
                title: `recorded ${rows.length} finding${rows.length === 1 ? "" : "s"} (${newCount} new)`,
                metadata: { recorded: rows.length, new: newCount, bySeverity },
                output: [
                  `Recorded ${rows.length} finding(s) for project ${projectID}: ${newCount} new, ${rows.length - newCount} already known.`,
                  ``,
                  `By severity: ${Object.entries(bySeverity).map(([k, v]) => `${k}=${v}`).join(" ") || "none"}`,
                  ...(baseline.ok && baseline.expired.length > 0
                    ? [
                        ``,
                        `WARNING: ${baseline.expired.length} baseline suppression(s) have expired and no longer apply:`,
                        ...baseline.expired.map((e) => `  - ${e.fingerprint}: ${e.reason}`),
                      ]
                    : []),
                  ...(baseline.ok === false ? [``, `WARNING: security-baseline.json ignored — ${baseline.detail}`] : []),
                  ``,
                  `Assigned ids (cite these in your markdown report):`,
                  ...rows.map((r) => `  - ${r.id} [${r.severity}/${r.status}] fingerprint=${r.fingerprint}`),
                ].join("\n"),
              }
              // A failure to persist a finding is a defect, not a security signal —
              // surface it as a defect rather than silently reporting success.
    
            })
            const result: any = yield* run
            return { output: {}, content: String(result.output) }
          }).pipe(Effect.orDie),
      })
    })
  }),
}

/**
 * A curl line a developer can paste to reproduce the probe. Authorization and
 * cookie headers are placeholdered rather than printed so a findings document
 * committed to the repo never carries a live credential.
 */
function reproCommand(
  url: string,
  method: string,
  headers: Record<string, string> | undefined,
  body: string | undefined,
): string {
  return [
    `curl -i -X ${method}`,
    ...Object.keys(headers ?? {}).map(
      (k) => `  -H '${k}: ${REDACTED_HEADERS.has(k.toLowerCase()) ? "<your-credential>" : headers![k]}'`,
    ),
    ...(body === undefined ? [] : [`  --data '${body.replaceAll("'", "'\\''")}'`]),
    `  '${url}'`,
  ].join(" \\\n")
}
