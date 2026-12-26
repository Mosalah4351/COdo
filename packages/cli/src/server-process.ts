export * as ServerProcess from "./server-process"

import { NodeServices } from "@effect/platform-node"
import { Service } from "@opencode/client/effect/service"
import { nextFreePort, probePort, resolvePort } from "./services/port-resolution"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { OPENCODE_ARTIFACT, OPENCODE_CHANNEL, OPENCODE_VERSION } from "./version"
import { AppProcess } from "@opencode/util/process"
import { randomBytes, randomUUID } from "node:crypto"
import { spawn } from "node:child_process"
import { Effect, FileSystem, Option, Redacted, Schema } from "effect"
import { PersistentPty } from "@opencode/schema/persistent-pty"
import { HttpServer } from "effect/http"
import { NetAddress } from "effect/net"
import { Env } from "./env"
import { PortOwner } from "./services/port-owner"
import { ServiceConfig } from "./services/service-config"
import { RetainedImage } from "./services/retained-image"
import { ServiceRegistration } from "./services/service-registration"
import { RemoteTunnel } from "./services/remote-tunnel"
import { WebUi } from "./services/web-ui"
import { databasePath } from "./database-path"

export type Mode = "default" | "service" | "stdio"

export type Options = {
  readonly mode: Mode
  readonly hostname?: string
  readonly port?: number
  readonly cors?: readonly string[]
}

// The process effect lives until server shutdown; tracing it would parent every request to one process-lifetime trace.
export const run = Effect.fnUntraced(function* (options: Options) {
  return yield* processEffect(options).pipe(
    Effect.provide(
      LayerNode.compile(LayerNode.group([Global.node, AppProcess.node]), {
        replacements: [
          Global.node.replace(
            Global.layerWith(process.env.OPENCODE_CONFIG_DIR ? { config: process.env.OPENCODE_CONFIG_DIR } : {}),
          ),
        ],
      }),
    ),
    Effect.provide(NodeServices.layer),
  )
})

const processEffect = Effect.fnUntraced(function* (options: Options) {
  const inherited = process.env.OPENCODE_PTY_HANDOFF
  delete process.env.OPENCODE_PTY_HANDOFF
  const handoff =
    inherited === undefined
      ? undefined
      : yield* Schema.decodeUnknownEffect(Schema.fromJsonString(PersistentPty.Handoff))(inherited).pipe(
          Effect.catch(() =>
            Effect.logWarning("Ignoring invalid PTY restart handoff; persistent terminals will start fresh").pipe(
              Effect.as(undefined),
            ),
          ),
        )
  const global = yield* Global.Service
  // A sandbox may deny $HOME; the service then keeps the cwd it was launched from.
  if (options.mode === "service")
    yield* Effect.try(() => process.chdir(global.home)).pipe(
      Effect.catch((cause) => Effect.logWarning("failed to change service directory to home", { cause })),
    )
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const foreground = options.mode === "default"
      // Both a background service and a foreground `codo web` register where they serve, so the next run can tell
      // which version holds an address instead of quietly starting a second server beside it.
      const registrationFile =
        options.mode === "service"
          ? yield* ServiceConfig.registrationFile()
          : options.mode === "default"
            ? yield* ServiceConfig.serveRegistrationFile()
            : undefined
      const config = options.mode === "service" ? yield* ServiceConfig.read() : {}
      const hostname = options.hostname ?? config.hostname ?? "127.0.0.1"
      // A foreground server keeps the channel's address, so the URL a user already has keeps working after an update.
      const port =
        options.port ??
        config.port ??
        (options.mode === "service" || options.mode === "default" ? ServiceConfig.defaultPort() : undefined)
      const findIncumbent =
        options.mode === "service" && registrationFile !== undefined && port !== undefined
          ? Service.incumbent({ file: registrationFile, url: serviceURL(hostname, port) })
          : undefined
      // A server of this build on our address is reused as it is. One of another version is not: stepping aside for
      // it is why an update can look like it did nothing, so it is asked to stop here and this build takes the
      // address below. Only a registration this build wrote can be stopped, which is what keeps that safe.
      if (findIncumbent !== undefined && (yield* findIncumbent) !== undefined) {
        const running = registrationFile === undefined ? undefined : yield* readRegistration(registrationFile)
        if (running === undefined || running.version === OPENCODE_VERSION) return
        console.log(`Replacing COdo v${running.version} at ${running.url} with v${OPENCODE_VERSION}...`)
        for (const file of [registrationFile, yield* ServiceConfig.registrationFile()]) {
          if (file !== undefined) yield* Service.stop({ file, pty: "none" }).pipe(Effect.ignore)
        }
        // Whether or not it stopped, the port resolution below decides: an address it still holds is moved beside.
        if (registrationFile !== undefined) yield* waitUntilStopped(registrationFile, 5_000)
      }
      // One server per address. An older server that keeps serving is exactly why an update can look like it did
      // nothing, so ask the one already on this address which version it is, and act on the answer.
      let bindPort = port
      let serveNotice: string | undefined
      // A background service must never be blocked by a process the person using it cannot see. When the address is
      // taken, ask what holds it: our own current server is reused, an older COdo (or a stray left by the other
      // product's identity, which our registration file no longer describes) is asked to stop so the port can be
      // taken, and anything we cannot identify makes us move to a free port instead of killing it.
      if (options.mode === "service" && bindPort !== undefined) {
        const resolution = yield* Effect.promise(() =>
          resolvePort({ current: bindPort as number, version: OPENCODE_VERSION, hostname }),
        )
        if (resolution.action === "reuse") {
          console.log(`COdo v${resolution.version ?? OPENCODE_VERSION} is already serving at ${serviceURL(hostname, resolution.port)}`)
          return
        }
        if (resolution.action === "take" && resolution.reason === "replace") {
          for (const file of [registrationFile, yield* ServiceConfig.registrationFile()]) {
            if (file !== undefined) yield* Service.stop({ file, pty: "none" }).pipe(Effect.ignore)
          }
          console.log(`Replacing the server already on ${serviceURL(hostname, resolution.port)}...`)
          // A server we identified but could not stop (a stray from an older install, or one registered under the
          // other product's identity, whose registration we no longer read) still must not block the person using
          // this: give it a moment, then move rather than fail.
          const after = yield* Effect.promise(() => resolvePort({ current: resolution.port, version: OPENCODE_VERSION, hostname }))
          if (after.action !== "take" && after.action !== "reuse") {
            const freePort = yield* Effect.promise(() => nextFreePort(hostname, resolution.port))
            if (freePort === undefined) {
              console.error(`Port ${resolution.port} is held by a COdo server that would not stop, and no free port was found beside it.`)
              return
            }
            yield* ServiceConfig.set("port", String(freePort)).pipe(Effect.ignore)
            bindPort = freePort
            console.log(
              `Port ${resolution.port} is still held after asking it to stop; serving on ${freePort} instead. ` +
                `COdo will keep using ${freePort}.`,
            )
          }
        }
        if (resolution.action === "move") {
          yield* ServiceConfig.set("port", String(resolution.port)).pipe(Effect.ignore)
          bindPort = resolution.port
          console.log(
            `Port ${resolution.from} is in use by another program; serving on ${resolution.port} instead. ` +
              `COdo will keep using ${resolution.port}.`,
          )
        }
        if (resolution.action === "fail") {
          console.error(resolution.reason)
          return
        }
      }
      if (options.mode === "default") {
        const resolved = yield* serveIncumbent({ hostname, port, own: registrationFile })
        if (resolved === undefined) return
        bindPort = resolved.port
        serveNotice = resolved.notice
      }
      // Desktop can launch the service directly without injecting its saved environment.
      Object.assign(process.env, ServiceConfig.processEnv(config.env))
      // Keep a package-manager or curl install replaceable while the service runs; Desktop updates its own copy.
      if (options.mode === "service" && process.platform === "win32" && RetainedImage.installed(global.home))
        yield* RetainedImage.retain(global.cache, "service")
      const { start } = yield* Effect.promise(() => import("@opencode/server/process"))
      const environmentPassword = yield* Env.password
      // Keep the lease credential out of the environment inherited by tools.
      if (options.mode === "stdio") {
        delete process.env.OPENCODE_PASSWORD
        delete process.env.OPENCODE_SERVER_PASSWORD
      }
      const password =
        options.mode === "service"
          ? config.password || randomBytes(32).toString("base64url")
          : environmentPassword
            ? Redacted.value(environmentPassword)
            : randomBytes(32).toString("base64url")
      if (!password) return yield* Effect.fail(new Error("Missing server password"))
      const instanceID = randomUUID()
      const transform = yield* WebUi.handler()
      const remote = { urls: [] as ReadonlyArray<string> }
      const launch = start(
        {
          app: {
            name: process.env.OPENCODE_CLIENT ?? OPENCODE_ARTIFACT,
            version: OPENCODE_VERSION,
            channel: OPENCODE_CHANNEL,
          },
          hostname,
          port: bindPort,
          cors: options.cors ?? config.cors,
          password,
          pty: { handoff },
          simulation: truthy(process.env.OPENCODE_SIMULATE),
          database: {
            path: databasePath(global.data),
          },
          models: {
            url: process.env.OPENCODE_MODELS_URL,
            file: process.env.OPENCODE_MODELS_PATH,
            fetch: !truthy(process.env.OPENCODE_DISABLE_MODELS_FETCH),
          },
          config: {
            directory: process.env.OPENCODE_CONFIG_DIR,
            project: !truthy(
              process.env.OPENCODE_CONFIG_PROJECT_DISABLE ?? process.env.OPENCODE_DISABLE_PROJECT_CONFIG,
            ),
            // Config reads .claude only for skills; CLAUDE.md is gated under instructions.
            claude: !(
              truthy(process.env.OPENCODE_DISABLE_CLAUDE_CODE) ||
              truthy(process.env.OPENCODE_DISABLE_CLAUDE_CODE_SKILLS)
            ),
            file: process.env.OPENCODE_CONFIG,
            content: process.env.OPENCODE_CONFIG_CONTENT,
          },
          instructions: {
            claude: !(
              truthy(process.env.OPENCODE_DISABLE_CLAUDE_CODE) ||
              truthy(process.env.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT)
            ),
          },
          windows: {
            gitbash: process.env.OPENCODE_GIT_BASH_PATH,
          },
          fs: {
            filewatcher: !truthy(process.env.OPENCODE_FILEWATCHER_DISABLE ?? process.env.OPENCODE_DISABLE_FILEWATCHER),
            fff:
              process.env.OPENCODE_DISABLE_FFF === undefined
                ? process.platform !== "win32"
                : !truthy(process.env.OPENCODE_DISABLE_FFF),
          },
        },
        registrationFile === undefined
          ? undefined
          : {
              onListen: (address, shutdown) =>
                Effect.gen(function* () {
                  if (options.mode === "service" && !config.password) yield* ServiceConfig.password(password)
                  return yield* ServiceRegistration.register({
                    address,
                    password,
                    id: instanceID,
                    file: registrationFile,
                    shutdown,
                  })
                }),
            },
        transform,
        () => remote.urls,
      )
      const server = yield* launch.pipe(
        Effect.catch((error) => {
          if (findIncumbent === undefined || !addressInUse(error)) return Effect.fail(error)
          return Effect.gen(function* () {
            const deadline = Date.now() + 15_000
            while (Date.now() < deadline) {
              const found = yield* findIncumbent.pipe(Effect.timeoutOption(deadline - Date.now()))
              if (Option.isSome(found) && found.value !== undefined) return
              yield* Effect.sleep("100 millis")
              if (Date.now() >= deadline) break
              // Failed binds close their scope; a successful bind may take longer than this window to boot.
              const server = yield* launch.pipe(Effect.catchIf(addressInUse, () => Effect.void))
              if (server !== undefined) return server
            }
            // The bind failed while the probe above had called the address free, which is how an update meets the
            // server it is replacing. Ask the address who holds it: our own server is stopped through the
            // registration we wrote and the bind is tried once more. Nothing is killed that we cannot identify as
            // ours, and a holder that is not COdo is named as such instead of being called "another program".
            const held = port === undefined ? undefined : yield* Effect.promise(() => probePort(port, hostname))
            if (held?.kind === "codo") {
              for (const file of [registrationFile, yield* ServiceConfig.registrationFile()]) {
                if (file !== undefined) yield* Service.stop({ file, pty: "none" }).pipe(Effect.ignore)
              }
              if (registrationFile !== undefined) yield* waitUntilStopped(registrationFile, 5_000)
              const retaken = yield* launch.pipe(Effect.catchIf(addressInUse, () => Effect.void))
              if (retaken !== undefined) return retaken
              return yield* Effect.fail(
                new Error(
                  `Managed service port ${port} on ${hostname} is held by a COdo server` +
                    `${held.version === undefined ? "" : ` (v${held.version})`} that did not stop. ` +
                    "Run `codo service stop` and start COdo again.",
                  { cause: error },
                ),
              )
            }
            const owner = port === undefined ? undefined : yield* PortOwner.describe(port, hostname)
            return yield* Effect.fail(
              new Error(
                `Managed service port ${port} on ${hostname} is already in use by ` +
                  `${owner ?? "a program that is not COdo"}. ` +
                  "Pick another port with `codo service set port <port>` and start COdo again.",
                { cause: error },
              ),
            )
          })
        }),
      )
      if (server === undefined) return
      if (registrationFile !== undefined && config.remote !== undefined && NetAddress.isInetAddress(server.address)) {
        const bound = NetAddress.formatIp(server.address.address)
        // A wildcard bind also listens on loopback, which is all the tunnel needs to reach.
        const target =
          bound === "0.0.0.0" || bound === "::"
            ? `127.0.0.1:${server.address.port}`
            : NetAddress.formatInet(server.address)
        yield* Effect.forkScoped(
          RemoteTunnel.run({
            route: config.remote.route,
            target,
            onURL: (url) => {
              remote.urls = url === undefined ? [] : [url]
            },
          }),
        )
      }
      const url = HttpServer.formatAddress(server.address)
      if (serveNotice !== undefined) console.log(serveNotice)
      console.log(
        options.mode === "stdio"
          ? JSON.stringify({ url })
          : `server listening on ${url} (COdo v${OPENCODE_VERSION})`,
      )
      if (foreground && !environmentPassword) console.log(`server password ${password}`)
      // `codo web` is meant to be the whole gesture: the server starts and the browser lands on it, already paired.
      // A pairing link is single-use and expires, so nothing durable leaks into a shell history or a screenshot.
      if (foreground) void openPaired(url, password)
      return yield* options.mode === "service"
        ? server.shutdown
        : options.mode === "stdio"
          ? waitForStdinClose()
          : Effect.never
    }).pipe(Effect.annotateLogs({ role: "server" })),
  )
})

type ServeIncumbent = { readonly port: number | undefined; readonly notice?: string }

/** The registration a server writes about itself: where it serves and which version it is. */
const readRegistration = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* fs.readFileString(file).pipe(Effect.option)
  if (Option.isNone(text)) return undefined
  try {
    const parsed = JSON.parse(text.value) as { url?: unknown; version?: unknown; password?: unknown }
    if (typeof parsed.url !== "string" || typeof parsed.version !== "string") return undefined
    return {
      url: parsed.url,
      version: parsed.version,
      password: typeof parsed.password === "string" ? parsed.password : undefined,
    }
  } catch {
    return undefined
  }
})

const waitUntilStopped = Effect.fnUntraced(function* (file: string, timeout: number) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if ((yield* Service.discover({ file, version: undefined })) === undefined) return true
    yield* Effect.sleep("200 millis")
  }
  return false
})

/**
 * What a foreground server should do about one already on its address: attach when it is this version, replace it
 * on the same address when it is older, and step aside with a plain sentence when it cannot be stopped. Stepping
 * aside still serves this build, on a free port, so the notice can name the address that is actually current.
 * Returns undefined when this process should not start a server at all.
 */
const serveIncumbent = Effect.fnUntraced(function* (input: {
  readonly hostname: string
  readonly port: number | undefined
  readonly own: string | undefined
}): Effect.fn.Return<ServeIncumbent | undefined> {
  if (input.own === undefined || input.port === undefined) return { port: input.port }
  const url = serviceURL(input.hostname, input.port)
  for (const file of [input.own, yield* ServiceConfig.registrationFile()]) {
    const running = yield* readRegistration(file)
    if (running === undefined || running.url !== url) continue
    if (running.version === OPENCODE_VERSION) {
      console.log(`COdo v${OPENCODE_VERSION} is already serving at ${running.url}`)
      // `codo web` is one gesture: the browser lands paired with the server that is serving, whether this process
      // started it or found it. Without the registration's password the browser asks for one, and the only way
      // through would be `codo pair` in another terminal, which is exactly what this command exists to avoid.
      // Awaited, not fired and forgotten: this branch returns straight away and the process would exit before the
      // pairing code was minted, leaving the person on a password screen with no link.
      if (running.password !== undefined) yield* Effect.promise(() => openPaired(running.url, running.password))
      return undefined
    }
    console.log(`Replacing COdo v${running.version} at ${running.url} with v${OPENCODE_VERSION}...`)
    yield* Service.stop({ file, pty: "none" }).pipe(Effect.ignore)
    if (yield* waitUntilStopped(file, 5_000)) return { port: input.port }
    return {
      port: 0,
      notice:
        `COdo v${running.version} is still serving at ${running.url} and could not be stopped. ` +
        `This build is v${OPENCODE_VERSION}`,
    }
  }
  return { port: input.port }
})

function serviceURL(hostname: string, port: number) {
  return `http://${hostname.includes(":") ? `[${hostname}]` : hostname}:${port}`
}

function truthy(value?: string) {
  return value === "1" || value?.toLowerCase() === "true"
}

function addressInUse(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  if ("code" in error && error.code === "EADDRINUSE") return true
  return "cause" in error && addressInUse(error.cause)
}

function waitForStdinClose() {
  return Effect.callback<void>((resume) => {
    const close = () => resume(Effect.void)
    process.stdin.once("end", close)
    process.stdin.once("close", close)
    process.stdin.resume()
    if (process.stdin.readableEnded || process.stdin.destroyed) close()
    return Effect.sync(() => {
      process.stdin.off("end", close)
      process.stdin.off("close", close)
      process.stdin.pause()
    })
  })
}

/**
 * Opens the web UI in the person's browser, already connected: a pairing code is minted against the server that just
 * started, and the browser redeems the one-time link instead of asking for the password printed beside it. Quietly
 * does nothing when there is no browser to open, when stdout is not a terminal, or when CODO_NO_OPEN is set, and says
 * the link instead so the person can paste it.
 */
async function openPaired(url: string, password: string) {
  if (truthy(process.env.CODO_NO_OPEN) || truthy(process.env.OPENCODE_NO_OPEN)) return
  if (!process.stdout.isTTY) return
  let link = url
  try {
    const response = await fetch(`${url}/api/pair`, {
      method: "POST",
      headers: { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}` },
    })
    const body = (await response.json()) as { code?: string }
    if (body.code) link = `${url}/auth/connect/${body.code}`
  } catch {
    // No pairing code is not a failure: the plain URL still lands on the connect screen with the password above it.
  }
  const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open"
  const args = process.platform === "win32" ? ["/c", "start", "", link] : [link]
  try {
    const child = spawn(opener, args, { stdio: "ignore", detached: true })
    child.on("error", () => console.log(`Open this link to connect: ${link}`))
    child.unref()
    console.log(`Opening ${link}`)
  } catch {
    console.log(`Open this link to connect: ${link}`)
  }
}
