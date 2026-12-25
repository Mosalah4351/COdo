import { Global } from "@opencode/util/global"
import { Telemetry, doNotTrack, endpoint, type Status } from "@opencode/util/telemetry"
import type { Config } from "../../../config"
import { OPENCODE_CHANNEL, OPENCODE_VERSION } from "../../../version"

/** The telemetry handle the CLI talks to, built the same way the TUI builds it. */
export function makeTelemetry(config: { readonly telemetry?: { readonly enabled?: boolean } }, state?: string) {
  return new Telemetry({
    state: state ?? Global.Path.state,
    setting: () => config.telemetry?.enabled,
    version: OPENCODE_VERSION,
    channel: OPENCODE_CHANNEL,
  })
}

export function describe(status: Status): string {
  const lines: string[] = []
  const setting =
    status.reason === "setting" ? "" : status.reason === "development" ? " (this is a build from a checkout)" : " (default; not answered yet)"
  lines.push(`Anonymous usage: ${status.enabled ? "on" : "off"}${setting}`)
  if (status.reason === "do-not-track") lines.push("DO_NOT_TRACK is set, so nothing is sent whatever the setting says.")
  if (status.reason === "environment") lines.push("Set by CODO_TELEMETRY in the environment.")
  if (status.reason === "development")
    lines.push("Runs from a checkout do not report. Point CODO_TELEMETRY_ENDPOINT at a local collector to test it.")
  lines.push(`Collector: ${status.configured ? "configured" : "not configured yet, so nothing is sent"}`)
  lines.push(`Install ID: ${status.install}`)
  lines.push(`Last ping: ${status.lastHeartbeatAt ?? "never"}`)
  if (status.snoozedUntil) lines.push(`Next feedback ask: after ${status.snoozedUntil}`)
  lines.push("")
  lines.push("What leaves this machine: the version, your OS, the agent and model names, and any rating and note you")
  lines.push("send. Never prompts, code, file paths or repository names. Off any time: codo telemetry off")
  return lines.join("\n")
}

export function environment(): { doNotTrack: boolean; endpoint?: string } {
  return { doNotTrack: doNotTrack(), endpoint: endpoint() }
}

export type { Config }
