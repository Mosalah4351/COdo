import { Prompt, type PromptRef } from "../component/prompt"
import { createEffect, createMemo, createSignal, onMount } from "solid-js"
import { Logo } from "../component/logo"
import { RtlText } from "../component/rtl-text"
import { useSync } from "../context/sync"
import { Toast } from "../ui/toast"
import { useArgs } from "../context/args"
import { useRouteData } from "../context/route"
import { usePromptRef } from "../context/prompt"
import { useLocal } from "../context/local"
import { usePluginRuntime } from "../plugin/runtime"
import { useEditorContext } from "../context/editor"
import { useTerminalDimensions } from "@opentui/solid"
import { useTuiConfig } from "../config"
import { useTheme } from "../context/theme"
import { HomeSessionDestinationProvider } from "./home/session-destination"

let once = false
const placeholder = {
  normal: ["Build an AI B2B SaaS that prints money (Mr. User I am begging you plz don't)", "Train an ML model to rescue Chelsea FC from themselves", "Predict my exam questions (Mr. User don't — COdo isn't a magician)"],
  shell: ["ls -la", "git status", "pwd"],
}

export function Home() {
  const pluginRuntime = usePluginRuntime()
  const sync = useSync()
  const route = useRouteData("home")
  const promptRef = usePromptRef()
  const [ref, setRef] = createSignal<PromptRef | undefined>()
  const args = useArgs()
  const local = useLocal()
  const editor = useEditorContext()
  const dimensions = useTerminalDimensions()
  const tuiConfig = useTuiConfig()
  const { theme } = useTheme()
  const promptMaxWidth = createMemo(() => {
    const configured = tuiConfig.prompt?.max_width
    if (configured === "auto") return Math.max(75, Math.floor(dimensions().width * 0.7))
    return configured ?? 75
  })
  let sent = false

  onMount(() => {
    editor.clearSelection()
  })

  const bind = (r: PromptRef | undefined) => {
    setRef(r)
    promptRef.set(r)
    if (once || !r) return
    if (route.prompt) {
      r.set(route.prompt)
      once = true
      return
    }
    if (!args.prompt) return
    r.set({ input: args.prompt, parts: [] })
    once = true
  }

  // Wait for sync and model store to be ready before auto-submitting --prompt
  createEffect(() => {
    const r = ref()
    if (sent) return
    if (!r) return
    if (!sync.ready || !local.model.ready) return
    if (!args.prompt) return
    if (r.current.input !== args.prompt) return
    sent = true
    r.submit()
  })

  return (
    <HomeSessionDestinationProvider>
      <box flexGrow={1} flexDirection="column" paddingLeft={3} paddingRight={3} paddingTop={1}>
        {/* header: logo block on the left, vertical rule, tagline stack on the right */}
        <box flexDirection="row" gap={3} flexShrink={0}>
          <pluginRuntime.Slot name="home_logo" mode="replace">
            <Logo />
          </pluginRuntime.Slot>
          <box flexDirection="column" justifyContent="center">
            <RtlText fg={theme.textMuted}>spec in, code out</RtlText>
            <RtlText fg={theme.textMuted}>v2 · type / for commands</RtlText>
          </box>
        </box>
        <box flexGrow={1} minHeight={0} />
        {/* tips as a left-aligned console readout, just above the prompt */}
        <box flexDirection="column" flexShrink={0} paddingBottom={1}>
          <RtlText fg={theme.textMuted}>
            <span style={{ fg: theme.primary }}>›</span> tab switch agents · ctrl+p commands · esc clear
          </RtlText>
          <RtlText fg={theme.textMuted}>
            <span style={{ fg: theme.primary }}>›</span> /goal sets a target the judge checks
          </RtlText>
        </box>
        <pluginRuntime.Slot name="home_bottom" />
        {/* prompt docked to the bottom edge, full width */}
        <box width="100%" zIndex={1000} flexShrink={0}>
          <pluginRuntime.Slot name="home_prompt" mode="replace" ref={bind}>
            <Prompt ref={bind} right={<pluginRuntime.Slot name="home_prompt_right" />} placeholders={placeholder} />
          </pluginRuntime.Slot>
        </box>
        <Toast />
      </box>
      <box width="100%" flexShrink={0}>
        <pluginRuntime.Slot name="home_footer" mode="single_winner" />
      </box>
    </HomeSessionDestinationProvider>
  )
}
