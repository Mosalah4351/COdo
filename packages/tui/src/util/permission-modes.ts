import { createSignal } from "solid-js"

// Never-ask auto-answers agent questions with their first option. (Skip-permissions follows the engine's own
// auto-accept permission mode.)
const [neverAsk, setNeverAsk] = createSignal(false)

export const neverAskMode = neverAsk

export function toggleNeverAsk(): boolean {
  setNeverAsk((v) => !v)
  return neverAsk()
}

// Guards against double-replying when a prompt component remounts after an automatic reply was already sent.
const replied = new Set<string>()
export function markReplied(id: string) {
  replied.add(id)
}
export function hasReplied(id: string): boolean {
  return replied.has(id)
}
