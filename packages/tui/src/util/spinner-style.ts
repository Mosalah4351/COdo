import { createSignal } from "solid-js"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

export type SpinnerStyle = "skater" | "runner" | "rocket" | "cat" | "robot" | "penguin" | "normal"

export const SPINNER_STYLES: { id: SpinnerStyle; name: string; description: string }[] = [
  { id: "skater", name: "Skating man", description: "The default: a skater rolling past floating code" },
  { id: "runner", name: "Runner", description: "A jogger with a cap, running in place" },
  { id: "rocket", name: "Rocket", description: "A small rocket flying through the stars" },
  { id: "cat", name: "Cat", description: "A purple cat on a walk with a wagging tail" },
  { id: "robot", name: "Robot", description: "A little purple robot with blinking green eyes" },
  { id: "penguin", name: "Penguin", description: "A little penguin waddling along" },
  { id: "normal", name: "Normal spinner", description: "The original COdo spinner: a comet shooting across" },
]

const file = path.join(os.homedir(), ".codo", "tui.json")
const read = (): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return {}
  }
}
const valid = (value: unknown): value is SpinnerStyle => SPINNER_STYLES.some((style) => style.id === value)
const [current, setCurrent] = createSignal<SpinnerStyle>(valid(read().spinner) ? (read().spinner as SpinnerStyle) : "skater")

export const spinnerStyle = current

export function setSpinnerStyle(style: SpinnerStyle) {
  setCurrent(style)
  try {
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ ...read(), spinner: style }, null, 2))
  } catch {}
}
