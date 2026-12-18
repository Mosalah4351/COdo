import { Plugin } from "@opencode/plugin/tui"
import { Show, createEffect, createMemo } from "solid-js"
import { useUpdateNotification } from "../../context/update-notification"
import { useToast } from "../../ui/toast"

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

/**
 * The notice he should not have to go looking for: a newer release exists, so say which two versions are involved
 * and how to update, once, on start. It reads the same state as the home line, so a version he chose to skip stays
 * skipped, and it marks a version it has shown so a machine that starts ten times a day is not told ten times.
 */
function StartupNotice(props: { context: Plugin.Context }) {
  const update = useUpdateNotification()
  const toast = useToast()
  const [shown, markShown] = props.context.storage.store<{ versions: string[] }>("update-notice.shown", {
    initial: { versions: [] },
  })
  createEffect(() => {
    const notice = update.notification()
    if (!notice || notice.type !== "available") return
    const running = props.context.app.version
    if (!running || running === notice.version) return
    if (shown.versions.includes(notice.version)) return
    void markShown((draft) => {
      draft.versions = [...draft.versions, notice.version].slice(-50)
    }).catch((error) => console.error("Failed to record the update notice", error))
    toast.show({
      variant: "info",
      title: "Update available",
      message: `COdo v${running} → v${notice.version} · run /update to install it`,
      duration: 12_000,
      action: { label: "open", run: () => update.open?.("notification") },
    })
  })
  return null
}

export default Plugin.define({
  id: "codo.update",
  setup(context) {
    context.ui.slot({ append: "app", render: () => <Commands context={context} /> })
    context.ui.slot({ append: "app", render: () => <StartupNotice context={context} /> })
    context.ui.slot({ append: "home.footer.status", render: () => <HomeLine context={context} /> })
  },
})
