import { createMemo, For, Show } from "solid-js"
import { useNavigate } from "@solidjs/router"
import { useQuery } from "@tanstack/solid-query"
import { sessionTabTitle } from "@/shell/titlebar/tab-title"
import { sessionHref } from "@/shell/routes/session"
import { projectSessionDirectories, projectSessionsQuery } from "@/home/sessions/queries"
import { useLanguage } from "@/runtime/i18n/language"
import { useServer } from "@/runtime/server/current"
import { useSettings } from "@/settings/model"
import { CodoMark, CodoWordmark } from "@/components/codo-mark"
import "./workbench-pane.css"

type WorkbenchProject = Parameters<typeof projectSessionDirectories>[0]

// COdo workbench: a compact sessions list docked next to the active session, so switching
// sessions never goes back Home. Shown and hidden from the titlebar toggle; the setting
// persists (settings.appearance.workbenchPane). Its width is user-adjustable by dragging
// the edge handle and persists too (settings.appearance.workbenchPaneWidth).
export const WORKBENCH_PANE_DEFAULT_WIDTH = 260

// Drag handle that resizes the workbench pane. Sits on the pane's inline-end edge (the side
// facing the content), works left- and right-to-left, and double-click resets to the default
// width. Shared by the session pane and the home sessions column.
export function WorkbenchResizeHandle() {
  const settings = useSettings()
  const language = useLanguage()

  const onPointerDown = (event: PointerEvent) => {
    event.preventDefault()
    const handle = event.currentTarget as HTMLElement
    const rtl = getComputedStyle(handle).direction === "rtl"
    const startX = event.clientX
    const startWidth = settings.appearance.workbenchPaneWidth()
    handle.setPointerCapture(event.pointerId)
    const move = (moveEvent: PointerEvent) => {
      const delta = rtl ? startX - moveEvent.clientX : moveEvent.clientX - startX
      settings.appearance.setWorkbenchPaneWidth(startWidth + delta)
    }
    const stop = () => handle.removeEventListener("pointermove", move)
    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", stop, { once: true })
    handle.addEventListener("pointercancel", stop, { once: true })
  }

  return (
    <div
      data-slot="workbench-resize-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={language.t("workbench.pane.resize")}
      title={language.t("workbench.pane.resize")}
      onPointerDown={onPointerDown}
      onDblClick={() => settings.appearance.setWorkbenchPaneWidth(WORKBENCH_PANE_DEFAULT_WIDTH)}
    />
  )
}

export function WorkbenchPane(props: { project?: WorkbenchProject; activeId?: string }) {
  const server = useServer()
  const language = useLanguage()
  const settings = useSettings()
  const navigate = useNavigate()

  const directories = createMemo(() => (props.project ? projectSessionDirectories(props.project) : undefined))
  // The directory the list belongs to, shortened to the last two segments: enough to identify it, short enough for
  // the panel's width.
  const directoryLabel = createMemo(() => {
    const directory = props.project?.worktree
    if (!directory) return undefined
    const parts = directory.split(/[\\/]/).filter(Boolean)
    return parts.length <= 2 ? parts.join("/") : `…/${parts.slice(-2).join("/")}`
  })
  const query = useQuery(() => projectSessionsQuery(server.conn, server.ctx, directories()))

  const sessions = createMemo(() => {
    const result = query.data?.()
    if (!result) return []
    return result.sessions.filter((session) => !session.time.archived).slice(0, 50)
  })

  const when = (updated: number) => {
    const date = new Date(updated)
    const today = new Date()
    const sameDay = date.toDateString() === today.toDateString()
    return sameDay
      ? date.toLocaleTimeString(language.locale(), { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString(language.locale(), { day: "numeric", month: "short" })
  }

  return (
    <Show when={settings.appearance.workbenchPane()}>
      <div data-component="workbench-pane" style={{ width: `${settings.appearance.workbenchPaneWidth()}px` }}>
        {/* The COdo mark heads the list, then the directory it belongs to, then the sessions and their count:
            the order the 3.0 shell used, so the panel reads top to bottom as one thing. */}
        <div data-slot="codo-sidebar-brand">
          <CodoMark size={16} />
          <CodoWordmark height={13} />
        </div>
        <Show when={directoryLabel()}>
          <div data-slot="codo-sidebar-directory">
            <span data-slot="codo-sidebar-directory-label">Directory</span>
            <span data-slot="codo-sidebar-directory-path" title={directoryLabel()}>
              {directoryLabel()}
            </span>
          </div>
        </Show>
        <div data-slot="workbench-pane-header">
          <span data-slot="workbench-pane-title">{language.t("workbench.pane.title")}</span>
          <span data-slot="workbench-pane-count">{sessions().length}</span>
        </div>
        <div data-slot="workbench-pane-list">
          <For each={sessions()}>
            {(session) => (
              <button
                type="button"
                data-slot="workbench-pane-row"
                data-active={session.id === props.activeId ? "" : undefined}
                onClick={() => navigate(sessionHref(server.key, session.id))}
              >
                <span data-slot="workbench-pane-row-title" dir="auto">
                  {sessionTabTitle(session.title, language.t("session.tab.session"))}
                </span>
                <span data-slot="workbench-pane-row-time">{when(session.time.updated)}</span>
              </button>
            )}
          </For>
          <Show when={query.isPending}>
            <div data-slot="workbench-pane-empty">…</div>
          </Show>
        </div>
        <WorkbenchResizeHandle />
      </div>
    </Show>
  )
}
