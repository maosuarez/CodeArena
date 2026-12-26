// Graba una partida en la maqueta rutas.html: qa/artifacts/maquetas/rutas-partida.mp4 (requiere ffmpeg).
// Uso, desde qa/: PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node maquetas/video.mjs
import { chromium } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
const out = new URL("../artifacts/maquetas/", import.meta.url).pathname, tmp = `${out}_cuadros/`
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
const b = await chromium.launch({ channel: "chromium-headless-shell", args: ["--allow-file-access-from-files"] })
const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
p.on("pageerror", e => { console.error("ERROR", e.message); process.exitCode = 1 })
await p.goto(new URL("rutas.html?n=grande&pts=160", import.meta.url).href)
await p.addStyleTag({ content: `#sub{pointer-events:none;position:fixed;left:50%;bottom:140px;transform:translateX(-50%);z-index:20;background:#fff;color:#111;font-size:21px;font-weight:600;padding:10px 20px;border-radius:10px;max-width:900px;text-align:center}#sub:empty{display:none}#cur{position:fixed;left:0;top:0;z-index:30;pointer-events:none}#cur.d{scale:.8}` })
await p.evaluate(() => {
  document.body.insertAdjacentHTML("beforeend", '<div id="sub"></div><svg id="cur" width="30" height="36" viewBox="0 0 20 24"><path d="M2 2v17l4.600-4.200 3 6.700 3-1.300-3-6.600H16z" fill="#fff" stroke="#000" stroke-width="1.500"/></svg>')
  const c = document.querySelector("#cur"); addEventListener("pointermove", e => c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 3}px)`, true)
  addEventListener("pointerdown", () => c.classList.add("d"), true); addEventListener("pointerup", () => c.classList.remove("d"), true)
})
const wait = ms => p.waitForTimeout(ms), sub = t => p.evaluate(t => document.querySelector("#sub").textContent = t, t)
let at = [720, 400]; await p.mouse.move(...at)
async function to(x, y, ms = 480) { const [a, c] = at, t0 = Date.now(); for (;;) { const t = Math.min(1, (Date.now() - t0) / ms), e = t * t * (3 - 2 * t); await p.mouse.move(a + (x - a) * e, c + (y - c) * e); if (t === 1) break; await wait(12) } at = [x, y] }
const box = async sel => { const q = await p.locator(sel).first().boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2] }
async function still(sel) { for (let a = await box(sel); ;) { await wait(90); const b = await box(sel); if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .5) return b; a = b } }
async function click(sel, ms) { await to(...await still(sel), ms); await wait(120); await p.mouse.down(); await wait(80); await p.mouse.up() }
// Una puerta que ya estaba elegida se abre directamente con su tarjeta.
const door = async (id, ms = 480, pause = 900) => { if (await p.evaluate(() => S.sel) !== id) { await click(`#ns [data-d="${id}"]`, ms); await wait(pause) } await click(`[data-card="${id}"]`, ms); await wait(1250) }
const state = () => p.evaluate(() => ({ pts: S.pts, at: S.at, win: document.querySelector("#win").className, path: demo.cheapest(), doors: M.D }))

const cdp = await p.context().newCDPSession(p), frames = []
cdp.on("Page.screencastFrame", f => { frames.push(f.metadata.timestamp); writeFileSync(`${tmp}${frames.length}.jpg`, Buffer.from(f.data, "base64")); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}) })
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 93, everyNthFrame: 1 })

const { path, doors } = await state(), onPath = new Set(path)
await sub("Tu equipo empieza en la Entrada, con 160 puntos"); await wait(2600)
await sub("Cada puerta tiene un precio. Haz clic para elegirla y confirma abajo"); await wait(1200)
const detour = doors.find(d => d.f === 0 && !onPath.has(d.id))
await door(detour.id, 700, 1500)
await sub("Al abrirla avanzas y descubres salas nuevas"); await wait(2200)
await sub("¿Mal camino? Elige cualquier otra puerta: el equipo camina solo hasta ella"); await wait(1500)
await door(path[0], 700, 1300); await wait(500)
await sub("")
let i = 1
for (; i < path.length; i++) { if ((await state()).pts < doors[path[i]].cost) break; await door(path[i]) }
await click(`#ns [data-d="${path[i]}"]`); await sub("No alcanza. Toca programar para seguir avanzando"); await wait(2200)
await click("#earn", 700); await wait(900); await click('[data-p="1"]'); await wait(500)
await sub("Resuelves un problema sin salir del juego")
await p.locator("#panel textarea").pressSequentially("from collections import deque\n\nn, m = map(int, input().split())\ngrid = [input() for _ in range(n)]\nqueue = deque([(0, 0, 0)])\nseen = {(0, 0)}\n", { delay: 20 })
await wait(500); await click("[data-send]"); await wait(1300); await sub("Aceptado: +200 puntos para abrir puertas"); await wait(2500); await sub("")
for (let k = 0; k < 3; k++, i++) await door(path[i], 420, 600)
await sub("Arrastra para moverte por el mapa. El minimapa muestra todo lo explorado"); await to(900, 330); await p.mouse.down(); await to(1250, 380, 900); await p.mouse.up(); await wait(700)
await click("#mini", 700); await wait(2600)
await p.evaluate(() => { S.pts += 600; draw(); center(S.at) }); await sub("Más adelante: el equipo ya resolvió otros tres problemas"); await wait(2600); await sub("")
for (; i < path.length - 1; i++) await door(path[i], 300, 260)
await sub("La última puerta"); await wait(900); await door(path[i], 600, 1100); await sub(""); await wait(3000)
const end = await state()
await cdp.send("Page.stopScreencast"); await b.close()
if (end.win !== "on") throw new Error(`La partida no llegó a la meta: ${JSON.stringify({ at: end.at, pts: end.pts })}`)
const list = frames.map((t, k) => `file '${k + 1}.jpg'\nduration ${Math.max(.001, (frames[k + 1] ?? t + 1.5) - t).toFixed(4)}`).join("\n")
writeFileSync(`${tmp}lista.txt`, `${list}\nfile '${frames.length}.jpg'\n`)
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", `${tmp}lista.txt`, "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "19", "-preset", "slow", "-movflags", "+faststart", `${out}rutas-partida.mp4`])
rmSync(tmp, { recursive: true }); console.log(`${frames.length} cuadros, llegó a la meta con ${end.pts} puntos`)
