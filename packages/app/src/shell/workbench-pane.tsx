import { createMemo, For, Show } from "solid-js"
import { useNavigate } from "@solidjs/router"
import { useQuery } from "@tanstack/solid-query"
import { sessionTabTitle } from "@/shell/titlebar/tab-title"
import { sessionHref } from "@/shell/routes/session"
import { projectSessionDirectories, projectSessionsQuery } from "@/home/sessions/queries"
import { useLanguage } from "@/runtime/i18n/language"
import { useServer } from "@/runtime/server/current"
import { useSettings } from "@/settings/model"
import "./workbench-pane.css"

type WorkbenchProject = Parameters<typeof projectSessionDirectories>[0]

// COdo workbench: a compact sessions list docked next to the active session, so switching
// sessions never goes back Home. Shown and hidden from the titlebar toggle; the setting
// persists (settings.appearance.workbenchPane).
export function WorkbenchPane(props: { project?: WorkbenchProject; activeId?: string }) {
  const server = useServer()
  const language = useLanguage()
  const settings = useSettings()
  const navigate = useNavigate()

  const directories = createMemo(() => (props.project ? projectSessionDirectories(props.project) : undefined))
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
      <div data-component="workbench-pane">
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
                <span data-slot="workbench-pane-row-title">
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
      </div>
    </Show>
  )
}
