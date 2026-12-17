import { useData } from "../../context/data"
import { useStorage } from "../../context/storage"
import { createMemo, Show } from "solid-js"
import { useTheme } from "../../context/theme"
import { useConfig } from "../../config"
import { Slot } from "../../plugin/render"
import { withTimestampedFallback } from "@opencode/util/session-title-fallback"
import { TextAttributes } from "@opentui/core"
import "../../component/title-shimmer"
import { Logo } from "../../component/logo"
import { useLegacyTheme } from "../../context/theme-compat"

import { getScrollAcceleration } from "../../util/scroll"
import { SESSION_SIDEBAR_WIDTH } from "../../ui/layout"

export function Sidebar(props: { sessionID: string }) {
  const data = useData()
  const theme = useTheme()
  const legacy = useLegacyTheme()
  const config = useConfig().data
  const session = createMemo(() => data.session.get(props.sessionID))
  const scrollAcceleration = createMemo(() => getScrollAcceleration(config))
  // Collapsed state lives in the session's own storage, so a section stays closed across repaints.
  const [view, updateView] = useStorage().store("view.session", { initial: { open: true } })
  const toggle = () =>
    void updateView((draft) => {
      draft.open = !draft.open
    }).catch((error) => console.error("Failed to persist SESSION section state", error))

  return (
    <Show when={session()}>
      <box
        backgroundColor={theme.background.raised.base}
        width={SESSION_SIDEBAR_WIDTH}
        height="100%"
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={2}
        paddingRight={2}
        position="relative"
      >
        <box flexShrink={0} paddingBottom={1}>
          <Logo />
          <text fg={legacy.primary} wrapMode="none">{"─".repeat(SESSION_SIDEBAR_WIDTH - 6)}</text>
        </box>
        <box flexShrink={0} paddingRight={2} paddingBottom={1}>
          {/* The whole header row toggles, not just the triangle, and a closed header still names the session. */}
          <box flexDirection="row" gap={1} onMouseDown={toggle}>
            <text fg={legacy.primary} wrapMode="none" flexShrink={0}>
              {view.open ? "▼" : "▶"}
            </text>
            {/* The section name keeps its width; the title is what wraps, on the line below. */}
            <text fg={legacy.primary} wrapMode="none" flexShrink={0}>
              ▸ SESSION
            </text>
          </box>
          <Show when={!view.open}>
            <text fg={theme.text.base} wrapMode="word">
              {withTimestampedFallback(session())}
            </text>
          </Show>
          <Show when={view.open}>
          <title_shimmer
            fg={theme.text.base}
            rename={{
              pending: data.session.title.pending(props.sessionID),
              title: withTimestampedFallback(session()),
            }}
            enabled={config.animations ?? true}
            backdrop={theme.background.raised.base}
            attributes={
              data.session.title.pending(props.sessionID) && config.animations === false
                ? TextAttributes.DIM
                : TextAttributes.BOLD
            }
          >
            {withTimestampedFallback(session())}
          </title_shimmer>
          </Show>
        </box>
        <scrollbox
          flexGrow={1}
          minHeight={0}
          scrollAcceleration={scrollAcceleration()}
          // The sidebar only scrolls vertically; a horizontal bar steals a row during initial layout.
          horizontalScrollbarOptions={{ visible: false }}
          verticalScrollbarOptions={{
            // Use the content's reserved right padding instead of changing its width when the bar toggles.
            position: "absolute",
            right: 0,
            top: 0,
            width: 1,
            height: "100%",
            trackOptions: {
              backgroundColor: theme.background.raised.base,
              foregroundColor: theme.scrollbar.base,
            },
          }}
        >
          <box flexShrink={0} gap={1} paddingRight={1}>
            <Slot path="sidebar.content" input={{ sessionID: props.sessionID }} />
          </box>
        </scrollbox>

        <box flexShrink={0} gap={1} paddingTop={1}>
          <Slot path="sidebar.footer" input={{ sessionID: props.sessionID }} />
        </box>
      </box>
    </Show>
  )
}
