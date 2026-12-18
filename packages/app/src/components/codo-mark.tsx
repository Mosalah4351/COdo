// The COdo brand mark, inline so the titlebar costs no extra request: the terminal plate (green chevron, red
// underscore) and the fine-line wordmark, purple C and O, green d and o. Sized by height so it sits in any bar.
export function CodoMark(props: { size?: number; class?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={props.size ?? 16}
      height={props.size ?? 16}
      class={props.class}
      fill="none"
      aria-hidden="true"
    >
      <rect width="100" height="100" fill="#050805" />
      <rect x="3" y="3" width="94" height="94" stroke="#a020f0" stroke-width="6" />
      <polyline points="22,31 44,50 22,69" stroke="#00ff66" stroke-width="11" stroke-linecap="square" />
      <line x1="50" y1="72" x2="81" y2="72" stroke="#ff2a4b" stroke-width="11" stroke-linecap="square" />
    </svg>
  )
}

export function CodoWordmark(props: { height?: number; class?: string }) {
  const height = () => props.height ?? 12
  return (
    <svg
      viewBox="0 0 380 100"
      width={height() * 3.8}
      height={height()}
      class={props.class}
      fill="none"
      aria-hidden="true"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <g stroke="#bf5fff" stroke-width="8">
        <path d="M84.2 19.2 A46 46 0 1 0 84.2 80.8" />
        <circle cx="164" cy="50" r="46" />
      </g>
      <g stroke="#39ff14" stroke-width="7">
        <circle cx="262" cy="66" r="30.5" />
        <path d="M292.5 3.5 V96.5" />
        <circle cx="344" cy="66" r="30.5" />
      </g>
    </svg>
  )
}
