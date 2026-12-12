import { existsSync } from "node:fs"
import path from "node:path"
import { EOL } from "os"
import { Effect } from "effect"
import { Service } from "@opencode/client/effect/service"
import { OpenCode } from "@opencode/client/promise"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { ServiceConfig } from "../../services/service-config"
import { OPENCODE_LOCAL } from "../../version"

/** The web UI build the CLI serves in a source checkout. Published builds embed it instead. */
const appDist = path.resolve(import.meta.dirname, "../../../../app/dist")

function openBrowser(url: string) {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]]
  try {
    Bun.spawn({ cmd: [command, ...args], stdin: "ignore", stdout: "ignore", stderr: "ignore" })
  } catch {
    // A headless machine has no browser to open; the link below is enough.
  }
}

export default Runtime.handler(
  Commands.commands.web,
  Effect.fnUntraced(function* () {
    const config = yield* ServiceConfig.read()
    if (config.disabled === true)
      return yield* Effect.fail(
        new Error("The web UI needs the background service; run `codo service unset disabled` first"),
      )
    if (OPENCODE_LOCAL && !existsSync(appDist))
      return yield* Effect.fail(
        new Error("The web UI has not been built yet. Run `bun run --cwd packages/app build`, then try again"),
      )
    const endpoint = yield* Service.ensure(yield* ServiceConfig.options())
    const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })
    const pairing = yield* Effect.tryPromise(() => client.server.pair())
    const link = new URL(`/auth/connect/${pairing.code}`, endpoint.url).href
    process.stdout.write(
      [
        "",
        `  COdo web is running at ${endpoint.url}`,
        "",
        "  Opening it in your browser.",
        "",
        "  If nothing opened, use this one-time link instead:",
        `  ${link}`,
        "",
      ].join(EOL) + EOL,
    )
    openBrowser(link)
  }),
)
