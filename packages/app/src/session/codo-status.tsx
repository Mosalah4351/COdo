import { createEffect, createMemo, createSignal, on, Show, type Accessor } from "solid-js"
import { useDialog } from "@opencode/ui/context/dialog"
import { useData } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
import { useLocal } from "@/providers/models/selection"
import { configuredLanguageServers } from "@/settings/workspaces/project-lsp"
import { useWorkspaceLocation } from "@/workspaces/location"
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
  const openMcp = () => {
    const directoryValue = directory()

    if (!directoryValue) return

    void import("@/providers/connect/mcp-dialog").then((x) =>
      dialog.show(() => <x.DialogMcp directory={directoryValue} />),
    )
  }

  return { agentName, modelName, mcpServers, mcpWarn, lsp, openMcp }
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

function CodoStatusLineContent(props: { directory?: Accessor<string | undefined>; compact?: boolean }) {
  const location = useWorkspaceLocation()
  const status = useCodoStatus(() => props.directory?.() ?? location().directory)

  return (
    <span data-component="codo-status-line">
      <span data-slot="agent">{status.agentName()}</span>
      <span data-slot="sep">·</span>
      <span data-slot="model" title={status.modelName()}>
        {status.modelName()}
      </span>
      <button type="button" data-slot="stat" onClick={status.openMcp} title="MCP servers">
        <span data-slot="dot" data-warn={status.mcpWarn() ? "" : undefined} />
        {props.compact ? "MCP" : `${status.mcpServers().length} MCP`}
      </button>
      <Show when={!props.compact}>
        <span
          data-slot="stat"
          data-slot-lsp=""
          title={status.lsp().disabled ? "Language servers are disabled" : "Language servers configured"}
        >
          {status.lsp().servers.length} LSP
        </span>
      </Show>
    </span>
  )
}
