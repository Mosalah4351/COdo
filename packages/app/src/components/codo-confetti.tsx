import { onCleanup, onMount } from "solid-js"

// Goal-met confetti: one canvas, one requestAnimationFrame loop that stops by itself after ~2.4s, then the element
// removes itself through `onDone`. Fewer particles on low-end hardware or when the user prefers reduced motion.
const COLORS = ["#bf5fff", "#39ff14", "#ffffff", "#ff2a4b", "#ffd24a", "#7aa2ff"]

export function CodoConfetti(props: { onDone: () => void }) {
  let canvas!: HTMLCanvasElement

  onMount(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const low = (navigator.hardwareConcurrency ?? 4) <= 4
    const count = reduced ? 0 : low ? 40 : 110
    const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2)
    const w = (canvas.width = Math.floor(window.innerWidth * dpr))
    const h = (canvas.height = Math.floor(window.innerHeight * dpr))
    const ctx = canvas.getContext("2d")
    if (!ctx || count === 0) return props.onDone()

    const parts = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: -Math.random() * h * 0.35,
      vx: (Math.random() - 0.5) * 3.2 * dpr,
      vy: (2 + Math.random() * 4) * dpr,
      s: (5 + Math.random() * 6) * dpr,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      c: COLORS[Math.floor(Math.random() * COLORS.length)],
    }))
    const start = performance.now()
    let raf = 0
    const frame = (now: number) => {
      const t = now - start
      ctx.clearRect(0, 0, w, h)
      ctx.globalAlpha = t > 1800 ? Math.max(0, 1 - (t - 1800) / 600) : 1
      for (const p of parts) {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.05 * dpr
        p.r += p.vr
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.r)
        ctx.fillStyle = p.c
        ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2)
        ctx.restore()
      }
      if (t < 2400) raf = requestAnimationFrame(frame)
      else props.onDone()
    }
    raf = requestAnimationFrame(frame)
    onCleanup(() => cancelAnimationFrame(raf))
  })

  return <canvas ref={canvas} aria-hidden="true" class="pointer-events-none fixed inset-0 z-[200] h-full w-full" />
}
