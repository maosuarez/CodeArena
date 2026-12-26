// Graba la app real por escenas: qa/artifacts/video/tomas/<escena>.mp4 (2560×1440) y tomas.json con el cursor y las marcas.
// Uso, desde qa/ y con video/stack.sh arriba: PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node video/grabar.mjs [escena…]
// Sin argumentos graba todo. Por separado solo sirven inicio, organizar y final: las demás continúan la partida de la anterior.
import { chromium } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"

const QA = new URL("..", import.meta.url).pathname, OUT = `${QA}artifacts/video/tomas/`, WEB = "http://127.0.0.1:3010", API = "http://127.0.0.1:8010"
mkdirSync(OUT, { recursive: true })
const d = JSON.parse(execFileSync(`${QA}../backend/.venv/bin/python`, [`${QA}video/seed.py`], { encoding: "utf8" }))
const log = existsSync(`${OUT}tomas.json`) ? JSON.parse(readFileSync(`${OUT}tomas.json`, "utf8")) : {}
async function api(path, token, body, method = body ? "POST" : "GET") {
  const r = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) })
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const solve = (token, i) => api(`/competition/submission/${d.live}/${d.problems[i]}`, token, { source_code: d.solutions[i], language_id: 71 })

// Los cuadros se piden uno a uno y el reloj de la página avanza con ellos: la toma
// queda fluida aunque dibujar cada cuadro tarde más de lo que dura.
const FPS = 60
const browser = await chromium.launch({ channel: "chromium-headless-shell", args: ["--force-device-scale-factor=2", "--window-size=1280,720", "--hide-scrollbars",
  "--enable-begin-frame-control", "--run-all-compositor-stages-before-draw", "--disable-threaded-animation", "--disable-threaded-scrolling", "--disable-checker-imaging"] })

/** Una toma: `prepare` ocurre fuera de cámara; `act`, grabado. */
async function scene(name, { token, url, theme = "dark" }, prepare, act) {
  if (process.argv.length > 2 && !process.argv.includes(name)) return
  const ctx = await browser.newContext({ viewport: null, baseURL: WEB }), p = await ctx.newPage()
  p.on("dialog", x => x.accept()); p.on("pageerror", e => console.error(name, "ERROR", e.message))
  await p.addInitScript(([t, th]) => { localStorage.setItem("theme", th); if (t) { localStorage.setItem("token", t); localStorage.setItem("auth", "true") } }, [token ?? "", theme])
  await p.clock.install()
  const cdp = await ctx.newCDPSession(p), tmp = `${OUT}_${name}/`
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp)
  let at = [980, 560], tick = 0, start = null, shots = 0, last = null, on = true, waiting = []
  const cursor = [], marks = {}, now = () => (start === null ? 0 : (tick - start) / FPS)
  const list = []
  const pump = (async () => {
    let ticks = performance.now()
    while (on) {
      ticks += 1000 / FPS
      const rec = start !== null
      const f = await cdp.send("HeadlessExperimental.beginFrame", { frameTimeTicks: ticks, interval: 1000 / FPS, ...(rec && { screenshot: { format: "jpeg", quality: 94 } }) })
      if (rec) { if (f.screenshotData) writeFileSync(last = `${tmp}${++shots}.jpg`, Buffer.from(f.screenshotData, "base64")); if (last) list.push(last) }
      tick++
      await p.clock.runFor(tick % 3 ? 17 : 16).catch(() => {})
      waiting = waiting.filter(w => tick < w.at || w.go())
    }
  })()
  pump.catch(e => { console.error(name, "captura:", e.message); process.exit(1) })
  const frame = (n = 1) => new Promise(go => waiting.push({ at: tick + n, go })), wait = ms => frame(Math.max(1, Math.round(ms * FPS / 1000)))
  await p.goto(url); await wait(1500)
  const h = {
    p, wait, now,
    async to(x, y, ms = 650) {
      const [a, b] = at, from = now()
      for (;;) { const t = Math.min(1, (now() - from) * 1000 / ms), e = t * t * (3 - 2 * t); await p.mouse.move(a + (x - a) * e, b + (y - b) * e); if (t === 1) break; await frame() }
      cursor.push({ t: from, end: now(), x, y }); at = [x, y]
    },
    async box(l) { let a = await l.boundingBox(); for (;;) { await wait(70); const b = await l.boundingBox(); if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < .5) return b; a = b } },
    async mark(key, l) { const b = l ? await l.boundingBox() : null; marks[key] = { t: now(), ...(b && { x: b.x, y: b.y, w: b.width, h: b.height }) } },
    async click(l, { ms, fx = .5, fy = .5 } = {}) {
      const b = await h.box(l); await h.to(b.x + b.width * fx, b.y + b.height * fy, ms); await wait(110)
      cursor.push({ t: now(), click: true, x: at[0], y: at[1] }); await p.mouse.down(); await wait(70); await p.mouse.up()
    },
    async type(text, ms) { for (const c of text) { await p.keyboard.type(c); await wait(ms) } },
    async scroll(y, ms = 900) { const from = await p.evaluate(() => scrollY), s = tick; for (;;) { const t = Math.min(1, (tick - s) * 1000 / FPS / ms), e = t * t * (3 - 2 * t); await p.evaluate(v => scrollTo(0, v), from + (y - from) * e); if (t === 1) break; await frame() } },
  }
  await prepare?.(h)
  await p.mouse.move(...at)
  await wait(100); start = tick
  await act(h)
  const end = now(); on = false; await pump; await ctx.close()
  writeFileSync(`${tmp}l.txt`, list.map(f => `file '${f}'\nduration ${(1 / FPS).toFixed(6)}`).join("\n"))
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${tmp}l.txt`, "-vf", "fps=60,scale=2560:1440:out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:v", "libx264", "-crf", "14", "-preset", "fast", "-g", "15", "-movflags", "+faststart", `${OUT}${name}.mp4`])
  rmSync(tmp, { recursive: true })
  log[name] = { duration: end, start: [980, 560], cursor, marks }
  writeFileSync(`${OUT}tomas.json`, JSON.stringify(log, null, 1))
  console.log(`${name}: ${end.toFixed(1)} s, ${list.length} cuadros, ${shots} distintos`, Object.entries(marks).map(([k, m]) => `${k}@${m.t.toFixed(1)}`).join(" "))
}
const btn = (p, name, exact = false) => p.getByRole("button", { name, exact }).first()

await scene("inicio", { url: "/" }, null, async h => { await h.to(560, 470, 900); await h.wait(700); await h.scroll(330, 1300); await h.wait(1500) })

await scene("organizar", { token: d.tokens.admin, url: "/admin/dashboard" }, async h => {
  await h.p.locator("[data-slot=card]", { hasText: "Copa de Algoritmos" }).first().getByRole("button", { name: "Laberinto" }).click()
  await h.wait(900)
}, async h => {
  const p = h.p
  await h.wait(400); await h.mark("opciones", p.getByRole("dialog"))
  await h.click(btn(p, "Medio", true)); await h.wait(250)
  await h.click(btn(p, /^Generar/)); await h.wait(1300); await h.mark("generado", p.getByTestId("maze-map"))
  await h.click(btn(p, "Generar otro"), { ms: 200 }); await h.wait(1000)
  await h.click(btn(p, "Generar otro"), { ms: 100 }); await h.wait(1100)
  await h.mark("guardar"); await h.click(btn(p, "Guardar laberinto")); await h.wait(1800)
})

await scene("equipo", { token: d.tokens.ana, url: "/" }, null, async h => {
  const p = h.p, dialog = p.getByRole("dialog")
  await h.wait(500); await h.click(btn(p, "Crear Nuevo Equipo")); await h.wait(450)
  await h.mark("ventana", dialog)
  await h.click(p.locator("#team-name")); await h.type("Quetzales", 70)
  await h.click(dialog.getByRole("button", { name: "Azul" }), { ms: 420 }); await h.wait(150)
  await h.click(dialog.getByRole("button", { name: "🚀" }), { ms: 420 }); await h.wait(300)
  await h.click(dialog.getByRole("button", { name: "Crear Equipo" }), { ms: 450 })
  const copy = btn(p, "Copiar", true); await copy.waitFor(); await h.wait(500)
  await h.mark("codigo", p.getByRole("region", { name: "Tu Código de Equipo" })); await h.wait(1700)
  const me = await api("/auth/verify", d.tokens.ana); await api("/teams/join", d.tokens.luis, { teamCode: me.teamCode })
  await h.scroll(370, 900)
  const join = p.getByTestId("competition").first().getByRole("button", { name: /Inscribi/ })
  await h.mark("copa", p.getByTestId("competition").first())
  await h.click(join); const enter = p.getByRole("link", { name: "Entrar" }).first(); await enter.waitFor(); await h.mark("inscrito"); await h.wait(1100)
  await h.click(enter); await p.getByText("Paréntesis balanceados", { exact: true }).waitFor(); await h.mark("dentro"); await h.wait(1300)
})

await scene("resolver", { token: d.tokens.ana, url: `/competition/${d.live}` }, null, async h => {
  const p = h.p, dialog = p.getByRole("dialog")
  await h.wait(500); await h.click(p.getByText("Paréntesis balanceados", { exact: true })); await h.wait(700)
  await h.mark("problema", dialog)
  const code = p.locator("textarea"); await h.mark("codigo", code); await h.click(code, { fy: .3 })
  await h.type(d.solutions[2], 22); await h.mark("escrito"); await h.wait(400)
  await h.click(btn(p, "Probar código")); await p.getByText(/Pasa 2 de 2/).waitFor(); await h.mark("prueba", p.getByTestId("samples")); await h.wait(1500)
  await h.click(btn(p, "Enviar solución")); await p.getByText("¡AC! +200 puntos").first().waitFor(); await h.mark("aceptado", p.getByText("¡AC! +200 puntos").first()); await h.wait(2300)
})

await scene("laberinto", { token: d.tokens.ana, url: `/competition/${d.live}` }, async h => {
  await h.p.getByRole("tab", { name: "Laberinto" }).click(); await h.wait(700); await h.p.getByTestId("maze-map").evaluate(e => scrollTo(0, e.getBoundingClientRect().bottom + scrollY - innerHeight + 12)); await h.wait(700)
}, async h => {
  const p = h.p, map = p.getByTestId("maze-map"), pts = p.getByTestId("maze-points")
  const { config } = await api(`/maze/${d.live}/state`, d.tokens.admin)
  // Camino más barato, con Bellman-Ford sobre las puertas.
  const best = { [config.startNodeId]: { cost: 0, path: [] } }
  for (let i = 0; i < config.nodes.length; i++) for (const e of config.doors) for (const [a, b] of [[e.from_node, e.to_node], [e.to_node, e.from_node]])
    if (best[a] && !(best[b]?.cost <= best[a].cost + e.cost)) best[b] = { cost: best[a].cost + e.cost, path: [...best[a].path, e] }
  const { path, cost } = best[config.goalNodeId]; console.log(`ruta de ${path.length} puertas y ${cost} puntos`)
  await h.wait(600); await h.mark("mapa", map); await h.mark("puntos", pts)
  const helper = [4, 3, 0, 1]; let helped = false
  for (const [i, door] of path.entries()) {
    if (Number(await pts.textContent()) < door.cost) {
      await h.wait(500); if (!helped) await h.mark("ayuda", pts); helped = true
      const before = await pts.textContent(); await solve(d.tokens.luis, helper.shift()); if (helper.length === 3) await solve(d.tokens.luis, helper.shift())
      await p.waitForFunction(b => document.querySelector("[data-testid=maze-points]").textContent !== b, before); await h.mark("sumado"); await h.wait(1500)
    }
    const card = map.locator(`[data-card="${door.id}"]`), fast = i > 1
    if (i === path.length - 1) await h.mark("ultima")
    if (!/Abrir puerta/.test(await card.textContent())) { await h.click(card, { ms: fast ? 330 : 750 }); await h.wait(fast ? 180 : 650) }
    await h.click(card, { ms: fast ? 330 : 500 }); await h.wait(fast ? 620 : 1100)
  }
  await h.mark("meta"); await h.wait(3000)
})

await scene("ranking", { token: "", url: `/ranking/${d.live}` }, async h => { await btn(h.p, "Modo Presentación").click(); await h.wait(700) }, async h => {
  await h.to(1240, 640, 500); await h.wait(800)
  for (const [team, i] of [[3, 4], [1, 2], [2, 3], [4, 4], [3, 2]]) { await solve(d.rivals[team], i); await h.mark(`sube${team}-${i}`); await h.wait(1150) }
  await h.wait(900)
})

await scene("final", { token: "", url: `/ranking/${d.final}` }, async h => { await btn(h.p, "Modo Presentación").click(); await h.wait(700) }, async h => {
  await h.to(1240, 640, 500); await h.wait(3000)
  await api(`/competition/${d.final}/reveal`, d.tokens.admin, {}); await h.p.getByText("¡Juego terminado!").waitFor(); await h.mark("podio", h.p.getByRole("dialog")); await h.wait(3200)
  await h.click(h.p.getByRole("dialog").getByRole("button").first()); await h.mark("tabla"); await h.wait(3000)
})
await browser.close()
