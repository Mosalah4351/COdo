import { app } from "electron"
import path from "node:path"
import { CHANNEL } from "../constants"

/**
 * The registration file the CLI writes for the channel it was built for: dev and beta share `service.json`, every
 * other channel keeps its own file (`service-prod.json`, `service-local.json`). The boot probe and the connect path
 * both read this one, so neither looks for a file the CLI never writes.
 */
export function registrationFile(reuse = false) {
  if (reuse) return process.env.OPENCODE_DESKTOP_REUSE_SERVICE_FILE || undefined

  const name =
    process.env.OPENCODE_DESKTOP_SERVER_CHANNEL === "local"
      ? "service-local.json"
      : CHANNEL === "dev" || CHANNEL === "beta"
        ? "service.json"
        : `service-${CHANNEL}.json`

  return path.join(process.env.XDG_STATE_HOME ?? path.join(app.getPath("home"), ".local", "state"), "opencode", name)
}
