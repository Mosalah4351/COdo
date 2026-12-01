import { Component, Show, createSignal } from "solid-js"
import { SessionProgressIndicatorV2 } from "@opencode/session-ui/v2/session-progress-indicator-v2"
import "./codo-spinner.css"

export const CODO_SPINNERS = ["default", "cat", "rocket", "robot", "penguin", "fox", "unicorn", "skateboard"] as const
export type CodoSpinnerId = (typeof CODO_SPINNERS)[number]

// A small global preference kept in localStorage (same key family as the app's other global settings). It is read at
// module load, so the spinner can render anywhere without a provider.
const KEY = "opencode.global.dat:codo-spinner"

function read(): string {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "{}")?.spinner
    return typeof value === "string" ? value : "default"
  } catch {
    return "default"
  }
}

const [spinner, setSpinner] = createSignal(read())

export function codoSpinner(): CodoSpinnerId {
  const id = spinner()
  return (CODO_SPINNERS as readonly string[]).includes(id) ? (id as CodoSpinnerId) : "default"
}

export function setCodoSpinner(id: CodoSpinnerId) {
  setSpinner(id)
  try {
    localStorage.setItem(KEY, JSON.stringify({ spinner: id }))
  } catch {}
}

// Character spinners are animated WebP art (Noto Animated Emoji by Google, CC BY 4.0 — see ASSETS-LICENSES.md).
// Both the animated and the still frame are rendered; CSS keyed off documentElement.dataset.motion
// (the app's reduce-motion setting, which honors the OS by default) shows exactly one of them.
export const CodoSpinner: Component<{ class?: string; id?: CodoSpinnerId }> = (props) => {
  const id = () => props.id ?? codoSpinner()

  return (
    <Show when={id() !== "default"} fallback={<SessionProgressIndicatorV2 class={props.class} />}>
      <span data-component="codo-spinner" class={props.class}>
        <img data-slot="codo-spinner-animated" src={`/spinners/${id()}.webp`} alt="" width="16" height="16" />
        <img data-slot="codo-spinner-static" src={`/spinners/${id()}.png`} alt="" width="16" height="16" />
      </span>
    </Show>
  )
}
