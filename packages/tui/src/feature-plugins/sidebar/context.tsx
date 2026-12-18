import { useLegacyTheme } from "../../context/theme-compat"
import { Plugin } from "@opencode/plugin/tui"
import { createMemo, Show } from "solid-js"
import { contextUsage } from "../../util/session"

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

export function SidebarContext(props: { context: Plugin.Context; sessionID: string }) {
  const theme = props.context.theme
  const legacy = useLegacyTheme()
  const msg = createMemo(() => props.context.data.session.message.list(props.sessionID))
  const session = createMemo(() => props.context.data.session.get(props.sessionID))
  const cost = createMemo(() => props.context.data.session.cost(props.sessionID))
  const [view, updateView] = props.context.storage.store("view", { initial: { open: true } })
  const toggle = () =>
    void updateView((draft) => {
      draft.open = !draft.open
    }).catch((error) => console.error("Failed to persist CONTEXT section state", error))

  const state = createMemo(() =>
    contextUsage(msg(), props.context.data.location.model.list(session()?.location), session()?.revert?.messageID),
  )

  return (
    <Show when={state() || cost() > 0}>
      <box>
        {/* The whole header row toggles, and a closed header keeps the token total worth reading. */}
        <box flexDirection="row" gap={1} onMouseDown={toggle}>
          <text fg={theme.text.base} wrapMode="none" flexShrink={0}>
            {view.open ? "▼" : "▶"}
          </text>
          {/* One caret only: the toggle glyph above is the caret. The closed state summarises on this line. */}
          <text fg={theme.text.base} wrapMode="none" flexShrink={0}>
            <span style={{ fg: legacy.primary }}>CONTEXT</span>
            <Show when={!view.open && state()}>
              <span style={{ fg: theme.text.muted }}>
                {" "}
                ({(state()?.tokens ?? 0).toLocaleString()} tokens
                <Show when={state()?.percent !== undefined}> · {state()?.percent}%</Show>)
              </span>
            </Show>
          </text>
        </box>
        <Show when={view.open}>
        <Show when={state()}>
          {(value) => (
            <>
              <text fg={theme.text.muted}>{value().tokens.toLocaleString()} tokens</text>
              <Show when={value().percent !== undefined}>
                <text fg={legacy.primary} wrapMode="none">
                  {"▰".repeat(Math.round(value().percent! / 10)) + "▱".repeat(10 - Math.round(value().percent! / 10))}
                  <span style={{ fg: theme.text.muted }}> {value().percent}%</span>
                </text>
              </Show>
            </>
          )}
        </Show>
        <Show when={cost() > 0}>
          <text fg={theme.text.muted}>{money.format(cost())} spent</text>
        </Show>
        </Show>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "opencode.sidebar.context",
  setup(context) {
    context.ui.slot({
      append: "sidebar.content",
      render: (props) => <SidebarContext context={context} sessionID={props.sessionID} />,
    })
  },
})
