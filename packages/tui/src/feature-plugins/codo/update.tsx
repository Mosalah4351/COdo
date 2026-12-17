import { Plugin } from "@opencode/plugin/tui"
import { Show, createMemo } from "solid-js"
import { useUpdateNotification } from "../../context/update-notification"

/**
 * COdo's own update surfaces. One state drives all of them: the line under the home banner, the /update
 * command and its palette row. The dialog, the install and the What's New list live in the update context.
 */
function Commands(props: { context: Plugin.Context }) {
  const update = useUpdateNotification()
  props.context.keymap.layer(() => ({
    mode: "global",
    commands: [
      {
        id: "codo.update",
        title: "Update COdo",
        group: "System",
        slash: { name: "update" },
        palette: true,
        run() {
          update.open?.("manual")
        },
      },
    ],
  }))
  return null
}

function HomeLine(props: { context: Plugin.Context }) {
  const update = useUpdateNotification()
  const notice = createMemo(() => {
    const current = update.notification()
    return current?.type === "available" ? current : undefined
  })

  return (
    <Show when={notice()} keyed>
      {(current) => (
        <box flexShrink={0} flexDirection="row" onMouseUp={() => update.open?.("notification")}>
          <text fg={props.context.theme.text.base}>/update</text>
          <text fg={props.context.theme.text.muted}> to install v{current.version}</text>
        </box>
      )}
    </Show>
  )
}

export default Plugin.define({
  id: "codo.update",
  setup(context) {
    context.ui.slot({ append: "app", render: () => <Commands context={context} /> })
    context.ui.slot({ append: "home.footer.status", render: () => <HomeLine context={context} /> })
  },
})
