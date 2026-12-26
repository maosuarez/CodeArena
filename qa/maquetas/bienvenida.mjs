// Fotos y video de las tres propuestas de bienvenida: node maquetas/bienvenida.mjs
import { chromium } from "@playwright/test"
import { renameSync } from "node:fs"
const out = new URL("../artifacts/maquetas/", import.meta.url).pathname
const browser = await chromium.launch({ channel: "chromium-headless-shell" })
const size = { width: 1240, height: 610 }
for (const k of ["a", "b", "c"]) {
  const context = await browser.newContext({ viewport: size, recordVideo: { dir: out, size } })
  const page = await context.newPage()
  await page.goto(new URL("bienvenida.html", import.meta.url).href)
  await page.locator(`.o:not(#${k})`).evaluateAll(els => els.forEach(e => e.remove()))
  await page.waitForTimeout(6200)
  await page.screenshot({ path: `${out}bienvenida-${k}.png` })
  const button = page.locator("[data-b]")
  await button.hover(); await page.waitForTimeout(900)
  await page.mouse.down(); await page.waitForTimeout(350); await page.mouse.up()
  await page.waitForTimeout(700)
  await context.close()
  renameSync(await page.video().path(), `${out}bienvenida-${k}.webm`)
}
await browser.close()
