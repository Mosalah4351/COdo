import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Button } from "@opencode/ui/button"
import { showToast } from "@opencode/ui/toast"
import { createSignal, Show } from "solid-js"
import { useServerSDK } from "@/runtime/server/client"

/**
 * The goal dialog, opened by clicking the deck's GOAL card. It writes the same `/goal` command the composer writes, so
 * a goal set here is the goal the loop runs on: no second store, no second meaning. Clear is the command's own `clear`,
 * which is why it needs no extra confirmation.
 */
export function DialogCodoGoal(props: { sessionID?: string; objective?: string; onClose?: () => void }) {
  const sdk = useServerSDK()
  const [text, setText] = createSignal(props.objective ?? "")
  const [busy, setBusy] = createSignal(false)

  const run = (value: string, done: string) => {
    const sessionID = props.sessionID
    if (!sessionID) return
    setBusy(true)
    void sdk.api.session.command({ sessionID, name: "goal", text: value }).then(
      () => {
        setBusy(false)
        showToast({ variant: "success", title: done })
        props.onClose?.()
      },
      (cause: unknown) => {
        setBusy(false)
        showToast({
          variant: "error",
          title: "The goal was not set",
          description: cause instanceof Error ? cause.message : String(cause),
        })
      },
    )
  }

  return (
    <Dialog size="normal" fit>
      <DialogHeader>
        <DialogTitleGroup title="Goal" />
      </DialogHeader>
      <DialogBody class="flex min-w-0 flex-col gap-3 pb-3">
        <p class="text-[12px] text-v2-text-text-muted">
          COdo keeps working until this is met, and the judge decides when it is.
        </p>
        <textarea
          data-slot="goal-input"
          class="min-h-24 w-full resize-y rounded-md border border-v2-border-border-base bg-v2-background-bg-base p-2 text-[13px] text-v2-text-text-base outline-none focus:border-v2-border-border-focus"
          placeholder="What should be true when this is done?"
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <div class="flex items-center justify-between gap-2">
          <Show when={props.objective}>
            <Button variant="neutral" size="normal" disabled={busy()} onClick={() => run("clear", "Goal cleared")}>
              Clear goal
            </Button>
          </Show>
          <div class="ml-auto flex items-center gap-2">
            <Button variant="neutral" size="normal" onClick={() => props.onClose?.()}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="normal"
              disabled={busy() || text().trim().length === 0}
              onClick={() => run(text().trim(), "Goal set")}
            >
              Set goal
            </Button>
          </div>
        </div>
      </DialogBody>
    </Dialog>
  )
}
