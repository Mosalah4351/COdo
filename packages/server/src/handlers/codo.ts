import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { ServerInfo } from "../server-info"

/** The only package an update can ever fetch. It is a constant here, not a value a client sends. */
const PACKAGE = "codo-ai"
const REGISTRY = `https://registry.npmjs.org/${encodeURIComponent(PACKAGE)}/latest`

type Note = { readonly title: string; readonly body: string }

function parseVersion(input: string) {
  const match = input.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/)
  if (!match) return
  return [Number(match[1]), Number(match[2]), Number(match[3])] as const
}

function compareVersions(a: string, b: string) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return 0
  for (let index = 0; index < 3; index++) {
    const difference = left[index] - right[index]
    if (difference !== 0) return difference
  }
  return 0
}

/** The changelog shipped beside the binary, if this install carries one. */
function bundledNotes(version: string): Note[] {
  const candidates = [
    join(dirname(process.execPath), "CHANGELOG.md"),
    join(dirname(process.execPath), "..", "CHANGELOG.md"),
  ]
  const file = candidates.find((candidate) => existsSync(candidate))
  if (!file) return []
  return parseChangelog(readFileSync(file, "utf8"), version)
}

export function parseChangelog(text: string, version: string): Note[] {
  const wanted = version.trim().replace(/^v/, "")
  const lines = text.split(/\r?\n/)
  let level = 0
  const start = lines.findIndex((line) => {
    const heading = line.match(/^(#{1,3})\s+v?([0-9][^\s]*)/)
    if (heading === null || heading[2].replace(/[^0-9.]/g, "") !== wanted) return false
    level = heading[1].length
    return true
  })
  if (start === -1) return []
  const notes: Note[] = []
  for (const line of lines.slice(start + 1)) {
    const heading = line.match(/^(#{1,3})\s/)
    if (heading && heading[1].length <= level) break
    const bullet = line.match(/^\s*[-*]\s+(.*)$/)
    if (!bullet) continue
    const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim()
    if (!text) continue
    const bold = text.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/)
    if (bold) notes.push({ title: bold[1].trim(), body: bold[2].trim() })
    else notes.push({ title: text, body: "" })
  }
  return notes
}

async function fetchLatest(): Promise<string | undefined> {
  const response = await fetch(REGISTRY, {
    signal: AbortSignal.timeout(10_000),
    headers: { accept: "application/json" },
  }).catch(() => undefined)
  if (!response?.ok) return
  const body: unknown = await response.json().catch(() => undefined)
  const version = (body as { version?: unknown } | undefined)?.version
  return typeof version === "string" ? version : undefined
}

type Installer = { readonly name: string; readonly probe: readonly string[]; readonly install: (version: string) => readonly string[] }

const installers: readonly Installer[] = [
  { name: "npm", probe: ["npm", "ls", "-g", "--depth=0", PACKAGE], install: (version) => ["npm", "install", "-g", `${PACKAGE}@${version}`] },
  { name: "pnpm", probe: ["pnpm", "list", "-g", "--depth=0", PACKAGE], install: (version) => ["pnpm", "add", "-g", `${PACKAGE}@${version}`] },
  { name: "bun", probe: ["bun", "pm", "ls", "-g"], install: (version) => ["bun", "add", "-g", `${PACKAGE}@${version}`] },
]

function run(command: readonly string[], timeout: number) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    // The .cmd shims on Windows need a shell; without it the probe never starts and an npm global install reads as
    // "not installed with npm".
    const child = spawn(command[0], command.slice(1), {
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    })
    let stdout = ""
    let stderr = ""
    const timer = setTimeout(() => child.kill(), timeout)
    child.stdout.on("data", (chunk) => (stdout += String(chunk)))
    child.stderr.on("data", (chunk) => (stderr += String(chunk)))
    child.on("error", (error) => {
      clearTimeout(timer)
      resolve({ code: 1, stdout, stderr: stderr || error.message })
    })
    child.on("close", (code) => {
      clearTimeout(timer)
      resolve({ code: code ?? 1, stdout, stderr })
    })
  })
}

async function installer() {
  for (const candidate of installers) {
    const result = await run(candidate.probe, 20_000)
    // The exit code is not the signal: `npm ls -g` exits non-zero when the global tree holds anything extraneous while
    // still listing this package. What matters is that the manager ran and named it.
    if (!result.stderr.startsWith("ENOENT") && `${result.stdout}\n${result.stderr}`.includes(PACKAGE)) return candidate
  }
  return undefined
}

export const CodoHandler = HttpApiBuilder.group(Api, "server.codo", (handlers) =>
  Effect.gen(function* () {
    const currentVersion = Effect.gen(function* () {
      const info = yield* ServerInfo.Service
      return info.app.version ?? "0.0.0"
    })
    // One approval per state read: an install must quote the approval from the state the person saw, so a
    // request cannot install something the server never offered.
    let approval: string | undefined

    const state = Effect.fn("server.codo.state")(function* () {
      const current = yield* currentVersion
      const latest = yield* Effect.promise(() => fetchLatest())
      const owner = yield* Effect.promise(() => installer())
      approval = randomUUID()
      const installable = latest !== undefined && compareVersions(latest, current) > 0 && owner !== undefined
      return {
        package: PACKAGE,
        current,
        latest,
        notes: latest === undefined ? [] : bundledNotes(latest),
        installable,
        reason:
          latest === undefined
            ? "Could not reach the COdo release feed."
            : compareVersions(latest, current) <= 0
              ? `This copy is already ${current}.`
              : owner === undefined
                ? `COdo was not installed with npm, pnpm or bun, so it cannot update itself. Run: npm install -g ${PACKAGE}@${latest}`
                : undefined,
        approval,
      }
    })

    return handlers
      .handle("codo.update.state", () => state())
      .handle(
        "codo.update.install",
        Effect.fn("server.codo.install")(function* (ctx) {
          if (!approval || ctx.payload.approval !== approval) {
            return { started: false, message: "That approval is out of date. Check for the update again and confirm." }
          }
          const current = yield* currentVersion
          const latest = yield* Effect.promise(() => fetchLatest())
          if (latest === undefined) return { started: false, message: "Could not reach the COdo release feed." }
          if (compareVersions(latest, current) <= 0) {
            return { started: false, message: `This copy is already ${current}.` }
          }
          const owner = yield* Effect.promise(() => installer())
          if (!owner) {
            return {
              started: false,
              message: `COdo was not installed with npm, pnpm or bun, so it cannot update itself. Run: npm install -g ${PACKAGE}@${latest}`,
            }
          }
          // The version comes from the server's own resolution, never from the request.
          approval = undefined
          const result = yield* Effect.promise(() => run(owner.install(latest), 5 * 60_000))
          if (result.code !== 0) {
            return { started: false, message: result.stderr.trim() || `${owner.name} exited with code ${result.code}` }
          }
          return { started: true, message: `Installed ${PACKAGE}@${latest}. Restart COdo to run it.` }
        }),
      )
  }),
)
