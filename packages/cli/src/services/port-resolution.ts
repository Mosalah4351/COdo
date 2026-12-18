import { createServer } from "node:net"

// What to do when the address a server wants is already taken.
//
// The old behaviour was fatal: the background service read its own registration file, found no incumbent there (a
// stray server registered under the other product's identity, or one whose registration an uninstall removed), waited
// fifteen seconds asking the same file again, and then refused to start. The person using it cannot see that process,
// so the only honest outcomes are: reuse a server that is already ours and current, replace one that is ours but old,
// and move to a free port for anything we cannot identify as ours. Killing an unidentified process is never one of
// them, because it is not ours to kill.

export type HeldPort =
  | { readonly kind: "free" }
  | { readonly kind: "codo"; readonly version?: string }
  | { readonly kind: "other" }

export type Resolution =
  | { readonly action: "take"; readonly port: number; readonly reason: "free" | "replace" }
  | { readonly action: "reuse"; readonly port: number; readonly version?: string }
  | { readonly action: "move"; readonly port: number; readonly from: number }
  | { readonly action: "fail"; readonly reason: string }

export function decide(input: { port: number | string; version: string; held: HeldPort; freePort?: number }): Resolution {
  const port = Number(input.port)
  if (input.held.kind === "free") return { action: "take", port, reason: "free" }
  if (input.held.kind === "codo") {
    if (input.held.version !== undefined && input.held.version === input.version)
      return { action: "reuse", port, version: input.held.version }
    // Ours, but not the version running now: ask it to stop and take the address.
    return { action: "take", port, reason: "replace" }
  }
  if (input.freePort === undefined)
    return { action: "fail", reason: `Port ${port} is held by another program and no free port was found beside it.` }
  return { action: "move", port: input.freePort, from: port }
}

export function canListen(port: number, hostname: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once("error", () => resolve(false))
    server.once("listening", () => server.close(() => resolve(true)))
    server.listen(port, hostname)
  })
}

/** A COdo server answers /api/info with its version; one behind a password answers 401, which still identifies it. */
export async function probePort(port: number, hostname: string, timeout = 1500): Promise<HeldPort> {
  if (await canListen(port, hostname)) return { kind: "free" }
  const response = await fetch(`http://${hostname}:${port}/api/info`, {
    signal: AbortSignal.timeout(timeout),
  }).catch(() => undefined)
  if (response === undefined) return { kind: "other" }
  if (response.status === 401 || response.status === 403) return { kind: "codo" }
  const body = (await response.json().catch(() => undefined)) as { app?: { version?: unknown } } | undefined
  const version = body?.app?.version
  if (typeof version === "string") return { kind: "codo", version }
  return { kind: "other" }
}

/** The next port that can be listened on, so a machine with something on the default address still gets a server. */
export async function nextFreePort(hostname: string, from: number, attempts = 10): Promise<number | undefined> {
  for (let port = from + 1; port <= from + attempts; port++) {
    if (await canListen(port, hostname)) return port
  }
  return undefined
}

export async function resolvePort(input: {
  current: number
  version: string
  hostname: string
  probe?: (port: number, hostname: string) => Promise<HeldPort>
  free?: (hostname: string, from: number) => Promise<number | undefined>
}): Promise<Resolution> {
  const probe = input.probe ?? probePort
  const held = await probe(input.current, input.hostname)
  if (held.kind === "other") {
    const freePort = await (input.free ?? nextFreePort)(input.hostname, input.current)
    return decide({ port: input.current, version: input.version, held, freePort })
  }
  return decide({ port: input.current, version: input.version, held })
}
