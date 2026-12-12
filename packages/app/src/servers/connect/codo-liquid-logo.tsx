// COdo logo as a real liquid: the wordmark is rasterised once and then run through a WebGL fragment shader that
// (a) drags the letters with a marbled flow field, (b) floats glass bubbles over them that refract the strokes with a
// slight chromatic split and an iridescent rim, and (c) ripples away from the pointer.
//
// Cost control, because this has to stay usable on 4 GB machines with integrated graphics:
// - the render loop exists only while the pointer is over the logo, or for a short burst after it mounts;
// - the canvas is drawn at a capped resolution, not at devicePixelRatio;
// - one quad, one texture, three texture taps, three octaves of value noise, no post-processing;
// - when WebGL is unavailable or the user prefers reduced motion, it renders the plain SVG logo instead.
import { createSignal, onCleanup, onMount } from "solid-js"
import { CodoWordmark } from "./codo-wordmark"
import "./codo-liquid-logo.css"

const VERT = `attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

const FRAG = `precision mediump float;
uniform sampler2D tex;
uniform vec2 pointer;
uniform vec2 aspect;
uniform float time;
uniform float presence;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 2; i++) {
    s += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}

// Two noise fields pushing each other: the marbled swirl from the references, never visibly repeating.
vec2 flow(vec2 uv, float t) {
  vec2 q = vec2(fbm(uv * vec2(2.6, 3.4) + vec2(t * 0.33, -t * 0.21)),
                fbm(uv * vec2(3.1, 2.4) + vec2(-t * 0.27, t * 0.30) + 7.3));
  vec2 r = vec2(fbm(uv * vec2(3.4, 3.0) + q * 2.1 + vec2(t * 0.41, 0.0)),
                fbm(uv * vec2(2.9, 3.6) + q * 2.1 + vec2(0.0, -t * 0.36) + 3.7));
  return r - 0.5;
}

void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(aspect.x, 1.0);
  float t = time;

  // 1. Liquid flow: the letters themselves are dragged around by the swirl field.
  vec2 f = flow(uv, t);
  vec2 warp = f * (0.030 + 0.026 * presence);

  // 2. Pointer: the liquid is pulled toward the cursor, and a travelling ring pushes out from it.
  vec2 d = (uv - pointer) * vec2(aspect.x, 1.0);
  float dist = length(d);
  vec2 dir = d / max(dist, 0.0001);
  warp -= dir * exp(-dist * 3.2) * 0.030 * presence;
  float ring = sin(dist * 34.0 - t * 6.5) * exp(-dist * 6.0);
  warp += dir * ring * 0.020 * presence;
  // Cap the total displacement so the letters always bend and never fold over themselves.
  float wl = length(warp);
  warp *= min(1.0, 0.030 / max(wl, 0.0001));

  // 3. Glass bubbles: metaballs drifting across the wordmark, nudged toward the pointer.
  vec2 attract = (pointer - 0.5) * vec2(aspect.x, 1.0);
  float field = 0.0;
  vec2 grad = vec2(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ph = t * 0.30 + fi * 2.2;
    vec2 c = vec2(sin(ph * 0.8 + fi * 2.3) * 1.70,
                  sin(ph * 1.13 + fi * 1.7) * 0.24);
    c = mix(c, attract, 0.20 * presence);
    float r = 0.19 + 0.035 * sin(ph * 1.3 + fi);
    vec2 dd = p - c;
    float denom = dot(dd, dd) + 0.0001;
    float q = r * r / denom;
    field += q;
    grad += -2.0 * q * dd / denom;
  }
  float e = field - 1.0;

  // Inside a bubble the surface acts as a lens: the letters are sampled along the surface normal, strongest at the
  // rim and fading toward the middle, with red and blue bent further than green so the strokes split like glass.
  float gmag = length(grad) + 0.0001;
  float de = abs(e) / gmag;
  float inside = smoothstep(-0.01, 0.01, e);
  vec2 refr = grad / gmag * 0.030 * (1.0 - smoothstep(0.0, 0.16, de)) * inside;
  vec2 suv = uv + warp;
  vec4 cR = texture2D(tex, clamp(suv + refr * 1.20, vec2(0.001), vec2(0.999)));
  vec4 cG = texture2D(tex, clamp(suv + refr, vec2(0.001), vec2(0.999)));
  vec4 cB = texture2D(tex, clamp(suv + refr * 0.80, vec2(0.001), vec2(0.999)));
  vec3 col = vec3(cR.r, cG.g, cB.b);
  float a = max(cG.a, max(cR.a, cB.a));

  // Thin glass edge, a soft body, and a specular arc on one side, all kept in the COdo violet/green family.
  float rim = exp(-de * 95.0);
  float body = smoothstep(0.0, 0.30, de) * inside;
  float ang = atan(p.y, p.x + 0.0001);
  vec3 irid = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + de * 0.9 + ang * 0.12 + t * 0.10));
  vec3 palette = mix(vec3(0.75, 0.37, 1.0), vec3(0.22, 1.0, 0.08), 0.5 + 0.5 * sin(ang * 2.0 + t * 0.6));
  vec3 rimCol = mix(irid, palette, 0.55);
  float spec = pow(max(0.0, cos(ang - 2.35)), 10.0) * rim;

  // 4. A faint luminous filament where the flow field folds over itself, so the liquid reads as a medium.
  float m = fbm(uv * vec2(4.0, 5.0) + f * 1.6 + t * 0.08);
  float lines = smoothstep(0.90, 1.0, abs(sin((m * 9.0 + length(f) * 5.0) * 3.14159)));
  col += mix(vec3(0.75, 0.37, 1.0), vec3(0.22, 1.0, 0.08), m) * lines * 0.12;
  a = max(a, lines * 0.07);

  col += rimCol * rim * 0.85 + vec3(1.0) * spec * 0.65;
  col += (vec3(0.16, 0.07, 0.22) + col * 0.55) * body;
  a = max(a, rim * 0.95);
  a = max(a, body * 0.05);

  gl_FragColor = vec4(col, a * presence);
}
`

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return undefined
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return undefined
  }
  return shader
}

export function CodoLiquidLogo(props: { class?: string }) {
  const [mode, setMode] = createSignal<"svg" | "webgl" | "fallback">("svg")
  let host: HTMLDivElement | undefined
  let canvas: HTMLCanvasElement | undefined
  let svgHost: HTMLDivElement | undefined

  onMount(() => {
    const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    if (reduced || !canvas || !host || !svgHost) return setMode("fallback")

    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, depth: false })
    if (!gl) return setMode("fallback")

    const program = gl.createProgram()
    const vert = compile(gl, gl.VERTEX_SHADER, VERT)
    const frag = compile(gl, gl.FRAGMENT_SHADER, FRAG)
    if (!program || !vert || !frag) return setMode("fallback")
    gl.attachShader(program, vert)
    gl.attachShader(program, frag)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return setMode("fallback")
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, "position")
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    const pointer = gl.getUniformLocation(program, "pointer")
    const aspect = gl.getUniformLocation(program, "aspect")
    const time = gl.getUniformLocation(program, "time")
    const presence = gl.getUniformLocation(program, "presence")

    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    // The wordmark is uploaded top-row-first, so the texture has to be flipped in Y or the whole logo renders upside down.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)

    // Rasterise the wordmark once, at a fixed size, so the texture never depends on the SVG's intrinsic size.
    const svg = svgHost.querySelector("svg")
    if (!svg) return setMode("fallback")
    const clone = svg.cloneNode(true) as SVGSVGElement
    const TEX_W = 1024
    // The wordmark's own viewBox is 504x100. Matching that ratio keeps the letters their real shape: a 1024x256
    // texture stretched onto the hero would squash the wordmark by a fifth.
    const TEX_H = Math.round((TEX_W * 100) / 504)
    clone.setAttribute("width", String(TEX_W))
    clone.setAttribute("height", String(TEX_H))
    clone.setAttribute("preserveAspectRatio", "none")
    let ready = false
    const image = new Image()
    image.onload = () => {
      // Upload from a 2D canvas rather than straight from the SVG image: the canvas path gives the same pixels on
      // every browser, and it keeps the texture size exact instead of depending on the SVG's intrinsic size.
      const raster = document.createElement("canvas")
      raster.width = TEX_W
      raster.height = TEX_H
      const context = raster.getContext("2d")
      if (!context) return setMode("fallback")
      context.drawImage(image, 0, 0, TEX_W, TEX_H)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, raster)
      ready = true
      setMode("webgl")
      burst()
    }
    image.onerror = () => setMode("fallback")
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`

    // Resolution is capped: the logo is small, and this keeps the fill cost tiny on integrated graphics.
    const resize = () => {
      const rect = host!.getBoundingClientRect()
      const scale = Math.min(1.5, window.devicePixelRatio || 1)
      const width = Math.max(1, Math.round(rect.width * scale))
      const height = Math.max(1, Math.round(rect.height * scale))
      if (canvas!.width === width && canvas!.height === height) return
      canvas!.width = width
      canvas!.height = height
      gl.viewport(0, 0, width, height)
      gl.uniform2f(aspect, width / Math.max(1, height), 1)
    }

    const target = { x: 0.5, y: 0.5 }
    const current = { x: 0.5, y: 0.5 }
    let frame = 0
    let started = 0
    let running = false
    let presenceValue = 0

    const render = (now: number) => {
      if (!running) return
      frame = requestAnimationFrame(render)
      if (!started) started = now
      const elapsed = (now - started) / 1000
      current.x += (target.x - current.x) * 0.14
      current.y += (target.y - current.y) * 0.14
      presenceValue = Math.min(1, presenceValue + 0.07)
      gl.uniform2f(pointer, current.x, 1 - current.y)
      gl.uniform1f(time, elapsed)
      gl.uniform1f(presence, presenceValue)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const start = () => {
      if (running || !ready) return
      resize()
      running = true
      started = 0
      presenceValue = 0
      setMode("webgl")
      frame = requestAnimationFrame(render)
    }

    const stop = () => {
      running = false
      cancelAnimationFrame(frame)
      presenceValue = 0
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      // Hide the canvas rather than leave it showing the last shader frame: a cleared WebGL buffer is not
      // guaranteed to repaint, and a stuck frame leaves the home wordmark warped instead of the plain logo.
      setMode("svg")
      host!.removeAttribute("data-running")
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const burst = () => {
      start()
      host!.setAttribute("data-running", "")
      clearTimeout(timer)
      timer = setTimeout(stop, 1400)
    }

    const enter = () => {
      clearTimeout(timer)
      start()
      host!.setAttribute("data-running", "")
    }

    const leave = () => {
      clearTimeout(timer)
      timer = setTimeout(stop, 320)
    }

    const move = (event: PointerEvent) => {
      const rect = host!.getBoundingClientRect()
      target.x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
      target.y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
      if (running) host!.setAttribute("data-running", "")
    }

    host.addEventListener("pointerenter", enter)
    host.addEventListener("pointerleave", leave)
    host.addEventListener("pointermove", move)
    onCleanup(() => {
      clearTimeout(timer)
      running = false
      cancelAnimationFrame(frame)
      host?.removeEventListener("pointerenter", enter)
      host?.removeEventListener("pointerleave", leave)
      host?.removeEventListener("pointermove", move)
      gl.deleteProgram(program)
      gl.deleteTexture(texture)
    })
  })

  return (
    <div ref={host} data-codo-liquid-logo data-mode={mode()} class={props.class}>
      <div ref={svgHost} data-liquid-svg>
        <CodoWordmark class="block h-full w-auto" />
      </div>
      <canvas ref={canvas} data-liquid-canvas aria-hidden="true" />
    </div>
  )
}
