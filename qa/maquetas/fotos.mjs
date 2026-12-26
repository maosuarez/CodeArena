// Fotos de las maquetas en qa/artifacts/maquetas. Uso, desde qa/: PLAYWRIGHT_BROWSERS_PATH=$PWD/.browsers node maquetas/fotos.mjs
import { chromium } from "@playwright/test"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
const here = new URL("./", import.meta.url).href, out = new URL("../artifacts/maquetas/", import.meta.url).pathname
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: "chromium-headless-shell", args: ["--allow-file-access-from-files"] })
const p = await b.newPage({ viewport: { width: 1440, height: 800 } })
p.on("pageerror", e => { console.error("ERROR", e.message); process.exitCode = 1 })
for (const s of ["inicio", "competencia", "carga"]) { await p.goto(`${here}look.html?s=${s}`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}look-${s}.png` }) }
for (const v of ["a", "b", "c"]) {
  await p.goto(`${here}laberinto.html?v=${v}`)
  for (let i = 0; i < 3; i++) { // avanza abriendo la puerta más barata
    await p.evaluate(() => { const d = demo.near().filter(d => !d.open).sort((a, b) => a.cost - b.cost)[0]; d && demo.use(d.id) })
    await p.waitForTimeout(2600)
  }
  await p.screenshot({ path: `${out}laberinto-${v}.png` })
}
await p.goto(`${here}laberinto.html?v=g`); await p.waitForTimeout(300)
console.log(await p.evaluate(() => ({ ...demo.stats(), fallosEn500: demo.batch(500) })))
await p.screenshot({ path: `${out}laberinto-generador.png` })
await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${here}look.html?s=movil`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}look-movil.png` })
await p.goto(`${here}look.html?s=movil2`); await p.waitForTimeout(300); await p.screenshot({ path: `${out}look-movil-2.png` })
await p.setViewportSize({ width: 1440, height: 810 })
for (const [n, k] of [["grande", 14], ["enorme", 34]]) {
  await p.goto(`${here}rutas.html?n=${n}`); await p.evaluate(k => demo.explore(k), k); await p.waitForTimeout(1300); await p.screenshot({ path: `${out}rutas-${n}-jugador.png` })
  await p.click("#all"); await p.waitForTimeout(1300); await p.screenshot({ path: `${out}rutas-${n}-completo.png` })
  console.log(n, await p.evaluate(() => demo.stats()))
}
console.log("sin salida:", await p.evaluate(() => demo.batch(500)))
await b.close()
// Prototipo en un solo archivo, con estilos y fuentes dentro, para abrirlo en cualquier equipo.
const read = f => new URL(f, import.meta.url)
const css = readFileSync(read("base.css"), "utf8").replace(/url\((.*?)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync(read(f)).toString("base64")})`)
for (const f of ["laberinto.html", "rutas.html"]) writeFileSync(`${out}${f}`, readFileSync(read(f), "utf8").replace('<link rel="stylesheet" href="base.css">', () => `<style>${css}</style>`))
