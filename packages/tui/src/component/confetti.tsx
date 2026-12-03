import { createSignal, For, onCleanup, Show } from "solid-js"
import { RGBA } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { RtlText } from "./rtl-text"
import { LOW_POWER } from "./perf"
import { useTheme } from "../context/theme"

// Goal feedback. showGoalResult() is called when the goal judge returns a verdict:
//   "met"    -> light confetti + green "GOAL MET"
//   "unmet"  -> red "GOAL NOT MET" (no confetti)
//   "error"  -> red "GOAL ERROR"   (no confetti)
// Kept cheap on purpose: a small fixed pool of particles, mutated in place, one 90ms timer
// that only exists while the effect is visible. Nodes are created once; only positions change.
type Kind = "met" | "unmet" | "error"
const [result, setResult] = createSignal<{ kind: Kind; id: number } | undefined>()
let seq = 0
export const showGoalResult = (kind: Kind) => setResult({ kind, id: ++seq })

const COLORS = [
  [224, 120, 79], [235, 176, 138], [127, 176, 105], [217, 164, 65], [123, 167, 188], [232, 228, 222],
  [191, 95, 255], [57, 255, 20],
].map(([r, g, b]) => RGBA.fromInts(r, g, b))
const GLYPHS = ["·", "•", "▪", "◦", "✦", "▫"]
const TICK = 90
const LIFE = 30 // ticks (~2.7s)
const COUNT = 90
const COUNT_LOW = 28 // weak machines still get a smaller, slower burst instead of nothing

type P = { x: number; y: number; vx: number; vy: number; c: RGBA; g: string; phase: number; delay: number }

export function Confetti() {
  const dims = useTerminalDimensions()
  const { theme } = useTheme()
  const [frame, setFrame] = createSignal(-1)
  let ps: P[] = []
  const [list, setList] = createSignal<P[]>([])
  let timer: ReturnType<typeof setInterval> | undefined
  let last = 0
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = undefined
    setFrame(-1)
    setResult(undefined)
  }
  onCleanup(() => timer && clearInterval(timer))

  const start = (confetti: boolean) => {
    const w = dims().width
    ps = confetti
      ? Array.from({ length: LOW_POWER ? COUNT_LOW : COUNT }, () => ({
          x: Math.random() * w,
          y: -Math.random() * (dims().height / 3),
          vx: (Math.random() - 0.5) * 0.3,
          vy: 0.5 + Math.random() * 0.6,
          c: COLORS[Math.floor(Math.random() * COLORS.length)],
          g: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
          phase: Math.random() * 6,
          delay: Math.floor(Math.random() * 8),
        }))
      : []
    if (timer) clearInterval(timer)
    setList(ps)
    setFrame(0)
    let t = 0
    timer = setInterval(() => {
      t++
      if (t > LIFE) return stop()
      setList((cur) =>
        cur.map((p) =>
          t < p.delay ? p : { ...p, x: p.x + p.vx + Math.sin((t + p.phase * 4) / 6) * 0.25, y: p.y + p.vy },
        ),
      )
      setFrame(t)
    }, TICK)
  }

  const watch = () => {
    const r = result()
    if (r && r.id !== last) {
      last = r.id
      start(r.kind === "met")
    }
    return null
  }

  const label = () => {
    const k = result()?.kind
    return k === "met" ? "✔ GOAL MET" : k === "unmet" ? "✖ GOAL NOT MET" : "✖ GOAL ERROR"
  }
  const color = () => (result()?.kind === "met" ? theme.success : theme.error)

  return (
    <>
      {watch()}
      <Show when={frame() >= 0}>
        <box position="absolute" top={0} left={0} width={dims().width} height={dims().height} zIndex={99999}>
          <For each={list()}>
            {(p) => (
              <box
                position="absolute"
                left={Math.max(0, Math.min(dims().width - 1, Math.floor(p.x)))}
                top={Math.max(0, Math.min(dims().height - 1, Math.floor(p.y)))}
                width={1}
                height={1}
              >
                <RtlText fg={p.c} wrapMode="none">
                  {p.y >= 1 && p.y < dims().height - 1 && frame() >= p.delay ? p.g : ""}
                </RtlText>
              </box>
            )}
          </For>
          {/* corner badge: top-right, never over the transcript or prompt */}
          <Show when={frame() < LIFE - 6}>
            <box position="absolute" top={1} left={Math.max(0, dims().width - 20)} zIndex={100000}>
              <RtlText fg={color()} wrapMode="none">
                {label()}
              </RtlText>
            </box>
          </Show>
        </box>
      </Show>
    </>
  )
}
