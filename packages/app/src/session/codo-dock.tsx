import { Goal } from "@opencode/schema/goal"
import { SmartJudge } from "@opencode/schema/smart-judge"
import { IconButton } from "@opencode/ui/icon-button"
import { Icon } from "@opencode/ui/icon"
import { useDialog } from "@opencode/ui/context/dialog"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type Accessor } from "solid-js"
import { useData, useServer } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
import { projectSettingsKey, useSettings } from "@/settings/model"
import { useLocal } from "@/providers/models/selection"
import { configuredLanguageServers } from "@/settings/workspaces/project-lsp"
import { neverAskMode, toggleNeverAsk } from "@/session/codo-permission-modes"
import { CodoConfetti } from "@/components/codo-confetti"
import "./codo-deck.css"
import { useLanguage } from "@/runtime/i18n/language"

// COdo dock: the goal and smart-judge state of a session, ported from the TUI dock
// (packages/tui/src/feature-plugins/codo/dock.tsx). Fetches through each plugin's RPC and
// keeps current from its `changed` events; a change during a fetch is newer, so each takes a turn.
export function useCodoState(sessionID: Accessor<string | undefined>, directory: Accessor<string | undefined>) {
  const server = useServer()
  const [goal, setGoal] = createSignal<Goal.State>()
  const [judge, setJudge] = createSignal<SmartJudge.State>()
  const turn = { value: 0 }

  const load = (id: string) => {
    const current = ++turn.value
    const api = server.ctx.sdk.api
    const options = directory() ? { location: { directory: directory()! } } : undefined
    // A server without the plugins answers with an error, and the session shows neither.
    void api
      .rpc(Goal.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setGoal(next ?? undefined)
        },
        () => undefined,
      )
    void api
      .rpc(SmartJudge.Definition)
      .get({ sessionID: id }, options)
      .then(
        (next) => {
          if (current === turn.value && sessionID() === id) setJudge(next ?? undefined)
        },
        () => undefined,
      )
  }

  onCleanup(
    server.ctx.sdk.api.rpc(Goal.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setGoal(event.data.goal ?? undefined)
    }),
  )
  onCleanup(
    server.ctx.sdk.api.rpc(SmartJudge.Definition).events.on("changed", (event) => {
      if (event.data.sessionID !== sessionID()) return
      turn.value++
      setJudge(event.data.state ?? undefined)
    }),
  )
  createEffect(
    on(sessionID, (id) => {
      setGoal(undefined)
      setJudge(undefined)
      if (id) load(id)
    }),
  )

  return { goal, judge }
}

export function goalLabel(t: (key: string) => string | undefined, goal: Goal.State) {
  if (goal.status === "complete") return t("codo.dock.goal.met")
  if (goal.status === "paused") return t("codo.dock.goal.paused")
  return t("codo.dock.goal.active")
}

export function judgeLabel(t: (key: string) => string | undefined, judge: SmartJudge.State) {
  if (judge.status === "met") return t("codo.dock.judge.met")
  if (judge.status === "impossible") return t("codo.dock.judge.impossible")
  if (judge.status === "released") return t("codo.dock.judge.released")
  return judge.attempt > 0
    ? t("codo.dock.judge.progress")?.replace("{{attempt}}", `${judge.attempt}`).replace("{{max}}", `${judge.maxAttempts}`)
    : t("codo.dock.judge.armed")
}

export const VERDICT_CLASS: Record<SmartJudge.Round["verdict"], string> = {
  met: "text-v2-state-fg-success",
  unmet: "text-v2-state-fg-warning",
  impossible: "text-v2-state-fg-danger",
  released: "text-v2-text-text-muted",
}

export function judgeStatusClass(judge: SmartJudge.State) {
  if (judge.status === "met") return "text-v2-state-fg-success"
  if (judge.status === "impossible") return "text-v2-state-fg-danger"
  if (judge.status === "released") return "text-v2-text-text-muted"
  return "text-v2-state-fg-warning"
}


type ChangedFile = { file: string; additions: number; deletions: number }

// The COdo deck: three cards above the composer, the web counterpart of the TUI dock. GOAL shows the goal and the
// judge, CHANGES the files the session touched in the working tree, TOOLS the MCP servers and the permission switch.
export function CodoDock(props: {
  sessionID: Accessor<string | undefined>
  directory: Accessor<string | undefined>
  projectID?: Accessor<string | undefined>
}) {
  const language = useLanguage()
  const t = (key: string) => language.t(key as Parameters<typeof language.t>[0])
  const { goal, judge } = useCodoState(props.sessionID, props.directory)
  const sdk = useServerSDK()
  const data = useData()
  const settings = useSettings()
  const dialog = useDialog()
  const [confetti, setConfetti] = createSignal(0)
  const [changes, setChanges] = createSignal<ChangedFile[]>([])
  const [confirmSkip, setConfirmSkip] = createSignal(false)
  const [lsp, setLsp] = createSignal<{ disabled: boolean; servers: { name: string }[] }>({ disabled: false, servers: [] })
  const local = useLocal()

  // Confetti once when the goal turns met (or the judge does), never for a state that was already met on load.
  const met = createMemo(() => goal()?.status === "complete" || judge()?.status === "met")
  createEffect(
    on(
      [met, props.sessionID],
      ([now, id], prev) => {
        if (!prev || prev[1] !== id) return
        if (now && !prev[0]) setConfetti((n) => n + 1)
      },
      { defer: false },
    ),
  )

  const openHistory = () => {
    const sessionID = props.sessionID()
    if (!sessionID) return
    void import("@/session/codo-history-dialog").then((x) => {
      dialog.show(() => <x.DialogCodoHistory sessionID={sessionID} directory={props.directory()} />)
    })
  }

  // Working-tree changes: refreshed when the goal or judge moves and on a slow timer while the deck is visible.
  const refresh = () => {
    const directory = props.directory()
    if (!directory) return
    void sdk.api.vcs.status({ location: { directory } }).then(
      (r) => setChanges(r.data as ChangedFile[]),
      () => undefined,
    )
  }
  createEffect(on([props.directory, goal, judge], refresh))
  const timer = setInterval(() => !document.hidden && refresh(), 6000)
  onCleanup(() => clearInterval(timer))

  // Global servers live on the default location; a directory only adds its own. Merge them by name so the count is
  // the same set the settings page shows.
  const mcpServers = createMemo(() => {
    const global = data.location.mcp.server.list(data.location.default()) ?? []
    const directory = props.directory()
    const active = directory ? (data.location.mcp.server.list({ directory }) ?? []) : []
    const merged = global.map((server) => active.find((item) => item.name === server.name) ?? server)
    for (const server of active) if (!merged.some((item) => item.name === server.name)) merged.push(server)
    return merged
  })
  createEffect(() => {
    const directory = props.directory()
    void data.location.mcp.server.sync(data.location.default()).catch(() => undefined)
    if (directory) void data.location.mcp.server.sync({ directory }).catch(() => undefined)
  })
  // Language servers are configured per directory rather than reported live by the server, so the count is the set
  // the project config declares. Shown as a count, never as "connected".
  createEffect(
    on(
      () => props.directory(),
      (directory) => {
        if (!directory) return
        void sdk.api.config.get({ location: { directory } }).then(
          (r) => setLsp(configuredLanguageServers(r.data as Parameters<typeof configuredLanguageServers>[0])),
          () => undefined,
        )
      },
    ),
  )

  const agentName = () => local.agent.current()?.name ?? "build"
  const modelName = () => {
    const current = local.model.current() as { name?: string; id?: string } | undefined
    return current?.name ?? current?.id ?? "no model"
  }

  const mcpWarn = () => mcpServers().some((s) => s.status.status !== "connected" && s.status.status !== "disabled")
  const openMcp = () => {
    const directory = props.directory()
    if (!directory) return
    void import("@/providers/connect/mcp-dialog").then((x) => dialog.show(() => <x.DialogMcp directory={directory} />))
  }

  const projectKey = () => projectSettingsKey(sdk.scope, props.projectID?.())
  const skipping = () => settings.permissions.autoApproves(projectKey())
  // Turning skip-permissions on goes through a confirm step: it auto-approves every tool prompt for this project.
  const applySkip = (active: boolean) => {
    const project = projectKey()
    if (!project) settings.permissions.setAutoApproveDefault(active)
    else
      settings.permissions.setAutoApproveOverride(
        project,
        active === settings.permissions.autoApproveDefault() ? undefined : active,
      )
    setConfirmSkip(false)
  }
  const toggleSkip = () => {
    if (!skipping()) return setConfirmSkip(true)
    applySkip(false)
  }

  const added = () => changes().reduce((n, f) => n + f.additions, 0)
  const removed = () => changes().reduce((n, f) => n + f.deletions, 0)

  return (
    <Show when={props.sessionID()}>
      <Show when={confetti()} keyed>
        {() => <CodoConfetti onDone={() => setConfetti(0)} />}
      </Show>
      <div data-component="codo-stack">
      <div data-component="codo-deck">
        <section data-card="goal" data-met={met() ? "" : undefined}>
          <header>
            <span data-slot="title"><span data-slot="glyph" data-card="goal">◎</span>Goal</span>
            <Show when={goal()}>{(g) => <span data-slot="chip" data-status={g().status}>{goalLabel(t, g())}</span>}</Show>
          </header>
          <Show
            when={goal() || judge()}
            fallback={<p data-slot="muted">No goal yet. Set one with /goal.</p>}
          >
            <Show when={goal()}>{(g) => <p data-slot="text" title={g().objective}>{g().objective}</p>}</Show>
            <Show when={judge()}>
              {(j) => (
                <button type="button" data-slot="judge" onClick={openHistory} aria-label={t("codo.history.open")}>
                  <span class={judgeStatusClass(j())}>{judgeLabel(t, j())}</span>
                  <span data-slot="muted">{j().condition}</span>
                </button>
              )}
            </Show>
          </Show>
        </section>

        <section data-card="changes">
          <header>
            <span data-slot="title"><span data-slot="glyph" data-card="changes">±</span>Changes</span>
            <Show when={changes().length > 0}>
              <span data-slot="diffstat">
                <b data-add>+{added()}</b> <b data-del>−{removed()}</b>
              </span>
            </Show>
          </header>
          <Show when={changes().length > 0} fallback={<p data-slot="muted">No changes yet</p>}>
            <ul data-slot="files">
              <For each={changes().slice(0, 3)}>{(f) => <li title={f.file}>{f.file}</li>}</For>
            </ul>
            <Show when={changes().length > 3}>
              <p data-slot="muted">+{changes().length - 3} more</p>
            </Show>
          </Show>
        </section>

        <section data-card="tools">
          <header>
            <span data-slot="title"><span data-slot="glyph" data-card="tools">⌘</span>Tools</span>
          </header>
          <button type="button" data-slot="row" onClick={openMcp}>
            <span data-slot="dot" data-warn={mcpWarn() ? "" : undefined} />
            <span>{mcpServers().length} MCP</span>
            <Icon name="chevron-right" class="ms-auto size-3.5 text-v2-icon-icon-muted" />
          </button>
          <button
            type="button"
            data-slot="row"
            role="switch"
            aria-checked={skipping()}
            data-on={skipping() ? "" : undefined}
            onClick={toggleSkip}
          >
            <span data-slot="switch" />
            <span>Skip permissions</span>
          </button>
          <button
            type="button"
            data-slot="row"
            role="switch"
            aria-checked={neverAskMode()}
            data-on={neverAskMode() ? "" : undefined}
            onClick={() => toggleNeverAsk()}
          >
            <span data-slot="switch" />
            <span>Never ask</span>
          </button>
          <Show when={confirmSkip()}>
            <div data-slot="confirm">
              <p>Every tool prompt in this project runs without asking until you turn this off.</p>
              <div data-slot="confirm-actions">
                <button type="button" data-slot="confirm-on" onClick={() => applySkip(true)}>
                  Turn on
                </button>
                <button type="button" data-slot="confirm-off" onClick={() => setConfirmSkip(false)}>
                  Cancel
                </button>
              </div>
            </div>
          </Show>
        </section>
      </div>
      <div data-component="codo-status">
        <span data-slot="agent">{agentName()}</span>
        <span data-slot="sep">·</span>
        <span data-slot="model">{modelName()}</span>
        <button type="button" data-slot="stat" onClick={openMcp} title="MCP servers">
          <span data-slot="dot" data-warn={mcpWarn() ? "" : undefined} />
          {mcpServers().length} MCP
        </button>
        <span data-slot="stat" title={lsp().disabled ? "Language servers are disabled" : "Language servers configured"}>
          {lsp().servers.length} LSP
        </span>
        <Show when={skipping()}>
          <span data-slot="flag" data-warn>
            skip permissions
          </span>
        </Show>
        <Show when={neverAskMode()}>
          <span data-slot="flag">never ask</span>
        </Show>
      </div>
      </div>
    </Show>
  )
}
