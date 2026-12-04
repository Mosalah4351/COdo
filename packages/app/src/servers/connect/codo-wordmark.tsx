// COdo logo: the terminal-prompt favicon (purple frame, green prompt, red cursor) next to a fine-line wordmark with
// big capital C and O in violet and small lowercase d and o in green. Pure SVG paths: no fonts, no images.
// `mark` renders the favicon alone, for tight places such as the sidebar header.
//
// `liquid` adds a liquid distortion: one feTurbulence + feDisplacementMap, applied only while hovered and for a short
// moment on load. Nothing animates while idle, so a low-end machine pays nothing for it, and it is off under
// prefers-reduced-motion. The filter id is shared: every instance renders the same defs and the first one wins.
import { createSignal, onCleanup, onMount } from "solid-js"
import "./codo-wordmark.css"

const LIQUID_ID = "codo-liquid"

function reduced() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function CodoWordmark(props: { class?: string; coColor?: string; doColor?: string; mark?: boolean; liquid?: boolean }) {
  const co = () => props.coColor ?? "#bf5fff"
  const dd = () => props.doColor ?? "#39ff14"
  const [boot, setBoot] = createSignal(false)

  onMount(() => {
    if (!props.liquid || reduced()) return
    setBoot(true)
    const timer = setTimeout(() => setBoot(false), 900)
    onCleanup(() => clearTimeout(timer))
  })

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={props.mark ? "0 0 100 100" : "0 0 504 100"}
      fill="none"
      class={props.class}
      role="img"
      aria-label="COdo"
      data-codo-wordmark={props.liquid ? "" : undefined}
      data-boot={boot() ? "" : undefined}
    >
      {props.liquid ? (
        <defs>
          <filter id={LIQUID_ID} x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.016" numOctaves="1" seed="7" result="noise">
              <animate
                attributeName="baseFrequency"
                dur="6s"
                values="0.012 0.016;0.02 0.026;0.012 0.016"
                repeatCount="indefinite"
              />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G">
              <animate attributeName="scale" dur="1.2s" values="0;9;0" repeatCount="indefinite" />
            </feDisplacementMap>
          </filter>
        </defs>
      ) : null}
      <g data-liquid-target>
        <g>
          <rect width="100" height="100" fill="#050805" />
          <rect x="3" y="3" width="94" height="94" stroke="#a020f0" stroke-width="6" />
          <polyline points="22,31 44,50 22,69" stroke="#00ff66" stroke-width="11" stroke-linecap="square" />
          <line x1="50" y1="72" x2="81" y2="72" stroke="#ff2a4b" stroke-width="11" stroke-linecap="square" />
        </g>
        {props.mark ? null : (
          <g transform="translate(124 0)" stroke-linecap="round" stroke-linejoin="round">
            <g class="codo-hero-co" stroke={co()} stroke-width="8">
              <path d="M84.2 19.2 A46 46 0 1 0 84.2 80.8" />
              <circle cx="164" cy="50" r="46" />
            </g>
            <g class="codo-hero-do" stroke={dd()} stroke-width="7">
              <circle cx="262" cy="66" r="30.5" />
              <path d="M292.5 3.5 V96.5" />
              <circle cx="344" cy="66" r="30.5" />
            </g>
          </g>
        )}
      </g>
    </svg>
  )
}
