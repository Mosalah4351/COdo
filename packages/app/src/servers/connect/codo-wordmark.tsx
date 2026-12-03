// COdo logo: the terminal-prompt favicon (purple frame, green prompt, red cursor) next to a fine-line wordmark with
// big capital C and O in violet and small lowercase d and o in green. Pure SVG paths: no fonts, no images.
// `mark` renders the favicon alone, for tight places such as the sidebar header.
export function CodoWordmark(props: { class?: string; coColor?: string; doColor?: string; mark?: boolean }) {
  const co = () => props.coColor ?? "#bf5fff"
  const dd = () => props.doColor ?? "#39ff14"
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={props.mark ? "0 0 100 100" : "0 0 504 100"}
      fill="none"
      class={props.class}
      role="img"
      aria-label="COdo"
    >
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
    </svg>
  )
}
