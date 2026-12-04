// COdo logo: the terminal-prompt favicon (purple frame, green prompt, red cursor) next to a fine-line wordmark with
// big capital C and O in violet and small lowercase d and o in green. Pure SVG paths: no fonts, no images.
// `mark` renders the favicon alone, for tight places such as the sidebar header.
//
// `liquid` adds the liquid treatment: green goo blobs flow through and around the wordmark, some behind the letters
// and some in front, while the letters themselves warp. It is three SVG filters and CSS keyframes only, and it renders
// only while hovered or for 900ms after mount, so an idle page pays nothing. Reduced motion turns all of it off.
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
    const timer = setTimeout(() => setBoot(false), 1100)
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
          <filter id={LIQUID_ID} x="-20%" y="-40%" width="140%" height="180%" color-interpolation-filters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.016 0.022" numOctaves="2" seed="7" result="noise">
              <animate
                attributeName="baseFrequency"
                dur="4s"
                values="0.016 0.022;0.034 0.042;0.016 0.022"
                repeatCount="indefinite"
              />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="0" xChannelSelector="R" yChannelSelector="G">
              <animate attributeName="scale" dur="1.6s" values="0;26;0" repeatCount="indefinite" />
            </feDisplacementMap>
          </filter>
          {/* Metaballs: blur the circles, then ramp the alpha so neighbouring blobs fuse into one goo. */}
          <filter id={`${LIQUID_ID}-goo`} x="-30%" y="-120%" width="160%" height="340%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="4.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9"
              result="goo"
            />
            <feGaussianBlur in="goo" stdDeviation="0.6" />
          </filter>
        </defs>
      ) : null}

      {props.liquid ? (
        <g data-blobs="back" filter={`url(#${LIQUID_ID}-goo)`} fill={dd()} aria-hidden="true">
          <circle data-blob="a" cx="60" cy="52" r="14" />
          <circle data-blob="b" cx="120" cy="38" r="10" />
          <circle data-blob="c" cx="60" cy="60" r="9" />
          <circle data-blob="d" cx="200" cy="44" r="12" />
          <circle data-blob="e" cx="200" cy="62" r="8" />
        </g>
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

      {props.liquid ? (
        <g data-blobs="front" filter={`url(#${LIQUID_ID}-goo)`} fill={dd()} aria-hidden="true">
          <circle data-blob="f" cx="150" cy="70" r="11" />
          <circle data-blob="g" cx="320" cy="30" r="9" />
          <circle data-blob="h" cx="470" cy="56" r="12" />
        </g>
      ) : null}
    </svg>
  )
}
