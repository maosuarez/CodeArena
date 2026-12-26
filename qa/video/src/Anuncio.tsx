import { useMemo } from "react"
import { AbsoluteFill, Easing, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion"
import { Audio, Video } from "@remotion/media"
import { CELL, miniMaze } from "../../../frontend/src/lib/mini-maze"
import sans from "../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2"
import { FPS, INTRO, OUTRO, PAN, plan } from "./guion.mjs"

const ready = delayRender("fuente")
new FontFace("Geist", `url(${sans})`, { weight: "100 900" }).load().then(f => { document.fonts.add(f); continueRender(ready) })

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const
const OUT = Easing.bezier(0.16, 1, 0.3, 1), INOUT = Easing.bezier(0.65, 0, 0.2, 1)
// Colores de globals.css, tema oscuro.
const BG = "oklch(0.13 0.012 275)", TEXT = "oklch(0.98 0 0)", MUTED = "oklch(0.76 0.02 270)"
const BRAND = "linear-gradient(120deg, oklch(0.52 0.22 264), oklch(0.52 0.25 300))"
const ZONES = ["oklch(0.78 0.13 155)", "oklch(0.76 0.12 235)", "oklch(0.74 0.14 300)", "oklch(0.79 0.12 60)"]
const WIN = { x: 200, y: 176, w: 1520, h: 855 }

/** Título que entra palabra por palabra desde abajo y sale hacia arriba. */
function Title({ text, from, until, size = 68 }: { text: string; from: number; until: number; size?: number }) {
  const f = useCurrentFrame()
  if (f < from || f > until + 14) return null
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", gap: size * 0.26, fontSize: size, fontWeight: 700, letterSpacing: "-0.035em", whiteSpace: "nowrap" }}>
      {text.split(" ").map((w, i) => (
        <span key={i} style={{ overflow: "hidden", padding: "0.12em 0.04em 0.16em", margin: "0 -0.04em" }}>
          <span style={{
            display: "inline-block",
            translate: `0 ${interpolate(f, [from + i * 3, from + i * 3 + 30], [125, 0], { ...CLAMP, easing: OUT }) + interpolate(f, [until, until + 14], [0, -125], { ...CLAMP, easing: Easing.in(Easing.cubic) })}%`,
          }}>{w}</span>
        </span>
      ))}
    </div>
  )
}

function Cursor({ scene, zoom }: { scene: any; zoom: number }) {
  const t = scene.time(useCurrentFrame()), { start, cursor } = scene.take
  let [x, y] = start
  let press = 0
  const rings: any[] = []
  for (const c of cursor) {
    if (c.click) {
      if (t >= c.t && t < c.t + .55) rings.push({ x: c.x, y: c.y, p: (t - c.t) / .55 })
      if (t >= c.t - .06 && t < c.t + .16) press = 1 - Math.abs(t - c.t - .05) / .11
    } else if (t >= c.t) {
      const p = interpolate(t, [c.t, c.end], [0, 1], { ...CLAMP, easing: v => v * v * (3 - 2 * v) })
      x += (c.x - x) * p; y += (c.y - y) * p
    }
  }
  const size = 30 / Math.sqrt(zoom)
  return (
    <>
      {rings.map((r, i) => (
        <div key={i} style={{ position: "absolute", left: r.x - 26, top: r.y - 26, width: 52, height: 52, borderRadius: 99, border: "2.5px solid white", opacity: (1 - r.p) * .9, scale: String(.25 + OUT(r.p) * .75) }} />
      ))}
      <svg width={size} height={size * 1.2} viewBox="0 0 20 24" style={{ position: "absolute", left: x - 2, top: y - 2, scale: String(1 - Math.max(0, press) * .16), transformOrigin: "0 0", filter: "drop-shadow(0 2px 3px rgb(0 0 0 / .5))" }}>
        <path d="M2 2v17l4.6-4.2 3 6.7 3-1.3-3-6.6H16z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </>
  )
}

function Scene({ scene, first, last }: { scene: any; first: boolean; last: boolean }) {
  const f = useCurrentFrame(), { cam, titles, length } = scene
  // Cámara: entre dos encuadres tarda 0,85 s y luego se queda quieta.
  let [, x, y, z] = cam[0]
  for (const [t, cx, cy, cz] of cam.slice(1)) {
    const p = interpolate(f, [scene.at(t), scene.at(t) + 51], [0, 1], { ...CLAMP, easing: INOUT })
    x += (cx - x) * p; y += (cy - y) * p; z = z * (cz / z) ** p
  }
  const k = (WIN.w / 1280) * z
  const tx = Math.min(0, Math.max(WIN.w - 1280 * k, WIN.w / 2 - x * k)), ty = Math.min(0, Math.max(WIN.h - 720 * k, WIN.h / 2 - y * k))
  // Las escenas están una al lado de la otra: se pasa a la siguiente desplazando la cámara.
  const enter = interpolate(f, [0, PAN], [1, 0], { ...CLAMP, easing: INOUT }), leave = interpolate(f, [length, length + PAN], [0, 1], { ...CLAMP, easing: INOUT })
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, top: 0, width: 1920, height: WIN.y, background: `linear-gradient(90deg, transparent, ${BG} 9%, ${BG} 62%, transparent 88%)`, opacity: .92 * (first ? 1 - enter : 1) * (last ? 1 - leave : 1) }} />
      <div style={{ position: "absolute", left: WIN.x, width: WIN.w, top: 40, height: 116, color: TEXT }}>
        {titles.map(([t, text]: [number, string], i: number) => (
          <Title key={i} text={text} from={i ? scene.at(t) : 10} until={i + 1 < titles.length ? scene.at(titles[i + 1][0]) - 14 : length - 8} />
        ))}
      </div>
      <div style={{
        position: "absolute", left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, borderRadius: 18, overflow: "hidden", background: "oklch(0.15 0.006 270)",
        boxShadow: `0 0 0 1.5px color-mix(in oklch, ${ZONES[scene.zone]} 45%, transparent), 0 40px 90px rgb(0 0 0 / .55)`,
        translate: first ? `0 ${enter * 960}px` : `${(enter - leave) * 1800}px 0`,
        ...(first && leave ? { translate: `${-leave * 1800}px 0` } : {}),
      }}>
        <div style={{ position: "absolute", width: 1280, height: 720, transformOrigin: "0 0", transform: `translate(${tx}px, ${ty}px) scale(${k})` }}>
          {scene.parts.map((p: any, i: number) => {
            const from = Math.round(p.from), end = i + 1 < scene.parts.length ? Math.round(scene.parts[i + 1].from) : length + PAN
            return (
              <Sequence key={i} from={from} durationInFrames={end - from} premountFor={30}>
                <Video src={staticFile(`${scene.id}.mp4`)} muted trimBefore={Math.round(p.a * FPS)} playbackRate={p.rate} style={{ position: "absolute", width: 1280, height: 720 }} />
              </Sequence>
            )
          })}
          {!scene.still && <Cursor scene={scene} zoom={z} />}
        </div>
      </div>
    </AbsoluteFill>
  )
}

const COLS = 64, ROWS = 12, SCALE = 4.6
/** El laberinto de fondo recorre todo el video: la luz avanza con él, de zona en zona. */
function Backdrop({ data }: { data: ReturnType<typeof plan> }) {
  const f = useCurrentFrame(), { scenes, outro, total } = data
  const maze = useMemo(() => miniMaze("anuncio", COLS, ROWS), [])
  const stops = [0, ...scenes.map((s: any) => s.from + PAN / 2), outro + PAN / 2]
  const zones = [2, ...scenes.map((s: any) => s.zone), 2]
  let i = stops.findLastIndex(s => f >= s)
  const color = zones[i], before = zones[Math.max(0, i - 1)], mix = interpolate(f, [stops[i], stops[i] + 40], [0, 100], CLAMP)
  const zone = `color-mix(in oklch, ${ZONES[color]} ${mix}%, ${ZONES[before]})`
  const travel = COLS * CELL * SCALE - 1920
  // Un tramo por escena; se mueve sobre todo durante el cambio.
  let x = 0
  const step = travel / (stops.length - 1)
  for (const s of stops.slice(1)) x += step * interpolate(f, [s - PAN / 2, s + PAN / 2 + 10], [0, 1], { ...CLAMP, easing: INOUT })
  const intro = interpolate(f, [0, 40], [0, 1], CLAMP), quiet = interpolate(f, [INTRO - 20, INTRO + 20, outro, outro + 40], [1, .32, .32, 1], CLAMP)
  const head = interpolate(f, [0, INTRO, total], [0, .13, 1], CLAMP)
  return (
    <AbsoluteFill style={{ background: BG }}>
      <AbsoluteFill style={{ background: `radial-gradient(1200px 700px at 50% 0%, color-mix(in oklch, ${zone} 20%, transparent), transparent)` }} />
      <svg width={COLS * CELL * SCALE} height={ROWS * CELL * SCALE} viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} fill="none" stroke={zone} strokeLinecap="round" strokeLinejoin="round"
        style={{ position: "absolute", top: (1080 - ROWS * CELL * SCALE) / 2, left: 0, translate: `${-x}px 0`, opacity: intro * quiet }}>
        <path d={maze.walls} strokeWidth={.9} opacity={.3} />
        {[[8, .22], [2.4, 1]].map(([w, o]) => <path key={w} d={maze.route} pathLength={1} strokeWidth={w} opacity={o} strokeDasharray={`${head} 2`} />)}
      </svg>
    </AbsoluteFill>
  )
}

function Logo({ size }: { size: number }) {
  return (
    <div style={{ width: size, height: size, borderRadius: size * .26, background: BRAND, display: "grid", placeItems: "center", boxShadow: "0 24px 80px oklch(0.52 0.25 290 / .55)" }}>
      <svg width={size * .6} height={size * .6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16" /></svg>
    </div>
  )
}

const shade = { background: `radial-gradient(1250px 520px at 50% 50%, ${BG} 62%, transparent)` }
const Center = ({ text, from, until, size, y = 0 }: { text: string; from: number; until: number; size: number; y?: number }) => (
  <div style={{ position: "absolute", left: "50%", top: 540 + y - size, height: size * 2, width: "max-content", translate: "-50% 0", color: TEXT }}>
    <div style={{ visibility: "hidden", fontSize: size, fontWeight: 700, letterSpacing: "-0.035em", whiteSpace: "nowrap", display: "flex", gap: size * .26 }}>{text.split(" ").map((w, i) => <span key={i}>{w}</span>)}</div>
    <Title text={text} from={from} until={until} size={size} />
  </div>
)

function Brand({ from, line, tail }: { from: number; line: string; tail?: number }) {
  const f = useCurrentFrame()
  const pop = interpolate(f, [from, from + 34], [0, 1], { ...CLAMP, easing: Easing.bezier(.2, 1.35, .4, 1) }), name = interpolate(f, [from + 8, from + 40], [0, 1], { ...CLAMP, easing: OUT })
  const gone = tail ? interpolate(f, [tail, tail + 24], [0, 1], { ...CLAMP, easing: Easing.in(Easing.cubic) }) : 0
  if (f < from) return null
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 40, opacity: 1 - gone, translate: `0 ${-gone * 80}px` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        <div style={{ scale: String(pop) }}><Logo size={150} /></div>
        <div style={{ overflow: "hidden", padding: "10px 6px" }}><div style={{ fontSize: 150, fontWeight: 800, letterSpacing: "-0.045em", lineHeight: 1.1, color: TEXT, translate: `${(name - 1) * 105}% 0` }}>CodeArena</div></div>
      </div>
      <div style={{ fontSize: 44, fontWeight: 500, color: MUTED, opacity: interpolate(f, [from + 32, from + 56], [0, 1], CLAMP), letterSpacing: "-0.01em" }}>{line}</div>
    </AbsoluteFill>
  )
}

export function Anuncio({ tomas }: { tomas: any }) {
  const data = useMemo(() => plan(tomas), [tomas]), { scenes, outro } = data
  return (
    <AbsoluteFill style={{ fontFamily: "Geist, 'Noto Color Emoji'" }}>
      <Backdrop data={data} />
      <Sequence durationInFrames={INTRO + 24}>
        <AbsoluteFill style={shade} />
        <Center text="Cada problema que resuelves" from={18} until={196} size={104} y={-64} />
        <Center text="abre una puerta." from={78} until={196} size={104} y={64} />
        <Brand from={216} line="Competencias de programación por equipos" tail={INTRO - 14} />
      </Sequence>
      {scenes.map((s: any, i: number) => (
        <Sequence key={s.id} from={s.from} durationInFrames={s.length + PAN} premountFor={30}><Scene scene={s} first={i === 0} last={i === scenes.length - 1} /></Sequence>
      ))}
      <Sequence from={outro} durationInFrames={OUTRO}>
        <AbsoluteFill style={shade} />
        <Center text="Resuelve. Avanza. Gana." from={PAN - 6} until={138} size={128} />
        <Brand from={158} line="Arma tu equipo y entra al laberinto" />
        <AbsoluteFill style={{ background: "black", opacity: interpolate(useCurrentFrame(), [data.total - 24, data.total - 2], [0, 1], CLAMP) }} />
      </Sequence>
      <Audio src={staticFile("sonido.wav")} />
    </AbsoluteFill>
  )
}
