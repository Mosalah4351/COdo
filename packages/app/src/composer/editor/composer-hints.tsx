import { For, createMemo } from "solid-js"
import { useCommand } from "@/shell/commands/command"
import { useSettings } from "@/settings/model"

/**
 * The three things this box answers to, printed inside its border. The command palette's key comes from the keymap, so
 * a rebind changes the hint; Tab is handled by the editor itself rather than a command, and the newline key follows the
 * submit setting, so neither can drift from what the box does.
 */
export function ComposerHints() {
  const command = useCommand()
  const settings = useSettings()

  const hints = createMemo(() => {
    const palette = command.keybind("command.palette")
    const newline = settings.general.questionSubmitKey() === "mod+enter" ? "enter" : "shift+enter"

    return [
      { key: "tab", label: "complete" },
      ...(palette ? [{ key: palette.toLowerCase(), label: "commands" }] : []),
      { key: newline, label: "newline" },
    ]
  })

  return (
    <span data-component="composer-hints">
      <For each={hints()}>
        {(hint) => (
          <span data-slot="hint">
            <span data-slot="hint-key">{hint.key}</span>
            <span data-slot="hint-label">{hint.label}</span>
          </span>
        )}
      </For>
    </span>
  )
}
