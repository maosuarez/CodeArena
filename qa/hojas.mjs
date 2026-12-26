// Monta hojas de contacto con las fotos de qa/artifacts/vistas/<carpeta>. Uso: node hojas.mjs antes
import { chromium } from "@playwright/test"
import { readdirSync, writeFileSync, rmSync } from "node:fs"
const base = new URL(`./artifacts/vistas/${process.argv[2] ?? "antes"}/`, import.meta.url).pathname
const all = readdirSync(base).filter(f => /^\d.*\.png$/.test(f))
const pick = re => all.filter(f => re.test(f))
const sheets = {
  "hoja-1-inicio": [3, 620, pick(/^0[1-7].*escritorio-dark/)],
  "hoja-2-competencia": [2, 900, [...pick(/^1\d.*escritorio-dark/), ...pick(/^11.*escritorio-light/)]],
  "hoja-3-ranking": [2, 900, [...pick(/^2\d.*escritorio-dark/), ...pick(/^20.*escritorio-light/)]],
  "hoja-4-admin": [3, 620, pick(/^3\d.*escritorio-dark/)],
  "hoja-5-movil": [7, 270, pick(/movil-dark/)],
}
const b = await chromium.launch({ channel: "chromium-headless-shell" })
for (const [name, [cols, w, files]] of Object.entries(sheets)) {
  const page = await b.newPage({ viewport: { width: cols * (w + 16) + 16, height: 600 } })
  const html = `${base}_hoja.html`
  writeFileSync(html, `<body style="margin:0;padding:16px;background:#777;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:16px;align-items:start;font:600 16px sans-serif;color:#fff">${files.map(f => `<div>${f.replace(".png", "")}<img src="${f}" style="width:100%;display:block;margin-top:4px"></div>`).join("")}`)
  await page.goto(`file://${html}`)
  await page.screenshot({ path: `${base}${name}.png`, fullPage: true })
  rmSync(html); await page.close()
}
await b.close()
