import { createSignal } from "solid-js"

// Global permission modes for the web app, mirroring the TUI's util/permission-modes.
// Skip-permissions auto-approves every tool prompt; Never-ask answers agent questions with their first option.
const [neverAsk, setNeverAsk] = createSignal(false)

export const neverAskMode = neverAsk

export function toggleNeverAsk(): boolean {
  setNeverAsk((value) => !value)
  return neverAsk()
}
