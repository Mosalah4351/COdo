import { existsSync, readFileSync } from "node:fs"
import { spawn } from "node:child_process"
import { dirname, join } from "node:path"
import type { UpdateSource } from "../context/update-notification"

// COdo's release feed. The package name is the one published to npm, so the check, the install and the
// version the user sees all come from the same place.
export const PACKAGE = "codo-ai"

const REGISTRY = `https://registry.npmjs.org/${encodeURIComponent(PACKAGE)}/latest`
const RELEASES = `https://api.github.com/repos/Mosalah4351/COdo/releases/tags/v`

export type ReleaseNote = { readonly title: string; readonly body: string }

/** A version string as its numeric parts, so "3.0.10" sorts after "3.0.9" rather than before it. */
export function parseVersion(input: string) {
  const match = input.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/)
  if (!match) return
  return [Number(match[1]), Number(match[2]), Number(match[3])] as const
}

/** Negative when a is older than b, positive when newer, 0 when equal. Unparsable versions compare as equal. */
export function compareVersions(a: string, b: string) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return 0
  for (let index = 0; index < 3; index++) {
    const difference = left[index] - right[index]
    if (difference !== 0) return difference
  }
  return 0
}

export async function fetchLatest(signal: AbortSignal): Promise<string | undefined> {
  const response = await fetch(REGISTRY, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: { accept: "application/json" },
  }).catch(() => undefined)
  if (!response?.ok) return
  const body: unknown = await response.json().catch(() => undefined)
  const version = (body as { version?: unknown } | undefined)?.version
  return typeof version === "string" ? version : undefined
}

/**
 * Where What's New comes from. Two answers fit here and both return the same shape, so the choice does not
 * reach the rest of the update code:
 *   1. a CHANGELOG.md shipped beside the binary (read first, and what a release build carries), or
 *   2. the GitHub release for that tag (used when the install has no changelog next to it).
 * Nothing is invented: when neither has notes for the version, the popup says so.
 */
export async function releaseNotes(version: string, signal: AbortSignal): Promise<ReleaseNote[]> {
  const bundled = bundledNotes(version)
  if (bundled.length) return bundled
  return await publishedNotes(version, signal)
}

function bundledNotes(version: string): ReleaseNote[] {
  const candidates = [
    join(dirname(process.execPath), "CHANGELOG.md"),
    join(dirname(process.execPath), "..", "CHANGELOG.md"),
  ]
  const file = candidates.find((candidate) => existsSync(candidate))
  if (!file) return []
  return parseChangelog(readFileSync(file, "utf8"), version)
}

/** Reads the section for one version out of a changelog whose headings look like "## v3.0.2 — 2026-12-15". */
export function parseChangelog(text: string, version: string): ReleaseNote[] {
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
  const notes: ReleaseNote[] = []
  for (const line of lines.slice(start + 1)) {
    // A heading at the same or a shallower level starts the next release; deeper ones are subsections of this one.
    const heading = line.match(/^(#{1,3})\s/)
    if (heading && heading[1].length <= level) break
    const bullet = line.match(/^\s*[-*]\s+(.*)$/)
    if (!bullet) continue
    const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim()
    if (!text) continue
    // A highlight usually opens with a bold lead-in, which reads better as the note's title.
    const bold = text.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/)
    if (bold) notes.push({ title: bold[1].trim(), body: bold[2].trim() })
    else notes.push({ title: text, body: "" })
  }
  return notes
}

async function publishedNotes(version: string, signal: AbortSignal): Promise<ReleaseNote[]> {
  const response = await fetch(`${RELEASES}${encodeURIComponent(version.replace(/^v/, ""))}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: { accept: "application/vnd.github+json" },
  }).catch(() => undefined)
  if (!response?.ok) return []
  const body: unknown = await response.json().catch(() => undefined)
  const text = (body as { body?: unknown } | undefined)?.body
  if (typeof text !== "string") return []
  return text
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*[-*]\s+(.*)$/)?.[1]?.trim())
    .filter((line): line is string => Boolean(line))
    .map((line) => ({ title: line.replace(/^\*\*([^*]+)\*\*:?\s*/, "$1: ").trim(), body: "" }))
}

type Installer = { readonly name: string; readonly probe: readonly string[]; readonly install: (version: string) => readonly string[] }

const installers: readonly Installer[] = [
  { name: "npm", probe: ["npm", "ls", "-g", "--depth=0", PACKAGE], install: (version) => ["npm", "install", "-g", `${PACKAGE}@${version}`] },
  { name: "pnpm", probe: ["pnpm", "list", "-g", "--depth=0", PACKAGE], install: (version) => ["pnpm", "add", "-g", `${PACKAGE}@${version}`] },
  { name: "bun", probe: ["bun", "pm", "ls", "-g"], install: (version) => ["bun", "add", "-g", `${PACKAGE}@${version}`] },
]

function run(command: readonly string[], timeout: number) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command[0], command.slice(1), { stdio: ["ignore", "pipe", "pipe"] })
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

/** The package manager that owns this copy of COdo, so the update lands where the user will run it from. */
export async function installer() {
  for (const candidate of installers) {
    const result = await run(candidate.probe, 20_000)
    if (result.code === 0 && result.stdout.includes(PACKAGE)) return candidate
  }
  return undefined
}

export async function install(version: string) {
  const detected = await installer()
  if (!detected)
    throw new Error(
      `COdo was not installed with npm, pnpm or bun, so it cannot update itself. Run: npm install -g ${PACKAGE}@${version}`,
    )
  const result = await run(detected.install(version), 5 * 60_000)
  if (result.code !== 0) throw new Error(result.stderr.trim() || `${detected.name} exited with code ${result.code}`)
}

/** The update state every surface reads: the home line, /update, the palette entry and the dialog. */
export function createCodoUpdateSource(current: string): UpdateSource {
  return {
    remote: false,
    subscribe: () => () => {},
    async check(signal) {
      let latest: string | undefined
      try {
        latest = await fetchLatest(signal)
      } catch (cause) {
        return { type: "unavailable", message: cause instanceof Error ? cause.message : String(cause) }
      }
      if (!latest) return { type: "unavailable", message: "Could not reach the COdo release feed." }
      // Nothing newer: this is "already current", not an install. Reporting "installed" here made /update say
      // "Update successful" when it had installed nothing.
      if (compareVersions(latest, current) <= 0) return { type: "current", version: current }
      return { type: "available", version: latest }
    },
    apply: (version) => install(version),
    notes: (version, signal) => releaseNotes(version, signal),
  }
}
