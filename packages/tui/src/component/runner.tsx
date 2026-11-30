import { frameMs } from "./perf"
import type { JSX } from "solid-js"
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js"
import { RGBA } from "@opentui/core"
import { RtlText } from "./rtl-text"
import { useLegacyTheme } from "../context/theme-compat"
import { tint } from "../theme/color"

// Compact pixel-art runner for the status bar. Every terminal cell is two pixels tall
// (▀ fg = top pixel, bg = bottom pixel), so the 8px canvas takes 4 text rows.
const W = 34
const H = 8
const GROUND = 7
const RUNNER_X = 3

const SKIN = RGBA.fromInts(255, 205, 160)
const EYE = RGBA.fromInts(20, 14, 26)


export const PHRASES = [
  "COdo is compiling your spec",
  "Turning bullet points into behavior",
  "Reading the spec twice, writing once",
  "Negotiating with the type checker",
  "Hunting semicolons in the wild",
  "Asking the compiler nicely",
  "Untangling spaghetti, one noodle at a time",
  "Planning before typing, like a grown-up",
  "Sec-testing everything that moves",
  "Poking the edge cases with a stick",
  "Sharpening the diff",
  "Refactoring the refactor",
  "Convincing the tests to pass",
  "Counting brackets so you do not have to",
  "Brewing a fresh batch of functions",
  "Naming things (the hard part)",
  "Jumping over null pointers",
  "Dodging race conditions",
  "Stack overflow? Not on my watch",
  "Making the linter proud",
  "Wiring up the plumbing",
  "Shipping vibes, verified by tests",
  "Trimming dead code",
  "Chasing the green checkmark",
  "Leaving no TODO behind",
  "Fetching coffee for the CPU",
  "Parsing your intentions",
  "Building the thing you meant to ask for",
  "Guarding the main branch",
  "Rehearsing the commit message",
]

export function Runner(props: { children?: JSX.Element } = {}) {
  const theme = useLegacyTheme()
  const [n, setN] = createSignal(0)
  const [phrase, setPhrase] = createSignal(0)
  let timer: ReturnType<typeof setInterval> | undefined
  let talk: ReturnType<typeof setInterval> | undefined
  onMount(() => {
    timer = setInterval(() => setN((x) => x + 1), frameMs(110))
    talk = setInterval(() => setPhrase((x) => (x + 7) % PHRASES.length), 2600)
  })
  onCleanup(() => {
    if (timer) clearInterval(timer)
    if (talk) clearInterval(talk)
  })

  const rows = createMemo(() => {
    const t = n()
    const grid: (RGBA | undefined)[][] = Array.from({ length: H }, () => Array(W).fill(undefined))
    // sprite and world colors follow the active theme
    const C: Record<string, RGBA> = {
      H: theme.accent, // cap
      h: theme.secondary, // cap highlight
      S: SKIN,
      K: EYE,
      B: theme.primary, // shirt
      O: tint(theme.accent, theme.background, 0.55), // overalls
      W: theme.text, // boots
    }
    const dim = tint(theme.border, theme.background, 0.6)
    const tick = theme.border
    const code = tint(theme.accent, theme.background, 0.35)
    const board = theme.primary
    const wheel = theme.text
    // road with scrolling dashes
    for (let x = 0; x < W; x++) grid[GROUND][x] = (x + t * 2) % 8 < 2 ? tick : dim
    // parallax: floating code brackets drifting by in the sky
    const sky = ["{", "}", ";", "[]", "()", "<>"]
    for (let k = 0; k < 4; k++) {
      const x = (((k * 11 - Math.floor(t / 2)) % W) + W) % W
      const y = (k * 2) % 3
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const)
        if (sky[k] && x + dx < W && y + dy < 4) grid[y + dy][x + dx] = code
    }
    // speed lines behind the skater
    for (let i = 0; i < 3; i++) {
      const x = RUNNER_X - 2 - ((t + i * 3) % 5)
      if (x >= 0) grid[GROUND - 3 + (i % 2)][x] = theme.accent
    }
    // skater: rides the board, little weight shift and arm swing
    const sway = Math.round(Math.sin(t / 7))
    const push = Math.floor(t / 9) % 3 === 0
    const body = ["..hHH.", ".SSKS.", push ? "SBOOB." : ".BOOBS"]
    const legs = push ? ".W..W." : ".W.W.."
    const sprite = [...body, legs]
    const top = GROUND - 2 - sprite.length
    sprite.forEach((line, y) =>
      [...line].forEach((ch, x) => {
        const col = C[ch]
        if (col) grid[top + y][RUNNER_X + x + sway] = col
      }),
    )
    // board + spinning wheels
    for (let x = 0; x < 8; x++) grid[GROUND - 2][RUNNER_X - 1 + x + sway] = board
    const spin = Math.floor(t / 2) % 2
    for (const wx of [0, 6]) grid[GROUND - 1][RUNNER_X + wx + sway] = spin ? wheel : dim
    // run-length merge: adjacent cells with the same colors become one span (far fewer nodes to diff)
    const out: { ch: string; fg?: RGBA; bg?: RGBA }[][] = []
    for (let r = 0; r < H / 2; r++) {
      const line: { ch: string; fg?: RGBA; bg?: RGBA }[] = []
      for (let x = 0; x < W; x++) {
        const a = grid[r * 2][x]
        const b = grid[r * 2 + 1][x]
        const cell = a && b ? { ch: "▀", fg: a, bg: b } : a ? { ch: "▀", fg: a } : b ? { ch: "▄", fg: b } : { ch: " " }
        const prev = line[line.length - 1]
        if (prev && prev.ch === cell.ch && prev.fg === cell.fg && prev.bg === cell.bg) prev.ch += cell.ch
        else line.push(cell)
      }
      out.push(line)
    }
    return out
  })

  return (
    <box flexDirection="row" gap={2} alignItems="center" flexShrink={1} minWidth={0} height={4} overflow="hidden">
      <box flexDirection="column" flexShrink={0} height={4}>
        <For each={rows()}>
          {(line) => (
            <RtlText wrapMode="none">
              <For each={line}>{(c) => <span style={{ fg: c.fg ?? theme.background, bg: c.bg }}>{c.ch}</span>}</For>
            </RtlText>
          )}
        </For>
      </box>
      <box flexDirection="column" flexShrink={1} minWidth={0} overflow="hidden" justifyContent="center">
        <RtlText fg={theme.textMuted} wrapMode="word">
          <span style={{ fg: theme.primary }}>▸</span> {PHRASES[phrase()]}
          <span style={{ fg: theme.primary }}>{".".repeat((Math.floor(n() / 5) % 3) + 1)}</span>
        </RtlText>
        {props.children}
      </box>
    </box>
  )
}
