// Design showcase: 16 structurally different COdo layouts rendered with the real
// OpenTUI primitives and the real COdo brand theme. Run:
//   bun run --conditions=browser ./src/dev/showcase.tsx <variant>
import { RGBA } from "@opentui/core"
import { render } from "@opentui/solid"
import type { JSX } from "@opentui/solid"
import { For } from "solid-js"
import { RtlText } from "../component/rtl-text"
import { logo } from "../logo"
import codoTheme from "../theme/assets/codo.json" with { type: "json" }
import { resolveTheme } from "../theme"

const T = resolveTheme(codoTheme as any, "dark")

const USER = "add a --json flag to spec2code"
const ASST = ["On it. Adding the flag and a small JSON serializer,", "then a quick run to verify the output."]
const CODE = [
  ["1", "#!/usr/bin/env python3"],
  ["2", "import sys, json"],
  ["3", ""],
  ["4", "def parse(path):"],
  ["5", "    tasks = []"],
  ["6", "    for line in open(path):"],
  ["7", "        line = line.strip()"],
  ["8", "        if line.startswith('- '):"],
  ["9", "            tasks.append(line[2:])"],
  ["10", "    return tasks"],
]
const DONE = "Done. --json now prints each task as a JSON line."
const TIMING = "Sec-Test · amber-1 · 8.4s"
const GOAL = "ship a spec2code cli"
const DIR = "/tmp/proj:master"
const MODEL = "amber-1 · Mock"
const PHRASE = "Sharpening the diff"

// ---------- shared pieces ----------

function LogoMark() {
  return (
    <box flexDirection="column" flexShrink={0}>
      <For each={logo.left}>
        {(line, i) => (
          <RtlText wrapMode="none">
            <span style={{ fg: T.accent }}>{line}</span>
            <span style={{ fg: T.primary }}> {logo.right[i()]}</span>
          </RtlText>
        )}
      </For>
    </box>
  )
}

// Static frame of the skating runner (same sprite math as component/runner.tsx, frozen)
function runnerRows(): { ch: string; fg?: RGBA; bg?: RGBA }[][] {
  const W = 34, H = 8, GROUND = 7, RUNNER_X = 3
  const t = 6
  const C: Record<string, RGBA> = {
    H: T.accent, h: T.secondary, S: RGBA.fromInts(255, 205, 160), K: RGBA.fromInts(20, 14, 26),
    B: T.primary, O: RGBA.fromInts(88, 20, 150), W: T.text,
  }
  const dim = RGBA.fromInts(70, 40, 110)
  const tick = RGBA.fromInts(120, 80, 190)
  const code = RGBA.fromInts(150, 90, 230)
  const grid: (RGBA | undefined)[][] = Array.from({ length: H }, () => Array(W).fill(undefined))
  for (let x = 0; x < W; x++) grid[GROUND][x] = (x + t * 2) % 8 < 2 ? tick : dim
  const sky = ["{", "}", ";", "[]"]
  for (let k = 0; k < 4; k++) {
    const x = (((k * 11 - Math.floor(t / 2)) % W) + W) % W
    const y = (k * 2) % 3
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]] as const)
      if (x + dx < W && y + dy < 4) grid[y + dy][x + dx] = code
  }
  for (let i = 0; i < 3; i++) {
    const x = RUNNER_X - 2 - ((t + i * 3) % 5)
    if (x >= 0) grid[GROUND - 3 + (i % 2)][x] = T.accent
  }
  const sway = Math.round(Math.sin(t / 7))
  const body = ["..hHH.", ".SSKS.", ".BOOBS"]
  const legs = ".W.W.."
  const sprite = [...body, legs]
  const top = GROUND - 2 - sprite.length
  sprite.forEach((line, y) =>
    [...line].forEach((ch, x) => {
      const col = C[ch]
      if (col) grid[top + y][RUNNER_X + x + sway] = col
    }),
  )
  for (let x = 0; x < 8; x++) grid[GROUND - 2][RUNNER_X - 1 + x + sway] = T.primary
  const spin = Math.floor(t / 2) % 2
  for (const wx of [0, 6]) grid[GROUND - 1][RUNNER_X + wx + sway] = spin ? T.text : dim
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
}

export function RunnerStatic() {
  const rows = runnerRows()
  return (
    <box flexDirection="row" gap={2} alignItems="center" flexShrink={0} height={4}>
      <box flexDirection="column" flexShrink={0} height={4}>
        <For each={rows}>
          {(line) => (
            <RtlText wrapMode="none">
              <For each={line}>{(c) => <span style={{ fg: c.fg ?? T.background, bg: c.bg }}>{c.ch}</span>}</For>
            </RtlText>
          )}
        </For>
      </box>
      <RtlText fg={T.textMuted} wrapMode="none">
        <span style={{ fg: T.primary }}>▸</span> {PHRASE}
        <span style={{ fg: T.primary }}>...</span>
      </RtlText>
    </box>
  )
}

function CodeBlock(props: { title?: string; width?: number }) {
  return (
    <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.borderSubtle} paddingLeft={1} paddingRight={1} flexShrink={0} width={props.width}>
      <RtlText fg={T.secondary}># {props.title ?? "Wrote spec2code.py"}</RtlText>
      <For each={CODE}>
        {([n, l]) => (
          <RtlText wrapMode="none">
            <span style={{ fg: T.diffLineNumber }}>{n.padStart(2)} </span>
            <span style={{ fg: T.text }}>{l}</span>
          </RtlText>
        )}
      </For>
    </box>
  )
}

function UserText() {
  return <RtlText fg={T.text}>  {USER}</RtlText>
}
function AsstText() {
  return (
    <box flexDirection="column" flexShrink={0}>
      <For each={ASST}>{(l) => <RtlText fg={T.text}>  {l}</RtlText>}</For>
    </box>
  )
}
function DoneText() {
  return (
    <box flexDirection="column" flexShrink={0}>
      <RtlText fg={T.text}>  {DONE}</RtlText>
      <box height={1} />
      <RtlText fg={T.textMuted}>  ■ {TIMING}</RtlText>
    </box>
  )
}
function PromptBox(props: { width?: number }) {
  return (
    <box flexDirection="column" flexShrink={0} width={props.width ?? "100%"}>
      <box border={["top"]} borderColor={T.primary} />
      <box flexDirection="row" gap={1}>
        <RtlText fg={T.primary}>❯</RtlText>
        <RtlText fg={T.textMuted}>Ask anything...</RtlText>
      </box>
      <RtlText fg={T.textMuted}>
        <span style={{ fg: T.secondary }}>Sec-Test</span> · {MODEL}
      </RtlText>
    </box>
  )
}
function FooterLine(props: { right?: JSX.Element }) {
  return (
    <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
      <RtlText fg={T.textMuted}>
        <span style={{ fg: T.primary }}>▐ COdo ▌</span> {DIR}
      </RtlText>
      {props.right ?? <RtlText fg={T.textMuted}>2 LSP · 1 MCP · /status</RtlText>}
    </box>
  )
}
function GoalBlock() {
  return (
    <box flexDirection="column" flexShrink={0}>
      <RtlText fg={T.primary}>▸ GOAL</RtlText>
      <RtlText fg={T.textMuted}>• {GOAL}</RtlText>
      <RtlText fg={T.textMuted}>
        Judge: <span style={{ fg: T.primary }}>• met</span>
      </RtlText>
    </box>
  )
}
function SidebarBody() {
  return (
    <box flexDirection="column" width={30} height="100%" border={["right"]} borderColor={T.border} paddingLeft={1} paddingRight={1} paddingTop={1} gap={1} flexShrink={0}>
      <LogoMark />
      <RtlText fg={T.primary}>▸ SESSION</RtlText>
      <RtlText fg={T.text}>spec2code json flag</RtlText>
      <GoalBlock />
      <box flexGrow={1} />
      <RtlText fg={T.textMuted}>
        <span style={{ fg: T.primary }}>▐ <b>CO</b></span>
        <span style={{ fg: T.secondary }}>
          <b>do</b>
        </span>
        <span style={{ fg: T.primary }}> ▌</span> v2
      </RtlText>
    </box>
  )
}
function Transcript() {
  return (
    <box flexDirection="column" gap={1} flexShrink={0}>
      <UserText />
      <AsstText />
      <CodeBlock />
      <DoneText />
    </box>
  )
}
function RunnerRow() {
  return (
    <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
      <RunnerStatic />
      <RtlText fg={T.text}>esc interrupt</RtlText>
    </box>
  )
}
function Tag(props: { n: string; name: string }) {
  return (
    <box position="absolute" bottom={0} right={1}>
      <RtlText fg={T.border}>{props.n} · {props.name}</RtlText>
    </box>
  )
}
function Screen(props: { children: JSX.Element }) {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background} paddingLeft={2} paddingRight={2} paddingTop={1}>
      {props.children}
    </box>
  )
}

// ---------- variants ----------

function VClassic() {
  return (
    <box width="100%" height="100%" flexDirection="row" backgroundColor={T.background}>
      <SidebarBody />
      <box flexGrow={1} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} gap={1}>
        <box flexDirection="row" gap={1} height={1} flexShrink={0}>
          <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
          <box flexGrow={1} overflow="hidden" height={1}>
            <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
          </box>
        </box>
        <Transcript />
        <box flexGrow={1} />
        <RunnerRow />
        <PromptBox />
        <FooterLine />
      </box>
    </box>
  )
}

function VFocus() {
  return (
    <Screen>
      <box flexDirection="row" gap={1} height={1} flexShrink={0}>
        <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
        <box flexGrow={1} overflow="hidden" height={1}>
          <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
        </box>
      </box>
      <box height={1} />
      <Transcript />
      <box flexGrow={1} />
      <RunnerRow />
      <PromptBox />
      <FooterLine right={<RtlText fg={T.textMuted}>{MODEL} · /status</RtlText>} />
    </Screen>
  )
}

function VTopdeck() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background}>
      <box flexDirection="row" border={["bottom"]} borderColor={T.border} paddingLeft={2} paddingRight={2} gap={3} flexShrink={0}>
        <LogoMark />
        <box flexDirection="column" justifyContent="center" flexGrow={1}>
          <RtlText fg={T.text}><b>spec2code json flag</b></RtlText>
          <RtlText fg={T.textMuted}>
            GOAL <span style={{ fg: T.primary }}>✔ met</span> · {GOAL}
          </RtlText>
        </box>
        <box flexDirection="column" justifyContent="center">
          <RtlText fg={T.secondary}>{MODEL}</RtlText>
          <RtlText fg={T.textMuted}>2 LSP · 1 MCP</RtlText>
        </box>
      </box>
      <box flexGrow={1} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} gap={1}>
        <Transcript />
        <box flexGrow={1} />
        <RunnerRow />
        <PromptBox />
        <FooterLine right={<RtlText fg={T.textMuted}> </RtlText>} />
      </box>
    </box>
  )
}

function VRail() {
  return (
    <box width="100%" height="100%" flexDirection="row" backgroundColor={T.background}>
      <box flexGrow={1} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} gap={1}>
        <box flexDirection="row" gap={1} height={1} flexShrink={0}>
          <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
          <box flexGrow={1} overflow="hidden" height={1}>
            <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
          </box>
        </box>
        <Transcript />
        <box flexGrow={1} />
        <RunnerRow />
        <PromptBox />
        <FooterLine />
      </box>
      <box flexDirection="column" width={28} height="100%" border={["left"]} borderColor={T.border} paddingLeft={1} paddingRight={1} paddingTop={1} gap={1} flexShrink={0}>
        <LogoMark />
        <RtlText fg={T.primary}>▸ SESSION</RtlText>
        <RtlText fg={T.text}>spec2code json flag</RtlText>
        <GoalBlock />
        <box flexGrow={1} />
        <RtlText fg={T.textMuted}>▐ COdo ▌ v2</RtlText>
      </box>
    </box>
  )
}

function VDock() {
  return (
    <Screen>
      <box flexDirection="row" gap={1} height={1} flexShrink={0}>
        <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
        <box flexGrow={1} overflow="hidden" height={1}>
          <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
        </box>
      </box>
      <box height={1} />
      <Transcript />
      <box flexGrow={1} />
      <box flexDirection="row" gap={1} height={6} flexShrink={0}>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.border} flexGrow={1} paddingLeft={1}>
          <RtlText fg={T.primary}>▸ GOAL</RtlText>
          <RtlText fg={T.textMuted}>{GOAL}</RtlText>
          <RtlText fg={T.primary}>✔ met</RtlText>
        </box>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.border} flexGrow={1} paddingLeft={1}>
          <RtlText fg={T.secondary}>▸ CHANGES</RtlText>
          <RtlText fg={T.textMuted}>spec2code.py</RtlText>
          <RtlText fg={T.primary}>+14 lines</RtlText>
        </box>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.border} flexGrow={1} paddingLeft={1}>
          <RtlText fg={T.secondary}>▸ TOOLS</RtlText>
          <RtlText fg={T.textMuted}>2 LSP · 1 MCP</RtlText>
          <RtlText fg={T.textMuted}>skip-perms: off</RtlText>
        </box>
      </box>
      <box height={1} />
      <RunnerRow />
      <PromptBox />
      <FooterLine />
    </Screen>
  )
}

const ROUND = { topLeft: "╭", topRight: "╮", bottomLeft: "╰", bottomRight: "╯", horizontal: "─", vertical: "│", topT: "┬", bottomT: "┴", leftT: "├", rightT: "┤", cross: "┼" }

function VCards() {
  return (
    <Screen>
      <box flexDirection="row" gap={1} height={1} flexShrink={0}>
        <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
        <box flexGrow={1} overflow="hidden" height={1}>
          <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
        </box>
      </box>
      <box height={1} />
      <box flexDirection="column" border={["left", "right", "top", "bottom"]} customBorderChars={ROUND} borderColor={T.primary} paddingLeft={1} paddingRight={1} flexShrink={0}>
        <RtlText fg={T.primary}><b>YOU</b></RtlText>
        <RtlText fg={T.text}>{USER}</RtlText>
      </box>
      <box height={1} />
      <box flexDirection="column" border={["left", "right", "top", "bottom"]} customBorderChars={ROUND} borderColor={T.accent} paddingLeft={1} paddingRight={1} flexShrink={0} gap={1}>
        <RtlText fg={T.accent}><b>COdo</b></RtlText>
        <For each={ASST}>{(l) => <RtlText fg={T.text}>{l}</RtlText>}</For>
        <CodeBlock />
        <RtlText fg={T.text}>{DONE}</RtlText>
        <RtlText fg={T.textMuted}>■ {TIMING}</RtlText>
      </box>
      <box flexGrow={1} />
      <RunnerRow />
      <box flexDirection="column" border={["left", "right", "top", "bottom"]} customBorderChars={ROUND} borderColor={T.primary} paddingLeft={1} flexShrink={0}>
        <box flexDirection="row" gap={1}>
          <RtlText fg={T.primary}>❯</RtlText>
          <RtlText fg={T.textMuted}>Ask anything...</RtlText>
        </box>
      </box>
      <box height={1} />
      <FooterLine />
    </Screen>
  )
}

function VSplit() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background} paddingLeft={2} paddingRight={2} paddingTop={1}>
      <box flexDirection="row" gap={1} height={1} flexShrink={0}>
        <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
        <box flexGrow={1} overflow="hidden" height={1}>
          <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
        </box>
      </box>
      <box height={1} />
      <Transcript />
      <box flexGrow={1} />
      <box flexDirection="row" gap={1} flexShrink={0} height={16}>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.border} width={44} paddingLeft={1} flexShrink={0}>
          <RtlText fg={T.secondary}>▸ CHANGES</RtlText>
          <RtlText fg={T.textMuted}>spec2code.py</RtlText>
          <RtlText>
            <span style={{ fg: T.diffAdded }}>+ import json</span>
          </RtlText>
          <RtlText>
            <span style={{ fg: T.diffAdded }}>+ def dump(t): ...</span>
          </RtlText>
          <RtlText>
            <span style={{ fg: T.diffRemoved }}>- print(f"{"{i}"} {"{t}"}")</span>
          </RtlText>
          <RtlText>
            <span style={{ fg: T.diffAdded }}>+ print(json.dumps(t))</span>
          </RtlText>
        </box>
        <box flexDirection="column" flexGrow={1} gap={1}>
          <RunnerRow />
          <PromptBox />
          <FooterLine />
        </box>
      </box>
    </box>
  )
}

function VZen() {
  return (
    <Screen>
      <box height={1} />
      <Transcript />
      <box flexGrow={1} />
      <box flexDirection="row" gap={2} flexShrink={0}>
        <RtlText fg={T.primary}>⠿</RtlText>
        <RtlText fg={T.textMuted}>{PHRASE}... · esc interrupt</RtlText>
      </box>
      <box flexDirection="row" gap={1} flexShrink={0}>
        <RtlText fg={T.primary}>❯</RtlText>
        <RtlText fg={T.textMuted}>Ask anything...</RtlText>
      </box>
      <box height={1} />
    </Screen>
  )
}

function VTabs() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background}>
      <box flexDirection="row" border={["bottom"]} borderColor={T.border} paddingLeft={1} gap={2} flexShrink={0} justifyContent="space-between">
        <box flexDirection="row" gap={2}>
          <RtlText fg={T.textMuted}>
            <span style={{ fg: T.primary }}>[◉ spec2code]</span>
          </RtlText>
          <RtlText fg={T.textMuted}>[○ tests]</RtlText>
          <RtlText fg={T.textMuted}>[○ review]</RtlText>
          <RtlText fg={T.border}>+</RtlText>
        </box>
        <RtlText fg={T.textMuted}>{MODEL} · 10:42</RtlText>
      </box>
      <box flexGrow={1} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} gap={1}>
        <Transcript />
        <box flexGrow={1} />
        <RunnerRow />
        <PromptBox />
        <FooterLine />
      </box>
    </box>
  )
}

function VDualpane() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background}>
      <box flexGrow={1} flexDirection="row" minHeight={0}>
        <box width={70} flexDirection="column" paddingLeft={2} paddingRight={2} paddingTop={1} gap={1} flexShrink={0}>
          <box flexDirection="row" gap={1} height={1} flexShrink={0}>
            <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
            <box flexGrow={1} overflow="hidden" height={1}>
              <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(100)}</RtlText>
            </box>
          </box>
          <UserText />
          <AsstText />
          <DoneText />
        </box>
        <box flexGrow={1} flexDirection="column" border={["left"]} borderColor={T.border} paddingLeft={1} paddingTop={1} gap={0}>
          <RtlText fg={T.secondary}>▸ PREVIEW · spec2code.py</RtlText>
          <box height={1} />
          <For each={CODE}>
            {([n, l]) => (
              <RtlText wrapMode="none">
                <span style={{ fg: T.diffLineNumber }}>{n.padStart(2)} </span>
                <span style={{ fg: T.text }}>{l}</span>
              </RtlText>
            )}
          </For>
          <box height={1} />
          <RtlText fg={T.primary}>✔ goal met</RtlText>
        </box>
      </box>
      <box flexDirection="column" paddingLeft={2} paddingRight={2} flexShrink={0} gap={1}>
        <RunnerRow />
        <PromptBox />
        <FooterLine />
      </box>
    </box>
  )
}

function VCenterstage() {
  return (
    <box width="100%" height="100%" flexDirection="row" backgroundColor={T.background} justifyContent="center">
      <box width={86} flexDirection="column" paddingTop={2} gap={1}>
        <Transcript />
        <box flexGrow={1} />
        <box alignItems="center" flexDirection="column" flexShrink={0}>
          <LogoMark />
        </box>
        <RunnerRow />
        <PromptBox />
        <box flexDirection="row" justifyContent="center" flexShrink={0}>
          <RtlText fg={T.textMuted}>{DIR} · {MODEL}</RtlText>
        </box>
        <box height={1} />
      </box>
    </box>
  )
}

function VHud() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background} paddingLeft={1} paddingRight={1} paddingTop={1}>
      <box flexDirection="row" justifyContent="space-between" flexShrink={0} height={5}>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.primary} paddingLeft={1} paddingRight={1} width={44}>
          <RtlText fg={T.primary}>▸ QUEST</RtlText>
          <RtlText fg={T.text}>{GOAL}</RtlText>
          <RtlText fg={T.textMuted}>
            judge: <span style={{ fg: T.primary }}>✔ met</span>
          </RtlText>
        </box>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.accent} paddingLeft={1} paddingRight={1} width={34}>
          <RtlText fg={T.accent}>▸ STATS</RtlText>
          <RtlText fg={T.textMuted}>LSP 2 · MCP 1 · 12.4k tok</RtlText>
          <RtlText fg={T.textMuted}>{MODEL}</RtlText>
        </box>
      </box>
      <box flexGrow={1} />
      <box flexDirection="column" gap={1} flexShrink={0}>
        <UserText />
        <AsstText />
        <DoneText />
      </box>
      <box height={1} />
      <box flexDirection="row" gap={1} alignItems="center" flexShrink={0}>
        <RunnerStatic />
      </box>
      <box flexDirection="row" gap={1} flexShrink={0}>
        <RtlText fg={T.primary}>❯</RtlText>
        <RtlText fg={T.textMuted}>_</RtlText>
      </box>
      <box height={1} />
    </box>
  )
}

function VJournal() {
  const rows: [string, string, string][] = [
    ["10:24", "●", USER],
    ["10:24", "○", ASST[0]],
    ["10:24", "○", ASST[1]],
    ["10:25", "▪", "wrote spec2code.py (+14)"],
    ["10:25", "○", DONE],
    ["10:25", "✔", "goal met · " + GOAL],
  ]
  return (
    <Screen>
      <box flexDirection="row" gap={1} height={1} flexShrink={0}>
        <RtlText fg={T.textMuted} flexShrink={0}>spec2code json flag</RtlText>
        <box flexGrow={1} overflow="hidden" height={1}>
          <RtlText fg={T.borderSubtle} wrapMode="none">{"─".repeat(200)}</RtlText>
        </box>
      </box>
      <box height={1} />
      <box flexDirection="column" flexShrink={0}>
        <For each={rows}>
          {([time, glyph, text]) => (
            <box flexDirection="row" gap={1} flexShrink={0}>
              <RtlText fg={T.border}>{time}</RtlText>
              <RtlText fg={T.borderSubtle}>│</RtlText>
              <RtlText fg={glyph === "●" ? T.primary : glyph === "○" ? T.accent : glyph === "✔" ? T.primary : T.secondary}>{glyph}</RtlText>
              <RtlText fg={glyph === "✔" ? T.primary : T.text}>{text}</RtlText>
            </box>
          )}
        </For>
      </box>
      <box flexGrow={1} />
      <box flexDirection="row" gap={1} flexShrink={0}>
        <RtlText fg={T.textMuted}>⠿ {PHRASE}... · esc interrupt</RtlText>
      </box>
      <box flexDirection="row" gap={1} flexShrink={0}>
        <RtlText fg={T.border}>10:42</RtlText>
        <RtlText fg={T.borderSubtle}>│</RtlText>
        <RtlText fg={T.primary}>❯</RtlText>
        <RtlText fg={T.textMuted}>Ask anything...</RtlText>
      </box>
      <box height={1} />
      <FooterLine />
    </Screen>
  )
}

function VBubbles() {
  return (
    <Screen>
      <box alignItems="center" flexShrink={0}>
        <LogoMark />
      </box>
      <box height={1} />
      <box flexDirection="row" justifyContent="flex-end" flexShrink={0}>
        <box flexDirection="column" border={["left", "right", "top", "bottom"]} customBorderChars={ROUND} borderColor={T.primary} paddingLeft={1} paddingRight={1} width={46}>
          <RtlText fg={T.text}>{USER}</RtlText>
        </box>
      </box>
      <box height={1} />
      <box flexDirection="column" width={88} flexShrink={0} gap={1}>
        <For each={ASST}>{(l) => <RtlText fg={T.text}>{l}</RtlText>}</For>
        <CodeBlock />
        <RtlText fg={T.text}>{DONE}</RtlText>
        <RtlText fg={T.textMuted}>■ {TIMING}</RtlText>
      </box>
      <box flexGrow={1} />
      <box flexDirection="row" justifyContent="center" flexShrink={0}>
        <RtlText fg={T.textMuted}>⠿ {PHRASE}...</RtlText>
      </box>
      <box height={1} />
      <box flexDirection="row" justifyContent="center" flexShrink={0}>
        <box flexDirection="row" gap={1} border={["left", "right", "top", "bottom"]} customBorderChars={ROUND} borderColor={T.primary} paddingLeft={1} paddingRight={1} width={80}>
          <RtlText fg={T.primary}>❯</RtlText>
          <RtlText fg={T.textMuted}>Ask anything...</RtlText>
        </box>
      </box>
      <box height={1} />
    </Screen>
  )
}

function VDashboard() {
  const Panel = (p: { title: string; lines: JSX.Element[] }) => (
    <box flexDirection="column" border={["left", "right", "top", "bottom"]} borderColor={T.border} paddingLeft={1} paddingRight={1} flexGrow={1} gap={0}>
      <RtlText fg={T.secondary}>{p.title}</RtlText>
      {p.lines}
    </box>
  )
  return (
    <Screen>
      <box flexDirection="row" gap={3} flexShrink={0}>
        <LogoMark />
        <box flexDirection="column" justifyContent="center">
          <RtlText fg={T.textMuted}>spec in, code out</RtlText>
          <RtlText fg={T.textMuted}>v2 · type / for commands</RtlText>
        </box>
      </box>
      <box height={2} />
      <box flexDirection="row" gap={1} height={8} flexShrink={0}>
        <Panel title="▸ RECENT" lines={[
          <RtlText fg={T.text}>spec2code json flag</RtlText>,
          <RtlText fg={T.textMuted}>goal loop harness</RtlText>,
          <RtlText fg={T.textMuted}>landing page copy</RtlText>,
        ]} />
        <Panel title="▸ STATUS" lines={[
          <RtlText fg={T.text}>{MODEL}</RtlText>,
          <RtlText fg={T.textMuted}>2 LSP · 1 MCP</RtlText>,
          <RtlText fg={T.primary}>goal judge: ready</RtlText>,
        ]} />
      </box>
      <box height={1} />
      <box flexDirection="row" gap={1} height={8} flexShrink={0}>
        <Panel title="▸ SHORTCUTS" lines={[
          <RtlText fg={T.textMuted}>tab switch agents</RtlText>,
          <RtlText fg={T.textMuted}>ctrl+p commands</RtlText>,
          <RtlText fg={T.textMuted}>esc interrupt</RtlText>,
        ]} />
        <Panel title="▸ TIPS" lines={[
          <RtlText fg={T.textMuted}>/goal sets a target</RtlText>,
          <RtlText fg={T.textMuted}>the judge checks it</RtlText>,
          <RtlText fg={T.textMuted}>/status for health</RtlText>,
        ]} />
      </box>
      <box flexGrow={1} />
      <PromptBox />
      <FooterLine />
    </Screen>
  )
}

function VDense() {
  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor={T.background} paddingLeft={1} paddingRight={1}>
      <box flexDirection="row" gap={2} height={1} flexShrink={0} backgroundColor={T.backgroundPanel}>
        <RtlText fg={T.textMuted}>
          <span style={{ fg: T.primary }}>▐ COdo ▌</span> {DIR} · {MODEL} · GOAL <span style={{ fg: T.primary }}>✔ met</span> · 2 LSP · 1 MCP
        </RtlText>
      </box>
      <box height={1} />
      <RtlText fg={T.text}><span style={{ fg: T.primary }}>you</span> › {USER}</RtlText>
      <RtlText fg={T.text}><span style={{ fg: T.accent }}>ai </span> › {ASST[0]}</RtlText>
      <RtlText fg={T.text}><span style={{ fg: T.accent }}>ai </span> › {ASST[1]}</RtlText>
      <CodeBlock width={60} />
      <RtlText fg={T.text}><span style={{ fg: T.accent }}>ai </span> › {DONE}</RtlText>
      <RtlText fg={T.textMuted}>   ■ {TIMING}</RtlText>
      <box flexGrow={1} />
      <box flexDirection="row" gap={1} flexShrink={0}>
        <RtlText fg={T.primary}>⠿</RtlText>
        <RtlText fg={T.textMuted}>{PHRASE}... · esc interrupt · {DIR}</RtlText>
      </box>
      <box flexDirection="row" gap={1} flexShrink={0} backgroundColor={T.backgroundPanel}>
        <RtlText fg={T.primary}>❯</RtlText>
        <RtlText fg={T.textMuted}>Ask anything...</RtlText>
      </box>
    </box>
  )
}

const VARIANTS: Record<string, () => JSX.Element> = {
  classic: VClassic,
  focus: VFocus,
  topdeck: VTopdeck,
  rail: VRail,
  dock: VDock,
  cards: VCards,
  split: VSplit,
  zen: VZen,
  tabs: VTabs,
  dualpane: VDualpane,
  centerstage: VCenterstage,
  hud: VHud,
  journal: VJournal,
  bubbles: VBubbles,
  dashboard: VDashboard,
  dense: VDense,
}

const name = process.argv[2] ?? "classic"
const V = VARIANTS[name] ?? VClassic

await render(() => (
  <box width="100%" height="100%" backgroundColor={T.background}>
    <V />
  </box>
))
