import { frameMs } from "./perf"
import type { JSX } from "solid-js"
import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js"
import { RGBA } from "@opentui/core"
import { RtlText } from "./rtl-text"
import { useLegacyTheme } from "../context/theme-compat"
import { tint } from "../theme/color"
import { spinnerStyle } from "../util/spinner-style"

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
    timer = setInterval(() => setN((x) => x + 1), frameMs(spinnerStyle() === "normal" ? 40 : 110))
    talk = setInterval(() => setPhrase((x) => (x + 7) % PHRASES.length), 2600)
  })
  onCleanup(() => {
    if (timer) clearInterval(timer)
    if (talk) clearInterval(talk)
  })

  const rows = createMemo(() => {
    const t = n()
    const style = spinnerStyle()
    const grid: (RGBA | undefined)[][] = Array.from({ length: H }, () => Array(W).fill(undefined))
    // sprite and world colors follow the active theme
    const C: Record<string, RGBA> = {
      H: RGBA.fromInts(214, 48, 49), // cap
      h: RGBA.fromInts(255, 118, 117), // cap highlight
      S: SKIN,
      K: EYE,
      B: RGBA.fromInts(52, 152, 219), // shirt
      O: RGBA.fromInts(44, 62, 120), // jeans
      W: RGBA.fromInts(236, 240, 241), // shoes
    }
    const dim = tint(theme.border, theme.background, 0.6)
    const tick = theme.border
    const code = tint(theme.accent, theme.background, 0.35)
    const board = RGBA.fromInts(230, 126, 34)
    const wheel = RGBA.fromInts(236, 240, 241)
    // The penguin stands on snow rather than on the themed road. Snow follows the theme's own text colour, so it
    // reads as white on a dark theme and as a soft grey on a light one, and it is dimmed so the line never glares.
    const snow = tint(theme.text, theme.background, 0.3)
    const snowDim = tint(theme.text, theme.background, 0.55)
    const ground = style === "penguin" ? snow : tick
    const groundDim = style === "penguin" ? snowDim : dim
    // road with scrolling dashes
    if (style !== "rocket") for (let x = 0; x < W; x++) grid[GROUND][x] = (x + t * 2) % 8 < 2 ? ground : groundDim
    // parallax: floating code brackets drifting by in the sky
    const sky = ["{", "}", ";", "[]", "()", "<>"]
    if (style === "skater" || style === "runner") for (let k = 0; k < 4; k++) {
      const x = (((k * 11 - Math.floor(t / 2)) % W) + W) % W
      const y = (k * 2) % 3
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const)
        if (sky[k] && x + dx < W && y + dy < 4) grid[y + dy][x + dx] = code
    }
    if (style === "skater") {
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
    }
    if (style === "runner") {
      const step = Math.floor(t / 2) % 2
      const bob = step === 0 ? 0 : -1
      const sprite = [
        "..hHH.",
        ".SSKS.",
        step ? ".BBBB." : "BBBB..",
        ".BBBB.",
        step ? "..OO.." : ".O.O..",
        step ? "..WW.." : "W...W.",
      ]
      const top = GROUND - sprite.length + bob + 1
      sprite.forEach((line, y) =>
        [...line].forEach((ch, x) => {
          const col = C[ch]
          if (col && top + y >= 0 && top + y < GROUND) grid[top + y][RUNNER_X + 6 + x] = col
        }),
      )
      for (let i = 0; i < 3; i++) {
        const x = RUNNER_X + 4 - ((t + i * 3) % 6)
        if (x >= 0) grid[GROUND - 2 - (i % 3)][x] = theme.accent
      }
    }
    if (style === "rocket") {
      const flame = [RGBA.fromInts(243, 156, 18), RGBA.fromInts(241, 196, 15), RGBA.fromInts(255, 255, 255)]
      const wob = Math.round(Math.sin(t / 5))
      const f = t % 3
      const sprite = [
        "...AA.....",
        ".FBBBBBWW.",
        "FFBBKBBBWW",
        ".FBBBBBWW.",
        "...AA.....",
      ]
      const left = 12
      const top = 1 + wob
      const RC: Record<string, RGBA> = { A: RGBA.fromInts(192, 57, 43), B: RGBA.fromInts(223, 228, 232), W: RGBA.fromInts(214, 48, 49), K: RGBA.fromInts(52, 152, 219) }
      sprite.forEach((line, y) =>
        [...line].forEach((ch, x) => {
          const col = ch === "F" ? (x === 0 && f === 0 ? undefined : flame[(f + y) % 2]) : RC[ch]
          if (col) grid[top + y][left + x] = col
        }),
      )
      // stars rush to the left
      for (let k = 0; k < 9; k++) {
        const speed = 1 + (k % 3)
        const x = (((k * 7 - t * speed) % W) + W) % W
        const y = (k * 3) % H
        if (!(x >= left - 1 && x < left + 10 && y >= top && y < top + 5)) grid[y][x] = k % 2 ? dim : tick
      }
    }
    if (style === "cat") {
      const wag = Math.floor(t / 4) % 2
      const blink = t % 40 > 37
      const stride = Math.floor(t / 2) % 2
      const CC: Record<string, RGBA> = { P: RGBA.fromInts(230, 126, 34), G: blink ? RGBA.fromInts(230, 126, 34) : RGBA.fromInts(46, 204, 113), T: RGBA.fromInts(211, 84, 0) }
      const sprite = [
        wag ? "T.....P.P." : "......P.P.",
        wag ? "T.....PPPP" : "T.....PPPP",
        wag ? "TPPPPPPGPG" : ".PPPPPPGPG",
        ".PPPPPPPP.",
        stride ? ".P.P..P.P." : "..P.P.P.P.",
      ]
      const left = RUNNER_X + 8
      const top = GROUND - sprite.length
      sprite.forEach((line, y) =>
        [...line].forEach((ch, x) => {
          const col = CC[ch]
          if (col) grid[top + y][left + x] = col
        }),
      )
      // paw prints in the road behind
      for (let i = 0; i < 3; i++) {
        const x = left - 2 - ((t + i * 5) % 12)
        if (x >= 0) grid[GROUND - 1][x] = i === 0 ? snow : snowDim
      }
    }
    if (style === "robot") {
      const blink = t % 30 > 27
      const step = Math.floor(t / 3) % 2
      const RB: Record<string, RGBA> = { M: RGBA.fromInts(149, 165, 166), E: blink ? RGBA.fromInts(149, 165, 166) : RGBA.fromInts(0, 210, 255), A: RGBA.fromInts(231, 76, 60), L: RGBA.fromInts(189, 195, 199) }
      const sprite = [
        "....A.....",
        "..MMMMMM..",
        "..MEMMEM..",
        "..MMMMMM..",
        ".LMMLLMML.",
        step ? "..M.MM.M.." : "..MM..MM..",
      ]
      const left = RUNNER_X + 6
      const top = GROUND - sprite.length
      sprite.forEach((line, y) =>
        [...line].forEach((ch, x) => {
          const col = RB[ch]
          if (col) grid[top + y][left + x] = col
        }),
      )
    }
    if (style === "penguin") {
      const step = Math.floor(t / 3) % 2
      const sway = step ? 1 : 0
      const PC: Record<string, RGBA> = { K: RGBA.fromInts(34, 40, 49), W: RGBA.fromInts(245, 246, 250), O: RGBA.fromInts(255, 159, 26), E: RGBA.fromInts(34, 40, 49) }
      const sprite = [
        "...KKKK...",
        "..KWKKWK..",
        "..KKOOKK..",
        ".KKWWWWKK.",
        ".KKWWWWKK.",
        step ? "..OO..O..." : "...O..OO..",
      ]
      const left = RUNNER_X + 6 + sway
      const top = GROUND - sprite.length
      sprite.forEach((line, y) =>
        [...line].forEach((ch, x) => {
          const col = PC[ch]
          if (col && left + x < W) grid[top + y][left + x] = col
        }),
      )
      for (let i = 0; i < 3; i++) {
        const x = left - 2 - ((t + i * 5) % 12)
        if (x >= 0) grid[GROUND - 1][x] = i === 0 ? snow : snowDim
      }
    }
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

  if (spinnerStyle() === "normal") {
    // The original COdo spinner (main 47b33c8): a comet "◉───····" shooting across 8 cells.
    const width = 8
    const tailLength = 4
    const gap = 6
    const period = width + tailLength + gap
    const base = theme.primary
    const comet = createMemo(() => {
      const headPos = (n() % period) - tailLength
      return Array.from({ length: width }, (_, i) => {
        const dist = headPos - i
        if (dist === 0) return { ch: "◉", fg: base }
        if (dist > 0 && dist <= tailLength) {
          const k = dist / tailLength
          const alpha = Math.pow(1 - k, 1.5)
          const c = RGBA.fromValues(base.r * (1 - k * 0.8), base.g * (1 - k * 0.6), base.b * (1 - k * 0.25), 1)
          return { ch: dist <= 2 ? "─" : "╌", fg: tint(theme.background, c, alpha) }
        }
        return { ch: "·", fg: tint(theme.background, base, 0.12) }
      })
    })
    return (
      <box flexDirection="row" gap={1} alignItems="center" flexShrink={1} minWidth={0} height={1} overflow="hidden">
        <text wrapMode="none">
          <For each={comet()}>{(c) => <span style={{ fg: c.fg }}>{c.ch}</span>}</For>
        </text>
        {props.children}
      </box>
    )
  }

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
