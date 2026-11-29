import { frameMs } from "./perf"
import { Show, createSignal, onCleanup, onMount } from "solid-js"
import { useTheme } from "../context/theme"
import { useKV } from "../context/kv"
import type { JSX } from "@opentui/solid"
import type { RGBA } from "@opentui/core"
import { RtlText } from "./rtl-text"

export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
const THINKING_FRAMES = SPINNER_FRAMES
const LOADING_FRAMES = ["⣾", "⣽", "⣻", "⢿", "⡿", "⣟", "⣯", "⣷"]
const PULSE_FRAMES = ["░", "▒", "▓", "█", "▓", "▒", "░"]

export function Spinner(props: { children?: JSX.Element; color?: RGBA; variant?: "thinking" | "loading" | "pulse" }) {
  const { theme } = useTheme()
  const kv = useKV()
  const color = () => props.color ?? theme.primary
  const [frame, setFrame] = createSignal(0)
  
  const frames = () => {
    switch (props.variant) {
      case "loading": return LOADING_FRAMES
      case "pulse": return PULSE_FRAMES
      default: return THINKING_FRAMES
    }
  }
  
  onMount(() => {
    if (!kv.get("animations_enabled", true)) return
    const interval = setInterval(() => {
      setFrame((prev) => (prev + 1) % frames().length)
    }, frameMs(props.variant === "pulse" ? 120 : 100))
    onCleanup(() => clearInterval(interval))
  })
  
  return (
    <Show when={kv.get("animations_enabled", true)} fallback={<RtlText fg={color()}>⋯ {props.children}</RtlText>}>
      <box flexDirection="row" gap={1}>
        <RtlText fg={color()}>{frames()[frame()]}</RtlText>
        <Show when={props.children}>
          <RtlText fg={color()}>{props.children}</RtlText>
        </Show>
      </box>
    </Show>
  )
}
