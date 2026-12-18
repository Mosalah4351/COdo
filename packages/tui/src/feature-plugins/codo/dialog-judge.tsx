/** @jsxImportSource @opentui/solid */
import { useKeyboard, useTerminalDimensions } from "@opentui/solid"
import { For, Show } from "solid-js"
import { DialogBleed, DialogHeader, DialogLayout, useDialog } from "../../ui/dialog"
import { useTheme } from "../../context/theme"

export type JudgeRound = {
  readonly attempt: number
  readonly verdict: string
  readonly reason?: string
  readonly icon: string
  readonly label: string
}

/**
 * The judge's full reasoning, one click from the verdict line in the GOAL box. The box says the verdict; this is
 * where the evidence is readable rather than cut to a couple of lines, which is what a verdict is worth without it.
 */
export function DialogJudge(props: { condition?: string; rounds: ReadonlyArray<JudgeRound> }) {
  const dialog = useDialog()
  const theme = useTheme().surface("dialog")
  const overlay = useTheme()
  const dimensions = useTerminalDimensions()
  dialog.setSize("large")
  dialog.setCentered(true)
  const height = () => Math.max(6, Math.min(dimensions().height - 12, 18))

  useKeyboard((evt) => {
    // Escape closes through the dialog itself; nothing else to bind.
    if (evt.name !== "return") return
    evt.preventDefault()
    dialog.clear()
  })

  return (
    <DialogLayout
      header={
        <DialogHeader title="Judge">
          <text fg={theme.text.muted} wrapMode="none" flexShrink={1}>
            {props.rounds.length} round{props.rounds.length === 1 ? "" : "s"}
          </text>
        </DialogHeader>
      }
    >
      <box gap={1} flexDirection="column">
        <Show when={props.condition}>
          <text fg={theme.text.base} wrapMode="word">
            {props.condition}
          </text>
        </Show>
        <DialogBleed>
          <scrollbox height={height()} focused={true} backgroundColor={overlay.background.raised.high}>
            <box flexDirection="column">
              <For each={props.rounds}>
                {(round) => (
                  <box flexDirection="column" paddingBottom={1}>
                    <text fg={theme.text.base} wrapMode="none">
                      {round.icon} {round.label}
                    </text>
                    <text fg={theme.text.muted} wrapMode="word">
                      {round.reason?.trim() || "No reason was recorded for this round."}
                    </text>
                  </box>
                )}
              </For>
            </box>
          </scrollbox>
        </DialogBleed>
        <text fg={theme.text.muted} wrapMode="none">esc closes</text>
      </box>
    </DialogLayout>
  )
}
