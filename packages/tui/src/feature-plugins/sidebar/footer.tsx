import { useLegacyTheme } from "../../context/theme-compat"
import { Plugin } from "@opencode/plugin/tui"
import { createMemo, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useWorkingDirectoryActions } from "../../ui/working-directory-actions"
import { usePromptMove } from "../../component/prompt/move"
import { hasConnectedProvider } from "../../util/connected-provider"
import { stringWidth } from "../../util/string-width"

// A path that does not fit moves to the next line at a separator, never in the middle of a segment.
export function wrapPath(value: string, width: number) {
  if (stringWidth(value) <= width) return [value]
  const parts = value.split(/(?<=[\\/])/)
  const lines: string[] = []
  let current = ""
  for (const part of parts) {
    if (current && stringWidth(current + part) > width) {
      lines.push(current)
      current = part
      continue
    }
    current += part
  }
  if (current) lines.push(current)
  return lines
}

const upstreamPromos: boolean = false

export function SidebarOnboarding(props: { context: Plugin.Context; sessionID: string }) {
  const dimensions = useTerminalDimensions()
  const [onboarding, updateOnboarding] = props.context.storage.store("getting-started", {
    initial: { dismissed: false },
  })
  const session = createMemo(() => props.context.data.session.get(props.sessionID))
  const showOnboarding = createMemo(() => {
    // COdo: no upstream onboarding promo.
    if (!upstreamPromos) return false
    if (dimensions().height < 22) return false
    const location = session()?.location ?? props.context.location
    const integrations = props.context.data.location.integration.list(location)
    const providers = props.context.data.location.provider.list(location)
    const models = props.context.data.location.model.list(location)
    if (!integrations || !providers || !models) return false
    return !onboarding.dismissed && !hasConnectedProvider({ integrations, providers, models })
  })

  return (
    <Show when={showOnboarding()}>
      <box
        id="sidebar.footer.getting-started"
        backgroundColor={props.context.theme.background.raised.high}
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={2}
        paddingRight={2}
        flexDirection="row"
        gap={1}
      >
        <text flexShrink={0} fg={props.context.theme.text.base}>
          ⬖
        </text>
        <box flexGrow={1} gap={1}>
          <box flexDirection="row" justifyContent="space-between">
            <text fg={props.context.theme.text.base}>
              <b>Getting started</b>
            </text>
            <text
              id="sidebar.footer.getting-started.dismiss"
              fg={props.context.theme.text.muted}
              onMouseUp={() => {
                void updateOnboarding((draft) => {
                  draft.dismissed = true
                }).catch((error) => console.error("Failed to dismiss sidebar onboarding", error))
              }}
            >
              ✕
            </text>
          </box>
          <text fg={props.context.theme.text.muted}>COdo includes free models so you can start immediately.</text>
          <text fg={props.context.theme.text.muted}>
            Connect from 75+ providers to use other models, including Claude, GPT, Gemini etc
          </text>
          <box
            id="sidebar.footer.getting-started.connect"
            flexDirection="row"
            gap={1}
            justifyContent="space-between"
            onMouseUp={() => props.context.keymap.dispatch("provider.connect")}
          >
            <text fg={props.context.theme.text.base}>Connect provider</text>
            <text fg={props.context.theme.text.muted}>/connect</text>
          </box>
        </box>
      </box>
    </Show>
  )
}

function SidebarFooter(props: { context: Plugin.Context; sessionID: string }) {
  const legacy = useLegacyTheme()
  const session = createMemo(() => props.context.data.session.get(props.sessionID))
  const move = usePromptMove({
    projectID: () => session()?.projectID,
    sessionID: () => props.sessionID,
  })
  const actions = useWorkingDirectoryActions({
    directory: () => props.context.location?.directory,
    onMove: () => void move.open(),
  })
  return (
    <box gap={1}>
      <SidebarOnboarding context={props.context} sessionID={props.sessionID} />
      {/* The working directory is printed once, by the prompt footer (path:branch). This row keeps the
          mark and the move-directory action, not a second copy of the path. */}
      <box
        id="sidebar.footer.brand"
        flexDirection="row"
        gap={1}
        onMouseOver={actions.onMouseOver}
        onMouseOut={actions.onMouseOut}
        onMouseUp={actions.onMouseUp}
      >
        <text fg={legacy.primary}>▌</text>
        <text fg={props.context.theme.text.base}>COdo</text>
        <text fg={legacy.primary}>▐</text>
      </box>
    </box>
  )
}

export default Plugin.define({
  id: "opencode.sidebar.footer",
  setup(context) {
    // Append keeps the path open to additive plugin claims; an external
    // replace still takes the boundary over.
    context.ui.slot({
      append: "sidebar.footer",
      render: (props) => <SidebarFooter context={context} sessionID={props.sessionID} />,
    })
  },
})
