import { createSignal, Show } from "solid-js"
import { TextAttributes } from "@opentui/core"
import { useLegacyTheme } from "../context/theme-compat"
import { useDialog } from "../ui/dialog"
import { COMMAND_PALETTE_COMMAND, Keymap } from "../context/keymap"
import { RtlText } from "./rtl-text"

// Compact top-right affordance. Click it to open the same Commands drawer as ctrl+P.
export function MenuButton() {
  const theme = useLegacyTheme()
  const dialog = useDialog()
  const keymap = Keymap.use()
  const [hover, setHover] = createSignal(false)
  return (
    <Show when={dialog.stack.length === 0}>
      <box
        position="absolute"
        top={0}
        right={2}
        zIndex={900}
        flexDirection="row"
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={hover() ? theme.accent : theme.backgroundPanel}
        onMouseOver={() => setHover(true)}
        onMouseOut={() => setHover(false)}
        onMouseUp={(e: { stopPropagation(): void }) => {
          e.stopPropagation()
          setHover(false)
          keymap.dispatch(COMMAND_PALETTE_COMMAND)
        }}
      >
        <RtlText fg={hover() ? theme.text : theme.primary} attributes={TextAttributes.BOLD}>
          ≡
        </RtlText>
        <RtlText fg={hover() ? theme.text : theme.textMuted}> menu</RtlText>
      </box>
    </Show>
  )
}
