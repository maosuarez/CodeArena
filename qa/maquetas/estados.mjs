// Foto y video de la propuesta de estados: node maquetas/estados.mjs
import { chromium } from "@playwright/test"
import { renameSync } from "node:fs"
const out = new URL("../artifacts/maquetas/", import.meta.url).pathname, size = { width: 1240, height: 950 }
const browser = await chromium.launch({ channel: "chromium-headless-shell" })
const context = await browser.newContext({ viewport: size, recordVideo: { dir: out, size } })
const page = await context.newPage()
await page.goto(new URL("estados.html", import.meta.url).href)
await page.waitForTimeout(6700)
await page.screenshot({ path: `${out}estados.png` })
await page.waitForTimeout(2500)
await context.close()
renameSync(await page.video().path(), `${out}estados.webm`)
await browser.close()
