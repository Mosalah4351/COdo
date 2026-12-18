import { createMemo, For, Show } from "solid-js"
import { useNavigate } from "@solidjs/router"
import { Icon } from "@opencode/ui/icon"
import { useData, useServer } from "@/runtime/server/current"
import { useLanguage } from "@/runtime/i18n/language"
import "./codo-recent.css"

// COdo main screen: the last few sessions on this server, so resuming is one click
// instead of a trip through Home. Read from the client cache, so it costs no request.
// Rows open the session; nothing here is decorative.
const RECENT_LIMIT = 3

// Built here rather than imported from the routes module: that module imports the new-session view, so importing it
// back from here is the cycle that took the page down with "Cannot access ... before initialization".
const sessionHref = (server: string, sessionID: string) =>
  `/server/${btoa(server).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}/session/${sessionID}`

const sessionTabTitle = (title: string | undefined, fallback: string) => (title?.trim() ? title : fallback)

export function CodoRecentSessions() {
  const server = useServer()
  const data = useData()
  const navigate = useNavigate()
  const language = useLanguage()

  const sessions = createMemo(() =>
    data.session
      .known()
      .filter((session) => !session.parentID && !session.time.archived)
      .sort((a, b) => b.time.updated - a.time.updated)
      .slice(0, RECENT_LIMIT),
  )

  const project = (session: { location?: { directory?: string } }) =>
    session.location?.directory?.split("/").filter(Boolean).at(-1) ?? ""

  const when = (updated: number) => {
    const date = new Date(updated)
    const sameDay = date.toDateString() === new Date().toDateString()

    return sameDay
      ? date.toLocaleTimeString(language.locale(), { hour: "2-digit", minute: "2-digit" })
      : date.toLocaleDateString(language.locale(), { day: "numeric", month: "short" })
  }

  return (
    <Show when={sessions().length > 0}>
      <div data-component="codo-recent">
        <div data-slot="codo-recent-label">{language.locale() === "ar" ? "الأخيرة" : "recent"}</div>
        <For each={sessions()}>
          {(session) => (
            <button
              type="button"
              data-slot="codo-recent-row"
              title={sessionTabTitle(session.title, language.t("session.tab.session"))}
              onClick={() => navigate(sessionHref(server.key, session.id))}
            >
              <Icon name="sessions-stack" class="codo-recent-icon" />
              <span data-slot="codo-recent-title" dir="auto">
                {sessionTabTitle(session.title, language.t("session.tab.session"))}
              </span>
              <span data-slot="codo-recent-meta">
                <Show when={project(session)}>{(name) => <>{name()} · </>}</Show>
                {when(session.time.updated)}
              </span>
            </button>
          )}
        </For>
      </div>
    </Show>
  )
}
