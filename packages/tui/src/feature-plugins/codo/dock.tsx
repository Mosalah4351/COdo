import { neverAskMode } from "../../util/permission-modes"
import { Plugin } from "@opencode/plugin/tui"
import { useLegacyTheme } from "../../context/theme-compat"
import { DialogChanges } from "./dialog-changes"
import { DialogJudge } from "./dialog-judge"
import { useUpdateNotification } from "../../context/update-notification"
import { createEffect, createMemo, createResource, createSignal, For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import type { BoxRenderable } from "@opentui/core"
import { useLocal } from "../../context/local"
import { createGoal } from "../prompt/goal"
import { createSmartJudge, judgeLabel } from "./smart-judge"
import { Locale } from "../../util/locale"
import { stringWidth } from "../../util/string-width"
import { spawn } from "node:child_process"

// COdo DOCK: three live status panels (GOAL / CHANGES / TOOLS) above the prompt, plus a one-line info bar.
// Opens a changed file the way COdo opens one elsewhere: through the editor the user already has set.
function openInEditor(file: string) {
  const editor = process.env.VISUAL || process.env.EDITOR
  if (!editor) return false
  try {
    const child = spawn(editor, [file], { detached: true, stdio: "ignore", shell: process.platform === "win32" })
    child.unref()
    return true
  } catch {
    return false
  }
}

// Tools that write a file, so a running one means that file is being worked on right now.
const writingTools = new Set(["edit", "write", "patch", "multiedit", "apply_patch", "create"])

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
  // The notice he should not have to go looking for: a newer release, both versions, and the command. It reads the
  // same state as the home line, so a version he skipped stays skipped and it disappears once he is current.
  const update = useUpdateNotification()
  const updateNotice = createMemo(() => {
    const notice = update.notification()
    const running = props.context.app.version
    if (!notice || notice.type !== "available" || !running || running === notice.version) return undefined
    return { running, version: notice.version }
  })
  const messages = createMemo(() => props.context.data.session.message.list(props.sessionID))
  const [diff, { refetch }] = createResource(
    () => ({ sessionID: props.sessionID, location: session()?.location }),
    async (input) => {
      type Row = { file?: string; path?: string; additions?: number; deletions?: number; patch?: string }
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
  const [changes, updateChanges] = props.context.storage.store("dock.changes", { initial: { open: true } })
  // The live write, straight from the tool events: a call's arguments arrive as deltas, so the file is known from
  // the first moment of the write rather than the millisecond the call finally runs.
  const [streamed, setStreamed] = createSignal<ReadonlyMap<string, string>>(new Map())
  const buffers = new Map<string, string>()
  const trackStream = (id: string, text: string) => {
    const match = text.match(/"(?:filePath|file_path|path)"\s*:\s*"((?:[^"\\]|\\.)*)"/)
    if (!match?.[1]) return
    const path = match[1].replace(/\\"/g, '"')
    setStreamed((current) => new Map(current).set(id, path))
  }
  const forgetStream = (id: string) => {
    buffers.delete(id)
    setStreamed((current) => {
      if (!current.has(id)) return current
      const next = new Map(current)
      next.delete(id)
      return next
    })
  }
  props.context.data.on("session.tool.input.delta", (event) => {
    const text = (buffers.get(event.data.id) ?? "") + event.data.delta
    buffers.set(event.data.id, text)
    trackStream(event.data.id, text)
  })
  props.context.data.on("session.tool.input.ended", (event) => trackStream(event.data.id, event.data.text))
  props.context.data.on("session.tool.called", (event) => forgetStream(event.data.id))
  props.context.data.on("session.tool.success", (event) => forgetStream(event.data.id))
  props.context.data.on("session.tool.failed", (event) => forgetStream(event.data.id))

  // A file the agent is editing right now: its counts are not final, so the panel says so instead of showing them.
  const working = createMemo(() => {
    const current = messages().findLast((message) => message.type === "assistant" && !message.time.completed)
    const content = current?.type === "assistant" ? current.content : []
    const paths = new Set<string>()
    for (const path of streamed().values()) paths.add(path)
    for (const part of content) {
      if (part.type !== "tool" || !writingTools.has(part.name.toLowerCase())) continue
      // While the tool call is still streaming its arguments are a partial JSON string, and the path shows up in
      // it before the call runs, so the row can say "working on it" for the whole write and not its last blink.
      if (part.state.status === "streaming") {
        const partial = part.state.input
        const match = partial.match(/"(?:filePath|file_path|path)"\s*:\s*"((?:[^"\\]|\\.)*)"/)
        if (match?.[1]) paths.add(match[1].replace(/\\"/g, '"'))
        continue
      }
      if (part.state.status !== "running") continue
      const input = part.state.input as { filePath?: string; path?: string; file_path?: string }
      const path = input.filePath ?? input.path ?? input.file_path
      if (path) paths.add(path)
    }
    return paths
  })
  const isWorking = (row: { file?: string; path?: string }) => {
    const target = row.file ?? row.path
    if (!target) return false
    for (const path of working()) {
      if (path === target || path.endsWith(`/${target}`) || target.endsWith(`/${path}`)) return true
    }
    return false
  }
  // A change record can arrive with escaped separators ("C:\\Users\\...") and an absolute path that is far wider
  // than this panel. Show it relative to the project, elided in the middle so the file name always survives, and
  // say plainly when a file lives outside the project.
  const projectRoot = createMemo(() => session()?.location?.directory ?? "")
  const cleanPath = (path: string) => path.replace(/\\\\/g, "/").replace(/\\/g, "/").replace(/\/+/g, "/")
  // A relative path is inside the project by definition; only an absolute path can sit outside it.
  const inProject = (path: string) => {
    const full = cleanPath(path)
    if (!/^([a-zA-Z]:)?\//.test(full)) return true
    const root = cleanPath(projectRoot())
    return !root || full.startsWith(root)
  }
  const shortPath = (path: string) => {
    const full = cleanPath(path)
    const root = cleanPath(projectRoot())
    const relative = root && full.startsWith(root) ? full.slice(root.length).replace(/^\/+/, "") : full
    const parts = relative.split("/").filter(Boolean)
    if (parts.length <= 2) return parts.join("/")
    return `${parts[0]}/.../${parts.at(-1)}`
  }
  // A file being written for the first time is not in the diff yet, so it is listed from the running tool call.
  const rows = createMemo(() => {
    const listed = files()
    const fresh = [...working()]
      .filter((path) => !listed.some((row) => isWorking(row) || row.file === path || row.path === path))
      .map((path) => ({ file: path, path, additions: undefined, deletions: undefined }))
    const all = [...fresh, ...listed]
    const path = (row: { file?: string; path?: string }) => row.file ?? row.path ?? ""
    return [...all.filter((row) => inProject(path(row))), ...all.filter((row) => !inProject(path(row)))]
  })
  const done = createMemo(() => files().filter((row) => !isWorking(row)))
  // Totals count only files that are finished, so an in-progress file is never counted or claimed early.
  // The summary prints whole pieces: the file counts when they fit beside the totals, the totals whenever they fit
  // at all, and nothing when they do not. A cut "+" reads worse than no line.
  const dockCounts = () => ` +${totals().add} -${totals().del}`
  // Priority on one line: the totals, then how many files, then how many are hidden. A piece is printed whole or
  // not at all, so the line never ends on a cut token.
  const dockFiles = () => {
    const count = `${rows().length} file${rows().length > 1 ? "s" : ""}`
    const more = rows().length > 2 ? ` · ${rows().length - 2} not shown` : ""
    if (stringWidth(count + more) + stringWidth(dockCounts()) <= cardWidth()) return count + more
    if (stringWidth(count) + stringWidth(dockCounts()) <= cardWidth()) return count
    return ""
  }
  const totals = createMemo(() => ({
    add: done().reduce((a, f) => a + (f.additions ?? 0), 0),
    del: done().reduce((a, f) => a + (f.deletions ?? 0), 0),
  }))
  const mcpServers = createMemo(() => props.context.data.location.mcp.server.list(session()?.location) ?? [])
  const mcp = createMemo(() => mcpServers().filter((s) => s.status.status === "connected").length)
  // A count of failures with no way to read the reason is the same dead end the CHANGES panel had, so the count
  // opens the same server list the home footer opens, where each failure shows its own error.
  const mcpFailed = createMemo(
    () => mcpServers().filter((s) => s.status.status === "failed" || s.status.status === "needs_auth").length,
  )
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
  // Three equal panels, two one-cell gaps, then each panel's two borders and its left padding. Everything a card
  // prints is fitted to this width so text ends on an ellipsis instead of being cut mid-word by overflow.
  // A card's usable width is measured from the panel it actually got, not computed from the terminal width: the
  // dock sits inside the session column, so the terminal width alone overstates it whenever a pane is open.
  const [panelInner, setPanelInner] = createSignal(0)
  const measurePanel = (node: BoxRenderable) => {
    const read = () => setPanelInner(Math.max(0, node.width - 3))
    read()
    node.on("resize", read)
  }
  const cardWidth = createMemo(() => {
    // One column of slack: the odd cells of a row of three panels do not always divide evenly.
    if (panelInner() > 0) return Math.max(0, panelInner() - 1)
    return Math.max(0, Math.floor((dimensions().width - 2) / 3) - 6)
  })
  // Nothing readable fits below this, so the row is dropped rather than shown as a stub.
  const CARD_MIN = 6
  const fit = (text: string, width = cardWidth()) => {
    if (width < CARD_MIN) return ""
    return Locale.truncateWidth(text, width)
  }
  // A file row keeps its file name: the elided path is shortened to its last segment before any cutting, and the
  // row disappears when not even a readable prefix of that name fits beside the counts.
  const fitPath = (path: string, width: number) => {
    if (width < CARD_MIN) return ""
    const short = shortPath(path)
    if (stringWidth(short) <= width) return short
    const base = short.split("/").filter(Boolean).at(-1) ?? short
    if (stringWidth(base) <= width) return base
    const cut = Locale.truncateWidth(base, width)
    return cut === "…" ? "" : cut
  }
  const panel = { flexDirection: "column" as const, flexGrow: 1, flexBasis: 0, paddingLeft: 1, overflow: "hidden" as const }

  return (
    <box flexDirection="column" flexShrink={0} gap={1}>
      <Show when={panelsVisible()}>
        <box flexDirection="row" gap={1} height={6} flexShrink={0}>
          <box ref={measurePanel} {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <text fg={primary()} wrapMode="none">▸ GOAL</text>
            <Show
              when={goal() || judge()}
              fallback={<text fg={muted()} wrapMode="none">{fit("no goal · /goal /smart-judge")}</text>}
            >
              <Show when={goal()}>
                {(g) => (
                  <>
                    <text fg={muted()} wrapMode="none">{fit(g().objective)}</text>
                    <text fg={goalLabel().fg} wrapMode="none">{goalLabel().text}</text>
                  </>
                )}
              </Show>
              <Show when={judge()}>
                {(j) => (
                  <>
                    <text fg={muted()} wrapMode="none">{fit(j().condition)}</text>
                    <text
                      fg={judgeColor()}
                      wrapMode="none"
                      onMouseUp={() =>
                        props.context.ui.dialog.show(() => (
                          <DialogJudge condition={j().condition} rounds={rounds()} />
                        ))
                      }
                    >
                      {(j().status === "met" ? "✔ " : j().status === "impossible" ? "💀 " : "… ") + judgeLabel(j())} ▸
                    </text>
                  </>
                )}
              </Show>
            </Show>
          </box>
          <box {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <box flexDirection="row" gap={1} flexShrink={0}>
              <text
                fg={muted()}
                wrapMode="none"
                onMouseUp={() => {
                  void updateChanges((draft) => {
                    draft.open = !draft.open
                  }).catch((error) => console.error("Failed to persist CHANGES panel state", error))
                }}
              >
                {changes.open ? "▼" : "▶"}
              </text>
              <text
                fg={secondary()}
                wrapMode="none"
                onMouseUp={() =>
                  props.context.ui.dialog.show(() => (
                    <DialogChanges rows={rows()} root={projectRoot()} shorten={shortPath} />
                  ))
                }
              >
                CHANGES
                <Show when={rows().length > 0}>
                  <span style={{ fg: muted() }}> {rows().length}</span>
                </Show>
              </text>
            </box>
            <Show when={changes.open}>
              <Show when={rows().length > 0} fallback={<text fg={muted()} wrapMode="none">no changes yet</text>}>
                <For each={rows().slice(0, 2)}>
                  {(file) => {
                    const path = file.file ?? file.path ?? ""
                    // The counts are the reason the row exists, so they are kept whole and the path gives way.
                    const counts = () => {
                      if (isWorking(file)) return " working on it"
                      let text = ""
                      if ((file.additions ?? 0) > 0) text += ` +${file.additions}`
                      if ((file.deletions ?? 0) > 0) text += ` -${file.deletions}`
                      return text
                    }
                    const label = () =>
                      fitPath(path, cardWidth() - stringWidth(counts()) - (inProject(path) ? 0 : "outside ".length))
                    return (
                      <Show when={label()}>
                        <box flexDirection="column" flexShrink={0} onMouseUp={() => openInEditor(path)}>
                          <text fg={theme.text.base} wrapMode="none">
                            <Show when={!inProject(path)}>
                              <span style={{ fg: theme.text.feedback.warning.base }}>outside </span>
                            </Show>
                            {label()}
                            <Show when={isWorking(file)}>
                              <span style={{ fg: muted() }}> working on it</span>
                            </Show>
                            <Show when={!isWorking(file)}>
                              <Show when={(file.additions ?? 0) > 0}>
                                <span style={{ fg: theme.diff.text.added }}> +{file.additions}</span>
                              </Show>
                              <Show when={(file.deletions ?? 0) > 0}>
                                <span style={{ fg: theme.diff.text.removed }}> -{file.deletions}</span>
                              </Show>
                            </Show>
                          </text>
                        </box>
                      </Show>
                    )
                  }}
                </For>
                <Show when={cardWidth() >= stringWidth(dockCounts())}>
                  <text fg={muted()} wrapMode="none">
                    <Show when={dockFiles()}>{dockFiles()}</Show>
                    <span style={{ fg: theme.diff.text.added }}> +{totals().add}</span>
                    <span style={{ fg: theme.diff.text.removed }}> -{totals().del}</span>
                  </text>
                </Show>
              </Show>
            </Show>
          </box>
          <box {...panel} border={["left", "right", "top", "bottom"]} borderColor={theme.border.base}>
            <text fg={secondary()}>▸ TOOLS</text>
            <box flexDirection="row" flexShrink={0} onMouseUp={() => props.context.keymap.dispatch("mcp.list")}>
              <Show
                when={mcpFailed() > 0}
                fallback={<text fg={muted()} wrapMode="none">{fit(`${mcp()} MCP`)}</text>}
              >
                <text fg={theme.text.feedback.error.base} wrapMode="none">{fit(`${mcpFailed()} MCP failed`)}</text>
              </Show>
            </box>
            <text fg={muted()} wrapMode="none">{fit(`skip-perms: ${local.permission.mode === "autoaccept" ? "on" : "off"}`)}</text>
            <text fg={muted()} wrapMode="none">{fit(`never-ask: ${neverAskMode() ? "on" : "off"}`)}</text>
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
        <Show when={updateNotice()}>
          {(notice) => (
            <text
              fg={theme.text.feedback.warning.base}
              wrapMode="none"
              onMouseUp={() => update.open?.("notification")}
            >
              v{notice().running} → v{notice().version} available · /update
            </text>
          )}
        </Show>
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
