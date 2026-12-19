import { createEffect, createMemo, createSignal, on, Show, type Accessor } from "solid-js"
import { useParams } from "@solidjs/router"
import { useDialog } from "@opencode/ui/context/dialog"
import { usePluginAttachment } from "@/runtime/plugin/attachment"
import { useData } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
import { useLocal } from "@/providers/models/selection"
import { configuredLanguageServers } from "@/settings/workspaces/project-lsp"
import { useWorkspaceLocation } from "@/workspaces/location"
import { useLanguage } from "@/runtime/i18n/language"
import { goalLabel, judgeLabel, useCodoState } from "@/session/codo-dock"
import "./codo-status.css"

type LanguageServers = { disabled: boolean; servers: { name: string }[] }

// What the session is running on: the agent and model the prompt will send with, plus the MCP and language-server counts
// for the directory. The deck's Tools card and the prompt's title bar both read it, so the counts stay one source.
export function useCodoStatus(directory: Accessor<string | undefined>) {
  const sdk = useServerSDK()
  const data = useData()
  const dialog = useDialog()
  const local = useLocal()
  const [lsp, setLsp] = createSignal<LanguageServers>({ disabled: false, servers: [] })

  // Global servers live on the default location; a directory only adds its own. Merge them by name so the count is
  // the same set the settings page shows.
  const mcpServers = createMemo(() => {
    const global = data.location.mcp.server.list(data.location.default()) ?? []
    const directoryValue = directory()
    const active = directoryValue ? (data.location.mcp.server.list({ directory: directoryValue }) ?? []) : []
    const merged = global.map((server) => active.find((item) => item.name === server.name) ?? server)

    for (const server of active) if (!merged.some((item) => item.name === server.name)) merged.push(server)

    return merged
  })
  createEffect(() => {
    const directoryValue = directory()

    void data.location.mcp.server.sync(data.location.default()).catch(() => undefined)
    if (directoryValue) void data.location.mcp.server.sync({ directory: directoryValue }).catch(() => undefined)
  })
  // Language servers are configured per directory rather than reported live by the server, so the count is the set
  // the project config declares. Shown as a count, never as "connected".
  createEffect(
    on(directory, (directoryValue) => {
      if (!directoryValue) return

      void sdk.api.config.get({ location: { directory: directoryValue } }).then(
        (r) => setLsp(configuredLanguageServers(r.data as Parameters<typeof configuredLanguageServers>[0])),
        () => undefined,
      )
    }),
  )

  const agentName = () => local.agent.current()?.name ?? "build"
  const modelName = () => {
    const current = local.model.current() as { name?: string; id?: string } | undefined

    return current?.name ?? current?.id ?? "no model"
  }
  const mcpWarn = () => mcpServers().some((s) => s.status.status !== "connected" && s.status.status !== "disabled")
  // The terminal's tools panel counts the servers that are broken or waiting on a sign-in, in red.
  const mcpFailed = () =>
    mcpServers().filter((s) => s.status.status === "failed" || s.status.status === "needs_auth").length
  const openMcp = () => {
    const directoryValue = directory()

    if (!directoryValue) return

    void import("@/providers/connect/mcp-dialog").then((x) =>
      dialog.show(() => <x.DialogMcp directory={directoryValue} />),
    )
  }

  return { agentName, modelName, mcpServers, mcpWarn, mcpFailed, lsp, openMcp }
}

// The prompt's title bar can be re-created outside the session's providers while a draft becomes a session, so the
// strip reports whether its contexts are there before reading them: a missing provider leaves an empty strip instead of
// throwing, which used to take the whole screen down with the app error page.
function statusContextAvailable() {
  try {
    useWorkspaceLocation()
    useLocal()

    return true
  } catch {
    return false
  }
}

// The one-line status the prompt's title bar carries: agent · model · MCP · LSP.
export function CodoStatusLine(props: { directory?: Accessor<string | undefined> }) {
  return (
    <Show when={statusContextAvailable()} fallback={<span data-component="codo-status-line" />}>
      <CodoStatusLineContent {...props} />
    </Show>
  )
}

/**
 * The prompt's own header line: the agent and model it will send with, then the MCP servers behind their dot. It is
 * the same state as the status line above the box, in the shorter form the header has room for: no counts and no
 * language servers, which the dock and the longer line carry.
 */
export function CodoPromptStatus(props: { directory?: Accessor<string | undefined> }) {
  return (
    <Show when={statusContextAvailable()} fallback={<span data-component="codo-status-line" />}>
      <CodoStatusLineContent {...props} compact />
    </Show>
  )
}

/** The session this line belongs to, from the mounted-session attachment; a draft or a lab render has none. */
function useAttachedSession() {
  try {
    const attached = usePluginAttachment().current()?.id
    if (attached) return attached
  } catch {}
  try {
    return useParams<{ id?: string }>()?.id
  } catch {
    return undefined
  }
}

function CodoStatusLineContent(props: { directory?: Accessor<string | undefined>; compact?: boolean }) {
  const location = useWorkspaceLocation()
  const language = useLanguage()
  const status = useCodoStatus(() => props.directory?.() ?? location().directory)
  // The same line the terminal dock carries: what the session runs on, then its goal and judge. The MCP and language
  // server counts live in the deck's tools card, where the terminal keeps them too.
  const data = useData()
  const sessionDirectory = () => {
    const id = useAttachedSession()
    if (!id) return undefined
    return (data.session.get(id) as { location?: { directory?: string } } | undefined)?.location?.directory
  }
  // Read once at setup: this line mounts inside the session's route, so the id is already known, and an accessor that
  // re-reads the router can hand the effect the same value it saw when nothing was there yet.
  const sessionID = useAttachedSession()
  const codo = useCodoState(
    () => sessionID,
    () => props.directory?.() ?? sessionDirectory() ?? location().directory,
  )
  const t = (key: string) => language.t(key as Parameters<typeof language.t>[0])

  return (
    <span data-component="codo-status-line">
      <span data-slot="agent">{status.agentName()}</span>
      <span data-slot="sep">·</span>
      <span data-slot="model" title={status.modelName()}>
        {status.modelName()}
      </span>
      <Show when={codo.goal()}>
        {(goal) => (
          <>
            <span data-slot="sep">·</span>
            <span data-slot="goal" data-state={goal().status} title={goal().objective}>
              GOAL {goalLabel(t, goal())}
            </span>
          </>
        )}
      </Show>
      <Show when={codo.judge()}>
        {(judge) => (
          <>
            <span data-slot="sep">·</span>
            <span data-slot="judge" data-state={judge().status}>
              {judgeLabel(t, judge())}
            </span>
          </>
        )}
      </Show>
    </span>
  )
}
