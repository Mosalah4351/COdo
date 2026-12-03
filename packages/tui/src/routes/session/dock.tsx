import { createMemo, For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useTheme } from "../../context/theme"
import { useSync } from "../../context/sync"
import { useLocal } from "../../context/local"
import { RtlText } from "../../component/rtl-text"
import { Locale } from "../../util/locale"
import * as Model from "../../util/model"
import { skipPermissions, neverAskMode, toggleSkipPermissions, toggleNeverAsk } from "../../util/permission-modes"
import { useDialog } from "../../ui/dialog"
import { DialogMcp } from "../../component/dialog-mcp"

// Dock: three live status panels (GOAL / CHANGES / TOOLS) pinned above the prompt,
// plus a one-line dense info bar (brand, agent, model, goal verdict) below them.
// Merges the DOCK and DENSE design-lab variants into the classic session layout.

function basename(path: string) {
  const parts = path.split("/")
  return parts[parts.length - 1] || path
}

export function Dock(props: { sessionID: string }) {
  const { theme } = useTheme()
  const sync = useSync()
  const local = useLocal()
  const dimensions = useTerminalDimensions()
  const dialog = useDialog()

  const goal = createMemo(() => sync.goal.get(props.sessionID))
  const verdict = createMemo(() => {
    const g = goal()
    if (!g?.lastMessageID) return undefined
    return g.verdicts[g.lastMessageID]
  })
  const verdictLabel = createMemo(() => {
    const v = verdict()
    if (v) {
      if (v.error) return { text: "✘ error", fg: theme.error }
      if (v.ok) return { text: "✔ met", fg: theme.success }
      if (v.impossible) return { text: "✘ unmet", fg: theme.error }
    }
    if (goal()?.condition) return { text: "… pending", fg: theme.textMuted }
    return { text: "—", fg: theme.textMuted }
  })

  // Backend publishes session.diff as [] and stores real diffs on the user
  // message summary, so aggregate from messages; fall back to the store.
  const messages = createMemo(() => sync.data.message[props.sessionID] ?? [])
  const diff = createMemo(() => {
    const stored = sync.data.session_diff[props.sessionID]
    if (stored?.length) return stored
    return messages().flatMap((m) => (m.role === "user" ? (m.summary?.diffs ?? []) : []))
  })
  const totals = createMemo(() => {
    let additions = 0
    let deletions = 0
    for (const file of diff()) {
      additions += file.additions
      deletions += file.deletions
    }
    return { additions, deletions }
  })

  const lsp = createMemo(() => sync.data.lsp.length)
  // Count every configured MCP server, not only connected ones: a server that still needs
  // sign-in is configured and shows up in the MCP dialog, so the dock must count it too.
  const mcp = createMemo(() => Object.keys(sync.data.mcp ?? {}).length)
  const mcpDown = createMemo(() => Object.values(sync.data.mcp ?? {}).some((x) => x.status !== "connected"))

  const agent = createMemo(() => local.agent.current()?.name ?? "agent")
  const model = createMemo(() => {
    const current = local.model.current()
    if (!current) return "no model"
    return Model.name(sync.data.provider, current.providerID, current.modelID)
  })

  // Panels need room; below this width keep only the one-line bar.
  const panelsVisible = createMemo(() => dimensions().width >= 96)

  return (
    <box flexDirection="column" flexShrink={0} gap={1}>
      <Show when={panelsVisible()}>
        <box flexDirection="row" gap={1} height={7} flexShrink={0}>
          <box
            flexDirection="column"
            border={["left", "right", "top", "bottom"]}
            borderColor={theme.border}
            flexGrow={1}
            flexBasis={0}
            paddingLeft={1}
            overflow="hidden"
          >
            <RtlText fg={theme.primary} wrapMode="none">▸ GOAL</RtlText>
            <Show
              when={goal()?.condition || verdict()}
              fallback={<RtlText fg={theme.textMuted} wrapMode="none">no goal · /goal to set</RtlText>}
            >
              <RtlText fg={theme.textMuted} wrapMode="none">
                {Locale.truncate(goal()?.condition ?? verdict()?.reason ?? "", 26)}
              </RtlText>
              <RtlText fg={verdictLabel().fg} wrapMode="none">{verdictLabel().text}</RtlText>
            </Show>
          </box>
          <box
            flexDirection="column"
            border={["left", "right", "top", "bottom"]}
            borderColor={theme.border}
            flexGrow={1}
            flexBasis={0}
            paddingLeft={1}
            overflow="hidden"
          >
            <RtlText fg={theme.secondary}>▸ CHANGES</RtlText>
            <Show
              when={diff().length > 0}
              fallback={<RtlText fg={theme.textMuted} wrapMode="none">no changes yet</RtlText>}
            >
              <For each={diff().slice(0, 2)}>
                {(file) => (
                  <RtlText fg={theme.text} wrapMode="none">
                    {Locale.truncate(basename(file.file ?? ""), 18)}
                    <Show when={file.additions > 0}>
                      <span style={{ fg: theme.diffAdded }}> +{file.additions}</span>
                    </Show>
                    <Show when={file.deletions > 0}>
                      <span style={{ fg: theme.diffRemoved }}> -{file.deletions}</span>
                    </Show>
                  </RtlText>
                )}
              </For>
              <RtlText fg={theme.textMuted} wrapMode="none">
                {diff().length} file{diff().length > 1 ? "s" : ""}
                <span style={{ fg: theme.diffAdded }}> +{totals().additions}</span>
                <span style={{ fg: theme.diffRemoved }}> -{totals().deletions}</span>
              </RtlText>
            </Show>
          </box>
          <box
            flexDirection="column"
            border={["left", "right", "top", "bottom"]}
            borderColor={theme.border}
            flexGrow={1}
            flexBasis={0}
            paddingLeft={1}
            overflow="hidden"
          >
            <RtlText fg={theme.secondary}>▸ TOOLS</RtlText>
            <box flexDirection="row" gap={1} height={1} flexShrink={0}>
              <RtlText fg={theme.textMuted} wrapMode="none">{lsp()} LSP ·</RtlText>
              <box height={1} flexShrink={0} onMouseUp={() => dialog.replace(() => <DialogMcp />)}>
                <RtlText fg={mcpDown() ? theme.warning : theme.textMuted} wrapMode="none">
                  {mcp()} MCP{mcpDown() ? " !" : ""} ▸
                </RtlText>
              </box>
            </box>
            <box height={1} flexShrink={0} onMouseUp={() => toggleSkipPermissions()}>
              <RtlText fg={skipPermissions() ? theme.success : theme.textMuted} wrapMode="none">
                skip-perms: {skipPermissions() ? "on" : "off"}
              </RtlText>
            </box>
            <box height={1} flexShrink={0} onMouseUp={() => toggleNeverAsk()}>
              <RtlText fg={neverAskMode() ? theme.success : theme.textMuted} wrapMode="none">
                never-ask: {neverAskMode() ? "on" : "off"}
              </RtlText>
            </box>
          </box>
        </box>
      </Show>
      <box flexDirection="row" gap={2} height={1} flexShrink={0} backgroundColor={theme.backgroundPanel}>
        <RtlText fg={theme.textMuted} wrapMode="none">
          <span style={{ fg: theme.primary }}>▐ COdo ▌</span> {agent()} · {model()} · GOAL{" "}
          <span style={{ fg: verdictLabel().fg }}>{verdictLabel().text}</span>
        </RtlText>
      </box>
    </box>
  )
}
