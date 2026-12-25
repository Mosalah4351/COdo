import { createSignal } from "solid-js"
import { Keymap } from "../context/keymap"
import { useTheme } from "../context/theme"
import { DialogButtons, DialogHeader, DialogLayout, useDialog } from "../ui/dialog"

export type ConsentChoice = "on" | "off" | "later"

/**
 * The one question COdo asks on a machine it has not asked before. It never blocks: the app behind it is already
 * running, nothing is sent until it is answered, and escape leaves the question for another day.
 */
export function DialogTelemetryConsent(props: { onChoose: (choice: ConsentChoice) => void }) {
  const dialog = useDialog()
  const theme = useTheme().surface("dialog")
  const [active, setActive] = createSignal(0)
  dialog.setCentered(true)

  const buttons = [
    {
      label: "Send anonymous stats",
      run: () => {
        dialog.clear()
        props.onChoose("on")
      },
    },
    {
      label: "No thanks",
      run: () => {
        dialog.clear()
        props.onChoose("off")
      },
    },
  ]

  const move = (step: number) => setActive((value) => (value + step + buttons.length) % buttons.length)

  Keymap.createLayer(() => ({
    mode: "modal",
    commands: [
      { bind: "return", title: "Answer", group: "Dialog", run: () => buttons[active()]!.run() },
      { bind: "left", title: "Previous answer", group: "Dialog", run: () => move(-1) },
      { bind: "shift+tab", title: "Previous answer", group: "Dialog", run: () => move(-1) },
      { bind: "right", title: "Next answer", group: "Dialog", run: () => move(1) },
      { bind: "tab", title: "Next answer", group: "Dialog", run: () => move(1) },
    ],
  }))

  return (
    <DialogLayout
      header={<DialogHeader title="Help COdo get better?" />}
      buttons={
        <DialogButtons
          buttons={buttons.map((button) => ({ label: button.label, run: button.run }))}
          active={active()}
          onActive={setActive}
        />
      }
    >
      <box flexDirection="column" gap={1}>
        <text fg={theme.text.base} wrapMode="word">
          COdo can send one anonymous ping a day: the version, your OS, and the agent and model names in use. Feedback
          you send adds your rating and what you typed.
        </text>
        <text fg={theme.text.muted} wrapMode="word">
          Never your prompts, your code, file paths or repository names. Turn it off any time in Settings, or with
          <span style={{ fg: theme.text.base }}> codo telemetry off</span>.
        </text>
      </box>
    </DialogLayout>
  )
}
