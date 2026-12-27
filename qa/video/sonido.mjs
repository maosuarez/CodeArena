// Compone la música y los efectos, sincronizados con el guion: artifacts/video/tomas/sonido.wav.
// Todo se sintetiza aquí: no hay material de terceros.
import { execFileSync } from "node:child_process"
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import { BEAT, FPS, INTRO, OUTRO, PAN, plan } from "./src/guion.mjs"

const DIR = new URL("../artifacts/video/tomas/", import.meta.url).pathname
const { scenes, outro, total } = plan(JSON.parse(readFileSync(`${DIR}tomas.json`, "utf8")))
const SR = 48000, N = Math.ceil(total / FPS * SR), sec = f => f / FPS, B = BEAT / FPS
const bus = () => [new Float32Array(N), new Float32Array(N)]
const pad = bus(), beat = bus(), fx = bus()
const hz = n => 440 * 2 ** ((n - 69) / 12), TAU = Math.PI * 2
let noiseSeed = 7; const noise = () => ((noiseSeed = Math.imul(noiseSeed, 48271) >>> 0) / 2 ** 31) - 1
/** Suma en `out`, desde `t0` segundos, la señal `fn(t)` durante `len` segundos. */
function add(out, t0, len, fn, pan = 0, gain = 1) {
  const s = Math.round(t0 * SR), l = gain * Math.min(1, 1 - pan), r = gain * Math.min(1, 1 + pan)
  for (let i = Math.max(0, -s); i < len * SR && s + i < N; i++) { const v = fn(i / SR); out[0][s + i] += v * l; out[1][s + i] += v * r }
}
const saw = p => 2 * (p - Math.floor(p + .5))
function lowpass(cut) { let a = 0, b = 0; return (v, c = cut) => { const k = 1 - Math.exp(-TAU * c / SR); a += k * (v - a); b += k * (a - b); return b } }

const kick = (t, g = 1) => add(beat, t, .32, x => Math.sin(TAU * (46 * x + 9 * (1 - Math.exp(-x * 32)) / 2.2)) * Math.exp(-x * 11) * .85, 0, g)
const hat = (t, g) => { let p = 0; add(beat, t, .07, x => { const n = noise(), v = n - p; p = n; return v * Math.exp(-x * 70) * .13 }, .25, g) }
const clap = t => { const f = lowpass(3800); add(beat, t, .2, x => f(noise()) * Math.exp(-x * 24) * .5, -.1) }
const pluck = (out, t, n, g, pan = 0, len = .5) => { const f = lowpass(2600); add(out, t, len, x => f(saw(hz(n) * x) * .5 + Math.sin(TAU * hz(n) * x) * .5, 500 + 3200 * Math.exp(-x * 14)) * Math.exp(-x * 8) * Math.min(1, x * 400), pan, g) }
const bell = (t, n, g = .2, pan = 0) => add(fx, t, 1.2, x => (Math.sin(TAU * hz(n) * x) + .35 * Math.sin(TAU * hz(n) * 2.01 * x) * Math.exp(-x * 5)) * Math.exp(-x * 5) * Math.min(1, x * 600), pan, g)

// Lam, Fa, Do, Sol: un acorde por compás de cuatro pulsos.
const CHORDS = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]], ROOTS = [33, 29, 36, 31]
const start = sec(INTRO), end = sec(outro), last = sec(total), final = scenes.find(s => s.id === "final")
const hush = final ? sec(final.from) : Infinity, reveal = final ? sec(final.from + final.at(final.take.marks.podio.t)) : Infinity
for (let bar = 0; bar * 4 * B < last; bar++) {
  const t = bar * 4 * B, chord = CHORDS[bar % 4], closing = t >= last - 4 * B
  for (const [i, n] of chord.entries()) for (const det of [-.07, .07]) {
    const f = lowpass(900), len = Math.min(4 * B + .4, last - t)
    add(pad, t, len, x => f(saw(hz(n + det) * x + i * .3), 420 + 700 * Math.min(1, t / start) + 250 * Math.sin(x)) * Math.min(1, x * 5) * Math.min(1, (len - x) * 3), det * 6, .085)
  }
  for (let q = 0; q < 16; q++) {
    const at = t + q * B / 4; if (at >= last - 1) break
    const still = at >= hush && at < reveal, playing = at >= start && at < end + 3 * B && !still
    if (!still || q % 4 === 0) pluck(pad, at, chord[[0, 1, 2, 1][q % 4]] + (q % 8 > 3 ? 24 : 12), (playing ? .13 : .1) * (q % 4 ? .75 : 1), q % 2 ? .45 : -.45)
    if (!playing || closing) continue
    if (q % 4 === 0) kick(at); if (q % 4 === 2) hat(at, 1); if (q % 2) hat(at, .4); if (q % 8 === 4) clap(at)
    if (q % 2 === 0) { const f = lowpass(500), n = ROOTS[bar % 4] + (q === 14 ? 12 : 0); add(beat, at, B / 2, x => f(saw(hz(n) * x), 260 + 700 * Math.exp(-x * 18)) * Math.min(1, x * 300) * Math.min(1, (B / 2 - x) * 60), 0, q % 4 ? .5 : .28) }
  }
}
const whoosh = (t, len = .7, g = .3) => { const f = lowpass(800); add(fx, t, len, x => { const p = x / len; return f(noise(), 300 + 3200 * Math.sin(Math.PI * p)) * Math.sin(Math.PI * p) ** 2 }, 0, g) }
const boom = (t, g = .8) => { add(fx, t, 1.6, x => Math.sin(TAU * (38 * x + 3 * (1 - Math.exp(-x * 14)))) * Math.exp(-x * 2.6), 0, g); const f = lowpass(5000); add(fx, t, 1.4, x => f(noise()) * Math.exp(-x * 4) * .3, 0, g) }
const click = t => { add(fx, t, .03, x => Math.sin(TAU * 1900 * x) * Math.exp(-x * 220), 0, .2); add(fx, t + .07, .03, x => Math.sin(TAU * 1300 * x) * Math.exp(-x * 240), 0, .12) }
const win = t => [69, 72, 76, 81].forEach((n, i) => bell(t + i * .07, n, .17, i * .2 - .3))
const rise = (t, len) => { const f = lowpass(500); add(fx, t - len, len, x => f(noise(), 200 + 5000 * (x / len) ** 2) * (x / len) ** 2, 0, .3) }

rise(sec(216), 1.2); boom(sec(216)); whoosh(start - .15)
for (const s of scenes) {
  if (s.from !== INTRO) whoosh(sec(s.from) - .05)
  const at = t => sec(s.from + s.at(t)), inside = t => s.at(t) < s.length
  for (const c of s.take.cursor) if (c.click && inside(c.t)) click(at(c.t))
  for (const [key, m] of Object.entries(s.take.marks)) {
    if (!inside(m.t)) continue
    if (["aceptado", "sumado", "inscrito", "meta"].includes(key)) win(at(m.t))
    if (key.startsWith("sube")) { bell(at(m.t), 76, .14); bell(at(m.t) + .08, 81, .14) }
    if (key === "podio") { rise(at(m.t), 1.4); boom(at(m.t)); win(at(m.t) + .15) }
  }
}
whoosh(end - .05); rise(sec(outro + 158), 1); boom(sec(outro + 158), .7)

// El bombo aparta un poco el resto de la música.
const wav = Buffer.alloc(44 + N * 4), ducked = t => t >= start && t < end + 3 * B && !(t >= hush && t < reveal)
wav.write("RIFF", 0); wav.writeUInt32LE(36 + N * 4, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) {
  const t = i / SR, duck = ducked(t) ? 1 - .5 * Math.exp(-(t % B) * 9) : 1, fade = Math.min(1, t * 2, (last - t) / 1.2)
  for (const c of [0, 1]) wav.writeInt16LE(Math.round(Math.tanh((pad[c][i] * duck + beat[c][i] * .62 + fx[c][i]) * 1.1 * fade) * 32000), 44 + i * 4 + c * 2)
}
writeFileSync(`${DIR}_crudo.wav`, wav)
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", `${DIR}_crudo.wav`, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "48000", `${DIR}sonido.wav`])
rmSync(`${DIR}_crudo.wav`); console.log(`${last} s`, scenes.map(s => `${s.id} ${sec(s.from)}`).join(" · "))
