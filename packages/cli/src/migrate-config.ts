import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { Global } from "@opencode/util/global"

// COdo used to share OpenCode's directories, so a user who ran both kept their settings in the same place. Now that
// COdo has its own, the settings come across once: an upgrade must not look like a wiped setup. Sessions are not
// copied, and neither are the service registration files, which name servers that belong to the other install.
const SETTINGS = ["opencode.json", "opencode.jsonc", "codo.json", "codo.jsonc", "agents", "commands", "plugins", "skills"]
const CREDENTIALS = ["auth.json", "credentials.json"]

function empty(directory: string) {
  if (!existsSync(directory)) return true
  try {
    return readdirSync(directory).length === 0
  } catch {
    return false
  }
}

function copyEntry(from: string, to: string) {
  if (!existsSync(from)) return false
  mkdirSync(path.dirname(to), { recursive: true })
  cpSync(from, to, { recursive: true, force: false, errorOnExist: false })
  return true
}

/**
 * Copies settings and credentials from the directory this product shared with OpenCode into COdo's own, once.
 * Idempotent: it only runs while COdo's config directory is empty, and it never deletes or moves anything, so the
 * other install keeps working exactly as before. Returns the entries it copied.
 */
export function migrateSharedConfig(home = os.homedir()): string[] {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(home, ".config")
  const dataHome = process.env.XDG_DATA_HOME || path.join(home, ".local", "share")
  const previousConfig = path.join(configHome, "opencode")
  const previousData = path.join(dataHome, "opencode")
  const copied: string[] = []

  if (empty(Global.Path.config) && existsSync(previousConfig)) {
    mkdirSync(Global.Path.config, { recursive: true })
    for (const name of SETTINGS) {
      if (copyEntry(path.join(previousConfig, name), path.join(Global.Path.config, name))) copied.push(name)
    }
  }

  for (const name of CREDENTIALS) {
    const from = path.join(previousData, name)
    const to = path.join(Global.Path.data, name)
    if (existsSync(to)) continue
    if (copyEntry(from, to)) copied.push(name)
  }

  return copied
}

/** True when there is anything worth reporting, so the caller logs the line only once. */
export function sharedConfigAvailable(home = os.homedir()) {
  const configHome = process.env.XDG_CONFIG_HOME || path.join(home, ".config")
  const previousConfig = path.join(configHome, "opencode")
  if (!existsSync(previousConfig)) return false
  try {
    return statSync(previousConfig).isDirectory()
  } catch {
    return false
  }
}
