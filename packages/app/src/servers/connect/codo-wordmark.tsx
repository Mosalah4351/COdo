import { For } from "solid-js"

// COdo wordmark: block letters "CO" (violet) + "do" (green), the same art as the TUI logo
// (packages/tui/src/logo.ts). Half blocks (▄ ▀) map to half-height cells.
const co = ["▄███▄ ▄███▄", "██    ██ ██", "██    ██ ██", "▀███▀ ▀███▀"]
const doo = ["   ██      ", "▄█▀██ ▄███▄", "██ ██ ██ ██", "▀████ ▀███▀"]

const CELL_W = 10
const CELL_H = 20

type Rect = { x: number; y: number; w: number; h: number }

function rects(lines: string[], x0: number): Rect[] {
  const out: Rect[] = []
  lines.forEach((line, row) => {
    Array.from(line).forEach((ch, col) => {
      const x = x0 + col * CELL_W
      const y = row * CELL_H
      if (ch === "█") out.push({ x, y, w: CELL_W, h: CELL_H })
      if (ch === "▄") out.push({ x, y: y + CELL_H / 2, w: CELL_W, h: CELL_H / 2 })
      if (ch === "▀") out.push({ x, y, w: CELL_W, h: CELL_H / 2 })
    })
  })
  return out
}

const width = (co[0].length + doo[0].length) * CELL_W
const height = co.length * CELL_H

export function CodoWordmark(props: { class?: string; coColor?: string; doColor?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      class={props.class}
      role="img"
      aria-label="COdo"
    >
      <g class="codo-hero-co" fill={props.coColor ?? "#bf5fff"}>
        <For each={rects(co, 0)}>{(r) => <rect x={r.x} y={r.y} width={r.w} height={r.h} />}</For>
      </g>
      <g class="codo-hero-do" fill={props.doColor ?? "#39ff14"}>
        <For each={rects(doo, co[0].length * CELL_W)}>{(r) => <rect x={r.x} y={r.y} width={r.w} height={r.h} />}</For>
      </g>
    </svg>
  )
}
