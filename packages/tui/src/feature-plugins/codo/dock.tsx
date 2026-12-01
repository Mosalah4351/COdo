import { neverAskMode } from "../../util/permission-modes"
import { Plugin } from "@opencode/plugin/tui"
import { useLegacyTheme } from "../../context/theme-compat"
import { createEffect, createMemo, createResource, createSignal, For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useLocal } from "../../context/local"
import { createGoal } from "../prompt/goal"
import { createSmartJudge, judgeLabel } from "./smart-judge"
import { Locale } from "../../util/locale"

// COdo DOCK: three live status panels (GOAL / CHANGES / TOOLS) above the prompt, plus a one-line info bar.
function basename(path: string) {
  const parts = path.split("/")
  return parts[parts.length - 1] || path
}

export function Dock(props: { context: Plugin.Context; sessionID: string }) {
  const theme = props.context.theme
  const local = useLocal()
  const dimensions = useTerminalDimensions()
  const legacy = useLegacyTheme()
  const primary = () => legacy.primary
  const secondary = () => legacy.secondary
  const muted = () => theme.text.muted
  const goal = createGoal(props.context, () => props.sessionID)
  const judge = createSmartJudge(props.context, () => props.sessionID)
  const session = createMemo(() => props.context.data.session.get(props.sessionID))
  const messages = createMemo(() => props.context.data.session.message.list(props.sessionID))
  const [diff, { refetch }] = createResource(
    () => ({ sessionID: props.sessionID, location: session()?.location }),
    async (input) => {
      type Row = { file?: string; path?: string; additions?: number; deletions?: number }
      const rows = (value: unknown): Row[] => {
        const v = value as { data?: unknown } | undefined
        const list = Array.isArray(value) ? value : v?.data
        return Array.isArray(list) ? (list as Row[]) : []
      }
      // The per-turn diff is empty on some servers, so fall back to the working-tree diff.
      const turn = rows(await props.context.client.session.diff({ sessionID: input.sessionID, context: 1 }).catch(() => []))
      if (turn.length > 0 || !input.location) return turn
      return rows(
        await props.context.client.vcs.diff({ location: input.location, mode: "working", context: 1 }).catch(() => []),
      )
    },
  )
  let seen = 0
  createEffect(() => {
    const n = messages().length
    if (n !== seen) {
      seen = n
      void refetch()
    }
  })
  const files = createMemo(() => diff() ?? [])
  const totals = createMemo(() => ({
    add: files().reduce((a, f) => a + (f.additions ?? 0), 0),
    del: files().reduce((a, f) => a + (f.deletions ?? 0), 0),
  }))
  const mcp = createMemo(() => {
    const list = props.context.data.location.mcp.server.list(session()?.location) ?? []
    return list.filter((s) => s.status.status === "connected").length
  })
  const goalLabel = createMemo(() => {
    const g = goal()
    if (!g) return { text: "—", fg: muted() }
    if (g.status === "complete") return { text: "✔ goal met", fg: theme.text.feedback.success.base }
    if (g.status === "paused") return { text: "‖ paused", fg: theme.text.feedback.warning.base }
    return { text: "… pending", fg: muted() }
  })
  const judgeColor = createMemo(() => {
    const j = judge()
    if (!j) return muted()
    if (j.status === "met") return theme.text.feedback.success.base
    if (j.status === "impossible") return theme.text.feedback.error.base
    if (j.status === "released") return theme.text.feedback.warning.base
    return muted()
  })
  // The judge's verdict text, one collapsed line per round as in the old COdo ("▶ ⟳ Judge [round 1]: not met"); click to read the reason.
  const [openRounds, setOpenRounds] = createSignal<ReadonlySet<number>>(new Set())
  const toggleRound = (attempt: number) =>
    setOpenRounds((cur) => {
      const next = new Set(cur)
      if (!next.delete(attempt)) next.add(attempt)
      return next
    })
  const rounds = createMemo(() => {
    const list = judge()?.rounds ?? []
    return list.slice(-6).map((r) => {
      if (r.verdict === "met") return { ...r, icon: "✓", fg: theme.text.feedback.success.base, label: "Judge: met" }
      if (r.verdict === "impossible") return { ...r, icon: "⊘", fg: theme.text.feedback.error.base, label: "Judge: impossible" }
      if (r.verdict === "released") return { ...r, icon: "!", fg: muted(), label: "Judge: released (stopped)" }
      return { ...r, icon: "⟳", fg: theme.text.feedback.warning.base, label: `Judge [round ${r.attempt}]: not met` }
    })
  })
  const agent = createMemo(() => local.agent.current()?.name ?? "agent")
  const model = createMemo(() => {
    const cur = local.model.current()
    if (!cur) return "no model"
    const info = props.context.data.location.model
      .list(session()?.location)
      ?.find((m) => m.providerID === cur.providerID && m.id === cur.modelID)
    return info?.name ?? cur.modelID
  })
  const panelsVisible = createMemo(() => dimensions().width >= 96)
  const panel = { flexDirection: "column" as const, flexGrow: 1, flexBasis: 0, paddingLeft: 1, overflow: "hidden" as const }

  return (
    <box flexDirection="column" flexShrink={0} gap={1}>
      <Show when={rounds().length > 0}>
        <box flexDirection="column" flexShrink={0} paddingLeft={3}>
          <For each={rounds()}>
            {(v) => (
              <box flexDirection="column" flexShrink={0} onMouseUp={() => toggleRound(v.attempt)}>
                <text wrapMode="none">
                  <span style={{ fg: muted() }}>{openRounds().has(v.attempt) ? "▼" : "▶"} </span>
                  <span style={{ fg: v.fg }}>{v.icon} {v.label}</span>
                </text>
                <Show when={openRounds().has(v.attempt)}>
                  <box paddingLeft={2}>
                    <text fg={muted()} wrapMode="word">{v.reason}</text>
                  </box>
                </Show>
              </box>
            )}
          </For>
        </box>
      </Show>
      <Show when={panelsVisible()}>
        <box flexDirection="row" gap={1} height={6} flexShrink={0}>
          <box {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <text fg={primary()} wrapMode="none">▸ GOAL</text>
            <Show
              when={goal() || judge()}
              fallback={<text fg={muted()} wrapMode="none">no goal · /goal /smart-judge</text>}
            >
              <Show when={goal()}>
                {(g) => (
                  <>
                    <text fg={muted()} wrapMode="none">{Locale.truncate(g().objective, judge() ? 14 : 26)}</text>
                    <text fg={goalLabel().fg} wrapMode="none">{goalLabel().text}</text>
                  </>
                )}
              </Show>
              <Show when={judge()}>
                {(j) => (
                  <>
                    <text fg={muted()} wrapMode="none">{Locale.truncate(j().condition, goal() ? 14 : 26)}</text>
                    <text fg={judgeColor()} wrapMode="none">{(j().status === "met" ? "✔ " : j().status === "impossible" ? "💀 " : "… ") + judgeLabel(j())}</text>
                  </>
                )}
              </Show>
            </Show>
          </box>
          <box {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <text fg={secondary()}>▸ CHANGES</text>
            <Show when={files().length > 0} fallback={<text fg={muted()} wrapMode="none">no changes yet</text>}>
              <For each={files().slice(0, 2)}>
                {(file) => (
                  <text fg={theme.text.base} wrapMode="none">
                    {Locale.truncate(basename(file.file ?? file.path ?? ""), 18)}
                    <Show when={(file.additions ?? 0) > 0}>
                      <span style={{ fg: theme.diff.text.added }}> +{file.additions}</span>
                    </Show>
                    <Show when={(file.deletions ?? 0) > 0}>
                      <span style={{ fg: theme.diff.text.removed }}> -{file.deletions}</span>
                    </Show>
                  </text>
                )}
              </For>
              <text fg={muted()} wrapMode="none">
                {files().length} file{files().length > 1 ? "s" : ""}
                <span style={{ fg: theme.diff.text.added }}> +{totals().add}</span>
                <span style={{ fg: theme.diff.text.removed }}> -{totals().del}</span>
              </text>
            </Show>
          </box>
          <box {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <text fg={secondary()}>▸ TOOLS</text>
            <text fg={muted()} wrapMode="none">{mcp()} MCP</text>
            <text fg={muted()} wrapMode="none">skip-perms: {local.permission.mode === "autoaccept" ? "on" : "off"}</text>
            <text fg={muted()} wrapMode="none">never-ask: {neverAskMode() ? "on" : "off"}</text>
          </box>
        </box>
      </Show>
      <box flexDirection="row" gap={2} height={1} flexShrink={0} backgroundColor={theme.background.raised.base}>
        <text fg={muted()} wrapMode="none">
          <span style={{ fg: primary() }}>▐ COdo ▌</span> {agent()} · {model()} · GOAL{" "}
          <span style={{ fg: goalLabel().fg }}>{goalLabel().text}</span>
          <Show when={judge()}>
            {(j) => (
              <>
                {" "}· <span style={{ fg: judgeColor() }}>{(j().status === "impossible" ? "💀 " : "") + judgeLabel(j())}</span>
              </>
            )}
          </Show>
        </text>
      </box>
    </box>
  )
}

export default Plugin.define({
  id: "codo.dock",
  setup(context) {
    context.ui.slot({
      append: "session.composer.top",
      render: (props) => <Dock context={context} sessionID={props.sessionID} />,
    })
  },
})

// Sidebar GOAL section (the original COdo sidebar listed the active goal under CONTEXT).
function SidebarGoal(props: { context: Plugin.Context; sessionID: string }) {
  const legacy = useLegacyTheme()
  const goal = createGoal(props.context, () => props.sessionID)
  return (
    <Show when={goal()}>
      {(g) => (
        <box>
          <text fg={legacy.primary}>▸ GOAL</text>
          <box flexDirection="row" gap={1}>
            <text fg={props.context.theme.text.muted}>•</text>
            <text fg={props.context.theme.text.muted}>{g().objective}</text>
          </box>
        </box>
      )}
    </Show>
  )
}

export const CodoSidebarGoal = Plugin.define({
  id: "codo.sidebar.goal",
  setup(context) {
    context.ui.slot({
      append: "sidebar.content",
      render: (props) => <SidebarGoal context={context} sessionID={props.sessionID} />,
    })
  },
})
