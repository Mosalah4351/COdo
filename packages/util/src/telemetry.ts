/**
 * COdo's anonymous usage ping and in-app feedback.
 *
 * Both ride one install ID and one collector endpoint. A heartbeat goes out at most once a day and answers "how many
 * people used COdo today"; the feedback flow rides the same channel so ratings and notes land beside it.
 *
 * Two answers still belong to the owner, and both live at the top of this file so either one drops in without
 * touching a call site: the consent default, and the collector's URL.
 */

import fs from "node:fs"
import path from "node:path"

/** What COdo assumes before the user answers anything. "opt-in" sends nothing until they agree. */
export const CONSENT_DEFAULT: "opt-in" | "opt-out" = "opt-in"

/**
 * Where heartbeats and feedback are posted. Empty until the collector's account exists; an empty endpoint disables
 * sending entirely, so a build with no collector can never phone home.
 */
export const ENDPOINT = "https://codo-collector.mosalah4351.workers.dev/v1/event"

/** Overrides ENDPOINT for one run: a local collector in tests, or a staging worker. */
export const ENDPOINT_ENV = "CODO_TELEMETRY_ENDPOINT"

/** One heartbeat per machine per day; the day starts at the first launch after it lapses. */
export const HEARTBEAT_INTERVAL_MS = 24 * 60 * 60 * 1000

/** Finished tasks before COdo asks for feedback at all: a person who has barely used it has nothing to rate. */
export const MIN_TASKS_BEFORE_FEEDBACK = 5

/** Distinct days the person used COdo between one ask and the next. Days they never open it do not count. */
export const USE_DAYS_BETWEEN_ASKS = 3

/** How long a decline keeps COdo quiet. */
export const DECLINE_QUIET_MS = 30 * 24 * 60 * 60 * 1000

/** A single request may not hold the process: no retries, no waiting on a dead network. */
export const REQUEST_TIMEOUT_MS = 2000

export function endpoint(env: Readonly<Record<string, string | undefined>> = process.env): string | undefined {
  const override = env[ENDPOINT_ENV]?.trim()
  if (override) return override
  return ENDPOINT.trim() || undefined
}

/** DO_NOT_TRACK is a standing no from the environment; "0" and an empty value are not a request. */
export function doNotTrack(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const value = env.DO_NOT_TRACK?.trim().toLowerCase()
  return value !== undefined && value !== "" && value !== "0" && value !== "false"
}

function envConsent(env: Readonly<Record<string, string | undefined>>): boolean | undefined {
  const value = env.CODO_TELEMETRY?.trim().toLowerCase()
  if (value === undefined || value === "") return undefined
  if (["0", "false", "off", "no"].includes(value)) return false
  if (["1", "true", "on", "yes"].includes(value)) return true
  return undefined
}

export type ConsentReason = "do-not-track" | "environment" | "setting" | "answer" | "default"

export type Consent = {
  readonly enabled: boolean
  /** Whether the user has actually chosen, rather than COdo falling back to its default. */
  readonly decided: boolean
  readonly reason: ConsentReason
}

/**
 * The setting wins over the default, the environment wins over the setting, and DO_NOT_TRACK wins over everything.
 * An unset setting means nobody has chosen yet, so the first run still has a question to ask.
 */
export function resolveConsent(
  input: {
    readonly setting?: boolean
    readonly recorded?: "on" | "off"
    readonly env?: Readonly<Record<string, string | undefined>>
  /** Where to post, when a surface or a test needs to decide instead of reading the shipped default. */
  readonly endpoint?: () => string | undefined
  } = {},
): Consent {
  const env = input.env ?? process.env
  if (doNotTrack(env)) return { enabled: false, decided: true, reason: "do-not-track" }
  const fromEnv = envConsent(env)
  if (fromEnv !== undefined) return { enabled: fromEnv, decided: true, reason: "environment" }
  if (input.setting !== undefined) return { enabled: input.setting, decided: true, reason: "setting" }
  if (input.recorded !== undefined) return { enabled: input.recorded === "on", decided: true, reason: "answer" }
  return { enabled: CONSENT_DEFAULT === "opt-out", decided: false, reason: "default" }
}

/** What survives between runs: the install ID and the clocks that keep COdo from asking too often. */
export type State = {
  install: string
  createdAt: string
  /** The answer given on any surface (TUI, web, `codo telemetry`). A cli.json setting still wins over it. */
  consent?: "on" | "off"
  lastHeartbeatAt?: string
  /** Finished tasks in total, which is what the floor before the first ask counts. */
  tasksCompleted: number
  /** The local days COdo was used, newest last, kept short: only the ones after the last ask matter. */
  useDays: string[]
  /** The local day of the last ask, so the next one waits for whole days of use. */
  lastAskDay?: string
  lastAskedAt?: string
  snoozedUntil?: string
  feedbackSent: number
}

/** The local calendar day, so "a day of use" means the person's day and not UTC's. */
export function localDay(now: Date): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function statePath(stateDirectory: string): string {
  return path.join(stateDirectory, "telemetry.json")
}

export function emptyState(now: Date = new Date()): State {
  return { install: crypto.randomUUID(), createdAt: now.toISOString(), tasksCompleted: 0, useDays: [], feedbackSent: 0 }
}

/** A missing or unreadable file is a fresh install, never an error: telemetry may not break a launch. */
export function readState(stateDirectory: string, now: Date = new Date()): State {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(statePath(stateDirectory), "utf8"))
    if (!parsed || typeof parsed !== "object") return emptyState(now)
    const value = parsed as Partial<State>
    if (typeof value.install !== "string" || value.install.length === 0) return emptyState(now)
    return {
      install: value.install,
      createdAt: typeof value.createdAt === "string" ? value.createdAt : now.toISOString(),
      consent: value.consent === "on" || value.consent === "off" ? value.consent : undefined,
      lastHeartbeatAt: typeof value.lastHeartbeatAt === "string" ? value.lastHeartbeatAt : undefined,
      tasksCompleted:
        typeof value.tasksCompleted === "number" && value.tasksCompleted >= 0
          ? value.tasksCompleted
          : typeof (value as { tasksSinceAsk?: number }).tasksSinceAsk === "number"
            ? ((value as { tasksSinceAsk?: number }).tasksSinceAsk ?? 0)
            : 0,
      useDays: Array.isArray(value.useDays) ? value.useDays.filter((day): day is string => typeof day === "string") : [],
      lastAskDay: typeof value.lastAskDay === "string" ? value.lastAskDay : undefined,
      lastAskedAt: typeof value.lastAskedAt === "string" ? value.lastAskedAt : undefined,
      snoozedUntil: typeof value.snoozedUntil === "string" ? value.snoozedUntil : undefined,
      feedbackSent: typeof value.feedbackSent === "number" && value.feedbackSent >= 0 ? value.feedbackSent : 0,
    }
  } catch {
    return emptyState(now)
  }
}

export function writeState(stateDirectory: string, state: State): void {
  const file = statePath(stateDirectory)
  const temporary = `${file}.${process.pid}.tmp`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(temporary, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 })
  fs.renameSync(temporary, file)
}

/**
 * The `telemetry.enabled` override from the CLI's own config file, for surfaces that do not hold the config service
 * (the web server, the background service). A missing, unreadable or commented file simply means "no override".
 */
export function settingFromFile(configDirectory: string): boolean | undefined {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(configDirectory, "cli.json"), "utf8")) as {
      telemetry?: { enabled?: unknown }
    }
    const value = parsed.telemetry?.enabled
    return typeof value === "boolean" ? value : undefined
  } catch {
    return undefined
  }
}

export type Platform = { readonly os: string; readonly arch: string }

export type HeartbeatInput = {
  readonly install: string
  readonly version: string
  readonly channel: string
  readonly platform: Platform
  readonly agent?: string
  readonly model?: string
  readonly at: string
}

export type FeedbackInput = HeartbeatInput & {
  readonly rating: number
  readonly text?: string
  readonly orchestrator?: string
  readonly specDriven?: boolean
  readonly workflow?: string
}

/**
 * The whole payload, in one place, so what leaves the machine is auditable at a glance: version, OS and arch, the
 * agent and model names in use, and for feedback the rating and the words the user typed. Nothing else is read here,
 * so prompts, code, file paths and repository names cannot reach it.
 */
export function heartbeatPayload(input: HeartbeatInput): Record<string, string | number> {
  return {
    v: 1,
    event: "heartbeat",
    install: input.install,
    version: input.version,
    channel: input.channel,
    os: input.platform.os,
    arch: input.platform.arch,
    ...(input.agent ? { agent: input.agent } : {}),
    ...(input.model ? { model: input.model } : {}),
    at: input.at,
  }
}

export function feedbackPayload(input: FeedbackInput): Record<string, string | number> {
  return {
    ...heartbeatPayload(input),
    event: "feedback",
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    ...(input.text?.trim() ? { text: input.text.trim().slice(0, 2000) } : {}),
    ...(input.orchestrator ? { orchestrator: input.orchestrator } : {}),
    ...(input.specDriven === undefined ? {} : { specDriven: input.specDriven }),
    ...(input.workflow ? { workflow: input.workflow } : {}),
  }
}

export type Send = (url: string, payload: Record<string, string | number>) => Promise<boolean>

/** One attempt, two seconds, no retry: a dead network costs the launch nothing and prints nothing. */
export const post: Send = async (url, payload) => {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    return response.ok
  } catch {
    return false
  }
}

export type Status = {
  readonly enabled: boolean
  readonly decided: boolean
  readonly reason: ConsentReason
  /** Whether a collector is configured at all. With none, nothing is asked and nothing is sent. */
  readonly configured: boolean
  readonly install: string
  readonly lastHeartbeatAt?: string
  readonly tasksCompleted: number
  readonly snoozedUntil?: string
}

export type Options = {
  /** COdo's state directory, where the install ID lives. */
  readonly state: string
  /** The user's `telemetry.enabled` setting, read fresh each time so a change applies without a restart. */
  readonly setting?: () => boolean | undefined
  readonly version: string
  readonly channel: string
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly now?: () => Date
  readonly send?: Send
  readonly platform?: Platform
}

export class Telemetry {
  readonly #options: Options

  constructor(options: Options) {
    this.#options = options
  }

  #now(): Date {
    return this.#options.now?.() ?? new Date()
  }

  #platform(): Platform {
    return this.#options.platform ?? { os: process.platform, arch: process.arch }
  }

  #send(): Send {
    return this.#options.send ?? post
  }

  #env(): Readonly<Record<string, string | undefined>> {
    return this.#options.env ?? process.env
  }

  #endpoint(): string | undefined {
    return this.#options.endpoint ? this.#options.endpoint() : endpoint(this.#env())
  }

  consent(): Consent {
    const state = readState(this.#options.state, this.#now())
    return resolveConsent({ setting: this.#options.setting?.(), recorded: state.consent, env: this.#env() })
  }

  /** Records the answer a surface just gave. The next launch, and every other surface, reads it from here. */
  setConsent(enabled: boolean): void {
    const now = this.#now()
    const state = readState(this.#options.state, now)
    writeState(this.#options.state, { ...state, consent: enabled ? "on" : "off" })
  }

  status(): Status {
    const consent = this.consent()
    const state = readState(this.#options.state, this.#now())
    return {
      enabled: consent.enabled,
      decided: consent.decided,
      reason: consent.reason,
      configured: this.#endpoint() !== undefined,
      install: state.install,
      lastHeartbeatAt: state.lastHeartbeatAt,
      tasksCompleted: state.tasksCompleted,
      snoozedUntil: state.snoozedUntil,
    }
  }

  /** Whether this launch is allowed to send anything at all. */
  #canSend(): boolean {
    return this.consent().enabled && this.#endpoint() !== undefined
  }

  /** Once a day, at most, and only when the user's consent covers it. Resolves to what actually happened. */
  async heartbeat(input: { agent?: string; model?: string } = {}): Promise<"sent" | "skipped" | "failed"> {
    if (!this.#canSend()) return "skipped"
    const now = this.#now()
    const state = readState(this.#options.state, now)
    if (state.lastHeartbeatAt) {
      const last = Date.parse(state.lastHeartbeatAt)
      if (Number.isFinite(last) && now.getTime() - last < HEARTBEAT_INTERVAL_MS) return "skipped"
    }
    const payload = heartbeatPayload({
      install: state.install,
      version: this.#options.version,
      channel: this.#options.channel,
      platform: this.#platform(),
      agent: input.agent,
      model: input.model,
      at: now.toISOString(),
    })
    const ok = await this.#send()(this.#endpoint()!, payload)
    if (!ok) return "failed"
    writeState(this.#options.state, { ...state, lastHeartbeatAt: now.toISOString() })
    return "sent"
  }

  /**
   * One finished task. Returns whether COdo should now ask for feedback.
   *
   * Nothing is asked before MIN_TASKS_BEFORE_FEEDBACK finished tasks: someone who has barely used COdo has nothing to
   * rate. After that, an ask waits for USE_DAYS_BETWEEN_ASKS days on which the person actually used COdo, so a quiet
   * week never counts toward the wait, and a decline still quiets it for DECLINE_QUIET_MS. The state file is shared by
   * the terminal and the web, so the two surfaces cannot both ask on the same day.
   */
  recordTask(): { ask: boolean } {
    if (!this.#canSend()) return { ask: false }
    const now = this.#now()
    const state = readState(this.#options.state, now)
    const today = localDay(now)
    const useDays = state.useDays.includes(today) ? state.useDays : [...state.useDays, today].slice(-30)
    const next = { ...state, tasksCompleted: state.tasksCompleted + 1, useDays }

    if (next.tasksCompleted < MIN_TASKS_BEFORE_FEEDBACK) {
      writeState(this.#options.state, next)
      return { ask: false }
    }
    if (next.snoozedUntil && Date.parse(next.snoozedUntil) > now.getTime()) {
      writeState(this.#options.state, next)
      return { ask: false }
    }
    // Whole days of use since the last ask, not whole days of the calendar.
    const usedSinceAsk = next.lastAskDay ? useDays.filter((day) => day > next.lastAskDay!).length : useDays.length
    if (next.lastAskDay && usedSinceAsk < USE_DAYS_BETWEEN_ASKS) {
      writeState(this.#options.state, next)
      return { ask: false }
    }
    writeState(this.#options.state, { ...next, lastAskDay: today, lastAskedAt: now.toISOString() })
    return { ask: true }
  }

  /** The user said not now. COdo carries on and does not ask again for a month. */
  decline(): void {
    const now = this.#now()
    const state = readState(this.#options.state, now)
    writeState(this.#options.state, {
      ...state,
      snoozedUntil: new Date(now.getTime() + DECLINE_QUIET_MS).toISOString(),
    })
  }

  /** Sends one rating. Resolves false when it could not leave, and says nothing about why. */
  async feedback(input: {
    rating: number
    text?: string
    agent?: string
    model?: string
    orchestrator?: string
    specDriven?: boolean
    workflow?: string
  }): Promise<boolean> {
    if (!this.#canSend()) return false
    const now = this.#now()
    const state = readState(this.#options.state, now)
    const ok = await this.#send()(
      endpoint(this.#env())!,
      feedbackPayload({
        install: state.install,
        version: this.#options.version,
        channel: this.#options.channel,
        platform: this.#platform(),
        agent: input.agent,
        model: input.model,
        rating: input.rating,
        orchestrator: input.orchestrator,
        specDriven: input.specDriven,
        workflow: input.workflow,
        text: input.text,
        at: now.toISOString(),
      }),
    )
    if (ok)
      writeState(this.#options.state, {
        ...state,
        feedbackSent: state.feedbackSent + 1,
        snoozedUntil: new Date(now.getTime() + DECLINE_QUIET_MS).toISOString(),
      })
    return ok
  }
}
